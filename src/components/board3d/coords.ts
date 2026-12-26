import type { Square } from 'chess.js'

export const BOARD_FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
export const BOARD_RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const

/**
 * Converts an algebraic square (e.g. 'e4') to world X/Z coordinates on a unit-tile board
 * centered at the origin, with rank 8 at negative Z and file 'a' at negative X.
 */
export function squareToWorld(sq: Square): { x: number; z: number } {
  const fileIdx = sq.charCodeAt(0) - 97
  const rankNum = Number(sq[1])
  return {
    x: fileIdx - 3.5,
    z: 3.5 - (rankNum - 1),
  }
}

/**
 * Converts world X/Z coordinates back into an algebraic square, or null if outside the 8×8 grid.
 */
export function worldToSquare(x: number, z: number): Square | null {
  if (x < -4 || x > 4 || z < -4 || z > 4) return null
  const fileIdx = Math.round(x + 3.5)
  const rankNum = Math.round(3.5 - z + 1)
  if (fileIdx < 0 || fileIdx > 7 || rankNum < 1 || rankNum > 8) return null
  return `${BOARD_FILES[fileIdx]}${rankNum}` as Square
}

/**
 * Matches 2D square polarity so light/dark squares stay consistent across views.
 */
export function isLightSquare(sq: Square): boolean {
  const fileIdx = sq.charCodeAt(0) - 97
  const rankNum = Number(sq[1])
  return (fileIdx + rankNum) % 2 === 0
}
