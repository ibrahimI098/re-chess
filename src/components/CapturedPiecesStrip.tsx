import { Chess, type Color, type PieceSymbol } from 'chess.js'
import { memo, useMemo } from 'react'
import type { PieceSkinId } from '../types/game'
import { ChessPieceSvg } from './pieces/ChessPieceSvg'

type CapturablePiece = Exclude<PieceSymbol, 'k'>

const PIECE_ORDER: readonly CapturablePiece[] = ['q', 'r', 'b', 'n', 'p']

const STARTING_ARMY: Record<CapturablePiece, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
}

const PIECE_VALUES: Record<CapturablePiece, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
}

export interface CapturedSummary {
  /** Black pieces captured by White, sorted Q -> R -> B -> N -> P */
  capturedByWhite: CapturablePiece[]
  /** White pieces captured by Black, sorted Q -> R -> B -> N -> P */
  capturedByBlack: CapturablePiece[]
  /** Positive if White leads material, negative if Black leads */
  materialDiff: number
}

/**
 * Pure diff against the standard starting chess army `{ p:8, n:2, b:2, r:2, q:1 }`
 * using the live `Chess` position. Works cleanly across all modes and custom FENs.
 */
export function computeCapturedPieces(chess: Chess): CapturedSummary {
  const liveWhite: Record<CapturablePiece, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 }
  const liveBlack: Record<CapturablePiece, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 }

  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue
      if (cell.color === 'w') {
        liveWhite[cell.type] += 1
      } else {
        liveBlack[cell.type] += 1
      }
    }
  }

  const capturedByWhite: CapturablePiece[] = []
  const capturedByBlack: CapturablePiece[] = []
  let whiteMaterial = 0
  let blackMaterial = 0

  for (const piece of PIECE_ORDER) {
    whiteMaterial += liveWhite[piece] * PIECE_VALUES[piece]
    blackMaterial += liveBlack[piece] * PIECE_VALUES[piece]

    const missingBlack = Math.max(0, STARTING_ARMY[piece] - liveBlack[piece])
    for (let i = 0; i < missingBlack; i++) {
      capturedByWhite.push(piece)
    }

    const missingWhite = Math.max(0, STARTING_ARMY[piece] - liveWhite[piece])
    for (let i = 0; i < missingWhite; i++) {
      capturedByBlack.push(piece)
    }
  }

  return {
    capturedByWhite,
    capturedByBlack,
    materialDiff: whiteMaterial - blackMaterial,
  }
}

export interface CapturedPiecesStripProps {
  chess: Chess
  /** Side whose captured trophies & material lead are displayed ('w' or 'b') */
  side: Color
  whiteSkinId?: PieceSkinId
  blackSkinId?: PieceSkinId
  className?: string
}

export const CapturedPiecesStrip = memo(function CapturedPiecesStrip({
  chess,
  side,
  whiteSkinId = 'staunton',
  blackSkinId = 'staunton',
  className = '',
}: CapturedPiecesStripProps) {
  const fen = chess.fen()
  const { capturedByWhite, capturedByBlack, materialDiff } = useMemo(
    () => computeCapturedPieces(chess),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fen]
  )

  const capturedPieces = side === 'w' ? capturedByWhite : capturedByBlack
  const capturedColor: Color = side === 'w' ? 'b' : 'w'
  const capturedSkin = capturedColor === 'w' ? whiteSkinId : blackSkinId
  const lead = side === 'w' ? materialDiff : -materialDiff

  if (capturedPieces.length === 0 && lead <= 0) {
    return null
  }

  return (
    <div
      data-testid={`captured-strip-${side}`}
      aria-label={`${side === 'w' ? 'White' : 'Black'} captured pieces${lead > 0 ? `, ahead by +${lead}` : ''}`}
      className={`inline-flex items-center gap-1.5 min-h-[18px] ${className}`}
    >
      {capturedPieces.length > 0 && (
        <div className="inline-flex items-center">
          {capturedPieces.map((piece, idx) => {
            const prevPiece = idx > 0 ? capturedPieces[idx - 1] : null
            const sameGroup = prevPiece === piece
            return (
              <span
                key={`${piece}-${idx}`}
                className={`inline-flex items-center justify-center w-4 h-4 shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)] ${
                  idx === 0 ? '' : sameGroup ? '-ml-1.5' : 'ml-0.5'
                }`}
              >
                <ChessPieceSvg
                  piece={piece}
                  color={capturedColor}
                  skinId={capturedSkin}
                  className="w-full h-full"
                />
              </span>
            )
          })}
        </div>
      )}
      {lead > 0 && (
        <span
          data-testid={`material-lead-${side}`}
          className="text-[10px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-white/10 text-stone-200 border border-white/10 leading-none"
        >
          +{lead}
        </span>
      )}
    </div>
  )
})
