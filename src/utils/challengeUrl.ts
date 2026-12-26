import type { CustomBlueprintItem, GhostChallengePayload } from '../types/game'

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
    const parsed = JSON.parse(fromBase64Url(token)) as GhostChallengePayload
    if (!parsed.seed || !parsed.targetMode || !Array.isArray(parsed.ghostMoves)) {
      return null
    }
    return parsed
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
    const parsed = JSON.parse(fromBase64Url(token)) as CustomBlueprintItem
    if (!parsed.title || !Array.isArray(parsed.movesSan) || parsed.movesSan.length === 0) {
      return null
    }
    return parsed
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
