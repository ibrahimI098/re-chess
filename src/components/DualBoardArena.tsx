import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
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
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { getBoardTheme, getPieceSkin } from '../config/cosmetics'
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
import {
  buildWordleShareText,
  downloadShareCardPng,
  shareResultNatively,
  type ShareCardParams,
} from '../utils/shareCardGenerator'
import { ChessBoardView } from './ChessBoardView'
import { ViewModeToggle } from './ViewModeToggle'

const BOARD_COLUMN_2D = 'w-full max-w-[min(660px,calc(100vh-11rem))]'
const BOARD_COLUMN_3D = 'w-full max-w-[780px]'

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
}

export function DualBoardArena({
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
}: DualBoardArenaProps) {
  const initialFen = customBoardPositionFen ?? new Chess().fen()
  const [fenHistory, setFenHistory] = useState<string[]>([initialFen])
  const [sanHistory, setSanHistory] = useState<string[]>([])
  const [timedMoves, setTimedMoves] = useState<TimedMove[]>([])
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null)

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
  const aiReplyTimerRef = useRef<number | null>(null)
  const moveListRef = useRef<HTMLDivElement | null>(null)
  const outcomeBannerRef = useRef<HTMLDivElement | null>(null)
  const shortcutRef = useRef<{
    solved: boolean
    failed: boolean
    hideHandHoldingHints: boolean
    showHint: () => void
    demoMove: () => void
    rewind: () => void
  } | null>(null)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [solved, setSolved] = useState(false)
  const [failed, setFailed] = useState<{ headline: string; explanation: string } | null>(null)
  const [earnedCoinsOnSolve, setEarnedCoinsOnSolve] = useState(0)
  const [copiedType, setCopiedType] = useState<'share' | 'ghost' | 'png' | null>(null)
  const [shareFeedback, setShareFeedback] = useState<string | null>(null)

  const [replayIndex, setReplayIndex] = useState<number | null>(null)
  const [replayPlaying, setReplayPlaying] = useState(false)

  const [ghostProgressCount, setGhostProgressCount] = useState(0)
  const [ghostFinishedMs, setGhostFinishedMs] = useState<number | null>(null)

  const effectiveGhostOverlay = lockGhostOverlay ? false : showGhostOverlay
  const boardSurface = getBoardTheme(boardThemeId).surface

  const evalPuzzle = useMemo(
    () => (singleSideColor ? getPlayerScopedPuzzle(puzzle, singleSideColor) : puzzle),
    [puzzle, singleSideColor]
  )

  useEffect(() => {
    clearConfetti()
    if (aiReplyTimerRef.current !== null) {
      window.clearTimeout(aiReplyTimerRef.current)
      aiReplyTimerRef.current = null
    }
    const startFen = customBoardPositionFen ?? new Chess().fen()
    setFenHistory([startFen])
    setSanHistory([])
    setTimedMoves([])
    setLastMove(null)
    setSelectedPiece(null)
    setNudge(initialCoachingBanner ?? null)
    setActiveHint(null)
    setRewindsUsed(0)
    setElapsedMs(0)
    setSolved(false)
    setFailed(null)
    setEarnedCoinsOnSolve(0)
    setCopiedType(null)
    setShareFeedback(null)
    setStrategyExpanded(false)
    setReplayIndex(null)
    setReplayPlaying(false)
    setGhostProgressCount(0)
    setGhostFinishedMs(null)
    if (lockGhostOverlay) {
      setShowGhostOverlay(false)
    } else if (initialGhostOverlay !== undefined) {
      setShowGhostOverlay(initialGhostOverlay)
    }
    startTimeRef.current = Date.now()
    onStateChange?.(new Chess(startFen), [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle.id, initialCoachingBanner, incomingGhostChallenge, externalResetNonce, customBoardPositionFen, singleSideColor])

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
    }
  }, [])

  useEffect(() => {
    if (solved || failed) return
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current)
    }, 250)
    return () => window.clearInterval(timer)
  }, [solved, failed])

  useEffect(() => {
    if (solved || failed) {
      outcomeBannerRef.current?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'nearest',
      })
    }
  }, [solved, failed])

  useEffect(() => {
    if (!incomingGhostChallenge) return
    const total = incomingGhostChallenge.ghostMoves.length
    if (total === 0) return

    let count = 0
    for (const gm of incomingGhostChallenge.ghostMoves) {
      if (elapsedMs >= gm.ms) count++
    }
    setGhostProgressCount(count)
    if (count >= total && ghostFinishedMs === null) {
      setGhostFinishedMs(incomingGhostChallenge.ghostMoves[total - 1].ms)
    }
  }, [elapsedMs, incomingGhostChallenge, ghostFinishedMs])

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
        soundEffects.playUiClick()
        setReplayIndex(null)
        setReplayPlaying(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [replayIndex])

  const currentFen = fenHistory[fenHistory.length - 1]
  const currentChess = useMemo(() => new Chess(currentFen), [currentFen])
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

  const feasibility = useMemo(
    () =>
      checkTargetFeasibility(
        currentChess,
        evalPuzzle.targetMode,
        evalPuzzle.targetSpecs,
        evalPuzzle.targetFen
      ),
    [currentChess, evalPuzzle]
  )

  const playerMovesCount = singleSideColor
    ? sanHistory.filter((_, idx) => (idx % 2 === 0 ? 'w' : 'b') === singleSideColor).length
    : sanHistory.length
  const effectiveMoves = playerMovesCount + rewindsUsed * 2

  const playTactileMoveAudio = (
    move: Move,
    nextChess: Chess,
    newlyLockedTarget: boolean
  ) => {
    const isCastle =
      move.flags.includes('k') ||
      move.flags.includes('q') ||
      move.san.startsWith('O-O')

    if (isCastle) {
      soundEffects.playCastle(boardSurface)
    } else if (Boolean(move.promotion)) {
      soundEffects.playPromote()
    } else if (Boolean(move.captured)) {
      soundEffects.playCapture(boardSurface)
    } else {
      soundEffects.playMove(boardSurface)
    }

    if (nextChess.inCheck()) {
      soundEffects.playCheck()
    } else if (newlyLockedTarget) {
      soundEffects.playSnapMatch()
    }
  }

  const commitMovedObjects = (movesToCommit: Move[]) => {
    if (movesToCommit.length === 0 || solved || failed) return

    const nextChess = new Chess(currentFen)
    const addedFens: string[] = []
    const addedSans: string[] = []
    const addedTimed: TimedMove[] = []
    let latestMove: Move = movesToCommit[0]
    const nowElapsed = Date.now() - startTimeRef.current

    for (const req of movesToCommit) {
      const m = nextChess.move({ from: req.from, to: req.to, promotion: req.promotion })
      if (!m) break
      addedFens.push(nextChess.fen())
      addedSans.push(m.san)
      addedTimed.push({ san: m.san, ms: nowElapsed })
      latestMove = m
    }
    if (addedSans.length === 0) return

    const newTimed = [...timedMoves, ...addedTimed]
    const newSanHistory = [...sanHistory, ...addedSans]
    const newFenHistory = [...fenHistory, ...addedFens]

    setFenHistory(newFenHistory)
    setSanHistory(newSanHistory)
    setTimedMoves(newTimed)
    setLastMove({ from: latestMove.from, to: latestMove.to })
    setActiveHint(null)
    setNudge(initialCoachingBanner ?? null)
    onStateChange?.(nextChess, newSanHistory)

    const nextEval = evaluateTargetMatch(
      nextChess,
      evalPuzzle.targetFen,
      evalPuzzle.targetMode,
      evalPuzzle.targetSpecs
    )

    if (nextEval.isComplete) {
      const finalPlayerMoves = singleSideColor
        ? newSanHistory.filter((_, idx) => (idx % 2 === 0 ? 'w' : 'b') === singleSideColor).length
        : newSanHistory.length
      const totalMoves = finalPlayerMoves + rewindsUsed * 2
      const earnedStars =
        totalMoves <= puzzle.parMoves ? 3 : totalMoves <= puzzle.parMoves + 3 ? 2 : 1

      setEarnedCoinsOnSolve(coinReward)
      setSolved(true)
      setElapsedMs(nowElapsed)
      if (!suppressVictoryFx) {
        soundEffects.playVictory()
        fireConfetti({ particleCount: 60, spread: 70, y: 0.6 })
      } else {
        playTactileMoveAudio(latestMove, nextChess, nextEval.matchedCount > matchEval.matchedCount)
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
          `Rival AI is squatting on your target ${latestMove.to} — capture it or chase it away!`
        )
      }
    }

    playTactileMoveAudio(
      latestMove,
      nextChess,
      nextEval.matchedCount > matchEval.matchedCount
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

  const executeMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (solved || failed) return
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
        setNudge(
          `Blocked: ${check.reason ?? 'This move irreversibly breaks your formation.'} That move would make your formation impossible — pick another move (Forgiving worlds protect you from this).`
        )
        return
      }
    }
    const temp = new Chess(currentFen)
    let moved: Move | null = null
    try {
      moved = temp.move({ from, to, promotion })
    } catch {
      soundEffects.playBlocked()
      return
    }
    if (!moved) {
      soundEffects.playBlocked()
      return
    }
    commitMovedObjects([moved])
  }

  const handleShowHint = () => {
    if (solved || failed) return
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
    if (solved || failed) return
    if (aiReplyTimerRef.current !== null) {
      window.clearTimeout(aiReplyTimerRef.current)
      aiReplyTimerRef.current = null
    }

    const workChess = new Chess(currentFen)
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
    if (fenHistory.length <= 1 || solved || failed) return
    if ((singleSideColor || enforceSoloStakes) && moveBudget && effectiveMoves + 1 >= moveBudget) {
      soundEffects.playBlocked()
      return
    }
    soundEffects.playUiClick()
    clearConfetti()
    if (aiReplyTimerRef.current !== null) {
      window.clearTimeout(aiReplyTimerRef.current)
      aiReplyTimerRef.current = null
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
    setFenHistory(trimmedFens)
    setSanHistory(trimmedSans)
    setTimedMoves((prev) => prev.slice(0, Math.max(0, targetLen - 1)))
    setRewindsUsed((r) => r + 1)
    setActiveHint(null)
    setLastMove(null)
    setNudge('Stepped back cleanly (+2 move penalty). Keep sculpting!')
    onStateChange?.(new Chess(trimmedFens[trimmedFens.length - 1]), trimmedSans)
  }

  const handleReset = () => {
    soundEffects.playUiClick()
    clearConfetti()
    if (aiReplyTimerRef.current !== null) {
      window.clearTimeout(aiReplyTimerRef.current)
      aiReplyTimerRef.current = null
    }
    const resetFen = customBoardPositionFen ?? new Chess().fen()
    setFenHistory([resetFen])
    setSanHistory([])
    setTimedMoves([])
    setLastMove(null)
    setActiveHint(null)
    setRewindsUsed(0)
    setSolved(false)
    setFailed(null)
    setEarnedCoinsOnSolve(0)
    setCopiedType(null)
    setShareFeedback(null)
    setReplayIndex(null)
    setReplayPlaying(false)
    if (lockGhostOverlay) {
      setShowGhostOverlay(false)
    } else if (initialGhostOverlay !== undefined) {
      setShowGhostOverlay(initialGhostOverlay)
    }
    startTimeRef.current = Date.now()
    setElapsedMs(0)
    setNudge('Board reset to starting squares.')
    onStateChange?.(new Chess(resetFen), [])
  }

  const buildGhostPayload = (): GhostChallengePayload => ({
    seed: puzzle.seed,
    plyCount: puzzle.parMoves,
    targetMode: puzzle.targetMode,
    creatorName: playerDisplayName?.trim() || 'You (Blueprint Builder)',
    ghostMoves: timedMoves,
    parMoves: puzzle.parMoves,
    title: puzzle.title,
  })

  const buildShareCardParams = (): ShareCardParams => {
    const computedStars: 1 | 2 | 3 =
      effectiveMoves <= puzzle.parMoves ? 3 : effectiveMoves <= puzzle.parMoves + 3 ? 2 : 1
    return {
      title: puzzle.title,
      openingName: puzzle.openingName,
      eco: puzzle.eco,
      modeLabel,
      targetMode: evalPuzzle.targetMode,
      moves: effectiveMoves,
      parMoves: puzzle.parMoves,
      stars: computedStars,
      elapsedMs,
      streak: dailyStreak,
      targetSpecs: evalPuzzle.targetSpecs,
      matchedSquares: matchEval.matchedSquares,
      targetFen: puzzle.targetFen,
      badgeText: extraSolveBadge,
      playerName: playerDisplayName?.trim() || undefined,
    }
  }

  const handleCopyChallengeLink = async () => {
    soundEffects.playUiClick()
    const url = encodeChallengeUrl(buildGhostPayload())
    try {
      await navigator.clipboard.writeText(url)
      setCopiedType('ghost')
      setTimeout(() => setCopiedType(null), 2400)
    } catch {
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
      setTimeout(() => {
        setCopiedType(null)
        setShareFeedback(null)
      }, 2600)
    } else if (result.method === 'clipboard') {
      setCopiedType('share')
      setShareFeedback('Copied Wordle Card!')
      setTimeout(() => {
        setCopiedType(null)
        setShareFeedback(null)
      }, 2600)
    } else if (result.method === 'download') {
      setCopiedType('share')
      setShareFeedback('Saved PNG Card!')
      setTimeout(() => {
        setCopiedType(null)
        setShareFeedback(null)
      }, 2600)
    } else if (result.message !== 'Share cancelled.') {
      setNudge(result.text ?? buildWordleShareText(params))
    }
  }

  const handleSavePng = async () => {
    soundEffects.playUiClick()
    const ok = await downloadShareCardPng(buildShareCardParams())
    if (ok) {
      setCopiedType('png')
      setTimeout(() => setCopiedType(null), 2400)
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

  // Keyboard shortcuts: H = Hint, N = Play 1 Move, U = Rewind
  shortcutRef.current = {
    solved,
    failed: Boolean(failed),
    hideHandHoldingHints,
    showHint: handleShowHint,
    demoMove: handleDemoMove,
    rewind: handleRewind,
  }
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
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
      if (!cur || cur.solved || cur.failed) return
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
              className={`inline-flex items-center min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-mono ${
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
                className={`inline-flex items-center min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-mono font-bold ${
                  movesRemaining <= 2
                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-200 animate-pulse'
                    : 'bg-[#21201d] border-[#4a4742] text-stone-200'
                }`}
              >
                {movesRemaining} moves left
              </div>
            )}

            <div className="inline-flex items-center gap-1 min-h-[36px] px-2 py-1 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-mono text-stone-200">
              <Clock className="w-3.5 h-3.5 text-stone-400" />
              <span>{(elapsedMs / 1000).toFixed(1)}s</span>
            </div>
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
          const displayEarnedCoins = Math.max(earnedCoinsOnSolve, coinReward)
          if (suppressVictoryFx) {
            return (
              <div
                data-testid="stage-solved-banner"
                className="rounded-xl bg-[#262522] border border-[#4a4742] px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-[#a3d160] shrink-0" />
                  <div className="text-xs text-stone-200">
                    <strong className="text-white">Board Completed</strong> · {effectiveMoves} moves
                    (Par {puzzle.parMoves}) · {(elapsedMs / 1000).toFixed(1)}s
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
                  <div>
                    <h3 className="text-lg font-extrabold text-white">
                      Blueprint Recreated! {'★'.repeat(starsCount)}
                      <span className="text-stone-600">{'★'.repeat(3 - starsCount)}</span>
                    </h3>
                    <p className="text-xs text-stone-300">
                      Completed in {effectiveMoves} moves (Par {puzzle.parMoves}) ·{' '}
                      {(elapsedMs / 1000).toFixed(1)}s
                      {displayEarnedCoins > 0
                        ? ` · +${displayEarnedCoins} Blueprint Coins!`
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
                    {playNextLabel}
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
        <div className="rounded-xl bg-fuchsia-950/45 border border-fuchsia-500/35 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-fuchsia-200">
            <Swords className="w-4 h-4 text-fuchsia-400" />
            <span>
              Racing Ghost: <strong>{incomingGhostChallenge.creatorName}</strong>
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono text-fuchsia-200">
            <span>
              Ghost Progress: {ghostProgressCount} / {incomingGhostChallenge.ghostMoves.length} moves
            </span>
            {ghostFinishedMs !== null && !solved && (
              <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">
                Ghost Finished in {(ghostFinishedMs / 1000).toFixed(1)}s!
              </span>
            )}
          </div>
        </div>
      )}

      {/* Feasibility Warning Banner (forgiving shared-board modes only) */}
      {!singleSideColor && !enforceSoloStakes && !feasibility.feasible && !solved && !failed && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
          <span>
            <strong>Heads up:</strong> {feasibility.reason} You can step back cleanly anytime.
          </span>
          <button
            type="button"
            onClick={handleRewind}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-400 text-stone-950 font-bold hover:bg-amber-300 transition cursor-pointer touch-manipulation"
          >
            Undo Last Move
          </button>
        </div>
      )}

      {/* Chess.com Style Split Workspace: Large Play Board (Left) + Reference & PGN Sidebar (Right) */}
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
            const topSkinId = topColor === 'w' ? whiteSideSkin : blackSideSkin
            const bottomSkinId = bottomColor === 'w' ? whiteSideSkin : blackSideSkin
            return (
              <>
                <div className={`${boardColumnClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38]`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`w-3.5 h-3.5 rounded-sm border ${
                        topColor === 'w'
                          ? 'bg-white border-stone-400'
                          : 'bg-[#2f2d2a] border-stone-500'
                      }`}
                    />
                    <span className="text-xs font-bold text-stone-200">
                      {singleSideColor
                        ? `Opponent AI (${topColor === 'w' ? 'White' : 'Black'})`
                        : 'Black Pieces'}{' '}
                      {currentChess.turn() === topColor && !solved && !failed ? '· ACTIVE TURN' : ''}
                    </span>
                    {singleSideColor && rivalLabel && (
                      <span
                        data-testid="rival-level-badge"
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/40 text-rose-200"
                      >
                        {rivalLabel}
                      </span>
                    )}
                    {opponentSkinId && (
                      <span
                        data-testid="opponent-skin-badge"
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200"
                      >
                        Pieces: {getPieceSkin(topSkinId).name}
                      </span>
                    )}
                  </div>
                  {currentChess.turn() === topColor && !solved && !failed && (
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-sky-600 text-white">
                      {singleSideColor ? 'AI Thinking...' : 'Black to Move'}
                    </span>
                  )}
                </div>

                <ChessBoardView
                  chess={currentChess}
                  interactive={
                    !solved && !failed && (!singleSideColor || currentChess.turn() === singleSideColor)
                  }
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
                  hintSquares={
                    activeHint && !activeHint.recommendRewind
                      ? { from: activeHint.from, to: activeHint.to }
                      : null
                  }
                  lastMove={lastMove}
                  onSelectPiece={(p) => setSelectedPiece(p)}
                  onAttemptMove={executeMove}
                  onNudge={(msg) => setNudge(msg)}
                  sizeClass={boardColumnClass}
                />

                {/* Bottom Player Plate */}
                <div className={`${boardColumnClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38]`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`w-3.5 h-3.5 rounded-sm border ${
                        bottomColor === 'w'
                          ? 'bg-white border-stone-400'
                          : 'bg-[#2f2d2a] border-stone-500'
                      }`}
                    />
                    <span className="text-xs font-bold text-stone-200">
                      {singleSideColor
                        ? `You (${bottomColor === 'w' ? 'White' : 'Black'})`
                        : 'White Pieces'}{' '}
                      {currentChess.turn() === bottomColor && !solved && !failed ? '· ACTIVE TURN' : ''}
                    </span>
                    {opponentSkinId && (
                      <span
                        data-testid="player-cosmetics-badge"
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#81b64c]/15 border border-[#81b64c]/40 text-[#a3d160]"
                      >
                        Your Pieces: {getPieceSkin(bottomSkinId).name} · Your Board:{' '}
                        {getBoardTheme(boardThemeId).name}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {currentChess.inCheck() && (
                      <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                        IN CHECK
                      </span>
                    )}
                    {currentChess.turn() === bottomColor && !solved && !failed && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-[#81b64c] text-white">
                        {singleSideColor ? 'Your Turn' : 'White to Move'}
                      </span>
                    )}
                  </div>
                </div>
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
              title="Rewind (U)"
              onClick={handleRewind}
              disabled={fenHistory.length <= 1 || solved || Boolean(failed) || isRewindBlockedByBudget}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] disabled:opacity-40 text-stone-200 border border-[#4a4742] text-xs font-semibold transition cursor-pointer touch-manipulation"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Rewind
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

        {/* Side Column: Target Blueprint + Progress + 2-Column PGN + Extra Panel */}
        <div className="lg:col-span-4 space-y-3">
          {/* Progress Card */}
          <div className="rc-card p-3.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-bold text-white">
                {singleSideColor
                  ? `Your Formation: ${matchEval.matchedCount} / ${matchEval.totalCount}`
                  : `Blueprint Match: ${matchEval.matchedCount} / ${matchEval.totalCount}`}
              </span>
              <span className="font-mono font-bold text-[#a3d160]">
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

          {/* Classic Chess.com 2-Column Move Table */}
          <div className="rc-card p-3.5">
            <div className="flex items-center justify-between text-xs font-bold text-white mb-2">
              <span>Move History ({sanHistory.length} plies)</span>
              {rewindsUsed > 0 && (
                <span className="text-amber-300 text-[11px]">
                  +{rewindsUsed * 2} rewind penalty
                </span>
              )}
            </div>
            {moveRows.length === 0 ? (
              <p className="text-xs text-stone-400">
                {singleSideColor === 'b'
                  ? 'Opponent AI (White) opens first, then move your Black pieces from the bottom!'
                  : singleSideColor === 'w'
                    ? 'Click any White piece on your Play Board — Opponent AI will reply as Black!'
                    : 'Click any White piece on your Play Board to begin reconstructing this chess position.'}
              </p>
            ) : (
              <div
                ref={moveListRef}
                className="max-h-40 overflow-y-auto rounded-lg border border-[#3d3b38] bg-[#21201d] divide-y divide-[#2d2b28] text-xs font-mono"
              >
                {moveRows.map((row, idx) => {
                  const whitePlyIdx = idx * 2
                  const blackPlyIdx = idx * 2 + 1
                  const lastPlyIdx = sanHistory.length - 1
                  return (
                    <div key={row.moveNum} className="grid grid-cols-12 px-2.5 py-1.5 items-center">
                      <span className="col-span-2 text-stone-500">{row.moveNum}.</span>
                      <span
                        className={`col-span-5 text-white font-semibold px-1 py-0.5 ${
                          whitePlyIdx === lastPlyIdx ? 'bg-[#81b64c]/20 rounded' : ''
                        }`}
                      >
                        {row.white}
                      </span>
                      <span
                        className={`col-span-5 text-stone-300 px-1 py-0.5 ${
                          blackPlyIdx === lastPlyIdx ? 'bg-[#81b64c]/20 rounded text-white font-semibold' : ''
                        }`}
                      >
                        {row.black ?? ''}
                      </span>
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
                  setReplayPlaying((p) => !p)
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
}
