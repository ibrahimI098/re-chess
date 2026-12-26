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

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

function validateLegalMovesSan(moves: unknown): string[] | null {
  if (!Array.isArray(moves) || moves.length === 0 || moves.length > 200) {
    return null
  }
  const chess = new Chess()
  const verified: string[] = []
  for (const item of moves) {
    if (typeof item !== 'string') return null
    const san = item.trim()
    if (!san) return null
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
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(encoded: string): string {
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
    return `${parsed.origin}${parsed.pathname}`
  }
  if (typeof window !== 'undefined' && window.location) {
    const { origin, pathname, href } = window.location
    if (origin && origin !== 'null') {
      return `${origin}${pathname || '/'}`
    }
    try {
      const parsed = new URL(href)
      return `${parsed.origin}${parsed.pathname}`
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
    if (!token) return null
    const raw = JSON.parse(fromBase64Url(token)) as unknown
    if (!isPlainObject(raw)) return null

    if (typeof raw.seed !== 'string' || !raw.seed.trim()) return null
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
    if (typeof raw.creatorName !== 'string' || !raw.creatorName.trim()) return null
    if (!Array.isArray(raw.ghostMoves) || raw.ghostMoves.length > 400) return null

    const ghostMoves: TimedMove[] = []
    for (const entry of raw.ghostMoves) {
      if (!isPlainObject(entry)) return null
      if (typeof entry.san !== 'string' || !entry.san.trim()) return null
      if (typeof entry.ms !== 'number' || !Number.isFinite(entry.ms) || entry.ms < 0) return null
      ghostMoves.push({ san: entry.san, ms: entry.ms })
    }

    const payload: GhostChallengePayload = {
      seed: raw.seed,
      plyCount: Math.floor(raw.plyCount),
      targetMode: raw.targetMode as TargetMode,
      creatorName: raw.creatorName,
      ghostMoves,
      parMoves: Math.floor(raw.parMoves),
    }

    if (raw.title !== undefined) {
      if (typeof raw.title !== 'string') return null
      payload.title = raw.title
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
    if (!token) return null
    const raw = JSON.parse(fromBase64Url(token)) as unknown
    if (!isPlainObject(raw)) return null

    if (typeof raw.id !== 'string' || !raw.id.trim()) return null
    if (typeof raw.title !== 'string' || !raw.title.trim()) return null
    if (typeof raw.creator !== 'string') return null
    if (typeof raw.strategyNote !== 'string') return null
    if (typeof raw.targetMode !== 'string' || !VALID_TARGET_MODES.has(raw.targetMode as TargetMode)) {
      return null
    }
    if (typeof raw.likes !== 'number' || !Number.isFinite(raw.likes) || raw.likes < 0) {
      return null
    }
    if (typeof raw.createdAt !== 'string') return null

    const verifiedMoves = validateLegalMovesSan(raw.movesSan)
    if (!verifiedMoves) return null

    return {
      id: raw.id,
      title: raw.title,
      creator: raw.creator,
      strategyNote: raw.strategyNote,
      targetMode: raw.targetMode as TargetMode,
      movesSan: verifiedMoves,
      likes: Math.floor(raw.likes),
      createdAt: raw.createdAt,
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
