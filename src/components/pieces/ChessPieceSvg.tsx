import type { Color, PieceSymbol } from 'chess.js'
import { memo, useId } from 'react'
import { getPieceSkin } from '../../config/cosmetics'
import type { PieceSkinId } from '../../types/game'

interface ChessPieceSvgProps {
  piece: PieceSymbol
  color: Color
  skinId?: PieceSkinId
  ghost?: boolean
  className?: string
}

const WARM_ORGANIC_SKINS = new Set<PieceSkinId>([
  'dubrovnik',
  'ebony-boxwood',
  'carved-ivory',
  'rosewood',
  'obsidian-gold',
  'copper-patina',
])

const ORNATE_COLLAR_SKINS = new Set<PieceSkinId>([
  'dubrovnik',
  'ebony-boxwood',
  'carved-ivory',
])

/**
 * Mixes two #rrggbb hex colors so 2D shading stays strictly faithful to the piece's
 * light (White) or dark (Black) side without ever bleeding bright accent strokes into Black bodies.
 */
function mixHex(hexA: string, hexB: string, t: number): string {
  const a = parseInt(hexA.slice(1), 16)
  const b = parseInt(hexB.slice(1), 16)
  const r1 = (a >> 16) & 255
  const g1 = (a >> 8) & 255
  const b1 = a & 255
  const r2 = (b >> 16) & 255
  const g2 = (b >> 8) & 255
  const b2 = b & 255
  const r = Math.round(r1 + (r2 - r1) * t)
  const g = Math.round(g1 + (g2 - g1) * t)
  const bl = Math.round(b1 + (b2 - b1) * t)
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`
}

/**
 * Geometric 1923 Bauhaus modernist silhouettes — crisp architectural planes
 * with unmistakable piece recognition and subtle primary-color accents.
 */
function renderBauhausGeometry(
  piece: PieceSymbol,
  fill: string,
  stroke: string,
  strokeWidth: number,
  dash: string | undefined,
  detail: string | undefined
) {
  const common = {
    fill,
    stroke,
    strokeWidth,
    strokeDasharray: dash,
    strokeLinecap: 'square' as const,
    strokeLinejoin: 'miter' as const,
  }

  if (piece === 'p') {
    return (
      <g {...common}>
        <rect x="13" y="32" width="19" height="5.5" />
        <polygon points="16,32 18.5,21 26.5,21 29,32" />
        <circle cx="22.5" cy="14.5" r="5" />
        {detail && <line x1="16.5" y1="34.7" x2="28.5" y2="34.7" stroke={detail} strokeWidth={1.7} />}
      </g>
    )
  }

  if (piece === 'r') {
    return (
      <g {...common}>
        <rect x="10" y="34" width="25" height="5" />
        <rect x="13.5" y="16" width="18" height="18" />
        <polygon points="10.5,16 10.5,9.5 16,9.5 16,12.5 20,12.5 20,9.5 25,9.5 25,12.5 29,12.5 29,9.5 34.5,9.5 34.5,16" />
        {detail && <line x1="16" y1="21.5" x2="29" y2="21.5" stroke={detail} strokeWidth={1.8} />}
      </g>
    )
  }

  if (piece === 'n') {
    return (
      <g {...common}>
        <rect x="11" y="34" width="24" height="5" />
        <polygon points="15,34 15,24 19,21 9,23 7.5,17 15,10 17,7.5 21,10 31,13 35,23 33,34" />
        {detail && <rect x="14.2" y="14.2" width="2.8" height="2.8" fill={detail} stroke="none" />}
      </g>
    )
  }

  if (piece === 'b') {
    return (
      <g {...common}>
        <rect x="11" y="34" width="23" height="5" />
        <polygon points="15,34 17,24 28,24 30,34" />
        <polygon points="14,24 22.5,10.5 31,24" />
        <circle cx="22.5" cy="8.2" r="2.4" />
        {detail && (
          <>
            <line x1="20" y1="17.5" x2="25" y2="22.5" stroke={detail} strokeWidth={1.7} />
            <line x1="25" y1="17.5" x2="20" y2="22.5" stroke={detail} strokeWidth={1.7} />
          </>
        )}
      </g>
    )
  }

  if (piece === 'q') {
    return (
      <g {...common}>
        <rect x="10.5" y="34" width="24" height="5" />
        <polygon points="12.5,34 14,25 31,25 32.5,34" />
        <polygon points="12,25 8,12 16.5,20 22.5,10 28.5,20 37,12 33,25" />
        <circle cx="8" cy="10.5" r="2.1" />
        <circle cx="22.5" cy="8.2" r="2.3" />
        <circle cx="37" cy="10.5" r="2.1" />
        {detail && <line x1="15.5" y1="29.5" x2="29.5" y2="29.5" stroke={detail} strokeWidth={1.8} />}
      </g>
    )
  }

  return (
    <g {...common}>
      <rect x="10.5" y="34" width="24" height="5" />
      <rect x="13" y="27" width="19" height="7" />
      <polygon points="11,27 7.5,17 16,15 22.5,20 29,15 37.5,17 34,27" />
      <rect x="20.7" y="6.5" width="3.6" height="9" />
      <rect x="17.5" y="9" width="10" height="3.2" />
      {detail && <line x1="15.5" y1="30.5" x2="29.5" y2="30.5" stroke={detail} strokeWidth={1.8} />}
    </g>
  )
}

function renderPieceGeometry(
  piece: PieceSymbol,
  fill: string,
  stroke: string,
  strokeWidth: number,
  dash: string | undefined,
  detail: string | undefined,
  skinId: PieceSkinId
) {
  if (skinId === 'bauhaus') {
    return renderBauhausGeometry(piece, fill, stroke, strokeWidth, dash, detail)
  }

  const ornateCollar = ORNATE_COLLAR_SKINS.has(skinId)
  const isDubrovnik = skinId === 'dubrovnik'

  if (piece === 'p') {
    return (
      <g
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M 22.5,9 C 19.5,9 17,11.5 17,14.5 C 17,16.5 18,18.2 19.5,19.2 C 16.5,20.8 14.5,24 14.5,28 C 14.5,30 15.2,31.5 16.5,32.5 L 12,37 L 33,37 L 28.5,32.5 C 29.8,31.5 30.5,30 30.5,28 C 30.5,24 28.5,20.8 25.5,19.2 C 27,18.2 28,16.5 28,14.5 C 28,11.5 25.5,9 22.5,9 z" />
        {detail && ornateCollar && (
          <path d="M 16.5,32.5 L 28.5,32.5" stroke={detail} strokeWidth={1.35} />
        )}
      </g>
    )
  }

  if (piece === 'r') {
    return (
      <g
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z" />
        <path d="M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z" />
        <path d="M 14,29.5 L 14,16.5 L 31,16.5 L 31,29.5 L 14,29.5 z" />
        <path d="M 14,16.5 L 11,14 L 34,14 L 31,16.5 L 14,16.5 z" />
        <path d="M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14" />
        {detail && <path d="M 15,20 L 30,20" stroke={detail} strokeWidth={1.4} />}
        {detail && ornateCollar && (
          <path d="M 14,29.5 L 31,29.5" stroke={detail} strokeWidth={1.35} />
        )}
      </g>
    )
  }

  if (piece === 'n') {
    return (
      <g
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18" />
        <path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10" />
        {detail && <circle cx="15.5" cy="15.5" r="1.35" fill={detail} stroke="none" />}
        {detail && ornateCollar && (
          <path d="M 16.5,35.5 L 36,35.5" stroke={detail} strokeWidth={1.35} />
        )}
      </g>
    )
  }

  if (piece === 'b') {
    return (
      <g
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.646,38.99 6.677,38.97 6,38 C 7.354,36.06 9,36 9,36 z" />
        <path d="M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z" />
        <circle cx="22.5" cy="8" r={isDubrovnik ? 3 : 2.5} />
        {detail && (
          <>
            <path d="M 17.5,26 L 27.5,26" stroke={detail} strokeWidth={1.45} />
            <path d="M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18" stroke={detail} strokeWidth={1.45} />
          </>
        )}
      </g>
    )
  }

  if (piece === 'q') {
    return (
      <g
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="6" cy="12" r="2.3" />
        <circle cx="14" cy="9" r="2.3" />
        <circle cx="22.5" cy="8" r="2.3" />
        <circle cx="31" cy="9" r="2.3" />
        <circle cx="39" cy="12" r="2.3" />
        <path d="M 9,26 C 17.5,24.5 30,24.5 36,26 L 38.5,13.5 L 31,25 L 30.7,10.9 L 25.5,24.5 L 22.5,10 L 19.5,24.5 L 14.3,10.9 L 14,25 L 6.5,13.5 L 9,26 z" />
        <path d="M 9,26 C 9,28 10.5,28 11.5,30 C 12.5,31.5 12.5,31 12,33.5 C 10.5,34.5 10.5,36 10.5,36 C 9,37.5 11,38.5 11,38.5 C 17.5,39.5 27.5,39.5 34,38.5 C 34,38.5 35.5,37.5 34,36 C 34,36 34.5,34.5 33,33.5 C 32.5,31 32.5,31.5 33.5,30 C 34.5,28 36,28 36,26 C 27.5,24.5 17.5,24.5 9,26 z" />
        {detail && <path d="M 11.5,30 C 15,29 30,29 33.5,30" stroke={detail} strokeWidth={1.4} />}
        {detail && ornateCollar && (
          <path d="M 12,34.2 C 16,33.4 29,33.4 33,34.2" stroke={detail} strokeWidth={1.3} />
        )}
      </g>
    )
  }

  return (
    <g
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeDasharray={dash}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {isDubrovnik ? (
        <circle cx="22.5" cy="8.8" r="2.9" />
      ) : (
        <>
          <path d="M 22.5,11.63 L 22.5,6" />
          <path d="M 20,8 L 25,8" />
        </>
      )}
      <path d="M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25" />
      <path d="M 11.5,37 C 17,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 19,16 9.5,13 6.5,19.5 C 3.5,25.5 11.5,29.5 11.5,29.5 L 11.5,37 z" />
      {detail && <path d="M 11.5,30 C 17,27 27,27 32.5,30" stroke={detail} strokeWidth={1.4} />}
      {detail && ornateCollar && (
        <path d="M 12.2,34.5 C 17.5,32.5 27.5,32.5 31.8,34.5" stroke={detail} strokeWidth={1.3} />
      )}
    </g>
  )
}

export const ChessPieceSvg = memo(function ChessPieceSvg({
  piece,
  color,
  skinId = 'staunton',
  ghost = false,
  className = 'w-[84%] h-[84%]',
}: ChessPieceSvgProps) {
  const uid = useId().replace(/:/g, '')
  const skin = getPieceSkin(skinId)
  const pbr = color === 'w' ? skin.pbrWhite : skin.pbrBlack
  const isMetal = pbr.metalness >= 0.55
  const isFlatPrint = skinId === 'newspaper-ink'
  const isWarmOrganic = WARM_ORGANIC_SKINS.has(skinId)

  const baseFill = color === 'w' ? skin.whiteFill : skin.blackFill
  const sheenFill =
    color === 'w'
      ? mixHex(baseFill, '#ffffff', 0.35)
      : mixHex(baseFill, '#ffffff', 0.1)
  const whiteShadeTarget = isWarmOrganic ? '#6b4c2e' : '#475569'
  const shadeFill = isFlatPrint
    ? baseFill
    : color === 'w'
      ? mixHex(baseFill, whiteShadeTarget, 0.17)
      : mixHex(baseFill, '#030305', 0.5)

  const fill = ghost
    ? color === 'w'
      ? 'rgba(224, 242, 254, 0.34)'
      : 'rgba(252, 231, 243, 0.30)'
    : isFlatPrint
      ? baseFill
      : `url(#grad-${uid})`
  const stroke = ghost
    ? color === 'w'
      ? '#38bdf8'
      : '#f472b6'
    : color === 'w'
      ? skin.whiteStroke
      : skin.blackStroke
  const ghostUnderHalo = color === 'w' ? '#082f49' : '#3b0764'
  const detail = ghost
    ? undefined
    : color === 'w'
      ? skin.whiteDetail
      : skin.blackDetail

  const dash = ghost ? '3.2 2' : undefined
  const strokeWidth = ghost ? 2.2 : isFlatPrint ? 2.2 : 2.05
  const highlightOpacity = isFlatPrint
    ? '0'
    : skinId === 'bauhaus'
      ? color === 'w'
        ? '0.12'
        : '0.04'
      : color === 'w'
        ? '0.22'
        : '0.07'
  const shadowClass = ghost
    ? 'drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.75)]'
    : isFlatPrint
      ? color === 'b'
        ? 'drop-shadow-[0_0_0.75px_rgba(255,255,255,0.42)] drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]'
        : 'drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]'
      : color === 'b'
        ? 'drop-shadow-[0_0_1px_rgba(255,255,255,0.32)] drop-shadow-[0_2.5px_2.5px_rgba(0,0,0,0.62)]'
        : 'drop-shadow-[0_2.5px_2.5px_rgba(0,0,0,0.58)]'

  return (
    <svg
      viewBox="0 0 45 45"
      className={`${className} select-none pointer-events-none ${shadowClass}`}
      aria-label={`${color === 'w' ? 'White' : 'Black'} ${piece}`}
    >
      {!ghost && !isFlatPrint && (
        <defs>
          {isMetal ? (
            <linearGradient id={`grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={sheenFill} />
              <stop offset="45%" stopColor={baseFill} />
              <stop offset="100%" stopColor={shadeFill} />
            </linearGradient>
          ) : (
            <linearGradient id={`grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={baseFill} />
              <stop offset="100%" stopColor={shadeFill} />
            </linearGradient>
          )}
          <radialGradient id={`hl-${uid}`} cx="30%" cy="22%" r="60%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={highlightOpacity} />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>
      )}

      {ghost &&
        renderPieceGeometry(piece, 'none', ghostUnderHalo, 4.3, undefined, undefined, skinId)}

      {renderPieceGeometry(piece, fill, stroke, strokeWidth, dash, detail, skinId)}

      {!ghost && !isFlatPrint && (
        <g pointerEvents="none">
          {renderPieceGeometry(
            piece,
            `url(#hl-${uid})`,
            'none',
            0,
            undefined,
            undefined,
            skinId
          )}
        </g>
      )}
    </svg>
  )
})
