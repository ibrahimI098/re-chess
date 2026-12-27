import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  Clock,
  Download,
  Eye,
  HelpCircle,
  Lightbulb,
  Link2,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Swords,
  Undo2,
  Wand2,
  X,
  XCircle,
} from 'lucide-react'
import {
  memo,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { soundEffects } from '../audio/soundEffects'
import { getBoardTheme } from '../config/cosmetics'
import {
  getNextGuidedHint,
  getPieceMovementGuide,
  type GuidedHint,
} from '../engine/hintAndBot'
import {
  checkTargetFeasibility,
  evaluateTargetMatch,
} from '../engine/scoringAndFeasibility'
import {
  evaluateStoryOutcome,
  getPlayerScopedPuzzle,
  getStoryRivalAwareHint,
  isSelfBreakingMove,
  pickStoryOpponentReply,
} from '../engine/storyBriefingEngine'
import type {
  BlueprintPuzzle,
  BoardThemeId,
  BoardViewMode,
  GhostChallengePayload,
  PieceSkinId,
  TimedMove,
  VfxId,
} from '../types/game'
import { clearConfetti, fireConfetti } from '../utils/celebration'
import { encodeChallengeUrl } from '../utils/challengeUrl'
import { copyTextSafely } from '../utils/clipboard'
import { haptics } from '../utils/haptics'
import {
  buildWordleShareText,
  downloadShareCardPng,
  shareResultNatively,
  type ShareCardParams,
} from '../utils/shareCardGenerator'
import { CapturedPiecesStrip } from './CapturedPiecesStrip'
import {
  ChessBoardView,
  type LastMoveAnnotation,
  type PremoveEntry,
} from './ChessBoardView'
import { useHasClubPass } from './CosmeticsContext'
import { ViewModeToggle } from './ViewModeToggle'

const BOARD_COLUMN_2D = 'w-full max-w-[min(660px,calc(100dvh-11rem))]'
const BOARD_COLUMN_3D = 'w-full max-w-[780px]'

/**
 * Isolated 4Hz timer display so DualBoardArena and its 2D/3D boards experience
 * zero React reconciliations per second between moves.
 */
const LiveElapsedClock = memo(function LiveElapsedClock({
  startTimeRef,
  running,
  resetNonce,
  frozenMs,
}: {
  startTimeRef: RefObject<number>
  running: boolean
  resetNonce: number
  frozenMs: number | null
}) {
  const [liveMs, setLiveMs] = useState(0)

  useEffect(() => {
    setLiveMs(0)
  }, [resetNonce])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setLiveMs(Math.max(0, Date.now() - startTimeRef.current))
    }, 250)
    return () => window.clearInterval(timer)
  }, [running, startTimeRef, resetNonce])

  const displayMs = frozenMs !== null ? frozenMs : liveMs

  return (
    <div className="inline-flex items-center gap-1 min-h-[36px] px-2 py-1 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-mono tabular-nums text-stone-200">
      <Clock className="w-3.5 h-3.5 text-stone-400" />
      <span>{(displayMs / 1000).toFixed(1)}s</span>
    </div>
  )
})

/**
 * Isolated ghost progress bar that only runs a 250ms timer when an incoming ghost
 * challenge is active, preventing parent board re-renders.
 */
const GhostRaceStatusBar = memo(function GhostRaceStatusBar({
  challenge,
  startTimeRef,
  running,
  resetNonce,
  solved,
}: {
  challenge: GhostChallengePayload
  startTimeRef: RefObject<number>
  running: boolean
  resetNonce: number
  solved: boolean
}) {
  const [progressCount, setProgressCount] = useState(0)
  const [finishedMs, setFinishedMs] = useState<number | null>(null)

  useEffect(() => {
    setProgressCount(0)
    setFinishedMs(null)
  }, [challenge, resetNonce])

  useEffect(() => {
    const total = challenge.ghostMoves.length
    if (!running || total === 0) return

    const updateProgress = () => {
      const elapsed = Date.now() - startTimeRef.current
      let count = 0
      for (const gm of challenge.ghostMoves) {
        if (elapsed >= gm.ms) count++
      }
      setProgressCount((prev) => (prev === count ? prev : count))
      if (count >= total) {
        const lastMs = challenge.ghostMoves[total - 1].ms
        setFinishedMs((prev) => (prev === null ? lastMs : prev))
      }
    }

    updateProgress()
    const timer = window.setInterval(updateProgress, 250)
    return () => window.clearInterval(timer)
  }, [challenge, running, startTimeRef, resetNonce])

  return (
    <div className="rounded-xl bg-fuchsia-950/45 border border-fuchsia-500/35 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2 font-semibold text-fuchsia-200">
        <Swords className="w-4 h-4 text-fuchsia-400" />
        <span>
          Racing Ghost: <strong>{challenge.creatorName}</strong>
        </span>
      </div>
      <div className="flex items-center gap-3 font-mono tabular-nums text-fuchsia-200">
        <span>
          Ghost Progress: {progressCount} / {challenge.ghostMoves.length} moves
        </span>
        {finishedMs !== null && !solved && (
          <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">
            Ghost Finished in {(finishedMs / 1000).toFixed(1)}s!
          </span>
        )}
      </div>
    </div>
  )
})

const PERFECT_PRAISE = [
  'Flawless on Par — not a single wasted step.',
  'Clean as carved walnut.',
  'Pure precision. Every piece found its home.',
]
const THREE_STAR_PRAISE = [
  'Right on Par — thoughtful, steady craft.',
  'Sharp recovery and an exact finish.',
]
const TWO_STAR_PRAISE = [
  'Steady hands. Every piece found its home.',
  'Warmly played — a solid blueprint finish.',
]
const ONE_STAR_PRAISE = [
  'Blueprint complete — patience always pays off.',
  'Every solved board sharpens your eye.',
]

function getVictoryPraise(stars: number, rewinds: number, seed: string): string {
  const pool =
    stars >= 3 && rewinds === 0
      ? PERFECT_PRAISE
      : stars >= 3
        ? THREE_STAR_PRAISE
        : stars === 2
          ? TWO_STAR_PRAISE
          : ONE_STAR_PRAISE
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return pool[hash % pool.length]
}

function shouldSkipCoinRollup(): boolean {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    return true
  }
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
    return true
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return true
  }
  return false
}

function buildChessFromHistory(startFen: string, sans: string[]): Chess {
  const c = new Chess(startFen)
  for (const san of sans) {
    try {
      c.move(san)
    } catch {
      break
    }
  }
  return c
}

interface DualBoardArenaProps {
  puzzle: BlueprintPuzzle
  skinId: PieceSkinId
  opponentSkinId?: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  initialGhostOverlay?: boolean
  onToggleGhostDefault?: (val: boolean) => void
  coinReward: number
  singleSideColor?: Color
  moveBudget?: number
  opponentAggression?: number
  rivalLabel?: string
  blockSelfBreakingMoves?: boolean
  enforceSoloStakes?: boolean
  onSolved?: (stats: {
    moves: number
    parMoves: number
    stars: number
    elapsedMs: number
    rewinds: number
    timedMoves: TimedMove[]
  }) => void
  onStartGhostRace?: (payload: GhostChallengePayload) => void
  incomingGhostChallenge?: GhostChallengePayload | null
  initialCoachingBanner?: string
  showPlayNextButton?: boolean
  onPlayNext?: () => void
  playNextLabel?: string
  hideHandHoldingHints?: boolean
  hideTargetBoard?: boolean
  extraSolveBadge?: string
  extraRightPanel?: ReactNode
  onStateChange?: (chess: Chess, sanHistory: string[]) => void
  externalResetNonce?: number
  customBoardPositionFen?: string | null
  suppressVictoryFx?: boolean
  playerDisplayName?: string
  dailyStreak?: number
  modeLabel?: string
  lockGhostOverlay?: boolean
  architectTitle?: string
  isNewPersonalBest?: boolean
  onFlowStreak?: (streak: number) => void
  lockTimerOnReset?: boolean
}

export const DualBoardArena = memo(function DualBoardArena({
  puzzle,
  skinId,
  opponentSkinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  initialGhostOverlay,
  onToggleGhostDefault,
  coinReward,
  singleSideColor,
  moveBudget,
  opponentAggression = 0.6,
  rivalLabel,
  blockSelfBreakingMoves = false,
  enforceSoloStakes = false,
  onSolved,
  onStartGhostRace,
  incomingGhostChallenge = null,
  initialCoachingBanner,
  showPlayNextButton = false,
  onPlayNext,
  playNextLabel = 'Next Puzzle',
  hideHandHoldingHints = false,
  hideTargetBoard = false,
  extraSolveBadge,
  extraRightPanel,
  onStateChange,
  externalResetNonce = 0,
  customBoardPositionFen = null,
  suppressVictoryFx = false,
  playerDisplayName,
  dailyStreak,
  modeLabel = 'Re:Chess',
  lockGhostOverlay = false,
  architectTitle,
  isNewPersonalBest = false,
  onFlowStreak,
  lockTimerOnReset = false,
}: DualBoardArenaProps) {
  const initialFen = customBoardPositionFen ?? new Chess().fen()
  const [fenHistory, setFenHistory] = useState<string[]>([initialFen])
  const [sanHistory, setSanHistory] = useState<string[]>([])
  const [timedMoves, setTimedMoves] = useState<TimedMove[]>([])
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null)
  const [lockStreak, setLockStreak] = useState(0)
  const lockStreakRef = useRef(0)

  const [showGhostOverlay, setShowGhostOverlay] = useState<boolean>(
    lockGhostOverlay ? false : (initialGhostOverlay ?? ghostOverlayDefault)
  )
  const [showPureReferenceOnly, setShowPureReferenceOnly] = useState<boolean>(false)
  const [mobileTargetPeekOpen, setMobileTargetPeekOpen] = useState<boolean>(false)
  const [strategyExpanded, setStrategyExpanded] = useState<boolean>(false)
  const [selectedPiece, setSelectedPiece] = useState<PieceSymbol | null>(null)
  const [nudge, setNudge] = useState<string | null>(initialCoachingBanner ?? null)
  const [activeHint, setActiveHint] = useState<GuidedHint | null>(null)
  const [rewindsUsed, setRewindsUsed] = useState(0)

  const startTimeRef = useRef<number>(Date.now())
  const settledRef = useRef<boolean>(false)
  const aiReplyTimerRef = useRef<number | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)
  const moveListRef = useRef<HTMLDivElement | null>(null)
  const outcomeBannerRef = useRef<HTMLDivElement | null>(null)
  const shortcutRef = useRef<{
    solved: boolean
    failed: boolean
    replayOpen: boolean
    hideHandHoldingHints: boolean
    canPlayNext: boolean
    historyLen: number
    displayedPly: number
    isReviewingTimeline: boolean
    stepTimeline: (nextPly: number | null) => void
    showHint: () => void
    demoMove: () => void
    rewind: () => void
    playNext: () => void
  } | null>(null)
  const hasClubPass = useHasClubPass()
  const [finalElapsedMs, setFinalElapsedMs] = useState<number | null>(null)
  const [clockResetNonce, setClockResetNonce] = useState(0)
  const [solved, setSolved] = useState(false)
  const [failed, setFailed] = useState<{ headline: string; explanation: string } | null>(null)
  const [earnedCoinsOnSolve, setEarnedCoinsOnSolve] = useState(0)
  const [animatedCoins, setAnimatedCoins] = useState(0)
  const [copiedType, setCopiedType] = useState<'share' | 'ghost' | 'png' | null>(null)
  const [shareFeedback, setShareFeedback] = useState<string | null>(null)

  const [replayIndex, setReplayIndex] = useState<number | null>(null)
  const [replayPlaying, setReplayPlaying] = useState(false)
  const [reviewPlyIndex, setReviewPlyIndex] = useState<number | null>(null)
  const [premoveQueue, setPremoveQueue] = useState<PremoveEntry[]>([])
  const [moveAnnotations, setMoveAnnotations] = useState<Array<LastMoveAnnotation | null>>([])
  const premoveTimerRef = useRef<number | null>(null)

  const handleQueuePremove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      setPremoveQueue((prev) =>
        prev.length >= 5 ? prev : [...prev, { from, to, promotion }]
      )
    },
    []
  )

  const handleClearPremoves = useCallback(() => {
    setPremoveQueue((prev) => (prev.length === 0 ? prev : []))
  }, [])

  const effectiveGhostOverlay = lockGhostOverlay ? false : showGhostOverlay
  const boardSurface = getBoardTheme(boardThemeId).surface

  const evalPuzzle = useMemo(
    () => (singleSideColor ? getPlayerScopedPuzzle(puzzle, singleSideColor) : puzzle),
    [puzzle, singleSideColor]
  )

  const scheduleFeedbackClear = (durationMs: number) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null
      setCopiedType(null)
      setShareFeedback(null)
    }, durationMs)
  }

  useEffect(() => {
    clearConfetti()
    if (aiReplyTimerRef.current !== null) {
      window.clearTimeout(aiReplyTimerRef.current)
      aiReplyTimerRef.current = null
    }
    if (premoveTimerRef.current !== null) {
      window.clearTimeout(premoveTimerRef.current)
      premoveTimerRef.current = null
    }
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
      feedbackTimerRef.current = null
    }
    settledRef.current = false
    const startFen = customBoardPositionFen ?? new Chess().fen()
    setFenHistory([startFen])
    setSanHistory([])
    setTimedMoves([])
    setLastMove(null)
    setMoveAnnotations([])
    setPremoveQueue([])
    setReviewPlyIndex(null)
    lockStreakRef.current = 0
    setLockStreak(0)
    setSelectedPiece(null)
    setNudge(initialCoachingBanner ?? null)
    setActiveHint(null)
    setRewindsUsed(0)
    setFinalElapsedMs(null)
    setSolved(false)
    setFailed(null)
    setEarnedCoinsOnSolve(0)
    setAnimatedCoins(0)
    setCopiedType(null)
    setShareFeedback(null)
    setStrategyExpanded(false)
    setReplayIndex(null)
    setReplayPlaying(false)
    if (lockGhostOverlay) {
      setShowGhostOverlay(false)
    } else if (initialGhostOverlay !== undefined) {
      setShowGhostOverlay(initialGhostOverlay)
    }
    startTimeRef.current = Date.now()
    setClockResetNonce((n) => n + 1)
    onStateChange?.(new Chess(startFen), [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle.id, initialCoachingBanner, incomingGhostChallenge, externalResetNonce, customBoardPositionFen, singleSideColor])

  // Smooth cubic-out coin counter rollup on victory (immediate in jsdom / reduced motion)
  useEffect(() => {
    if (!solved) {
      setAnimatedCoins(0)
      return
    }
    const targetCoins = coinReward > 0 ? coinReward : earnedCoinsOnSolve
    if (targetCoins <= 0 || shouldSkipCoinRollup()) {
      setAnimatedCoins(targetCoins)
      return
    }

    let rafId = 0
    const durationMs = 380
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - Math.pow(1 - t, 3)
      setAnimatedCoins(Math.round(targetCoins * eased))
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick)
      }
    }
    rafId = window.requestAnimationFrame(tick)
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [solved, earnedCoinsOnSolve, coinReward])

  useEffect(() => {
    if (lockGhostOverlay) {
      setShowGhostOverlay(false)
    } else if (initialGhostOverlay !== undefined) {
      setShowGhostOverlay(initialGhostOverlay)
    }
  }, [initialGhostOverlay, lockGhostOverlay])

  useEffect(() => {
    return () => {
      clearConfetti()
      if (aiReplyTimerRef.current !== null) {
        window.clearTimeout(aiReplyTimerRef.current)
      }
      if (premoveTimerRef.current !== null) {
        window.clearTimeout(premoveTimerRef.current)
      }
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (solved || failed) {
      outcomeBannerRef.current?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'nearest',
      })
    }
  }, [solved, failed])

  useEffect(() => {
    if (!replayPlaying || replayIndex === null) return
    if (replayIndex >= sanHistory.length) {
      setReplayPlaying(false)
      return
    }
    const timer = window.setTimeout(() => {
      soundEffects.playMove(boardSurface)
      setReplayIndex((idx) => (idx === null ? null : idx + 1))
    }, 520)
    return () => window.clearTimeout(timer)
  }, [replayPlaying, replayIndex, sanHistory.length, boardSurface])

  useEffect(() => {
    if (replayIndex === null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        soundEffects.playUiClick()
        setReplayIndex(null)
        setReplayPlaying(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [replayIndex])

  const startFen = fenHistory[0]
  const currentFen = fenHistory[fenHistory.length - 1]
  const currentChess = useMemo(
    () => buildChessFromHistory(startFen, sanHistory),
    [startFen, sanHistory]
  )
  const targetChess = useMemo(() => new Chess(puzzle.targetFen), [puzzle.targetFen])

  const matchEval = useMemo(
    () =>
      evaluateTargetMatch(
        currentChess,
        evalPuzzle.targetFen,
        evalPuzzle.targetMode,
        evalPuzzle.targetSpecs
      ),
    [currentChess, evalPuzzle]
  )

  const needsLiveFeasibilityBanner =
    !singleSideColor && !enforceSoloStakes && !customBoardPositionFen && !solved && !failed

  const feasibility = useMemo(
    () =>
      needsLiveFeasibilityBanner
        ? checkTargetFeasibility(
            currentChess,
            evalPuzzle.targetMode,
            evalPuzzle.targetSpecs,
            evalPuzzle.targetFen
          )
        : { feasible: true },
    [needsLiveFeasibilityBanner, currentChess, evalPuzzle]
  )

  const playerMovesCount = singleSideColor
    ? sanHistory.filter((_, idx) => (idx % 2 === 0 ? 'w' : 'b') === singleSideColor).length
    : sanHistory.length
  const effectiveMoves = playerMovesCount + rewindsUsed * 2

  const playTactileMoveAudio = (
    move: Move,
    nextChess: Chess,
    newlyLockedTarget: boolean,
    comboStep = 1
  ) => {
    const isCastle =
      move.flags.includes('k') ||
      move.flags.includes('q') ||
      move.san.startsWith('O-O')

    if (isCastle) {
      soundEffects.playCastle(boardSurface)
      haptics.move()
    } else if (Boolean(move.promotion)) {
      soundEffects.playPromote()
      haptics.move()
    } else if (Boolean(move.captured)) {
      soundEffects.playCapture(boardSurface, move.piece)
      haptics.capture()
    } else {
      soundEffects.playMove(boardSurface, move.piece)
      haptics.move()
    }

    if (nextChess.inCheck()) {
      soundEffects.playCheck()
    } else if (newlyLockedTarget) {
      soundEffects.playSnapMatch(comboStep)
      haptics.lockIn(comboStep)
    }
  }

  const commitMovedObjects = (movesToCommit: Move[]) => {
    if (movesToCommit.length === 0 || solved || failed || settledRef.current) return

    const nextChess = buildChessFromHistory(startFen, sanHistory)
    const addedFens: string[] = []
    const addedSans: string[] = []
    const addedTimed: TimedMove[] = []
    const addedAnnotations: Array<LastMoveAnnotation | null> = []
    let latestMove: Move = movesToCommit[0]
    let rollingEval = matchEval
    const nowElapsed = Date.now() - startTimeRef.current

    for (const req of movesToCommit) {
      const beforeEval = rollingEval
      const m = nextChess.move({ from: req.from, to: req.to, promotion: req.promotion })
      if (!m) break
      addedFens.push(nextChess.fen())
      addedSans.push(m.san)
      addedTimed.push({ san: m.san, ms: nowElapsed })
      latestMove = m

      const afterEval = evaluateTargetMatch(
        nextChess,
        evalPuzzle.targetFen,
        evalPuzzle.targetMode,
        evalPuzzle.targetSpecs
      )
      rollingEval = afterEval
      const postFeasible = checkTargetFeasibility(
        nextChess,
        evalPuzzle.targetMode,
        evalPuzzle.targetSpecs,
        evalPuzzle.targetFen
      ).feasible
      const lockedTarget = afterEval.matchedCount > beforeEval.matchedCount
      const lostTarget = afterEval.matchedCount < beforeEval.matchedCount
      const keyTargetCapture =
        Boolean(m.captured) &&
        (evalPuzzle.targetSpecs.some((s) => s.square === m.to) ||
          afterEval.proximityPoints > beforeEval.proximityPoints)

      let annotation: LastMoveAnnotation
      if (lockedTarget || keyTargetCapture) {
        annotation = { square: m.to, badge: '!!', color: '#14b8a6' }
      } else if (
        !postFeasible ||
        lostTarget ||
        afterEval.proximityPoints < beforeEval.proximityPoints
      ) {
        annotation = { square: m.to, badge: '?!', color: '#f59e0b' }
      } else {
        annotation = { square: m.to, badge: '✓', color: '#22c55e' }
      }
      addedAnnotations.push(annotation)
    }
    if (addedSans.length === 0) return

    const newTimed = [...timedMoves, ...addedTimed]
    const newSanHistory = [...sanHistory, ...addedSans]
    const newFenHistory = [...fenHistory, ...addedFens]

    setFenHistory(newFenHistory)
    setSanHistory(newSanHistory)
    setTimedMoves(newTimed)
    setMoveAnnotations((prev) => [...prev, ...addedAnnotations])
    setReviewPlyIndex(null)
    setLastMove({ from: latestMove.from, to: latestMove.to })
    setActiveHint(null)
    setNudge(initialCoachingBanner ?? null)
    onStateChange?.(nextChess, newSanHistory)

    const nextEval = rollingEval

    const newlyLockedTarget = nextEval.matchedCount > matchEval.matchedCount
    const isPlayerMove =
      !singleSideColor || movesToCommit.some((m) => m.color === singleSideColor)
    let nextComboStep = lockStreakRef.current
    if (isPlayerMove) {
      if (newlyLockedTarget) {
        nextComboStep = lockStreakRef.current + 1
        lockStreakRef.current = nextComboStep
        setLockStreak(nextComboStep)
        if (nextComboStep >= 2) {
          onFlowStreak?.(nextComboStep)
        }
      } else {
        nextComboStep = 0
        lockStreakRef.current = 0
        setLockStreak(0)
      }
    }

    if (nextEval.isComplete) {
      settledRef.current = true
      setPremoveQueue([])
      const finalPlayerMoves = singleSideColor
        ? newSanHistory.filter((_, idx) => (idx % 2 === 0 ? 'w' : 'b') === singleSideColor).length
        : newSanHistory.length
      const totalMoves = finalPlayerMoves + rewindsUsed * 2
      const earnedStars =
        totalMoves <= puzzle.parMoves ? 3 : totalMoves <= puzzle.parMoves + 3 ? 2 : 1

      setEarnedCoinsOnSolve(coinReward)
      setSolved(true)
      setFinalElapsedMs(nowElapsed)
      if (!suppressVictoryFx) {
        soundEffects.playVictory()
        haptics.victory()
        fireConfetti({ particleCount: 60, spread: 70, y: 0.6 })
      } else {
        playTactileMoveAudio(
          latestMove,
          nextChess,
          newlyLockedTarget,
          Math.max(1, nextComboStep)
        )
      }
      onSolved?.({
        moves: totalMoves,
        parMoves: puzzle.parMoves,
        stars: earnedStars,
        elapsedMs: nowElapsed,
        rewinds: rewindsUsed,
        timedMoves: newTimed,
      })
      return
    }

    if (!singleSideColor && enforceSoloStakes) {
      if (nextChess.isGameOver()) {
        settledRef.current = true
        setFinalElapsedMs(nowElapsed)
        soundEffects.playDefeat()
        setFailed({
          headline: nextChess.isCheckmate() ? 'Checkmate on Board' : 'Game Over Before Blueprint',
          explanation:
            'The chess game ended before the target formation was completed. Retry to find a cleaner route.',
        })
        return
      }
      const soloFeasibility = checkTargetFeasibility(
        nextChess,
        evalPuzzle.targetMode,
        evalPuzzle.targetSpecs,
        evalPuzzle.targetFen,
        undefined,
        { allowPromotionRecovery: false }
      )
      if (!soloFeasibility.feasible) {
        settledRef.current = true
        setFinalElapsedMs(nowElapsed)
        soundEffects.playDefeat()
        setFailed({
          headline: 'Formation Broken!',
          explanation:
            soloFeasibility.reason ??
            'A required piece or pawn path can no longer reach the target formation cleanly.',
        })
        return
      }
      const soloEffAfter = newSanHistory.length + rewindsUsed * 2
      if (moveBudget && soloEffAfter >= moveBudget) {
        settledRef.current = true
        setFinalElapsedMs(nowElapsed)
        soundEffects.playDefeat()
        setFailed({
          headline: 'Out of Moves!',
          explanation: `You reached the ${moveBudget}-move budget without completing the blueprint.`,
        })
        return
      }
    }

    if (singleSideColor) {
      const oppColor: Color = singleSideColor === 'w' ? 'b' : 'w'
      const playerMovesAfter = newSanHistory.filter(
        (_, idx) => (idx % 2 === 0 ? 'w' : 'b') === singleSideColor
      ).length
      const effAfter = playerMovesAfter + rewindsUsed * 2

      const outcome = evaluateStoryOutcome({
        chess: nextChess,
        scopedPuzzle: evalPuzzle,
        playerColor: singleSideColor,
        effectiveMoves: effAfter,
        moveBudget,
        lastMoveColor: latestMove.color,
      })
      if (outcome.status === 'failed') {
        settledRef.current = true
        setPremoveQueue([])
        setFinalElapsedMs(nowElapsed)
        setFailed({ headline: outcome.headline, explanation: outcome.explanation })
        soundEffects.playDefeat()
        setNudge(null)
        return
      }

      if (
        latestMove.color === oppColor &&
        evalPuzzle.targetSpecs.some(
          (s) => s.square === latestMove.to && !nextEval.matchedSquares.includes(s.square)
        )
      ) {
        setNudge(
          `${rivalLabel ? rivalLabel : 'Your rival'} occupied your target ${latestMove.to} — capture it or chase it away!`
        )
      }
    }

    playTactileMoveAudio(
      latestMove,
      nextChess,
      newlyLockedTarget,
      Math.max(1, nextComboStep)
    )

    if (!singleSideColor && (nextChess.isCheckmate() || nextChess.isStalemate())) {
      setNudge(
        `${nextChess.isCheckmate() ? 'Checkmate' : 'Stalemate'} occurred before finishing the blueprint! Click "Rewind" to continue cleanly.`
      )
    }
  }

  // Opponent AI auto-reply in Single-Side Story Mode
  useEffect(() => {
    if (!singleSideColor || solved || failed) return
    const opponentColor: Color = singleSideColor === 'w' ? 'b' : 'w'
    if (currentChess.turn() !== opponentColor || currentChess.isGameOver()) return

    aiReplyTimerRef.current = window.setTimeout(() => {
      const reply = pickStoryOpponentReply(
        currentChess,
        evalPuzzle,
        sanHistory,
        opponentColor,
        opponentAggression
      )
      if (reply) {
        commitMovedObjects([reply])
      }
    }, 220)

    return () => {
      if (aiReplyTimerRef.current !== null) {
        window.clearTimeout(aiReplyTimerRef.current)
        aiReplyTimerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFen, solved, failed, singleSideColor, evalPuzzle, opponentAggression])

  // Auto-execute queued premove (~35ms) as soon as it becomes the player's turn
  useEffect(() => {
    if (!singleSideColor || solved || failed || settledRef.current) return
    if (premoveQueue.length === 0) return
    if (currentChess.turn() !== singleSideColor || currentChess.isGameOver()) return

    const [nextPremove, ...rest] = premoveQueue
    premoveTimerRef.current = window.setTimeout(() => {
      premoveTimerRef.current = null
      if (settledRef.current) return

      if (blockSelfBreakingMoves) {
        const check = isSelfBreakingMove(
          currentChess,
          nextPremove,
          evalPuzzle,
          singleSideColor
        )
        if (check.breaking) {
          setPremoveQueue([])
          soundEffects.playBlocked()
          setNudge(
            'Queued premove was cleared to protect your formation — choose your next move.'
          )
          return
        }
      }

      const probe = buildChessFromHistory(startFen, sanHistory)
      let validMove: Move | null = null
      try {
        validMove = probe.move({
          from: nextPremove.from,
          to: nextPremove.to,
          promotion: nextPremove.promotion,
        })
      } catch {
        validMove = null
      }

      if (!validMove) {
        setPremoveQueue([])
        soundEffects.playBlocked()
        setNudge(
          'Your queued premove was no longer legal after the opponent’s move — premoves cleared.'
        )
        return
      }

      setPremoveQueue(rest)
      executeMove(nextPremove.from, nextPremove.to, nextPremove.promotion)
    }, 35)

    return () => {
      if (premoveTimerRef.current !== null) {
        window.clearTimeout(premoveTimerRef.current)
        premoveTimerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFen, premoveQueue, singleSideColor, solved, failed, blockSelfBreakingMoves])

  const executeMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (solved || failed || settledRef.current) return
    if (singleSideColor && currentChess.turn() !== singleSideColor) return
    if (singleSideColor && blockSelfBreakingMoves) {
      const check = isSelfBreakingMove(
        currentChess,
        { from, to, promotion },
        evalPuzzle,
        singleSideColor
      )
      if (check.breaking) {
        soundEffects.playBlocked()
        haptics.blocked()
        setNudge(
          `Blocked: ${check.reason ?? 'This move irreversibly breaks your formation.'} That move would make your formation impossible — pick another move (Forgiving worlds protect you from this).`
        )
        return
      }
    }
    const temp = buildChessFromHistory(startFen, sanHistory)
    let moved: Move | null = null
    try {
      moved = temp.move({ from, to, promotion })
    } catch {
      soundEffects.playBlocked()
      haptics.blocked()
      return
    }
    if (!moved) {
      soundEffects.playBlocked()
      haptics.blocked()
      return
    }
    commitMovedObjects([moved])
  }

  const executeMoveRef = useRef(executeMove)
  executeMoveRef.current = executeMove
  const handleAttemptMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      executeMoveRef.current(from, to, promotion)
    },
    []
  )
  const handleSelectPiece = useCallback((piece: PieceSymbol | null) => {
    setSelectedPiece(piece)
  }, [])
  const handleNudge = useCallback((msg: string) => {
    setNudge(msg)
  }, [])

  const handleShowHint = () => {
    if (solved || failed || settledRef.current) return
    if (singleSideColor && currentChess.turn() !== singleSideColor) return
    const hint = singleSideColor
      ? getStoryRivalAwareHint(
          currentChess,
          evalPuzzle,
          sanHistory,
          singleSideColor,
          opponentAggression
        )
      : getNextGuidedHint(currentChess, evalPuzzle, sanHistory)
    if (!hint) return
    soundEffects.playUiClick()
    setActiveHint(hint)
    setNudge(hint.reason)
  }

  const handleDemoMove = () => {
    if (solved || failed || settledRef.current) return
    if (aiReplyTimerRef.current !== null) {
      window.clearTimeout(aiReplyTimerRef.current)
      aiReplyTimerRef.current = null
    }

    const workChess = buildChessFromHistory(startFen, sanHistory)
    let workSans = [...sanHistory]
    const queuedMoves: Move[] = []

    // If waiting on Opponent AI in single-side mode, execute AI's turn first synchronously!
    if (singleSideColor && workChess.turn() !== singleSideColor) {
      const oppColor: Color = singleSideColor === 'w' ? 'b' : 'w'
      const oppMove = pickStoryOpponentReply(
        workChess,
        evalPuzzle,
        workSans,
        oppColor,
        opponentAggression
      )
      if (oppMove) {
        const applied = workChess.move(oppMove)
        if (applied) {
          queuedMoves.push(applied)
          workSans.push(applied.san)
          const postOppEval = evaluateTargetMatch(
            workChess,
            evalPuzzle.targetFen,
            evalPuzzle.targetMode,
            evalPuzzle.targetSpecs
          )
          if (postOppEval.isComplete || workChess.isGameOver()) {
            commitMovedObjects(queuedMoves)
            return
          }
        }
      }
    }

    const hint = singleSideColor
      ? getStoryRivalAwareHint(
          workChess,
          evalPuzzle,
          workSans,
          singleSideColor,
          opponentAggression
        )
      : getNextGuidedHint(workChess, evalPuzzle, workSans)
    if (!hint) {
      if (queuedMoves.length > 0) commitMovedObjects(queuedMoves)
      return
    }
    if (hint.recommendRewind) {
      handleRewind()
      return
    }
    const playerMove = workChess.move(hint.moveSan || { from: hint.from, to: hint.to })
    if (playerMove) {
      queuedMoves.push(playerMove)
    }
    commitMovedObjects(queuedMoves)
  }

  const handleRewind = () => {
    if (fenHistory.length <= 1 || solved || failed || settledRef.current) return
    if (singleSideColor && playerMovesCount === 0) return
    if ((singleSideColor || enforceSoloStakes) && moveBudget && effectiveMoves + 1 >= moveBudget) {
      soundEffects.playBlocked()
      haptics.blocked()
      return
    }
    soundEffects.playUiClick()
    clearConfetti()
    if (aiReplyTimerRef.current !== null) {
      window.clearTimeout(aiReplyTimerRef.current)
      aiReplyTimerRef.current = null
    }
    if (premoveTimerRef.current !== null) {
      window.clearTimeout(premoveTimerRef.current)
      premoveTimerRef.current = null
    }

    let targetLen = fenHistory.length - 1
    if (singleSideColor) {
      // Step back to latest prior board where it's the player's turn
      while (targetLen > 1 && new Chess(fenHistory[targetLen - 1]).turn() !== singleSideColor) {
        targetLen--
      }
      if (singleSideColor === 'b' && targetLen === 1 && new Chess(fenHistory[0]).turn() === 'w') {
        // If rewinding right to start as Black, stay at move 1 (after White's opening) or 0 so AI opens cleanly
        targetLen = Math.min(2, fenHistory.length) - 1
      }
    }

    const trimmedFens = fenHistory.slice(0, targetLen)
    const trimmedSans = sanHistory.slice(0, Math.max(0, targetLen - 1))

    // Restore the previous move's { from, to } highlight from replayed history
    const rewoundChess = buildChessFromHistory(trimmedFens[0], trimmedSans)
    let restoredLastMove: { from: Square; to: Square } | null = null
    if (trimmedSans.length > 0) {
      const verboseHistory = rewoundChess.history({ verbose: true })
      const priorMove = verboseHistory[verboseHistory.length - 1]
      if (priorMove) {
        restoredLastMove = { from: priorMove.from, to: priorMove.to }
      }
    }

    setFenHistory(trimmedFens)
    setSanHistory(trimmedSans)
    setTimedMoves((prev) => prev.slice(0, Math.max(0, targetLen - 1)))
    setMoveAnnotations((prev) => prev.slice(0, trimmedSans.length))
    setPremoveQueue([])
    setReviewPlyIndex(null)
    setRewindsUsed((r) => r + 1)
    lockStreakRef.current = 0
    setLockStreak(0)
    setActiveHint(null)
    setLastMove(restoredLastMove)
    setNudge('Stepped back cleanly (+2 move penalty). Keep sculpting!')
    onStateChange?.(rewoundChess, trimmedSans)
  }

  const handleReset = () => {
    soundEffects.playUiClick()
    clearConfetti()
    if (aiReplyTimerRef.current !== null) {
      window.clearTimeout(aiReplyTimerRef.current)
      aiReplyTimerRef.current = null
    }
    if (premoveTimerRef.current !== null) {
      window.clearTimeout(premoveTimerRef.current)
      premoveTimerRef.current = null
    }
    settledRef.current = false
    const resetFen = customBoardPositionFen ?? new Chess().fen()
    setFenHistory([resetFen])
    setSanHistory([])
    setTimedMoves([])
    setMoveAnnotations([])
    setPremoveQueue([])
    setReviewPlyIndex(null)
    setLastMove(null)
    lockStreakRef.current = 0
    setLockStreak(0)
    setSelectedPiece(null)
    setActiveHint(null)
    if (!lockTimerOnReset) {
      setRewindsUsed(0)
      startTimeRef.current = Date.now()
      setFinalElapsedMs(null)
      setClockResetNonce((n) => n + 1)
    }
    setSolved(false)
    setFailed(null)
    setEarnedCoinsOnSolve(0)
    setAnimatedCoins(0)
    setCopiedType(null)
    setShareFeedback(null)
    setReplayIndex(null)
    setReplayPlaying(false)
    if (lockGhostOverlay) {
      setShowGhostOverlay(false)
    } else if (initialGhostOverlay !== undefined) {
      setShowGhostOverlay(initialGhostOverlay)
    }
    setNudge('Board reset to starting squares.')
    onStateChange?.(new Chess(resetFen), [])
  }

  const buildGhostPayload = (): GhostChallengePayload => ({
    seed: puzzle.seed,
    plyCount: puzzle.solutionSan.length,
    targetMode: puzzle.targetMode,
    difficulty: puzzle.difficulty,
    forgiving: puzzle.forgiving,
    solutionSan: puzzle.solutionSan,
    creatorName: playerDisplayName?.trim() || 'You (Blueprint Builder)',
    ghostMoves: timedMoves,
    parMoves: puzzle.parMoves,
    title: puzzle.title,
  })

  const matchAccuracyStats = useMemo(() => {
    const scoredAnnotations = moveAnnotations.filter((a): a is LastMoveAnnotation => a !== null)
    const brilliantCount = scoredAnnotations.filter((a) => a.badge === '!!').length
    const inaccuracyCount = scoredAnnotations.filter((a) => a.badge === '?!').length
    const extraMovesOverPar = Math.max(0, effectiveMoves - puzzle.parMoves)
    if (scoredAnnotations.length === 0) {
      const fallbackAcc = Math.max(60, Math.min(100, 100 - extraMovesOverPar * 6 - rewindsUsed * 4))
      return { accuracyPct: fallbackAcc, brilliantCount }
    }
    const totalScore = scoredAnnotations.reduce((acc, ann) => {
      if (ann.badge === '!!') return acc + 100
      if (ann.badge === '!') return acc + 96
      if (ann.badge === '✓') return acc + 94
      return acc + 62
    }, 0)
    const rawAvg = totalScore / scoredAnnotations.length
    const efficiencyPenalty = extraMovesOverPar * 2.5 + rewindsUsed * 3 + inaccuracyCount * 1.5
    const bonus = Math.min(6, brilliantCount * 2)
    const accuracyPct = Math.max(50, Math.min(100, Math.round(rawAvg - efficiencyPenalty + bonus)))
    return { accuracyPct, brilliantCount }
  }, [moveAnnotations, effectiveMoves, puzzle.parMoves, rewindsUsed])

  const buildShareCardParams = (): ShareCardParams => {
    const computedStars: 1 | 2 | 3 =
      effectiveMoves <= puzzle.parMoves ? 3 : effectiveMoves <= puzzle.parMoves + 3 ? 2 : 1
    const resolvedElapsedMs = finalElapsedMs ?? Math.max(0, Date.now() - startTimeRef.current)
    return {
      title: puzzle.title,
      openingName: puzzle.openingName,
      eco: puzzle.eco,
      modeLabel,
      targetMode: evalPuzzle.targetMode,
      moves: effectiveMoves,
      parMoves: puzzle.parMoves,
      stars: computedStars,
      elapsedMs: resolvedElapsedMs,
      streak: dailyStreak,
      targetSpecs: evalPuzzle.targetSpecs,
      matchedSquares: matchEval.matchedSquares,
      targetFen: puzzle.targetFen,
      badgeText: extraSolveBadge,
      playerName: playerDisplayName?.trim() || undefined,
      architectTitle,
      isNewPersonalBest,
      noWatermark: hasClubPass,
      accuracyPct: matchAccuracyStats.accuracyPct,
      brilliantCount: matchAccuracyStats.brilliantCount,
    }
  }

  const handleCopyChallengeLink = async () => {
    soundEffects.playUiClick()
    const url = encodeChallengeUrl(buildGhostPayload())
    const ok = await copyTextSafely(url)
    if (ok) {
      setCopiedType('ghost')
      scheduleFeedbackClear(2400)
    } else {
      setNudge(`Challenge URL ready: ${url}`)
    }
  }

  const handleShareCard = async () => {
    soundEffects.playUiClick()
    const params = buildShareCardParams()
    const result = await shareResultNatively(params)
    if (result.method === 'native-share') {
      setCopiedType('share')
      setShareFeedback(result.includedImage ? 'Shared Card!' : 'Shared!')
      scheduleFeedbackClear(2600)
    } else if (result.method === 'clipboard') {
      setCopiedType('share')
      setShareFeedback('Copied Wordle Card!')
      scheduleFeedbackClear(2600)
    } else if (result.method === 'download') {
      setCopiedType('share')
      setShareFeedback('Saved PNG Card!')
      scheduleFeedbackClear(2600)
    } else if (result.message !== 'Share cancelled.') {
      setNudge(result.text ?? buildWordleShareText(params))
    }
  }

  const handleSavePng = async () => {
    soundEffects.playUiClick()
    const ok = await downloadShareCardPng(buildShareCardParams())
    if (ok) {
      setCopiedType('png')
      scheduleFeedbackClear(2400)
    } else {
      setNudge('PNG card download is unavailable in this browser — use Share Card to copy your Wordle summary!')
    }
  }

  const replayChess = useMemo(() => {
    if (replayIndex === null) return null
    const c = new Chess(customBoardPositionFen ?? undefined)
    for (let i = 0; i < Math.min(replayIndex, sanHistory.length); i++) {
      try {
        c.move(sanHistory[i])
      } catch {
        break
      }
    }
    return c
  }, [replayIndex, sanHistory, customBoardPositionFen])

  const modeBadgeLabel =
    puzzle.targetMode === 'lit-cells'
      ? 'Zone Targets'
      : puzzle.targetMode === 'spotlight'
        ? 'Spotlight Pieces'
        : 'Full Blueprint'

  const starsCount =
    effectiveMoves <= puzzle.parMoves ? 3 : effectiveMoves <= puzzle.parMoves + 3 ? 2 : 1

  // Pair moves into classic Chess.com 2-column PGN rows
  const moveRows = useMemo(() => {
    const rows: Array<{ moveNum: number; white: string; black?: string }> = []
    for (let i = 0; i < sanHistory.length; i += 2) {
      rows.push({
        moveNum: Math.floor(i / 2) + 1,
        white: sanHistory[i],
        black: sanHistory[i + 1],
      })
    }
    return rows
  }, [sanHistory])

  // Auto-scroll move history to latest ply when new moves arrive
  useEffect(() => {
    if (moveListRef.current) {
      moveListRef.current.scrollTop = moveListRef.current.scrollHeight
    }
  }, [sanHistory.length])

  const memoHintSquares = useMemo(
    () =>
      activeHint && !activeHint.recommendRewind
        ? { from: activeHint.from, to: activeHint.to }
        : null,
    [activeHint]
  )

  // Move Timeline Replay (non-mutating view of move history)
  const isReviewingTimeline =
    reviewPlyIndex !== null && reviewPlyIndex < sanHistory.length
  const displayedPly = isReviewingTimeline ? reviewPlyIndex : sanHistory.length

  // Keyboard shortcuts: ArrowLeft/Right/Home/End = Move Replay, H = Hint, N = Play 1 Move, U = Rewind, Enter = Next Board
  shortcutRef.current = {
    solved,
    failed: Boolean(failed),
    replayOpen: replayIndex !== null,
    hideHandHoldingHints,
    canPlayNext: Boolean(solved && showPlayNextButton && onPlayNext),
    historyLen: sanHistory.length,
    displayedPly,
    isReviewingTimeline,
    stepTimeline: (nextPly: number | null) => {
      soundEffects.playUiClick()
      setReviewPlyIndex(nextPly)
    },
    showHint: handleShowHint,
    demoMove: handleDemoMove,
    rewind: handleRewind,
    playNext: () => {
      soundEffects.playUiClick()
      onPlayNext?.()
    },
  }
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      const cur = shortcutRef.current
      if (!cur || cur.replayOpen) return
      if (document.querySelector('[role="dialog"]')) return

      if (cur.historyLen > 0) {
        if (e.key === 'ArrowLeft') {
          if (cur.displayedPly > 0) {
            e.preventDefault()
            cur.stepTimeline(cur.displayedPly - 1)
          }
          return
        }
        if (e.key === 'ArrowRight') {
          if (cur.isReviewingTimeline) {
            e.preventDefault()
            const next = cur.displayedPly + 1
            cur.stepTimeline(next >= cur.historyLen ? null : next)
          }
          return
        }
        if (e.key === 'Home') {
          if (cur.displayedPly > 0) {
            e.preventDefault()
            cur.stepTimeline(0)
          }
          return
        }
        if (e.key === 'End' || (e.key === 'Escape' && cur.isReviewingTimeline)) {
          if (cur.isReviewingTimeline) {
            e.preventDefault()
            cur.stepTimeline(null)
          }
          return
        }
      }

      if (cur.canPlayNext && e.key === 'Enter') {
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
          return
        }
        e.preventDefault()
        cur.playNext()
        return
      }
      if (cur.solved || cur.failed) return
      const key = e.key.toLowerCase()
      if (key === 'h' && !cur.hideHandHoldingHints) {
        e.preventDefault()
        cur.showHint()
      } else if (key === 'n' && !cur.hideHandHoldingHints) {
        e.preventDefault()
        cur.demoMove()
      } else if (key === 'u') {
        e.preventDefault()
        cur.rewind()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const boardColumnClass = viewMode === '3d' ? BOARD_COLUMN_3D : BOARD_COLUMN_2D
  const movesRemaining = moveBudget ? Math.max(0, moveBudget - effectiveMoves) : null
  const isRewindBlockedByBudget = Boolean(
    (singleSideColor || enforceSoloStakes) && moveBudget && effectiveMoves + 1 >= moveBudget
  )
  const displayedChess = useMemo(
    () =>
      isReviewingTimeline
        ? buildChessFromHistory(startFen, sanHistory.slice(0, reviewPlyIndex))
        : currentChess,
    [isReviewingTimeline, startFen, sanHistory, reviewPlyIndex, currentChess]
  )
  const displayedLastMove = useMemo(() => {
    if (!isReviewingTimeline) return lastMove
    if (reviewPlyIndex === 0) return null
    const hist = displayedChess.history({ verbose: true })
    const latest = hist[hist.length - 1]
    return latest ? { from: latest.from, to: latest.to } : null
  }, [isReviewingTimeline, lastMove, reviewPlyIndex, displayedChess])
  const displayedAnnotation: LastMoveAnnotation | null = isReviewingTimeline
    ? reviewPlyIndex > 0
      ? (moveAnnotations[reviewPlyIndex - 1] ?? null)
      : null
    : (moveAnnotations[moveAnnotations.length - 1] ?? null)

  return (
    <div className="space-y-3">
      {/* Compact Studio Match Bar (Title + Controls + Inline Strategy) */}
      <div className="rc-card px-3 sm:px-3.5 py-2.5 space-y-2 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            {puzzle.eco && (
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#21201d] text-[#81b64c] border border-[#3d3b38]">
                {puzzle.eco}
              </span>
            )}
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate max-w-full">
              {puzzle.title}
            </h2>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
              {modeBadgeLabel}
            </span>
            {puzzle.forgiving && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#81b64c]/20 text-[#a3d160] border border-[#81b64c]/40">
                Forgiving
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <ViewModeToggle value={viewMode} onChange={onChangeViewMode} size="sm" />

            {/* Ghost Blueprint Overlay Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={effectiveGhostOverlay}
              disabled={lockGhostOverlay}
              title={
                lockGhostOverlay
                  ? 'Ghost overlay is locked off in Blindfold mode'
                  : 'Toggle target ghost silhouettes on the board'
              }
              onClick={() => {
                if (lockGhostOverlay) return
                soundEffects.playUiClick()
                const next = !showGhostOverlay
                setShowGhostOverlay(next)
                onToggleGhostDefault?.(next)
              }}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition touch-manipulation ${
                lockGhostOverlay
                  ? 'bg-[#21201d] text-stone-500 border-[#3d3b38] opacity-65 cursor-not-allowed'
                  : effectiveGhostOverlay
                    ? 'bg-sky-500/15 text-sky-200 border-sky-400/50 cursor-pointer'
                    : 'bg-[#21201d] text-stone-300 border-[#3d3b38] hover:border-stone-500 cursor-pointer'
              }`}
            >
              {lockGhostOverlay ? (
                <Lock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              ) : (
                <span
                  className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full transition-colors ${
                    effectiveGhostOverlay ? 'bg-sky-400' : 'bg-stone-600'
                  }`}
                >
                  <span
                    className={`inline-block h-2.5 w-2.5 transform rounded-full bg-white transition-transform ${
                      effectiveGhostOverlay ? 'translate-x-3' : 'translate-x-0.5'
                    }`}
                  />
                </span>
              )}
              <span>{lockGhostOverlay ? 'Blindfold' : 'Ghost overlay'}</span>
            </button>

            <div
              className={`inline-flex items-center min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums ${
                effectiveMoves <= puzzle.parMoves
                  ? 'bg-[#81b64c]/15 border-[#81b64c]/45 text-[#a3d160]'
                  : 'bg-amber-500/15 border-amber-400/45 text-amber-300'
              }`}
            >
              Moves&nbsp;<strong>{effectiveMoves}</strong>&nbsp;/ Par {puzzle.parMoves}
            </div>

            {(singleSideColor || enforceSoloStakes) && movesRemaining !== null && (
              <div
                data-testid="move-budget-chip"
                className={`inline-flex items-center min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums font-bold ${
                  movesRemaining <= 2
                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-200 animate-pulse'
                    : 'bg-[#21201d] border-[#4a4742] text-stone-200'
                }`}
              >
                {movesRemaining} moves left
              </div>
            )}

            <LiveElapsedClock
              startTimeRef={startTimeRef}
              running={!solved && !failed}
              resetNonce={clockResetNonce}
              frozenMs={finalElapsedMs}
            />
          </div>
        </div>

        {puzzle.strategySummary && (
          <button
            type="button"
            onClick={() => setStrategyExpanded((v) => !v)}
            aria-expanded={strategyExpanded}
            className="w-full text-left flex items-start gap-1.5 text-xs text-stone-300 pt-1.5 border-t border-[#3d3b38]/60 hover:text-stone-100 transition cursor-pointer touch-manipulation"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#81b64c] shrink-0 mt-0.5" />
            <div className={`flex-1 min-w-0 ${strategyExpanded ? 'leading-relaxed' : 'line-clamp-1'}`}>
              <strong className="text-stone-100">
                {puzzle.openingName ?? puzzle.title} Strategy:{' '}
              </strong>
              <span>{puzzle.strategySummary}</span>
            </div>
            <span className="shrink-0 text-stone-400 mt-0.5">
              {strategyExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </span>
          </button>
        )}
      </div>

      {/* Outcome Banners directly under the compact match bar so wins & fails are immediately visible without scrolling */}
      <div ref={outcomeBannerRef}>
        {solved && (() => {
          const displayEarnedCoins = coinReward > 0 ? coinReward : earnedCoinsOnSolve
          const shownCoins = shouldSkipCoinRollup() ? displayEarnedCoins : animatedCoins
          const victoryPraise = getVictoryPraise(starsCount, rewindsUsed, puzzle.id)
          const solvedElapsedSec = ((finalElapsedMs ?? 0) / 1000).toFixed(1)
          if (suppressVictoryFx) {
            return (
              <div
                data-testid="stage-solved-banner"
                className="rounded-xl bg-[#262522] border border-[#4a4742] px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-[#a3d160] shrink-0" />
                  <div className="text-xs text-stone-200 tabular-nums">
                    <strong className="text-white">Board Completed</strong> · {effectiveMoves} moves
                    (Par {puzzle.parMoves}) · {solvedElapsedSec}s
                    {extraSolveBadge ? ` · ${extraSolveBadge}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="share-card-button"
                    onClick={handleShareCard}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-stone-100 border border-[#4a4742] text-xs font-semibold transition cursor-pointer touch-manipulation"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {copiedType === 'share' && shareFeedback ? shareFeedback : 'Share Card'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEffects.playUiClick()
                      setReplayIndex(0)
                      setReplayPlaying(true)
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-stone-100 border border-[#4a4742] text-xs font-semibold transition cursor-pointer touch-manipulation"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Watch Speed Replay
                  </button>
                </div>
              </div>
            )
          }
          return (
            <div
              data-testid="stage-solved-banner"
              className="rounded-xl bg-[#302e2b] border-2 border-[#81b64c] p-4 sm:p-5 shadow-2xl space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#81b64c]/20 border border-[#81b64c]/50 flex items-center justify-center text-[#a3d160] shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-extrabold text-white">
                        Blueprint Recreated! {'★'.repeat(starsCount)}
                        <span className="text-stone-600">{'★'.repeat(3 - starsCount)}</span>
                      </h3>
                      {isNewPersonalBest && (
                        <span
                          data-testid="new-pb-badge"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-stone-950 border border-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.45)]"
                        >
                          ★ NEW PERSONAL BEST!
                        </span>
                      )}
                      {architectTitle && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#81b64c]/15 text-[#c8ea94] border border-[#81b64c]/40">
                          {architectTitle}
                        </span>
                      )}
                      <span
                        data-testid="victory-accuracy-badge"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-500/20 text-teal-200 border border-teal-400/45 tabular-nums"
                      >
                        💎 {matchAccuracyStats.accuracyPct}% Accuracy
                        {matchAccuracyStats.brilliantCount > 0
                          ? ` · ${matchAccuracyStats.brilliantCount}!!`
                          : ''}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#c8ea94]">
                      {victoryPraise}
                    </p>
                    <p className="text-xs text-stone-300 tabular-nums">
                      Completed in {effectiveMoves} moves (Par {puzzle.parMoves}) ·{' '}
                      {solvedElapsedSec}s
                      {displayEarnedCoins > 0
                        ? ` · +${shownCoins} Blueprint Coins!`
                        : ''}
                      {extraSolveBadge ? ` · ${extraSolveBadge}` : ''}
                    </p>
                  </div>
                </div>

                {showPlayNextButton && onPlayNext && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEffects.playUiClick()
                      onPlayNext()
                    }}
                    className="chess-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 py-2.5 rounded-lg text-sm cursor-pointer touch-manipulation"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{playNextLabel}</span>
                    <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] leading-none rounded bg-black/25 border border-white/25 font-mono">
                      Enter
                    </kbd>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="share-card-button"
                  onClick={handleShareCard}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#81b64c]/20 hover:bg-[#81b64c]/30 text-[#b9e07c] border border-[#81b64c]/55 text-xs font-bold transition cursor-pointer touch-manipulation"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {copiedType === 'share' && shareFeedback ? shareFeedback : 'Share Card'}
                </button>

                <button
                  type="button"
                  data-testid="save-png-button"
                  onClick={handleSavePng}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-stone-100 border border-[#4a4742] text-xs font-semibold transition cursor-pointer touch-manipulation"
                >
                  <Download className="w-3.5 h-3.5" />
                  {copiedType === 'png' ? 'Saved PNG!' : 'Save PNG'}
                </button>

                <button
                  type="button"
                  onClick={handleCopyChallengeLink}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/40 text-xs font-semibold transition cursor-pointer touch-manipulation"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {copiedType === 'ghost' ? 'Copied Ghost Link!' : 'Create "Beat My Ghost" Link'}
                </button>

                {onStartGhostRace && (
                  <button
                    type="button"
                    onClick={() => {
                      const payload = buildGhostPayload()
                      handleReset()
                      onStartGhostRace(payload)
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/30 text-fuchsia-200 border border-fuchsia-500/40 text-xs font-semibold transition cursor-pointer touch-manipulation"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    Race Your Own Ghost
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    setReplayIndex(0)
                    setReplayPlaying(true)
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-stone-100 border border-[#4a4742] text-xs font-semibold transition cursor-pointer touch-manipulation"
                >
                  <Play className="w-3.5 h-3.5" />
                  Watch Speed Replay
                </button>
              </div>
            </div>
          )
        })()}

        {failed && (
          <div
            data-testid="stage-failed-banner"
            className="rounded-xl bg-rose-950/60 border-2 border-rose-500/80 p-4 sm:p-5 shadow-2xl flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-500/25 border border-rose-400/50 flex items-center justify-center text-rose-300 shrink-0">
                <XCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-white">{failed.headline}</h3>
                <p className="text-xs text-rose-100/90 mt-0.5 max-w-2xl">
                  {failed.explanation}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="retry-stage-button"
              onClick={handleReset}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-sm shadow transition cursor-pointer touch-manipulation"
            >
              <RotateCcw className="w-4 h-4" />
              Retry Stage
            </button>
          </div>
        )}
      </div>

      {/* Incoming Ghost Race Bar */}
      {incomingGhostChallenge && (
        <GhostRaceStatusBar
          challenge={incomingGhostChallenge}
          startTimeRef={startTimeRef}
          running={!solved && !failed}
          resetNonce={clockResetNonce}
          solved={solved}
        />
      )}

      {/* Feasibility Warning Banner (forgiving shared-board modes only) */}
      {!singleSideColor && !enforceSoloStakes && !customBoardPositionFen && !feasibility.feasible && !solved && !failed && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
          <span>
            <strong>Heads up:</strong> {feasibility.reason} You can step back cleanly anytime.
          </span>
          <button
            type="button"
            disabled={fenHistory.length <= 1}
            onClick={handleRewind}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-400 text-stone-950 font-bold hover:bg-amber-300 disabled:opacity-40 transition cursor-pointer touch-manipulation"
          >
            Undo Last Move
          </button>
        </div>
      )}

      {/* Split Studio Workspace: Large Play Board (Left) + Reference & Moves Sidebar (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Play Board Column */}
        <div className="lg:col-span-8 flex flex-col items-center gap-2">
          {/* Mobile (< lg) Target Blueprint Peek Bar right above the Play Board */}
          {!hideTargetBoard && (
            <div className={`lg:hidden ${boardColumnClass} rc-card overflow-hidden`}>
              <button
                type="button"
                data-testid="mobile-target-peek-toggle"
                aria-expanded={mobileTargetPeekOpen}
                onClick={() => {
                  soundEffects.playUiClick()
                  setMobileTargetPeekOpen((v) => !v)
                }}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer touch-manipulation hover:bg-[#302e2b]/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Eye className="w-4 h-4 text-[#81b64c] shrink-0" />
                  <span className="font-bold text-white truncate">
                    Target Blueprint · {matchEval.matchedCount}/{matchEval.totalCount}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-16 h-1.5 rounded-full bg-[#21201d] overflow-hidden">
                    <div
                      className="h-full bg-[#81b64c] transition-all duration-300"
                      style={{ width: `${Math.round(matchEval.proximityRatio * 100)}%` }}
                    />
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#81b64c]/20 text-[#a3d160] border border-[#81b64c]/40 font-bold text-[11px]">
                    {mobileTargetPeekOpen ? 'Hide' : 'Peek'}
                    {mobileTargetPeekOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </div>
              </button>

              {mobileTargetPeekOpen && (
                <div
                  data-testid="mobile-target-peek-panel"
                  className="px-3 pb-3 pt-2 border-t border-[#3d3b38]/70 flex flex-col items-center gap-2 bg-[#1c1b19]/50"
                >
                  <div className="w-full flex items-center justify-between text-[11px] gap-2">
                    <span className="text-stone-300 font-semibold">
                      Target Board to Recreate
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEffects.playUiClick()
                        setShowPureReferenceOnly((v) => !v)
                      }}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#21201d] hover:bg-[#302e2b] border border-[#3d3b38] text-stone-300 hover:text-[#a3d160] font-semibold cursor-pointer touch-manipulation transition"
                    >
                      {showPureReferenceOnly ? 'Show Target Rings' : 'Pure Clean Board'}
                    </button>
                  </div>
                  <ChessBoardView
                    chess={targetChess}
                    interactive={false}
                    orientation={singleSideColor ?? 'w'}
                    skinId={skinId}
                    whiteSkinId={singleSideColor === 'b' ? (opponentSkinId ?? skinId) : skinId}
                    blackSkinId={singleSideColor === 'b' ? skinId : (opponentSkinId ?? skinId)}
                    boardThemeId={boardThemeId}
                    vfxId={vfxId}
                    viewMode={viewMode}
                    flatIn3D={true}
                    showGhostOverlay={false}
                    highlightSpecsOnly={!showPureReferenceOnly}
                    targetMode={evalPuzzle.targetMode}
                    targetSpecs={evalPuzzle.targetSpecs}
                    matchedSquares={matchEval.matchedSquares}
                    sizeClass="w-full max-w-[270px]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Top Player Plate */}
          {(() => {
            const topColor: Color = singleSideColor === 'b' ? 'w' : 'b'
            const bottomColor: Color = singleSideColor === 'b' ? 'b' : 'w'
            const whiteSideSkin: PieceSkinId =
              singleSideColor === 'b' ? (opponentSkinId ?? skinId) : skinId
            const blackSideSkin: PieceSkinId =
              singleSideColor === 'b' ? skinId : (opponentSkinId ?? skinId)
            const isTopTurn = currentChess.turn() === topColor && !solved && !failed
            const isBottomTurn = currentChess.turn() === bottomColor && !solved && !failed
            return (
              <>
                <div className={`${boardColumnClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38]`}>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded-sm border shrink-0 ${
                        topColor === 'w'
                          ? 'bg-white border-stone-400'
                          : 'bg-[#2f2d2a] border-stone-500'
                      }`}
                    />
                    {singleSideColor ? (
                      <>
                        {rivalLabel ? (
                          <span
                            data-testid="rival-level-badge"
                            className="text-xs font-bold text-stone-100 truncate"
                          >
                            {rivalLabel}
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-stone-100">
                            Rival
                          </span>
                        )}
                        <span className="text-[10px] font-semibold text-stone-400">
                          ({topColor === 'w' ? 'White' : 'Black'})
                        </span>
                      </>
                    ) : (
                      <span className="text-xs font-bold text-stone-200">
                        Black
                      </span>
                    )}
                    {isTopTurn && (
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)] animate-pulse shrink-0"
                      />
                    )}
                    <CapturedPiecesStrip
                      chess={currentChess}
                      side={topColor}
                      whiteSkinId={whiteSideSkin}
                      blackSkinId={blackSideSkin}
                    />
                  </div>
                  {isTopTurn && (
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/40">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-300 animate-pulse" />
                      {singleSideColor ? 'Thinking…' : 'Black to Move'}
                    </span>
                  )}
                </div>

                <ChessBoardView
                  chess={displayedChess}
                  interactive={!solved && !failed && !isReviewingTimeline}
                  orientation={singleSideColor ?? 'w'}
                  skinId={skinId}
                  whiteSkinId={whiteSideSkin}
                  blackSkinId={blackSideSkin}
                  boardThemeId={boardThemeId}
                  vfxId={vfxId}
                  viewMode={viewMode}
                  showGhostOverlay={effectiveGhostOverlay}
                  targetMode={evalPuzzle.targetMode}
                  targetSpecs={evalPuzzle.targetSpecs}
                  matchedSquares={matchEval.matchedSquares}
                  hintSquares={isReviewingTimeline ? null : memoHintSquares}
                  lastMove={displayedLastMove}
                  lastMoveAnnotation={displayedAnnotation}
                  flowStreak={lockStreak}
                  premoves={isReviewingTimeline ? [] : premoveQueue}
                  premoveColor={
                    !solved && !failed && !isReviewingTimeline
                      ? (singleSideColor ?? null)
                      : null
                  }
                  onQueuePremove={handleQueuePremove}
                  onClearPremoves={handleClearPremoves}
                  onSelectPiece={handleSelectPiece}
                  onAttemptMove={handleAttemptMove}
                  onNudge={handleNudge}
                  sizeClass={boardColumnClass}
                />

                {/* Bottom Player Plate */}
                <div className={`${boardColumnClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38]`}>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded-sm border shrink-0 ${
                        bottomColor === 'w'
                          ? 'bg-white border-stone-400'
                          : 'bg-[#2f2d2a] border-stone-500'
                      }`}
                    />
                    <span className="text-xs font-bold text-stone-100">
                      {singleSideColor
                        ? `You (${bottomColor === 'w' ? 'White' : 'Black'})`
                        : 'White'}
                    </span>
                    {isBottomTurn && (
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-[#81b64c] shadow-[0_0_8px_rgba(129,182,76,0.85)] animate-pulse shrink-0"
                      />
                    )}
                    <CapturedPiecesStrip
                      chess={displayedChess}
                      side={bottomColor}
                      whiteSkinId={whiteSideSkin}
                      blackSkinId={blackSideSkin}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    {displayedChess.inCheck() && (
                      <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                        IN CHECK
                      </span>
                    )}
                    {isBottomTurn && (
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#81b64c]/20 text-[#c8ea94] border border-[#81b64c]/45">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#a3d160]" />
                        {singleSideColor ? 'Your Turn' : 'White to Move'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Compact Move Timeline Replay Bar (live & post-match, non-mutating) */}
                {sanHistory.length > 0 && (
                  <div
                    data-testid="move-replay-bar"
                    className={`${boardColumnClass} flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#21201d] border ${
                      isReviewingTimeline
                        ? 'border-sky-400/55 ring-1 ring-sky-400/25'
                        : 'border-[#3d3b38]'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid="replay-first"
                        aria-label="First move"
                        disabled={displayedPly <= 0}
                        onClick={() => {
                          soundEffects.playUiClick()
                          setReviewPlyIndex(0)
                        }}
                        className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-md bg-[#302e2b] hover:bg-[#3d3b38] disabled:opacity-35 text-stone-200 border border-[#4a4742] transition cursor-pointer touch-manipulation"
                      >
                        <ChevronsLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="replay-prev"
                        aria-label="Previous move"
                        disabled={displayedPly <= 0}
                        onClick={() => {
                          soundEffects.playUiClick()
                          setReviewPlyIndex(Math.max(0, displayedPly - 1))
                        }}
                        className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-md bg-[#302e2b] hover:bg-[#3d3b38] disabled:opacity-35 text-stone-200 border border-[#4a4742] transition cursor-pointer touch-manipulation"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="replay-next"
                        aria-label="Next move"
                        disabled={!isReviewingTimeline}
                        onClick={() => {
                          soundEffects.playUiClick()
                          const next = displayedPly + 1
                          setReviewPlyIndex(next >= sanHistory.length ? null : next)
                        }}
                        className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-md bg-[#302e2b] hover:bg-[#3d3b38] disabled:opacity-35 text-stone-200 border border-[#4a4742] transition cursor-pointer touch-manipulation"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="replay-last"
                        aria-label="Latest move"
                        disabled={!isReviewingTimeline}
                        onClick={() => {
                          soundEffects.playUiClick()
                          setReviewPlyIndex(null)
                        }}
                        className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-md bg-[#302e2b] hover:bg-[#3d3b38] disabled:opacity-35 text-stone-200 border border-[#4a4742] transition cursor-pointer touch-manipulation"
                      >
                        <ChevronsRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        data-testid="replay-counter"
                        className="text-[11px] font-mono tabular-nums font-semibold text-stone-300"
                      >
                        Move {displayedPly} / {sanHistory.length}
                      </span>
                      {isReviewingTimeline && (
                        <button
                          type="button"
                          data-testid="replay-live"
                          onClick={() => {
                            soundEffects.playUiClick()
                            setReviewPlyIndex(null)
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#81b64c]/20 hover:bg-[#81b64c]/35 text-[#c8ea94] border border-[#81b64c]/55 text-[11px] font-bold transition cursor-pointer touch-manipulation"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#a3d160]" />
                          Live
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )
          })()}

          {/* Plain-English Movement Coach & Nudges */}
          <div className={`${boardColumnClass} space-y-2`}>
            {selectedPiece && (
              <div className="rounded-lg bg-[#21201d] border border-sky-500/35 px-3.5 py-2 text-xs text-sky-100 flex items-start gap-2">
                <HelpCircle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <span>{getPieceMovementGuide(selectedPiece)}</span>
              </div>
            )}
            {nudge && (
              <div className="rounded-lg bg-[#302e2b] border border-[#4a4742] pl-3.5 pr-1.5 py-1.5 text-xs text-stone-200 flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="flex-1 py-0.5">{nudge}</span>
                <button
                  type="button"
                  onClick={() => setNudge(null)}
                  aria-label="Dismiss tip"
                  className="ml-auto shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[#3d3b38] text-stone-400 hover:text-white transition cursor-pointer touch-manipulation"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Controls */}
          <div
            className={`${boardColumnClass} grid gap-2 ${
              hideHandHoldingHints ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
            }`}
          >
            {!hideHandHoldingHints && (
              <>
                <button
                  type="button"
                  title="Show Hint (H)"
                  onClick={handleShowHint}
                  disabled={solved || Boolean(failed)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 text-amber-200 border border-amber-500/35 text-xs font-semibold transition cursor-pointer touch-manipulation"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  Show Hint
                  <kbd className="hidden sm:inline-block px-1 py-0.5 text-[10px] leading-none rounded bg-black/30 border border-amber-400/30 font-mono">
                    H
                  </kbd>
                </button>
                <button
                  type="button"
                  title="Play 1 Move (N)"
                  onClick={handleDemoMove}
                  disabled={solved || Boolean(failed)}
                  className="chess-btn-primary inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg disabled:opacity-40 text-xs cursor-pointer touch-manipulation"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Play 1 Move
                  <kbd className="hidden sm:inline-block px-1 py-0.5 text-[10px] leading-none rounded bg-black/25 border border-white/25 font-mono">
                    N
                  </kbd>
                </button>
              </>
            )}
            <button
              type="button"
              title="Rewind 1 move (+2 move penalty) (U)"
              onClick={handleRewind}
              disabled={
                fenHistory.length <= 1 ||
                Boolean(singleSideColor && playerMovesCount === 0) ||
                solved ||
                Boolean(failed) ||
                isRewindBlockedByBudget
              }
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] disabled:opacity-40 text-stone-200 border border-[#4a4742] text-xs font-semibold transition cursor-pointer touch-manipulation"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Rewind</span>
              <span className="text-[10px] font-mono text-amber-300/80">(+2)</span>
              <kbd className="hidden sm:inline-block px-1 py-0.5 text-[10px] leading-none rounded bg-black/30 border border-[#4a4742] font-mono">
                U
              </kbd>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] text-stone-200 border border-[#4a4742] text-xs font-semibold transition cursor-pointer touch-manipulation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Side Column: Target Blueprint + Progress + 2-Column Moves + Extra Panel */}
        <div className="lg:col-span-4 space-y-3">
          {/* Progress Card */}
          <div className="rc-card p-3.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-bold text-white">
                {singleSideColor
                  ? `Your Formation: ${matchEval.matchedCount} / ${matchEval.totalCount}`
                  : `Blueprint Match: ${matchEval.matchedCount} / ${matchEval.totalCount}`}
              </span>
              <span className="font-mono tabular-nums font-bold text-[#a3d160]">
                {matchEval.proximityPoints} / 1000 pts
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#21201d] overflow-hidden">
              <div
                className="h-full bg-[#81b64c] transition-all duration-300"
                style={{ width: `${Math.round(matchEval.proximityRatio * 100)}%` }}
              />
            </div>
          </div>

          {/* Pure Target Blueprint Board (kept side-by-side on desktop; mobile uses the Peek Bar above the Play Board) */}
          {!hideTargetBoard && (
            <div className="hidden lg:flex rc-card p-3.5 flex-col items-center gap-2.5">
              <div className="w-full flex items-center justify-between text-xs gap-2">
                <div>
                  <div className="font-bold text-white">Target Board to Recreate</div>
                  {viewMode === '3d' && (
                    <div className="text-[11px] text-stone-400">
                      Top-down blueprint view
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    setShowPureReferenceOnly((v) => !v)
                  }}
                  className="min-h-[36px] text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#21201d] hover:bg-[#302e2b] border border-[#3d3b38] text-stone-300 hover:text-[#a3d160] cursor-pointer shrink-0 transition touch-manipulation"
                >
                  {showPureReferenceOnly ? 'Show Target Rings' : 'Pure Clean Board'}
                </button>
              </div>

              <ChessBoardView
                chess={targetChess}
                interactive={false}
                orientation={singleSideColor ?? 'w'}
                skinId={skinId}
                whiteSkinId={singleSideColor === 'b' ? (opponentSkinId ?? skinId) : skinId}
                blackSkinId={singleSideColor === 'b' ? skinId : (opponentSkinId ?? skinId)}
                boardThemeId={boardThemeId}
                vfxId={vfxId}
                viewMode={viewMode}
                flatIn3D={true}
                showGhostOverlay={false}
                highlightSpecsOnly={!showPureReferenceOnly}
                targetMode={evalPuzzle.targetMode}
                targetSpecs={evalPuzzle.targetSpecs}
                matchedSquares={matchEval.matchedSquares}
                sizeClass="w-full max-w-[330px]"
              />
            </div>
          )}

          {extraRightPanel}

          {/* 2-Column Moves Played Table */}
          <div className="rc-card p-3.5">
            <div className="flex items-center justify-between text-xs font-bold text-white mb-2">
              <span className="tabular-nums">Moves Played ({sanHistory.length})</span>
              {rewindsUsed > 0 && (
                <span className="text-amber-300 text-[11px] tabular-nums">
                  +{rewindsUsed * 2} rewind penalty
                </span>
              )}
            </div>
            {moveRows.length === 0 ? (
              <p className="text-xs text-stone-400">
                {singleSideColor === 'b'
                  ? `${rivalLabel ? rivalLabel : 'Your rival'} opens first as White — then tap or drag any Black piece from the bottom.`
                  : singleSideColor === 'w'
                    ? `Tap or drag any White piece to begin — ${rivalLabel ? rivalLabel : 'your rival'} will answer as Black.`
                    : 'Tap or drag any White piece to begin.'}
              </p>
            ) : (
              <div
                ref={moveListRef}
                className="max-h-40 overflow-y-auto rounded-lg border border-[#3d3b38] bg-[#21201d] divide-y divide-[#2d2b28] text-xs font-mono"
              >
                {moveRows.map((row, idx) => {
                  const whitePlyIdx = idx * 2
                  const blackPlyIdx = idx * 2 + 1
                  const activePlyIdx = displayedPly - 1
                  return (
                    <div key={row.moveNum} className="grid grid-cols-12 px-2.5 py-1.5 items-center">
                      <span className="col-span-2 text-stone-500">{row.moveNum}.</span>
                      <button
                        type="button"
                        onClick={() => {
                          soundEffects.playUiClick()
                          const targetPly = whitePlyIdx + 1
                          setReviewPlyIndex(targetPly >= sanHistory.length ? null : targetPly)
                        }}
                        className={`col-span-5 text-left text-white font-semibold px-1 py-0.5 rounded hover:bg-[#302e2b] cursor-pointer transition ${
                          whitePlyIdx === activePlyIdx ? 'bg-[#81b64c]/25' : ''
                        }`}
                      >
                        {row.white}
                      </button>
                      {row.black ? (
                        <button
                          type="button"
                          onClick={() => {
                            soundEffects.playUiClick()
                            const targetPly = blackPlyIdx + 1
                            setReviewPlyIndex(targetPly >= sanHistory.length ? null : targetPly)
                          }}
                          className={`col-span-5 text-left text-stone-300 px-1 py-0.5 rounded hover:bg-[#302e2b] cursor-pointer transition ${
                            blackPlyIdx === activePlyIdx ? 'bg-[#81b64c]/25 text-white font-semibold' : ''
                          }`}
                        >
                          {row.black}
                        </button>
                      ) : (
                        <span className="col-span-5 px-1 py-0.5" />
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 10-Second Speed Replay Modal */}
      {replayIndex !== null && replayChess && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Speed Replay"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              soundEffects.playUiClick()
              setReplayIndex(null)
              setReplayPlaying(false)
            }
          }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#302e2b] border border-[#4a4742] rounded-xl p-4 sm:p-5 max-w-md w-full max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-white">Speed Replay</h4>
                <p className="text-xs text-stone-400">
                  Move {replayIndex} of {sanHistory.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setReplayIndex(null)
                  setReplayPlaying(false)
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-xs font-semibold text-stone-200 cursor-pointer touch-manipulation"
              >
                Close
              </button>
            </div>

            <div className="flex justify-center">
              <ChessBoardView
                chess={replayChess}
                interactive={false}
                orientation={singleSideColor ?? 'w'}
                skinId={skinId}
                whiteSkinId={singleSideColor === 'b' ? (opponentSkinId ?? skinId) : skinId}
                blackSkinId={singleSideColor === 'b' ? skinId : (opponentSkinId ?? skinId)}
                boardThemeId={boardThemeId}
                vfxId={vfxId}
                viewMode={viewMode}
                flatIn3D={true}
                showGhostOverlay={!lockGhostOverlay}
                targetMode={evalPuzzle.targetMode}
                targetSpecs={evalPuzzle.targetSpecs}
                sizeClass="w-full max-w-[330px]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  if (!replayPlaying && replayIndex >= sanHistory.length) {
                    setReplayIndex(0)
                    setReplayPlaying(true)
                  } else {
                    setReplayPlaying((p) => !p)
                  }
                }}
                className="chess-btn-primary inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-lg text-xs cursor-pointer touch-manipulation"
              >
                {replayPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {replayPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setReplayIndex(0)
                  setReplayPlaying(true)
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-lg bg-[#21201d] text-stone-200 font-semibold text-xs border border-[#4a4742] cursor-pointer touch-manipulation"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restart Replay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
})
