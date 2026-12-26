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
  const input = `rechess-verify-v1|${uid}|${platform}|${username.trim().toLowerCase()}`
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
    cur = (cur / BigInt(CODE_ALPHABET.length)) + 7n
  }
  return `RECHESS-${code}`
}

export async function fetchChessDotComRating(
  username: string
): Promise<LinkedChessAccount> {
  const clean = username.trim().toLowerCase()
  if (!clean) throw new Error('Enter a Chess.com username first.')

  const res = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(clean)}/stats`,
    { cache: 'no-store' }
  )
  if (res.status === 404) {
    throw new Error(`Chess.com player "${clean}" was not found.`)
  }
  if (!res.ok) {
    throw new Error(`Chess.com API returned HTTP ${res.status}.`)
  }

  const data = (await res.json()) as ChessComStatsResponse
  const rating =
    data.chess_rapid?.last?.rating ??
    data.chess_blitz?.last?.rating ??
    data.chess_bullet?.last?.rating ??
    data.tactics?.highest?.rating

  if (!rating || typeof rating !== 'number') {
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
  username: string
): Promise<LinkedChessAccount> {
  const clean = username.trim()
  if (!clean) throw new Error('Enter a Lichess username first.')

  const res = await fetch(
    `https://lichess.org/api/user/${encodeURIComponent(clean)}`,
    { headers: { Accept: 'application/json' }, cache: 'no-store' }
  )
  if (res.status === 404) {
    throw new Error(`Lichess player "${clean}" was not found.`)
  }
  if (!res.ok) {
    throw new Error(`Lichess API returned HTTP ${res.status}.`)
  }

  const data = (await res.json()) as LichessUserResponse
  const rating = extractLichessRating(data)

  if (!rating || typeof rating !== 'number') {
    throw new Error(`Found "${clean}" on Lichess, but no rated games exist yet.`)
  }

  return {
    platform: 'lichess',
    username: data.username ?? clean,
    rating: Math.round(rating),
    syncedAt: new Date().toISOString(),
  }
}

function extractLichessRating(data: LichessUserResponse): number | undefined {
  return (
    data.perfs?.rapid?.rating ??
    data.perfs?.blitz?.rating ??
    data.perfs?.classical?.rating ??
    data.perfs?.bullet?.rating ??
    data.perfs?.puzzle?.rating
  )
}

/**
 * Verifies real ownership of a Chess.com account by requiring the caller's unique
 * `RECHESS-XXXXXX` code in the public Chess.com `location` or `name` profile field.
 */
export async function verifyAndFetchChessDotComAccount(
  username: string,
  ownerUid: string
): Promise<LinkedChessAccount> {
  const clean = username.trim().toLowerCase()
  if (!clean) throw new Error('Enter your Chess.com username first.')

  const expectedCode = generateOwnershipChallengeCode(ownerUid, 'chess.com', clean)
  const profileRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(clean)}`,
    { cache: 'no-store' }
  )
  if (profileRes.status === 404) {
    throw new Error(`Chess.com player "${clean}" was not found.`)
  }
  if (!profileRes.ok) {
    throw new Error(`Chess.com Profile API returned HTTP ${profileRes.status}.`)
  }

  const profileData = (await profileRes.json()) as ChessComProfileResponse
  const searchableText = `${profileData.location ?? ''} ${profileData.name ?? ''}`.toUpperCase()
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
  const clean = username.trim()
  if (!clean) throw new Error('Enter your Lichess username first.')

  const expectedCode = generateOwnershipChallengeCode(ownerUid, 'lichess', clean)
  const res = await fetch(
    `https://lichess.org/api/user/${encodeURIComponent(clean)}`,
    { headers: { Accept: 'application/json' }, cache: 'no-store' }
  )
  if (res.status === 404) {
    throw new Error(`Lichess player "${clean}" was not found.`)
  }
  if (!res.ok) {
    throw new Error(`Lichess API returned HTTP ${res.status}.`)
  }

  const data = (await res.json()) as LichessUserResponse
  const searchable = `${data.profile?.bio ?? ''} ${data.profile?.realName ?? ''} ${data.profile?.location ?? ''}`.toUpperCase()
  if (!searchable.includes(expectedCode.toUpperCase())) {
    throw new Error(
      `Verification code "${expectedCode}" was not found in @${data.username ?? clean}'s Lichess Profile Bio yet. Paste "${expectedCode}" into Lichess → Preferences → Profile → Bio and click Submit, or use Sign in with Lichess (OAuth 2.0).`
    )
  }

  const rating = extractLichessRating(data)
  if (!rating || typeof rating !== 'number') {
    throw new Error(`Found "${clean}" on Lichess, but no rated games exist yet.`)
  }

  return {
    platform: 'lichess',
    username: data.username ?? clean,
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
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return toBase64Url(bytes).slice(0, length)
}

async function computeS256Challenge(verifier: string): Promise<string> {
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
}

export function hasPendingLichessOAuthCallback(): boolean {
  if (typeof window === 'undefined') return false
  const stored = sessionStorage.getItem(LICHESS_OAUTH_SESSION_KEY)
  if (!stored) return false
  const params = new URLSearchParams(window.location.search)
  return params.has('code') || params.has('error')
}

export async function startLichessOAuthFlow(ownerUid: string): Promise<void> {
  const codeVerifier = randomUrlSafeString(64)
  const codeChallenge = await computeS256Challenge(codeVerifier)
  const state = randomUrlSafeString(24)
  const redirectUri = `${window.location.origin}${window.location.pathname}`

  const pending: PendingLichessOAuth = {
    codeVerifier,
    state,
    redirectUri,
    ownerUid,
  }
  sessionStorage.setItem(LICHESS_OAUTH_SESSION_KEY, JSON.stringify(pending))

  const authUrl = new URL('https://lichess.org/oauth')
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('client_id', LICHESS_OAUTH_CLIENT_ID)
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('code_challenge', codeChallenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')
  authUrl.searchParams.set('state', state)

  window.location.assign(authUrl.toString())
}

export async function completeLichessOAuthCallback(
  currentUid: string
): Promise<LinkedChessAccount | null> {
  if (typeof window === 'undefined') return null
  const raw = sessionStorage.getItem(LICHESS_OAUTH_SESSION_KEY)
  const params = new URLSearchParams(window.location.search)
  if (!raw || (!params.has('code') && !params.has('error'))) {
    return null
  }

  sessionStorage.removeItem(LICHESS_OAUTH_SESSION_KEY)
  window.history.replaceState({}, '', window.location.pathname)

  const errParam = params.get('error')
  if (errParam) {
    throw new Error(
      `Lichess authorization failed: ${params.get('error_description') || errParam}`
    )
  }

  const pending = JSON.parse(raw) as PendingLichessOAuth
  const code = params.get('code')
  const state = params.get('state')
  if (!code || state !== pending.state) {
    throw new Error('Lichess OAuth state verification failed. Please try again.')
  }

  const tokenRes = await fetch('https://lichess.org/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: LICHESS_OAUTH_CLIENT_ID,
      code,
      code_verifier: pending.codeVerifier,
      redirect_uri: pending.redirectUri,
    }),
  })
  if (!tokenRes.ok) {
    throw new Error(`Lichess token exchange failed (HTTP ${tokenRes.status}).`)
  }
  const tokenData = (await tokenRes.json()) as { access_token?: string }
  if (!tokenData.access_token) {
    throw new Error('Lichess did not return an access token.')
  }

  const accountRes = await fetch('https://lichess.org/api/account', {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${tokenData.access_token}`,
    },
  })
  if (!accountRes.ok) {
    throw new Error(`Could not fetch Lichess account (HTTP ${accountRes.status}).`)
  }
  const user = (await accountRes.json()) as LichessUserResponse

  // Best-effort revoke since we only need one-time identity verification
  void fetch('https://lichess.org/api/token', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  }).catch(() => undefined)

  const rating = extractLichessRating(user) ?? 1200
  const username = user.username || user.id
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
    ownerUid: currentUid || pending.ownerUid,
  }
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
      : await fetchLichessRating(linked.username)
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
