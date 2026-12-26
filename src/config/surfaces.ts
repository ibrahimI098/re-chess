import type { CSSProperties } from 'react'
import type { BoardSurface } from '../types/game'

const STONE_NOISE_SVG = encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='64' height='64' filter='url(#n)' opacity='0.10'/></svg>"
)

/**
 * Returns subtle CSS texture/sheen overlays applied per square in 2D mode
 * to match wood, marble, stone, brushed metal, or glass board themes.
 */
export function getSurfaceOverlayStyle(surface: BoardSurface): CSSProperties | null {
  switch (surface) {
    case 'wood':
      return {
        backgroundImage:
          'repeating-linear-gradient(12deg, rgba(0,0,0,0.065) 0px, rgba(0,0,0,0.065) 2px, transparent 2px, transparent 8px, rgba(255,255,255,0.04) 8px, rgba(255,255,255,0.04) 10px), repeating-linear-gradient(8deg, transparent 0px, transparent 14px, rgba(35,18,6,0.045) 14px, rgba(35,18,6,0.045) 16px)',
      }
    case 'marble':
      return {
        backgroundImage:
          'linear-gradient(128deg, transparent 0%, transparent 43%, rgba(255,255,255,0.13) 45%, rgba(255,255,255,0.03) 48%, transparent 51%), radial-gradient(ellipse at 20% 25%, rgba(255,255,255,0.09) 0%, transparent 55%), radial-gradient(ellipse at 80% 75%, rgba(15,23,42,0.08) 0%, transparent 60%)',
      }
    case 'stone':
      return {
        backgroundImage: `url("data:image/svg+xml,${STONE_NOISE_SVG}")`,
        backgroundSize: '64px 64px',
      }
    case 'metal':
      return {
        backgroundImage:
          'repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 4px)',
      }
    case 'glass':
      return {
        backgroundImage:
          'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.03) 45%, rgba(255,255,255,0) 60%)',
      }
    case 'solid':
    default:
      return null
  }
}
