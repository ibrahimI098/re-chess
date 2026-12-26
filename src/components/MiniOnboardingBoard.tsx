import { Chess, type Square } from 'chess.js'
import {
  Calendar,
  CheckCircle2,
  Coins,
  Eye,
  Map,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import type { PieceSkinId } from '../types/game'
import { fireConfetti } from '../utils/celebration'
import { ChessPieceSvg } from './pieces/ChessPieceSvg'
import { CharacterPortrait } from './CharacterPortrait'

/**
 * Snapshot after 1. e4 e5 — White's Knight on g1 hops to f3 to sculpt
 * the classic King's Knight Opening (gateway to the Italian Game).
 */
const INITIAL_FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const SOURCE_SQUARE: Square = 'g1'
const TARGET_SQUARE: Square = 'f3'
const WELCOME_COINS = 50

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const

export interface MiniOnboardingBoardProps {
  /** Player's equipped piece skin (defaults to 'staunton') */
  skinId?: PieceSkinId
  /** Fired once when the user completes the 1-move puzzle (+50 welcome coins) */
  onComplete?: (welcomeCoins: number) => void
  /** Navigates to Story Mode Stage #1 */
  onStartStory?: () => void
  /** Navigates to Today's Daily Blueprint */
  onPlayDaily?: () => void
  /** Dismisses the onboarding widget from the Home Hub */
  onDismiss?: () => void
  /** True if the welcome coin bonus was already claimed in a prior session */
  welcomeBonusClaimed?: boolean
  /** Optional wrapper classes */
  className?: string
}

export function MiniOnboardingBoard({
  skinId = 'staunton',
  onComplete,
  onStartStory,
  onPlayDaily,
  onDismiss,
  welcomeBonusClaimed = false,
  className = '',
}: MiniOnboardingBoardProps) {
  const [fen, setFen] = useState(INITIAL_FEN)
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null)
  const [showGuide, setShowGuide] = useState(false)
  const [solved, setSolved] = useState(false)
  const [dismissedLocally, setDismissedLocally] = useState(false)
  const [nudge, setNudge] = useState<string | null>(null)
  const [rewardedThisSession, setRewardedThisSession] = useState(false)
  const rewardClaimedRef = useRef(welcomeBonusClaimed)

  const chess = useMemo(() => new Chess(fen), [fen])
  const boardMatrix = useMemo(() => chess.board(), [chess])

  const completeMove = () => {
    if (solved) return
    const next = new Chess(fen)
    try {
      const moved = next.move({ from: SOURCE_SQUARE, to: TARGET_SQUARE })
      if (!moved) return
    } catch {
      return
    }

    setFen(next.fen())
    setSelectedSquare(null)
    setShowGuide(false)
    setSolved(true)
    setNudge(null)

    soundEffects.playSnapMatch()
    soundEffects.playVictory()
    fireConfetti({ particleCount: 55, spread: 70, y: 0.55 })

    if (!rewardClaimedRef.current) {
      rewardClaimedRef.current = true
      setRewardedThisSession(true)
      onComplete?.(WELCOME_COINS)
    }
  }

  const handleSquareTap = (sq: Square) => {
    if (solved) return

    if (sq === SOURCE_SQUARE) {
      setSelectedSquare(SOURCE_SQUARE)
      setNudge('Great! Now tap the glowing emerald square to land your Knight.')
      soundEffects.playSelect()
      return
    }

    if (sq === TARGET_SQUARE) {
      if (selectedSquare === SOURCE_SQUARE || showGuide) {
        completeMove()
      } else {
        setSelectedSquare(SOURCE_SQUARE)
        setShowGuide(true)
        setNudge('Almost! Tap the emerald square again to hop your glowing Knight here.')
      }
      return
    }

    const piece = chess.get(sq)
    if (piece && piece.color === 'w') {
      setSelectedSquare(SOURCE_SQUARE)
      setNudge('Try the glowing Knight in the bottom-right corner — it leaps straight to the target!')
      return
    }

    setNudge('Tap the glowing Knight first, then tap the emerald target square!')
  }

  const handleShowMe = () => {
    if (solved) return
    setSelectedSquare(SOURCE_SQUARE)
    setShowGuide(true)
    setNudge('Knights hop in an L-shape (2 up, 1 left). Tap the glowing emerald square now!')
  }

  const handleReplay = () => {
    setFen(INITIAL_FEN)
    setSelectedSquare(null)
    setShowGuide(false)
    setSolved(false)
    setNudge(null)
  }

  const handleDismiss = () => {
    if (onDismiss) {
      onDismiss()
    } else {
      setDismissedLocally(true)
    }
  }

  if (dismissedLocally) return null

  const showCoinsAwarded = rewardedThisSession || !welcomeBonusClaimed

  return (
    <section
      aria-label="10-second interactive Re:Chess quick-start puzzle"
      className={`rc-card relative overflow-hidden p-4 sm:p-5 space-y-3.5 ${className}`}
    >
      {/* Clean top header bar — keeps Dismiss button well clear of the 8x8 board on mobile */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <CharacterPortrait
            characterId="coach-daniel"
            expression={solved ? 'cheering' : 'neutral'}
            size="sm"
          />
          {!solved ? (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Your First Move · 10 Seconds</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-400/15 text-amber-300 border border-amber-400/40">
              <Coins className="w-3.5 h-3.5 shrink-0" />
              <span>
                {rewardedThisSession
                  ? `+${WELCOME_COINS} Welcome Coins Earned!`
                  : 'Target Locked In!'}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss quick-start puzzle"
          title="Dismiss"
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg rc-btn-ghost text-[var(--rc-text-muted)] hover:text-[var(--rc-text-primary)] shrink-0 touch-manipulation cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,308px)_minmax(0,1fr)] gap-4 sm:gap-6 items-center">
        {/* Interactive 8x8 Mini Board */}
        <div className="w-full max-w-[308px] mx-auto md:mx-0">
          <div className="relative aspect-square w-full rounded-xl overflow-hidden border-2 border-emerald-500/45 shadow-lg select-none touch-manipulation">
            <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
              {RANKS.map((rank, rIdx) =>
                FILES.map((file, fIdx) => {
                  const sq = `${file}${rank}` as Square
                  const cell = boardMatrix[rIdx][fIdx]
                  const isLight = (rIdx + fIdx) % 2 === 0
                  const isSource = !solved && sq === SOURCE_SQUARE
                  const isTarget = sq === TARGET_SQUARE
                  const isSelected = !solved && selectedSquare === sq
                  const showKnightGhost = !solved && isTarget

                  return (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => handleSquareTap(sq)}
                      onDragOver={
                        isTarget && !solved
                          ? (e) => {
                              e.preventDefault()
                            }
                          : undefined
                      }
                      onDrop={
                        isTarget && !solved
                          ? (e) => {
                              e.preventDefault()
                              completeMove()
                            }
                          : undefined
                      }
                      aria-label={
                        isSource
                          ? `White Knight on ${sq} (tap to pick up)`
                          : showKnightGhost
                            ? `Emerald target square ${sq}`
                            : `Square ${sq}`
                      }
                      className="relative flex items-center justify-center w-full h-full p-0 border-0 focus-visible:z-20 transition-colors"
                      style={{
                        backgroundColor: isLight ? '#ebecd0' : '#739552',
                      }}
                    >
                      {/* Glowing Knight source highlight */}
                      {isSource && (
                        <span
                          aria-hidden="true"
                          className={`absolute inset-0 pointer-events-none transition-all ${
                            isSelected
                              ? 'bg-emerald-400/40 ring-[3px] ring-inset ring-emerald-300'
                              : 'bg-amber-300/35 ring-[3px] ring-inset ring-amber-300 animate-pulse'
                          }`}
                        />
                      )}

                      {/* Emerald target square pulsing halo */}
                      {showKnightGhost && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none bg-emerald-400/35 ring-[3px] ring-inset ring-emerald-400 animate-pulse"
                        />
                      )}

                      {/* Completed lock-in emerald glow */}
                      {solved && isTarget && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none bg-emerald-400/40 ring-[3px] ring-inset ring-emerald-300"
                        />
                      )}

                      {/* Ghost silhouette on target square before solved */}
                      {showKnightGhost && (
                        <span className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-90 animate-pulse">
                          <ChessPieceSvg
                            piece="n"
                            color="w"
                            skinId={skinId}
                            ghost
                            className="w-[82%] h-[82%]"
                          />
                        </span>
                      )}

                      {/* Actual board piece */}
                      {cell && (
                        <span
                          draggable={isSource}
                          onDragStart={
                            isSource
                              ? () => {
                                  setSelectedSquare(SOURCE_SQUARE)
                                }
                              : undefined
                          }
                          className={`relative z-[2] flex items-center justify-center w-full h-full ${
                            isSource && !isSelected ? 'scale-105 transition-transform' : ''
                          }`}
                        >
                          <ChessPieceSvg
                            piece={cell.type}
                            color={cell.color}
                            skinId={skinId}
                            className="w-[84%] h-[84%]"
                          />
                        </span>
                      )}

                      {/* Lock-in check badge after completion */}
                      {solved && isTarget && (
                        <span
                          aria-hidden="true"
                          className="absolute top-0.5 right-0.5 z-10 w-4 h-4 rounded-full bg-emerald-500 text-stone-950 flex items-center justify-center shadow"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                        </span>
                      )}

                      {/* Subtle edge coordinates */}
                      {fIdx === 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute top-0.5 left-0.5 text-[8px] font-bold leading-none opacity-65 pointer-events-none"
                          style={{ color: isLight ? '#557039' : '#ebecd0' }}
                        >
                          {rank}
                        </span>
                      )}
                      {rIdx === 7 && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0.5 right-0.5 text-[8px] font-bold leading-none opacity-65 pointer-events-none"
                          style={{ color: isLight ? '#557039' : '#ebecd0' }}
                        >
                          {file}
                        </span>
                      )}
                    </button>
                  )
                })
              )}
            </div>

            {/* Animated L-shape Knight hop guide overlay when "Show me" is active */}
            {showGuide && !solved && (
              <svg
                viewBox="0 0 800 800"
                className="absolute inset-0 w-full h-full pointer-events-none z-10"
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="mini-onboarding-arrow"
                    markerWidth="8"
                    markerHeight="8"
                    refX="5"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M 0 0 L 8 4 L 0 8 z" fill="#34d399" />
                  </marker>
                </defs>
                {/* L-shape Knight path: g1 (650,750) -> up 2 to g3 (650,550) -> left 1 to f3 (550,550) */}
                <path
                  d="M 650 742 L 650 578 Q 650 550 622 550 L 584 550"
                  fill="none"
                  stroke="#052e16"
                  strokeWidth="22"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.55"
                />
                <path
                  d="M 650 742 L 650 578 Q 650 550 622 550 L 584 550"
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="18 12"
                  markerEnd="url(#mini-onboarding-arrow)"
                />
                <circle cx="650" cy="750" r="14" fill="#fbbf24" />
              </svg>
            )}
          </div>
        </div>

        {/* Plain-English Interactive Guidance / Celebration Panel */}
        <div className="min-w-0 space-y-3.5">
          {!solved ? (
            <>
              <h2 className="text-lg sm:text-xl font-black text-[var(--rc-text-primary)] leading-snug">
                Sculpt your very first Re:Chess move
              </h2>

              <p className="text-sm text-[var(--rc-text-secondary)] leading-relaxed">
                <strong className="text-[var(--rc-text-primary)]">Coach Daniel:</strong> Tap or drag
                the glowing Knight onto the emerald square — no chess theory required, just follow
                the soft glow!
              </p>

              {nudge && (
                <div
                  role="status"
                  className="rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold bg-emerald-500/12 border border-emerald-500/35 text-emerald-300"
                >
                  {nudge}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleShowMe}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold rc-btn-ghost"
                >
                  <Eye className="w-4 h-4 text-emerald-400" />
                  Show me
                </button>

                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--rc-text-muted)]">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  {showCoinsAwarded
                    ? `Complete for +${WELCOME_COINS} Welcome Coins`
                    : 'Zero chess experience needed'}
                </span>
              </div>
            </>
          ) : (
            <>
              <h2 className="text-lg sm:text-xl font-black text-[var(--rc-text-primary)] leading-snug">
                You just played the King&apos;s Knight Opening!
                {rewardedThisSession ? ` (+${WELCOME_COINS} Welcome Coins)` : ''}
              </h2>

              <p className="text-sm text-[var(--rc-text-secondary)] leading-relaxed">
                <strong className="text-[var(--rc-text-primary)]">Coach Daniel:</strong> Felt smooth,
                right? Match the glowing pattern with real chess moves and you&apos;ll pick up
                timeless openings naturally — at your own cozy pace.
              </p>

              <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onStartStory}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl text-sm chess-btn-primary"
                >
                  <Map className="w-4 h-4" />
                  Start Story Stage #1
                </button>

                <button
                  type="button"
                  onClick={onPlayDaily}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold rc-btn-ghost"
                >
                  <Calendar className="w-4 h-4 text-amber-400" />
                  Play Today&apos;s Daily
                </button>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleReplay}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--rc-text-muted)] hover:text-[var(--rc-text-primary)] min-h-[36px] px-2 rounded-lg transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Replay
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--rc-text-muted)] hover:text-[var(--rc-text-primary)] min-h-[36px] px-2 rounded-lg transition"
                >
                  Dismiss
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
