import type { LinkedChessAccount, VerificationMethod } from '../types/game'

interface ChessComProfileResponse {
  username?: string
  name?: string
  location?: string
}

interface ChessComStatsResponse {
  chess_rapid?: { last?: { rating?: number } }
  chess_blitz?: { last?: { rating?: number } }
  chess_bullet?: { last?: { rating?: number } }
  tactics?: { highest?: { rating?: number } }
}

interface LichessUserResponse {
  id?: string
  username?: string
  profile?: {
    bio?: string
    realName?: string
    location?: string
  }
  perfs?: {
    rapid?: { rating?: number; games?: number }
    blitz?: { rating?: number; games?: number }
    classical?: { rating?: number; games?: number }
    bullet?: { rating?: number; games?: number }
    puzzle?: { rating?: number }
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const LICHESS_OAUTH_SESSION_KEY = 'rechess_lichess_pkce_v1'
const LICHESS_OAUTH_CLIENT_ID = 'rechess-studio-web'
const LICHESS_OAUTH_TTL_MS = 10 * 60 * 1000
const DEFAULT_FETCH_TIMEOUT_MS = 10000
const CHESS_USERNAME_RE = /^[A-Za-z0-9_-]{2,30}$/
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
// eslint-disable-next-line no-control-regex
const UNSAFE_ERROR_CHARS_RE = /[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]/g

let inFlightLichessOAuthPromise: Promise<LinkedChessAccount | null> | null = null
let inFlightLichessOAuthClearTimer: ReturnType<typeof setTimeout> | null = null

/**
 * Validates and normalizes a Chess.com or Lichess username.
 * Rejects path traversal (`..`, `.`), slashes (`/`), whitespace, control characters,
 * and overly long strings before any network request or Firestore claim key lookup.
 */
export function validateChessUsername(
  username: string,
  platform: 'chess.com' | 'lichess'
): string {
  const label = platform === 'chess.com' ? 'Chess.com' : 'Lichess'
  const trimmed = typeof username === 'string' ? username.trim() : ''
  if (!trimmed) {
    throw new Error(`Enter a ${label} username first.`)
  }
  if (
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    !CHESS_USERNAME_RE.test(trimmed)
  ) {
    throw new Error(
      `Invalid ${label} username. Use 2–30 letters, numbers, underscores, or hyphens.`
    )
  }
  return platform === 'chess.com' ? trimmed.toLowerCase() : trimmed
}

function sanitizeErrorSnippet(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw.replace(UNSAFE_ERROR_CHARS_RE, '').trim().slice(0, 160)
}

function getValidatedOAuthRedirectUri(): string {
  if (typeof window === 'undefined' || !window.location) {
    throw new Error('Browser location is unavailable for Lichess OAuth.')
  }
  const { origin, pathname, protocol, hostname } = window.location
  const isLocalhost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  if (
    !origin ||
    origin === 'null' ||
    (protocol !== 'https:' && !(protocol === 'http:' && isLocalhost))
  ) {
    throw new Error(
      'Lichess OAuth requires a secure HTTPS (or localhost) connection. Use Option 2 (Profile Bio verification code) instead.'
    )
  }
  return `${origin}${pathname}`
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  apiLabel: string,
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          controller.abort()
        }, timeoutMs)
      : null

  try {
    return await fetch(url, controller ? { ...init, signal: controller.signal } : init)
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'name' in err &&
      (err as { name?: string }).name === 'AbortError'
    ) {
      throw new Error(`${apiLabel} request timed out. Please try again.`)
    }
    throw new Error(
      `Unable to reach ${apiLabel}. Check your internet connection and try again.`
    )
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

async function parseJsonSafely<T>(res: Response, apiLabel: string): Promise<T> {
  try {
    return (await res.json()) as T
  } catch {
    throw new Error(`${apiLabel} returned an unexpected response. Please try again.`)
  }
}

function readSessionStorageItem(key: string): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeSessionStorageItem(key: string, value: string): void {
  try {
    if (typeof sessionStorage === 'undefined') {
      throw new Error('Browser session storage is unavailable.')
    }
    sessionStorage.setItem(key, value)
  } catch {
    throw new Error(
      'Unable to start Lichess OAuth because browser session storage is blocked. Try Option 2 (Profile Bio code) instead.'
    )
  }
}

function removeSessionStorageItem(key: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(key)
    }
  } catch {
    // Ignore restricted storage cleanup errors
  }
}

function stripLichessOAuthParamsFromUrl(): void {
  if (typeof window === 'undefined' || !window.history || !window.location) return
  try {
    const url = new URL(window.location.href)
    let changed = false
    for (const key of ['code', 'state', 'error', 'error_description']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key)
        changed = true
      }
    }
    if (changed) {
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    }
  } catch {
    // Ignore history API restrictions
  }
}

function isValidRating(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0
}

/**
 * Generates a deterministic per-UID verification code (`RECHESS-XXXXXX`).
 * Binding the code to `uid` ensures no two Re:Chess players share the same challenge code
 * for the same Chess.com or Lichess account.
 */
export function generateOwnershipChallengeCode(
  uid: string,
  platform: 'chess.com' | 'lichess',
  username: string
): string {
  let cleanUsername: string
  try {
    cleanUsername = validateChessUsername(username, platform).toLowerCase()
  } catch {
    return ''
  }
  const input = `rechess-verify-v1|${uid}|${platform}|${cleanUsername}`
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 ^= ch
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= ch + (i << 3)
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  const combined = (BigInt(h1 >>> 0) << 32n) | BigInt(h2 >>> 0)
  let code = ''
  let cur = combined
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[Number(cur % BigInt(CODE_ALPHABET.length))]
    cur = cur / BigInt(CODE_ALPHABET.length) + 7n
  }
  return `RECHESS-${code}`
}

export async function fetchChessDotComRating(
  username: string
): Promise<LinkedChessAccount> {
  const clean = validateChessUsername(username, 'chess.com')

  const res = await fetchWithTimeout(
    `https://api.chess.com/pub/player/${encodeURIComponent(clean)}/stats`,
    { cache: 'no-store' },
    'Chess.com'
  )
  if (res.status === 404) {
    throw new Error(`Chess.com player "${clean}" was not found.`)
  }
  if (!res.ok) {
    throw new Error(`Chess.com API returned HTTP ${res.status}.`)
  }

  const data = await parseJsonSafely<ChessComStatsResponse>(res, 'Chess.com')
  const rating =
    data?.chess_rapid?.last?.rating ??
    data?.chess_blitz?.last?.rating ??
    data?.chess_bullet?.last?.rating ??
    data?.tactics?.highest?.rating

  if (!isValidRating(rating)) {
    throw new Error(
      `Found "${clean}" on Chess.com, but no rated Rapid/Blitz/Bullet stats yet.`
    )
  }

  return {
    platform: 'chess.com',
    username: clean,
    rating: Math.round(rating),
    syncedAt: new Date().toISOString(),
  }
}

export async function fetchLichessRating(
  username: string,
  options?: { fallbackRating?: number }
): Promise<LinkedChessAccount> {
  const clean = validateChessUsername(username, 'lichess')

  const res = await fetchWithTimeout(
    `https://lichess.org/api/user/${encodeURIComponent(clean)}`,
    { headers: { Accept: 'application/json' }, cache: 'no-store' },
    'Lichess'
  )
  if (res.status === 404) {
    throw new Error(`Lichess player "${clean}" was not found.`)
  }
  if (!res.ok) {
    throw new Error(`Lichess API returned HTTP ${res.status}.`)
  }

  const data = await parseJsonSafely<LichessUserResponse>(res, 'Lichess')
  const extracted = extractLichessRating(data)
  const rating = isValidRating(extracted)
    ? extracted
    : isValidRating(options?.fallbackRating)
      ? options.fallbackRating
      : undefined

  if (!isValidRating(rating)) {
    throw new Error(`Found "${clean}" on Lichess, but no rated games exist yet.`)
  }

  return {
    platform: 'lichess',
    username: data?.username ?? clean,
    rating: Math.round(rating),
    syncedAt: new Date().toISOString(),
  }
}

function extractLichessRating(data: LichessUserResponse | null | undefined): number | undefined {
  const candidates = [
    data?.perfs?.rapid?.rating,
    data?.perfs?.blitz?.rating,
    data?.perfs?.classical?.rating,
    data?.perfs?.bullet?.rating,
    data?.perfs?.puzzle?.rating,
  ]
  return candidates.find((r): r is number => isValidRating(r))
}

/**
 * Verifies real ownership of a Chess.com account by requiring the caller's unique
 * `RECHESS-XXXXXX` code in the public Chess.com `location` or `name` profile field.
 */
export async function verifyAndFetchChessDotComAccount(
  username: string,
  ownerUid: string
): Promise<LinkedChessAccount> {
  const clean = validateChessUsername(username, 'chess.com')

  const expectedCode = generateOwnershipChallengeCode(ownerUid, 'chess.com', clean)
  const profileRes = await fetchWithTimeout(
    `https://api.chess.com/pub/player/${encodeURIComponent(clean)}`,
    { cache: 'no-store' },
    'Chess.com'
  )
  if (profileRes.status === 404) {
    throw new Error(`Chess.com player "${clean}" was not found.`)
  }
  if (!profileRes.ok) {
    throw new Error(`Chess.com Profile API returned HTTP ${profileRes.status}.`)
  }

  const profileData = await parseJsonSafely<ChessComProfileResponse>(profileRes, 'Chess.com')
  const searchableText = `${profileData?.location ?? ''} ${profileData?.name ?? ''}`.toUpperCase()
  if (!searchableText.includes(expectedCode.toUpperCase())) {
    throw new Error(
      `Verification code "${expectedCode}" was not found in @${clean}'s Chess.com Location or Name yet. Paste "${expectedCode}" into Chess.com → Settings → Profile → Location, click Save, and try again.`
    )
  }

  const base = await fetchChessDotComRating(clean)
  return {
    ...base,
    verified: true,
    verificationMethod: 'chesscom-profile-code',
    ownerUid,
  }
}

/**
 * Verifies real ownership of a Lichess account by requiring the caller's unique
 * `RECHESS-XXXXXX` code in their Lichess profile bio/name/location.
 */
export async function verifyAndFetchLichessByBio(
  username: string,
  ownerUid: string
): Promise<LinkedChessAccount> {
  const clean = validateChessUsername(username, 'lichess')

  const expectedCode = generateOwnershipChallengeCode(ownerUid, 'lichess', clean)
  const res = await fetchWithTimeout(
    `https://lichess.org/api/user/${encodeURIComponent(clean)}`,
    { headers: { Accept: 'application/json' }, cache: 'no-store' },
    'Lichess'
  )
  if (res.status === 404) {
    throw new Error(`Lichess player "${clean}" was not found.`)
  }
  if (!res.ok) {
    throw new Error(`Lichess API returned HTTP ${res.status}.`)
  }

  const data = await parseJsonSafely<LichessUserResponse>(res, 'Lichess')
  const searchable = `${data?.profile?.bio ?? ''} ${data?.profile?.realName ?? ''} ${data?.profile?.location ?? ''}`.toUpperCase()
  if (!searchable.includes(expectedCode.toUpperCase())) {
    throw new Error(
      `Verification code "${expectedCode}" was not found in @${data?.username ?? clean}'s Lichess Profile Bio yet. Paste "${expectedCode}" into Lichess → Preferences → Profile → Bio and click Submit, or use Sign in with Lichess (OAuth 2.0).`
    )
  }

  const rating = extractLichessRating(data)
  if (!isValidRating(rating)) {
    throw new Error(`Found "${clean}" on Lichess, but no rated games exist yet.`)
  }

  return {
    platform: 'lichess',
    username: data?.username ?? clean,
    rating: Math.round(rating),
    syncedAt: new Date().toISOString(),
    verified: true,
    verificationMethod: 'lichess-profile-code',
    ownerUid,
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i])
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomUrlSafeString(length: number): string {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Secure random generator is unavailable in this browser context.')
  }
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return toBase64Url(bytes).slice(0, length)
}

async function computeS256Challenge(verifier: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof crypto.subtle.digest !== 'function') {
    throw new Error(
      'Lichess OAuth requires a secure HTTPS (or localhost) connection. Use Option 2 (Profile Bio verification code) instead.'
    )
  }
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier)
  )
  return toBase64Url(new Uint8Array(digest))
}

interface PendingLichessOAuth {
  codeVerifier: string
  state: string
  redirectUri: string
  ownerUid: string
  createdAt: number
}

export function hasPendingLichessOAuthCallback(): boolean {
  if (typeof window === 'undefined') return false
  const stored = readSessionStorageItem(LICHESS_OAUTH_SESSION_KEY)
  if (!stored) return false
  try {
    const params = new URLSearchParams(window.location.search)
    return params.has('code') || params.has('error')
  } catch {
    return false
  }
}

export async function startLichessOAuthFlow(ownerUid: string): Promise<void> {
  if (inFlightLichessOAuthClearTimer !== null) {
    clearTimeout(inFlightLichessOAuthClearTimer)
    inFlightLichessOAuthClearTimer = null
  }
  inFlightLichessOAuthPromise = null

  const redirectUri = getValidatedOAuthRedirectUri()
  const codeVerifier = randomUrlSafeString(64)
  const codeChallenge = await computeS256Challenge(codeVerifier)
  const state = randomUrlSafeString(24)

  const pending: PendingLichessOAuth = {
    codeVerifier,
    state,
    redirectUri,
    ownerUid,
    createdAt: Date.now(),
  }
  writeSessionStorageItem(LICHESS_OAUTH_SESSION_KEY, JSON.stringify(pending))

  const authUrl = new URL('https://lichess.org/oauth')
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('client_id', LICHESS_OAUTH_CLIENT_ID)
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('code_challenge', codeChallenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')
  authUrl.searchParams.set('state', state)

  window.location.assign(authUrl.toString())
}

async function runLichessOAuthCallbackExchange(
  currentUid: string,
  rawPending: string,
  params: URLSearchParams,
  expectedOwnerUid?: string
): Promise<LinkedChessAccount> {
  const errParam = sanitizeErrorSnippet(params.get('error'))
  if (errParam) {
    const errDesc = sanitizeErrorSnippet(params.get('error_description'))
    throw new Error(`Lichess authorization failed: ${errDesc || errParam}`)
  }

  let pending: Partial<PendingLichessOAuth>
  try {
    const parsed = JSON.parse(rawPending, (key, value) =>
      FORBIDDEN_KEYS.has(key) ? undefined : value
    ) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('invalid')
    }
    pending = parsed as Partial<PendingLichessOAuth>
  } catch {
    throw new Error('Lichess OAuth session expired or was corrupted. Please try again.')
  }

  if (
    typeof pending.createdAt !== 'number' ||
    !Number.isFinite(pending.createdAt) ||
    Date.now() - pending.createdAt > LICHESS_OAUTH_TTL_MS ||
    Date.now() - pending.createdAt < -60_000
  ) {
    throw new Error('Lichess OAuth session expired. Please start verification again.')
  }

  const currentRedirectUri = getValidatedOAuthRedirectUri()
  const requiredUid = expectedOwnerUid ?? currentUid
  if (pending.ownerUid && requiredUid && pending.ownerUid !== requiredUid) {
    throw new Error('Lichess OAuth session belongs to a different account. Please try again.')
  }

  const code = params.get('code')
  const state = params.get('state')
  if (
    !code ||
    !pending.state ||
    !pending.codeVerifier ||
    !pending.redirectUri ||
    pending.redirectUri !== currentRedirectUri ||
    state !== pending.state
  ) {
    throw new Error('Lichess OAuth state verification failed. Please try again.')
  }

  const tokenRes = await fetchWithTimeout(
    'https://lichess.org/api/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: LICHESS_OAUTH_CLIENT_ID,
        code,
        code_verifier: pending.codeVerifier,
        redirect_uri: pending.redirectUri,
      }),
    },
    'Lichess'
  )
  if (!tokenRes.ok) {
    throw new Error(`Lichess token exchange failed (HTTP ${tokenRes.status}).`)
  }
  const tokenData = await parseJsonSafely<{ access_token?: string }>(tokenRes, 'Lichess')
  if (!tokenData?.access_token) {
    throw new Error('Lichess did not return an access token.')
  }

  const accountRes = await fetchWithTimeout(
    'https://lichess.org/api/account',
    {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    },
    'Lichess'
  )
  if (!accountRes.ok) {
    throw new Error(`Could not fetch Lichess account (HTTP ${accountRes.status}).`)
  }
  const user = await parseJsonSafely<LichessUserResponse>(accountRes, 'Lichess')

  // Best-effort revoke since we only need one-time identity verification
  void fetch('https://lichess.org/api/token', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  }).catch(() => undefined)

  const rating = extractLichessRating(user) ?? 1200
  const username = user?.username || user?.id
  if (!username) {
    throw new Error('Lichess account response was missing username.')
  }

  return {
    platform: 'lichess',
    username,
    rating: Math.round(rating),
    syncedAt: new Date().toISOString(),
    verified: true,
    verificationMethod: 'lichess-oauth',
    ownerUid: requiredUid || pending.ownerUid || '',
  }
}

export async function completeLichessOAuthCallback(
  currentUid: string,
  expectedOwnerUid?: string
): Promise<LinkedChessAccount | null> {
  if (typeof window === 'undefined') return null
  if (inFlightLichessOAuthPromise) {
    return inFlightLichessOAuthPromise
  }

  const raw = readSessionStorageItem(LICHESS_OAUTH_SESSION_KEY)
  let params: URLSearchParams
  try {
    params = new URLSearchParams(window.location.search)
  } catch {
    return null
  }
  if (!raw || (!params.has('code') && !params.has('error'))) {
    return null
  }

  removeSessionStorageItem(LICHESS_OAUTH_SESSION_KEY)
  stripLichessOAuthParamsFromUrl()

  // Share the in-flight exchange across React <StrictMode> double-mounts
  const exchangePromise = runLichessOAuthCallbackExchange(
    currentUid,
    raw,
    params,
    expectedOwnerUid
  )
  inFlightLichessOAuthPromise = exchangePromise
  exchangePromise
    .catch(() => undefined)
    .finally(() => {
      if (inFlightLichessOAuthClearTimer !== null) {
        clearTimeout(inFlightLichessOAuthClearTimer)
      }
      inFlightLichessOAuthClearTimer = setTimeout(() => {
        if (inFlightLichessOAuthPromise === exchangePromise) {
          inFlightLichessOAuthPromise = null
        }
        inFlightLichessOAuthClearTimer = null
      }, 1500)
    })

  return exchangePromise
}

export async function refreshVerifiedChessRating(
  linked: LinkedChessAccount,
  requesterUid: string
): Promise<LinkedChessAccount> {
  if (!linked.verified || linked.ownerUid !== requesterUid) {
    throw new Error('Only a verified account owner can refresh this rating.')
  }
  const fresh =
    linked.platform === 'chess.com'
      ? await fetchChessDotComRating(linked.username)
      : await fetchLichessRating(
          linked.username,
          linked.verificationMethod === 'lichess-oauth'
            ? { fallbackRating: isValidRating(linked.rating) ? linked.rating : 1200 }
            : undefined
        )
  const fallbackMethod: VerificationMethod =
    linked.platform === 'chess.com' ? 'chesscom-profile-code' : 'lichess-profile-code'
  return {
    ...fresh,
    verified: true,
    verificationMethod: linked.verificationMethod ?? fallbackMethod,
    ownerUid: requesterUid,
  }
}

export interface CalibrationStageResult {
  moves: number
  parMoves: number
  elapsedMs: number
  rewinds: number
}

/**
 * Converts 3 placement test performances into a balanced starting Competitive Elo (550 - 2050).
 */
export function calculateCalibrationElo(stages: CalibrationStageResult[]): number {
  if (stages.length === 0) return 800
  let elo = 900

  for (const s of stages) {
    const extraMoves = Math.max(0, s.moves - s.parMoves)
    if (extraMoves === 0 && s.rewinds === 0) {
      elo += 280
      if (s.elapsedMs <= 20000) elo += 75
    } else if (extraMoves <= 2) {
      elo += 150
    } else {
      elo += Math.max(-100, 60 - extraMoves * 35)
    }
    elo -= s.rewinds * 60
  }

  return Math.max(550, Math.min(2050, Math.round(elo)))
}

export function getCoopRoleForElo(elo: number): {
  role: 'Learner' | 'Flex Architect' | 'High-Elo Mentor'
  badgeClass: string
  description: string
} {
  if (elo >= 1500) {
    return {
      role: 'High-Elo Mentor',
      badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
      description:
        'Paired with Beginners in Co-op Easy (Arrows/Mentor) & Hard (Silent Telepathy) to earn Mentor Karma!',
    }
  }
  if (elo >= 1000) {
    return {
      role: 'Flex Architect',
      badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
      description:
        'Balanced rating — can team up with either Beginners or Grand Mentors in Co-op.',
    }
  }
  return {
    role: 'Learner',
    badgeClass: 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/50',
    description:
      'Matched with High-Elo Mentors in Co-op so you learn real tactics while reconstructing boards together.',
  }
}

export function getMentorRankTitle(karma: number): string {
  if (karma >= 400) return 'Grand Mentor'
  if (karma >= 200) return 'Silent Sensei'
  if (karma >= 100) return 'Board Guide'
  return 'Initiate'
}
