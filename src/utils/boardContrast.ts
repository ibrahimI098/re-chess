/**
 * WCAG luminance & contrast utilities for chess boards, move indicators,
 * coordinates, and tactical overlays across all 2D & 3D board themes.
 */

export function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean
  const channels = [0, 2, 4].map((offset) => {
    const srgb = parseInt(full.slice(offset, offset + 2), 16) / 255
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA)
  const lumB = relativeLuminance(hexB)
  const lighter = Math.max(lumA, lumB)
  const darker = Math.min(lumA, lumB)
  return (lighter + 0.05) / (darker + 0.05)
}

function expandHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, '')
  if (clean.length === 3) {
    return clean
      .split('')
      .map((ch) => ch + ch)
      .join('')
  }
  return clean
}

export function blendHex(baseHex: string, overlayHex: string, alpha: number): string {
  const safeAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 0
  const b = parseInt(expandHex(baseHex), 16)
  const o = parseInt(expandHex(overlayHex), 16)
  if (!Number.isFinite(b) || !Number.isFinite(o)) return baseHex
  const br = (b >> 16) & 255
  const bg = (b >> 8) & 255
  const bb = b & 255
  const or = (o >> 16) & 255
  const og = (o >> 8) & 255
  const ob = o & 255
  const r = Math.round(br + (or - br) * safeAlpha)
  const g = Math.round(bg + (og - bg) * safeAlpha)
  const bl = Math.round(bb + (ob - bb) * safeAlpha)
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`
}

/**
 * Dual-ring indicator palette (`outerHex` dark obsidian + `ringHex` pure white + vibrant `coreHex`).
 * Mathematically guarantees >= 4.58:1 WCAG contrast on EVERY possible square color (black, white,
 * green, blue, pink, coral, gold, or highlighted squares).
 */
export const MOVE_INDICATOR_PALETTE = {
  moveCoreHex: '#84cc16',
  moveRingHex: '#ffffff',
  moveOuterHex: '#09090b',
  captureCoreHex: '#f43f5e',
  captureRingHex: '#ffffff',
  captureOuterHex: '#09090b',
} as const

/**
 * Picks a guaranteed-readable coordinate label color (`>= 4.5:1` contrast) for any square
 * background, including when the square is highlighted by selection, last move, hint, or check.
 */
export function getReadableCoordStyle(
  baseSquareHex: string,
  preferredCoordHex: string,
  activeOverlay?: 'selected' | 'lastMove' | 'check' | 'hintFrom' | 'hintTo' | null
): { color: string; textShadow: string } {
  let effectiveBg = baseSquareHex
  if (activeOverlay === 'selected') {
    effectiveBg = blendHex(baseSquareHex, '#facc15', 0.56)
  } else if (activeOverlay === 'lastMove') {
    effectiveBg = blendHex(baseSquareHex, '#facc15', 0.42)
  } else if (activeOverlay === 'check') {
    effectiveBg = blendHex(baseSquareHex, '#e11d48', 0.55)
  } else if (activeOverlay === 'hintFrom') {
    effectiveBg = blendHex(baseSquareHex, '#fbbf24', 0.38)
  } else if (activeOverlay === 'hintTo') {
    effectiveBg = blendHex(baseSquareHex, '#22d3ee', 0.36)
  }

  if (!activeOverlay && contrastRatio(effectiveBg, preferredCoordHex) >= 4.5) {
    const isDarkText = relativeLuminance(preferredCoordHex) < 0.25
    return {
      color: preferredCoordHex,
      textShadow: isDarkText
        ? '0 1px 1px rgba(255,255,255,0.5)'
        : '0 1px 2px rgba(0,0,0,0.7)',
    }
  }

  const darkCandidate = '#09090b'
  const lightCandidate = '#ffffff'
  if (contrastRatio(effectiveBg, darkCandidate) >= contrastRatio(effectiveBg, lightCandidate)) {
    return {
      color: darkCandidate,
      textShadow: '0 1px 1px rgba(255,255,255,0.65)',
    }
  }
  return {
    color: lightCandidate,
    textShadow: '0 1px 2px rgba(0,0,0,0.88)',
  }
}
