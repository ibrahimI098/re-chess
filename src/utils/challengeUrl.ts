import { Chess } from 'chess.js'
import type {
  CustomBlueprintItem,
  DifficultyTier,
  GhostChallengePayload,
  TargetMode,
  TimedMove,
} from '../types/game'

const VALID_TARGET_MODES = new Set<TargetMode>(['lit-cells', 'spotlight', 'full-board'])
const VALID_DIFFICULTIES = new Set<DifficultyTier>([
  'starter',
  'casual',
  'tactical',
  'architect',
  'grandmaster',
])

const MAX_ENCODED_TOKEN_LENGTH = 16384
const MAX_SAN_LENGTH = 16
const MAX_ID_OR_SEED_LENGTH = 80
const MAX_NAME_LENGTH = 40
const MAX_TITLE_LENGTH = 80
const MAX_STRATEGY_NOTE_LENGTH = 240
const MAX_CREATED_AT_LENGTH = 40
const MAX_LIKES = 1_000_000
const MAX_MOVE_MS = 86_400_000

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
// Strips ASCII control chars and Unicode BiDi override/isolate controls
// eslint-disable-next-line no-control-regex
const UNSAFE_TEXT_CHARS_RE = /[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]/g

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false
  const proto = Object.getPrototypeOf(val)
  return proto === Object.prototype || proto === null
}

function safeJsonParse(rawJson: string): unknown {
  return JSON.parse(rawJson, (key, value) => {
    if (FORBIDDEN_KEYS.has(key)) return undefined
    return value
  })
}

function sanitizeText(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null
  const cleaned = val.replace(UNSAFE_TEXT_CHARS_RE, '')
  if (cleaned.length > maxLen) return null
  return cleaned
}

function sanitizeIdentifier(val: unknown, maxLen: number): string | null {
  const cleaned = sanitizeText(val, maxLen)
  if (!cleaned) return null
  const trimmed = cleaned.trim()
  if (!trimmed || FORBIDDEN_KEYS.has(trimmed)) return null
  return cleaned
}

function validateLegalMovesSan(moves: unknown): string[] | null {
  if (!Array.isArray(moves) || moves.length === 0 || moves.length > 200) {
    return null
  }
  const chess = new Chess()
  const verified: string[] = []
  for (const item of moves) {
    if (typeof item !== 'string') return null
    const san = item.replace(UNSAFE_TEXT_CHARS_RE, '').trim()
    if (!san || san.length > MAX_SAN_LENGTH) return null
    try {
      const moved = chess.move(san)
      if (!moved) return null
      verified.push(san)
    } catch {
      return null
    }
  }
  return verified.length > 0 ? verified : null
}

function toBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json)
  const chunks: string[] = []
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
  }
  return btoa(chunks.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(encoded: string): string {
  if (encoded.length === 0 || encoded.length > MAX_ENCODED_TOKEN_LENGTH) {
    throw new Error('Encoded payload exceeds size limit.')
  }
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) {
    throw new Error('Invalid base64url payload.')
  }
  const pad = encoded.length % 4 === 0 ? '' : '='.repeat(4 - (encoded.length % 4))
  const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/') + pad
  const binary = atob(b64)
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function extractSearchParams(searchOrUrl?: string): URLSearchParams {
  if (typeof searchOrUrl === 'string') {
    if (/^https?:\/\//i.test(searchOrUrl)) {
      return new URL(searchOrUrl).searchParams
    }
    const queryIdx = searchOrUrl.indexOf('?')
    const queryPart = queryIdx >= 0 ? searchOrUrl.slice(queryIdx + 1) : searchOrUrl
    const hashIdx = queryPart.indexOf('#')
    return new URLSearchParams(hashIdx >= 0 ? queryPart.slice(0, hashIdx) : queryPart)
  }
  if (typeof window !== 'undefined' && window.location) {
    return new URLSearchParams(window.location.search)
  }
  return new URLSearchParams()
}

/**
 * Returns a clean base URL composed strictly of `origin + pathname`, stripping
 * any existing query parameters or hash fragments so shared links work
 * identically on localhost and subpath deployments such as GitHub Pages (`/re-chess/`).
 */
export function getCleanBaseUrl(overrideUrl?: string): string {
  if (overrideUrl) {
    const parsed = new URL(overrideUrl)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return `${parsed.origin}${parsed.pathname}`
    }
    return 'https://re-chess.app/'
  }
  if (typeof window !== 'undefined' && window.location) {
    const { origin, pathname, href } = window.location
    if (origin && origin !== 'null' && /^https?:\/\//i.test(origin)) {
      return `${origin}${pathname || '/'}`
    }
    try {
      const parsed = new URL(href)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return `${parsed.origin}${parsed.pathname}`
      }
    } catch {
      // Fallback below
    }
  }
  return 'https://re-chess.app/'
}

export function encodeChallengeUrl(payload: GhostChallengePayload, baseUrl?: string): string {
  const token = toBase64Url(JSON.stringify(payload))
  const url = new URL(getCleanBaseUrl(baseUrl))
  url.search = ''
  url.hash = ''
  url.searchParams.set('challenge', token)
  return url.toString()
}

export function decodeChallengeFromUrl(searchOrUrl?: string): GhostChallengePayload | null {
  try {
    const params = extractSearchParams(searchOrUrl)
    const token = params.get('challenge')
    if (!token || token.length > MAX_ENCODED_TOKEN_LENGTH) return null
    const raw = safeJsonParse(fromBase64Url(token))
    if (!isPlainObject(raw)) return null

    const seed = sanitizeIdentifier(raw.seed, MAX_ID_OR_SEED_LENGTH)
    if (!seed) return null
    if (typeof raw.targetMode !== 'string' || !VALID_TARGET_MODES.has(raw.targetMode as TargetMode)) {
      return null
    }
    if (
      typeof raw.plyCount !== 'number' ||
      !Number.isFinite(raw.plyCount) ||
      raw.plyCount < 1 ||
      raw.plyCount > 200
    ) {
      return null
    }
    if (
      typeof raw.parMoves !== 'number' ||
      !Number.isFinite(raw.parMoves) ||
      raw.parMoves < 1 ||
      raw.parMoves > 200
    ) {
      return null
    }
    const creatorName = sanitizeText(raw.creatorName, MAX_NAME_LENGTH)
    if (!creatorName || !creatorName.trim()) return null
    if (!Array.isArray(raw.ghostMoves) || raw.ghostMoves.length > 400) return null

    const ghostMoves: TimedMove[] = []
    for (const entry of raw.ghostMoves) {
      if (!isPlainObject(entry)) return null
      const san = sanitizeText(entry.san, MAX_SAN_LENGTH)
      if (!san || !san.trim()) return null
      if (
        typeof entry.ms !== 'number' ||
        !Number.isFinite(entry.ms) ||
        entry.ms < 0 ||
        entry.ms > MAX_MOVE_MS
      ) {
        return null
      }
      ghostMoves.push({ san: san.trim(), ms: entry.ms })
    }

    const payload: GhostChallengePayload = {
      seed,
      plyCount: Math.floor(raw.plyCount),
      targetMode: raw.targetMode as TargetMode,
      creatorName,
      ghostMoves,
      parMoves: Math.floor(raw.parMoves),
    }

    if (raw.title !== undefined) {
      const title = sanitizeText(raw.title, MAX_TITLE_LENGTH)
      if (title === null) return null
      payload.title = title
    }
    if (raw.difficulty !== undefined) {
      if (
        typeof raw.difficulty !== 'string' ||
        !VALID_DIFFICULTIES.has(raw.difficulty as DifficultyTier)
      ) {
        return null
      }
      payload.difficulty = raw.difficulty as DifficultyTier
    }
    if (raw.forgiving !== undefined) {
      if (typeof raw.forgiving !== 'boolean') return null
      payload.forgiving = raw.forgiving
    }
    if (raw.solutionSan !== undefined) {
      const verifiedSolution = validateLegalMovesSan(raw.solutionSan)
      if (!verifiedSolution) return null
      payload.solutionSan = verifiedSolution
    }

    return payload
  } catch {
    return null
  }
}

export function encodeCustomBlueprintUrl(item: CustomBlueprintItem, baseUrl?: string): string {
  const token = toBase64Url(JSON.stringify(item))
  const url = new URL(getCleanBaseUrl(baseUrl))
  url.search = ''
  url.hash = ''
  url.searchParams.set('blueprint', token)
  return url.toString()
}

export function decodeCustomBlueprintFromUrl(searchOrUrl?: string): CustomBlueprintItem | null {
  try {
    const params = extractSearchParams(searchOrUrl)
    const token = params.get('blueprint')
    if (!token || token.length > MAX_ENCODED_TOKEN_LENGTH) return null
    const raw = safeJsonParse(fromBase64Url(token))
    if (!isPlainObject(raw)) return null

    const id = sanitizeIdentifier(raw.id, MAX_ID_OR_SEED_LENGTH)
    if (!id) return null
    const title = sanitizeText(raw.title, MAX_TITLE_LENGTH)
    if (!title || !title.trim()) return null
    const creator = sanitizeText(raw.creator, MAX_NAME_LENGTH)
    if (creator === null) return null
    const strategyNote = sanitizeText(raw.strategyNote, MAX_STRATEGY_NOTE_LENGTH)
    if (strategyNote === null) return null
    if (typeof raw.targetMode !== 'string' || !VALID_TARGET_MODES.has(raw.targetMode as TargetMode)) {
      return null
    }
    if (
      typeof raw.likes !== 'number' ||
      !Number.isFinite(raw.likes) ||
      raw.likes < 0 ||
      raw.likes > MAX_LIKES
    ) {
      return null
    }
    const createdAt = sanitizeText(raw.createdAt, MAX_CREATED_AT_LENGTH)
    if (createdAt === null) return null

    const verifiedMoves = validateLegalMovesSan(raw.movesSan)
    if (!verifiedMoves) return null

    return {
      id,
      title,
      creator,
      strategyNote,
      targetMode: raw.targetMode as TargetMode,
      movesSan: verifiedMoves,
      likes: Math.floor(raw.likes),
      createdAt,
    }
  } catch {
    return null
  }
}

export function clearChallengeFromUrl() {
  if (typeof window === 'undefined' || !window.location || !window.history) return
  try {
    const url = new URL(window.location.href)
    let changed = false
    if (url.searchParams.has('challenge')) {
      url.searchParams.delete('challenge')
      changed = true
    }
    if (url.searchParams.has('blueprint')) {
      url.searchParams.delete('blueprint')
      changed = true
    }
    if (changed) {
      window.history.replaceState({}, '', url.toString())
    }
  } catch {
    // Ignore history restrictions
  }
}
