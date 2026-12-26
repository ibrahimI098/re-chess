import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { Check, ShieldAlert } from 'lucide-react'
import { Component, type CSSProperties, type ReactNode, useState } from 'react'
import { getBoardTheme, getVfxConfig } from '../config/cosmetics'
import { getSurfaceOverlayStyle } from '../config/surfaces'
import {
  MOVE_INDICATOR_PALETTE,
  getReadableCoordStyle,
} from '../utils/boardContrast'
import type {
  BoardThemeId,
  BoardViewMode,
  EnvironmentId,
  PieceSkinId,
  TargetCellSpec,
  TargetMode,
  VfxId,
} from '../types/game'
import { PromotionPicker } from './PromotionPicker'
import ChessBoard3D from './board3d/ChessBoard3D'
import { ChessPieceSvg } from './pieces/ChessPieceSvg'
import { useBoardInteraction } from './useBoardInteraction'

interface Board3DErrorBoundaryProps {
  fallback: ReactNode
  children: ReactNode
}

interface Board3DErrorBoundaryState {
  hasError: boolean
}

class Board3DErrorBoundary extends Component<
  Board3DErrorBoundaryProps,
  Board3DErrorBoundaryState
> {
  state: Board3DErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): Board3DErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch() {
    // Gracefully fall back to crisp 2D board instead of crashing the app.
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback
    }
    return this.props.children
  }
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const

function squareToDisplayRC(
  sq: Square,
  orientation: Color
): { row: number; col: number } {
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number])
  const rankIdx = RANKS.indexOf(sq[1] as (typeof RANKS)[number])
  return {
    col: orientation === 'b' ? 7 - fileIdx : fileIdx,
    row: orientation === 'b' ? 7 - rankIdx : rankIdx,
  }
}

export interface ChessBoardViewProps {
  chess: Chess
  interactive?: boolean
  orientation?: Color
  skinId?: PieceSkinId
  whiteSkinId?: PieceSkinId
  blackSkinId?: PieceSkinId
  boardThemeId?: BoardThemeId
  vfxId?: VfxId
  environmentId?: EnvironmentId
  viewMode?: BoardViewMode
  flatIn3D?: boolean
  showGhostOverlay?: boolean
  targetMode?: TargetMode
  targetSpecs?: TargetCellSpec[]
  matchedSquares?: Square[]
  hintSquares?: { from: Square; to: Square } | null
  lastMove?: { from: Square; to: Square } | null
  highlightSpecsOnly?: boolean
  onSelectPiece?: (piece: PieceSymbol | null, square: Square | null) => void
  onAttemptMove?: (from: Square, to: Square, promotion?: PieceSymbol) => void
  onNudge?: (message: string) => void
  sizeClass?: string
}

export function ChessBoardView(props: ChessBoardViewProps) {
  const {
    chess,
    interactive = true,
    orientation = 'w',
    skinId = 'staunton',
    whiteSkinId,
    blackSkinId,
    boardThemeId = 'emerald-club',
    vfxId = 'emerald-snap',
    viewMode = '2d',
    flatIn3D = false,
    showGhostOverlay = false,
    targetMode = 'spotlight',
    targetSpecs = [],
    matchedSquares = [],
    hintSquares = null,
    lastMove = null,
    highlightSpecsOnly = false,
    onSelectPiece,
    onAttemptMove,
    onNudge,
    sizeClass = 'w-full max-w-[460px]',
  } = props

  const interaction = useBoardInteraction({
    chess,
    interactive,
    onSelectPiece,
    onAttemptMove,
    onNudge,
  })
  const {
    selectedSquare,
    legalTargets,
    pendingPromotion,
    handleSquareClick,
    finishPromotion,
    clearSelection,
  } = interaction

  const [dismissedPromotion, setDismissedPromotion] = useState<{
    from: Square
    to: Square
  } | null>(null)

  const handleCancelPromotion = () => {
    setDismissedPromotion(pendingPromotion)
    const maybeCancel = (interaction as { cancelPromotion?: () => void })
      .cancelPromotion
    if (typeof maybeCancel === 'function') {
      maybeCancel()
    } else {
      clearSelection()
    }
  }

  const activePendingPromotion =
    pendingPromotion && pendingPromotion !== dismissedPromotion
      ? pendingPromotion
      : null

  if (viewMode === '3d' && !flatIn3D) {
    return (
      <Board3DErrorBoundary
        fallback={
          <div className={`space-y-1.5 ${sizeClass}`}>
            <div className="text-[11px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-400/35 rounded-lg px-2.5 py-1 text-center">
              3D view unavailable on this device — showing 2D board
            </div>
            <ChessBoardView {...props} viewMode="2d" sizeClass="w-full" />
          </div>
        }
      >
        <ChessBoard3D {...props} />
      </Board3DErrorBoundary>
    )
  }

  const resolvedWhiteSkin = whiteSkinId ?? skinId
  const resolvedBlackSkin = blackSkinId ?? skinId
  const theme = getBoardTheme(boardThemeId)
  const vfx = getVfxConfig(vfxId)
  const surfaceStyle = getSurfaceOverlayStyle(theme.surface)
  const fen = chess.fen()
  const turn: Color = chess.turn()
  const inCheck = chess.inCheck()

  const specMap = new Map<Square, TargetCellSpec>()
  for (const spec of targetSpecs) {
    specMap.set(spec.square, spec)
  }
  const matchedSet = new Set<Square>(matchedSquares)

  const displayRanks = orientation === 'b' ? [...RANKS].reverse() : RANKS
  const displayFiles = orientation === 'b' ? [...FILES].reverse() : FILES
  const slideDelta =
    lastMove && !pendingPromotion
      ? (() => {
          const fromRC = squareToDisplayRC(lastMove.from, orientation)
          const toRC = squareToDisplayRC(lastMove.to, orientation)
          return {
            to: lastMove.to,
            dx: `${(fromRC.col - toRC.col) * 100}%`,
            dy: `${(fromRC.row - toRC.row) * 100}%`,
          }
        })()
      : null

  return (
    <div
      data-board-view="2d"
      data-board-orientation={orientation}
      data-white-skin={resolvedWhiteSkin}
      data-black-skin={resolvedBlackSkin}
      data-board-theme={boardThemeId}
      className={`relative select-none ${sizeClass}`}
    >
      <div
        className={`relative rounded-2xl p-1.5 sm:p-3 border-2 ${theme.frameBg} ${theme.frameBorder} ring-1 ring-white/10 shadow-[0_22px_55px_rgba(0,0,0,0.62)] transition-colors duration-200`}
      >
        <div className="grid grid-cols-8 grid-rows-8 aspect-square w-full overflow-hidden rounded-lg ring-1 ring-black/40">
          {displayRanks.map((rank, rIdx) =>
            displayFiles.map((file, fIdx) => {
              const sq = `${file}${rank}` as Square
              const trueFileIdx = FILES.indexOf(file)
              const isLight = (trueFileIdx + Number(rank)) % 2 === 0
              const piece = chess.get(sq)
              const isSelected = selectedSquare === sq
              const legalMove = legalTargets.get(sq)
              const isCaptureTarget = Boolean(legalMove && (legalMove.captured || piece))
              const isHintFrom = hintSquares?.from === sq
              const isHintTo = hintSquares?.to === sq
              const isLastMove = lastMove?.from === sq || lastMove?.to === sq
              const isKingChecked = inCheck && piece?.type === 'k' && piece.color === turn

              const spec = specMap.get(sq)
              const isMatched = matchedSet.has(sq)
              const showSpecHere = Boolean(spec) && (showGhostOverlay || highlightSpecsOnly)
              const baseSquareHex = isLight ? theme.lightSquare : theme.darkSquare
              const preferredCoordHex = isLight ? theme.darkSquare : theme.lightSquare
              const activeCoordOverlay = isSelected
                ? 'selected'
                : isKingChecked
                  ? 'check'
                  : isHintFrom
                    ? 'hintFrom'
                    : isHintTo
                      ? 'hintTo'
                      : isLastMove
                        ? 'lastMove'
                        : null
              const coordStyle = getReadableCoordStyle(
                baseSquareHex,
                preferredCoordHex,
                activeCoordOverlay
              )

              return (
                <button
                  key={sq}
                  type="button"
                  data-square={sq}
                  aria-label={`Square ${sq}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''}`}
                  onClick={() => handleSquareClick(sq)}
                  style={{
                    backgroundColor: baseSquareHex,
                  }}
                  className={`relative w-full h-full min-w-0 min-h-0 flex items-center justify-center transition-all touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-[#81b64c] focus-visible:ring-inset ${
                    interactive ? 'cursor-pointer hover:brightness-105' : 'cursor-default'
                  }`}
                >
                  {/* Board surface micro-texture overlay */}
                  {surfaceStyle && (
                    <span
                      style={surfaceStyle}
                      className="absolute inset-0 pointer-events-none"
                    />
                  )}

                  {/* High-contrast framed last move highlight */}
                  {isLastMove && !isSelected && (
                    <span className="absolute inset-0 bg-[#facc15]/42 ring-2 ring-inset ring-[#ca8a04]/85 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.45)] pointer-events-none" />
                  )}

                  {/* High-contrast framed selected square highlight */}
                  {isSelected && (
                    <span className="absolute inset-0 bg-[#facc15]/56 ring-3 ring-inset ring-[#84cc16] shadow-[inset_0_0_0_4.5px_rgba(9,9,11,0.62)] pointer-events-none" />
                  )}

                  {/* High-contrast Hint / Mentor Ping highlights (visible on green, gold, blue & black boards) */}
                  {isHintFrom && (
                    <>
                      <span className="absolute inset-0 ring-3 ring-inset ring-amber-300 bg-amber-400/38 shadow-[inset_0_0_0_5px_rgba(9,9,11,0.78)] animate-pulse pointer-events-none" />
                      <span className="absolute bottom-0.5 left-0.5 z-30 text-[7px] font-black uppercase tracking-tight px-1 py-px rounded bg-amber-300 text-slate-950 border border-slate-950 shadow pointer-events-none leading-none">
                        FROM
                      </span>
                    </>
                  )}
                  {isHintTo && (
                    <>
                      <span className="absolute inset-0 ring-3 ring-inset ring-lime-300 bg-cyan-400/36 shadow-[inset_0_0_0_5px_rgba(9,9,11,0.78)] animate-pulse pointer-events-none" />
                      <span className="absolute bottom-0.5 left-0.5 z-30 text-[7px] font-black uppercase tracking-tight px-1 py-px rounded bg-lime-300 text-slate-950 border border-slate-950 shadow pointer-events-none leading-none">
                        TO
                      </span>
                    </>
                  )}

                  {/* King in check indicator */}
                  {isKingChecked && (
                    <span className="absolute inset-0 bg-rose-600/58 ring-2 ring-inset ring-rose-200 shadow-[inset_0_0_0_3.5px_rgba(9,9,11,0.65)] animate-pulse pointer-events-none" />
                  )}

                  {/* Matched square VFX pulse */}
                  {showSpecHere && isMatched && (
                    <span
                      className={`absolute inset-0.5 rounded-sm ring-2 outline outline-1 outline-black/75 ${vfx.ringClass} animate-lock-pulse pointer-events-none z-10`}
                    />
                  )}

                  {/* Unmatched Lit-Cells or Ghost Blueprint overlay */}
                  {showSpecHere && !isMatched && (
                    <>
                      {targetMode === 'lit-cells' || !spec?.piece ? (
                        <span
                          className={`absolute inset-1 rounded-md border-2 border-dashed shadow-[0_0_0_1.5px_rgba(9,9,11,0.78),inset_0_0_0_1.5px_rgba(9,9,11,0.5)] pointer-events-none z-10 flex items-end justify-end p-0.5 ${
                            spec?.color === 'w'
                              ? 'border-sky-300 bg-sky-400/24'
                              : 'border-pink-300 bg-fuchsia-400/24'
                          }`}
                        >
                          <span
                            className={`text-[8px] font-black px-1 rounded leading-tight border border-slate-950 shadow ${
                              spec?.color === 'w'
                                ? 'bg-sky-300 text-slate-950'
                                : 'bg-pink-300 text-slate-950'
                            }`}
                          >
                            {spec?.color === 'w' ? 'W' : 'B'}
                          </span>
                        </span>
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 animate-ghost-float">
                          <ChessPieceSvg
                            piece={spec.piece}
                            color={spec.color}
                            skinId={spec.color === 'w' ? resolvedWhiteSkin : resolvedBlackSkin}
                            ghost={true}
                            className="w-4/5 h-4/5"
                          />
                        </div>
                      )}
                    </>
                  )}

                  {/* Real Piece */}
                  {piece && (() => {
                    const isSlidePiece = slideDelta?.to === sq
                    const slideStyle = isSlidePiece
                      ? ({
                          '--rc-dx': slideDelta.dx,
                          '--rc-dy': slideDelta.dy,
                        } as CSSProperties)
                      : undefined
                    return (
                      <div
                        key={`${fen}-${sq}`}
                        style={slideStyle}
                        className={`relative z-20 flex items-center justify-center w-full h-full transition-transform duration-200 ${
                          isSlidePiece ? 'animate-rc-slide' : ''
                        } ${
                          isSelected
                            ? 'scale-[1.08] drop-shadow-[0_6px_8px_rgba(0,0,0,0.45)]'
                            : ''
                        }`}
                      >
                        <ChessPieceSvg
                          piece={piece.type}
                          color={piece.color}
                          skinId={piece.color === 'w' ? resolvedWhiteSkin : resolvedBlackSkin}
                        />
                      </div>
                    )
                  })()}

                  {/* Matched checkmark badge */}
                  {showSpecHere && isMatched && (
                    <span
                      className={`absolute top-0.5 right-0.5 z-30 w-3.5 h-3.5 rounded-full flex items-center justify-center border border-black/65 ring-1 ring-white/85 shadow ${vfx.badgeClass}`}
                    >
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}

                  {/* King Check miniature icon */}
                  {isKingChecked && (
                    <span className="absolute top-0.5 left-0.5 z-30 bg-rose-600 text-white border border-white/80 rounded-full p-0.5 shadow">
                      <ShieldAlert className="w-2.5 h-2.5" />
                    </span>
                  )}

                  {/* Universal High-Contrast Dual-Ring Legal Move Dots & Capture Reticles */}
                  {legalMove && !isCaptureTarget && (
                    <span
                      data-legal-move="move"
                      style={{
                        backgroundColor: MOVE_INDICATOR_PALETTE.moveCoreHex,
                        borderColor: MOVE_INDICATOR_PALETTE.moveRingHex,
                        boxShadow: `0 0 0 2px ${MOVE_INDICATOR_PALETTE.moveOuterHex}, 0 2px 6px rgba(0,0,0,0.62)`,
                      }}
                      className="absolute z-30 w-[29%] h-[29%] rounded-full border-2 pointer-events-none"
                    />
                  )}
                  {legalMove && isCaptureTarget && (
                    <>
                      <span className="absolute inset-0 bg-rose-500/20 pointer-events-none z-10" />
                      <span
                        data-legal-move="capture"
                        style={{
                          borderColor: MOVE_INDICATOR_PALETTE.captureCoreHex,
                          boxShadow: `0 0 0 2px ${MOVE_INDICATOR_PALETTE.captureOuterHex}, inset 0 0 0 2px ${MOVE_INDICATOR_PALETTE.captureRingHex}, 0 2px 8px rgba(0,0,0,0.65)`,
                        }}
                        className="absolute inset-[5%] z-30 rounded-full border-[3.5px] pointer-events-none"
                      />
                    </>
                  )}

                  {/* Adaptive High-Contrast Coordinates */}
                  {fIdx === 0 && (
                    <span
                      style={coordStyle}
                      className="absolute top-0.5 left-1 z-30 text-[11px] font-extrabold leading-none pointer-events-none"
                    >
                      {rank}
                    </span>
                  )}
                  {rIdx === 7 && (
                    <span
                      style={coordStyle}
                      className="absolute bottom-0.5 right-1 z-30 text-[11px] font-extrabold leading-none pointer-events-none"
                    >
                      {file}
                    </span>
                  )}
                </button>
              )
            })
          )}
        </div>

        {/* Promotion Modal */}
        {activePendingPromotion && (
          <PromotionPicker
            turn={turn}
            skinId={turn === 'w' ? resolvedWhiteSkin : resolvedBlackSkin}
            onPick={finishPromotion}
            onCancel={handleCancelPromotion}
          />
        )}
      </div>
    </div>
  )
}
