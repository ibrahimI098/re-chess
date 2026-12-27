import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { fireConfetti, clearConfetti } from '../utils/celebration'
import {
  AlertTriangle,
  ArrowUpDown,
  BookOpen,
  Check,
  Clock,
  Eye,
  EyeOff,
  Flame,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wand2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { CapturedPiecesStrip } from '../components/CapturedPiecesStrip'
import { CharacterPortrait } from '../components/CharacterPortrait'
import {
  ChessBoardView,
  type LastMoveAnnotation,
  type PremoveEntry,
} from '../components/ChessBoardView'
import { ChessPieceSvg } from '../components/pieces/ChessPieceSvg'
import { ViewModeToggle } from '../components/ViewModeToggle'
import { PIECE_SKINS } from '../config/cosmetics'
import {
  getCharacter,
  pickCharacterLine,
  type CharacterExpression,
} from '../data/characters'
import { generateSymmetricSabotageTargets } from '../engine/blueprintGenerator'
import { chooseSabotageBotMove, getPieceMovementGuide } from '../engine/hintAndBot'
import {
  calculateRerollPenalty,
  checkTargetFeasibility,
  createInitialSideState,
  evaluateTargetMatch,
  recalculateSidePoints,
  rerollDynamicTarget,
  resolveMatchOutcome,
} from '../engine/scoringAndFeasibility'
import type {
  BoardThemeId,
  BoardViewMode,
  PieceSkinId,
  SabotageMatchOutcome,
  SideSabotageState,
  TargetCellSpec,
  TargetMode,
  VfxId,
} from '../types/game'
import { haptics } from '../utils/haptics'

interface SabotageArenaViewProps {
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  onToggleGhostDefault: (val: boolean) => void
  onMatchWon: (coinReward: number) => void
}

interface ObstructionLogItem {
  id: string
  color: Color
  message: string
}

interface ClashBannerState {
  id: string
  victim: Color
  penalty: number
  headline: string
  detail: string
}

const MAX_SABOTAGE_TURNS = 80

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}

const SABOTAGE_BOT_SKINS: PieceSkinId[] = [
  'molten-lava',
  'neon',
  'obsidian-gold',
  'copper-patina',
  'glacier',
  'rosewood',
]

function TargetSpecChip({
  spec,
  sideColor,
  matched,
  pieceSkinId,
}: {
  spec: TargetCellSpec
  sideColor: Color
  matched: boolean
  pieceSkinId: PieceSkinId
}) {
  const chipColor = spec.color ?? sideColor
  const label = spec.piece
    ? `${PIECE_NAMES[spec.piece]} on ${spec.square}`
    : `Any piece on ${spec.square}`

  return (
    <span
      title={label}
      aria-label={`${label}${matched ? ' (locked)' : ''}`}
      className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md border transition-colors ${
        matched
          ? 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/65'
          : 'bg-[#1a1917] text-stone-200 border-[#3d3b38]'
      }`}
    >
      {spec.piece ? (
        <span className="w-3.5 h-3.5 inline-flex items-center justify-center shrink-0">
          <ChessPieceSvg
            piece={spec.piece}
            color={chipColor}
            skinId={pieceSkinId}
            className="w-full h-full"
          />
        </span>
      ) : (
        <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
      )}
      <span className="font-mono tracking-tight">{spec.square}</span>
      {matched && <Check className="w-2.5 h-2.5 text-[#a3d160] shrink-0" />}
    </span>
  )
}

export function SabotageArenaView({
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  onToggleGhostDefault,
  onMatchWon,
}: SabotageArenaViewProps) {
  const vesper = useMemo(() => getCharacter('vesper'), [])

  const [opponentType, setOpponentType] = useState<'bot' | 'hotseat'>('bot')
  const [hotseatBlackSkin, setHotseatBlackSkin] = useState<PieceSkinId>('molten-lava')
  const [targetMode, setTargetMode] = useState<TargetMode>('spotlight')
  const [seedCounter, setSeedCounter] = useState(1)
  const [showGhostOverlay, setShowGhostOverlay] = useState<boolean>(ghostOverlayDefault)
  const [sabotageOrientation, setSabotageOrientation] = useState<Color>('w')
  const [rulesDrawerOpen, setRulesDrawerOpen] = useState(false)
  const [usedAssist, setUsedAssist] = useState(false)

  const [baseFen, setBaseFen] = useState<string>(() => new Chess().fen())
  const [sanHistory, setSanHistory] = useState<string[]>([])
  const [fen, setFen] = useState<string>(() => new Chess().fen())
  const [turnCount, setTurnCount] = useState(0)
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null)
  const [lastMoveAnnotation, setLastMoveAnnotation] = useState<LastMoveAnnotation | null>(null)
  const [premoveQueue, setPremoveQueue] = useState<PremoveEntry[]>([])
  const [selectedPiece, setSelectedPiece] = useState<PieceSymbol | null>(null)
  const [nudge, setNudge] = useState<string | null>(
    'You play White at the bottom. Build your pattern while disrupting your rival’s squares!'
  )
  const [hintSquares, setHintSquares] = useState<{ from: Square; to: Square } | null>(null)
  const [whiteFlowStreak, setWhiteFlowStreak] = useState(0)
  const [clashBanner, setClashBanner] = useState<ClashBannerState | null>(null)
  const [vesperQuote, setVesperQuote] = useState<string>(() => vesper.intro)
  const [vesperExpression, setVesperExpression] = useState<CharacterExpression>('neutral')

  const initialTargets = useMemo(
    () => generateSymmetricSabotageTargets(`sab-${seedCounter}`, targetMode),
    [seedCounter, targetMode]
  )

  const [whiteState, setWhiteState] = useState<SideSabotageState>(() =>
    createInitialSideState('w', initialTargets.whiteSpecs)
  )
  const [blackState, setBlackState] = useState<SideSabotageState>(() =>
    createInitialSideState('b', initialTargets.blackSpecs)
  )
  const [obstructionLogs, setObstructionLogs] = useState<ObstructionLogItem[]>([])
  const [outcome, setOutcome] = useState<SabotageMatchOutcome | null>(null)
  const settledRef = useRef(false)
  const botTimerRef = useRef<number | null>(null)
  const clashTimerRef = useRef<number | null>(null)
  const premoveTimerRef = useRef<number | null>(null)

  const cancelPremovesAndTimer = useCallback(() => {
    if (premoveTimerRef.current !== null) {
      window.clearTimeout(premoveTimerRef.current)
      premoveTimerRef.current = null
    }
    setPremoveQueue((prev) => (prev.length === 0 ? prev : []))
  }, [])

  const handleQueuePremove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      setPremoveQueue((prev) =>
        prev.length >= 5 ? prev : [...prev, { from, to, promotion }]
      )
    },
    []
  )

  const handleClearPremoves = useCallback(() => {
    cancelPremovesAndTimer()
  }, [cancelPremovesAndTimer])

  const buildChessWithHistory = (startFen: string, sans: string[]): Chess => {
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

  const isRankedMatch = opponentType === 'bot' && !usedAssist

  const triggerClashBanner = (banner: ClashBannerState) => {
    if (clashTimerRef.current) window.clearTimeout(clashTimerRef.current)
    setClashBanner(banner)
    clashTimerRef.current = window.setTimeout(() => {
      setClashBanner(null)
    }, 4400)
  }

  useEffect(() => {
    return () => {
      if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
      if (clashTimerRef.current) window.clearTimeout(clashTimerRef.current)
      if (premoveTimerRef.current !== null) window.clearTimeout(premoveTimerRef.current)
    }
  }, [])

  const startFreshMatch = (nextSeed: number, mode: TargetMode) => {
    clearConfetti()
    if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
    if (clashTimerRef.current) window.clearTimeout(clashTimerRef.current)
    cancelPremovesAndTimer()
    settledRef.current = false
    const fresh = generateSymmetricSabotageTargets(`sab-${nextSeed}`, mode)
    const freshChess = new Chess()
    const freshFen = freshChess.fen()
    setBaseFen(freshFen)
    setSanHistory([])
    setFen(freshFen)
    setTurnCount(0)
    setLastMove(null)
    setLastMoveAnnotation(null)
    setSelectedPiece(null)
    setHintSquares(null)
    setOutcome(null)
    setUsedAssist(false)
    setWhiteFlowStreak(0)
    setClashBanner(null)
    setObstructionLogs([])
    setVesperQuote(vesper.intro)
    setVesperExpression('neutral')
    setWhiteState(recalculateSidePoints(freshChess, createInitialSideState('w', fresh.whiteSpecs), mode))
    setBlackState(recalculateSidePoints(freshChess, createInitialSideState('b', fresh.blackSpecs), mode))
    setNudge(
      opponentType === 'bot'
        ? `${fresh.formationName}: ${fresh.formationIdea}`
        : `2P Hotseat (${fresh.formationName}): White & Black alternate turns on this shared board.`
    )
  }

  useEffect(() => {
    startFreshMatch(seedCounter, targetMode)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedCounter, targetMode])

  const chess = useMemo(() => buildChessWithHistory(baseFen, sanHistory), [baseFen, sanHistory])
  const playerSide: Color | null = opponentType === 'bot' ? 'w' : null
  const isMatchLive = !outcome?.ended && !chess.isGameOver()

  const combinedSpecs = useMemo(
    () => [...whiteState.targetSpecs, ...blackState.targetSpecs],
    [whiteState.targetSpecs, blackState.targetSpecs]
  )

  const whiteMatchedSquares = useMemo(
    () => evaluateTargetMatch(chess, '', targetMode, whiteState.targetSpecs, 'w').matchedSquares,
    [chess, targetMode, whiteState.targetSpecs]
  )

  const blackMatchedSquares = useMemo(
    () => evaluateTargetMatch(chess, '', targetMode, blackState.targetSpecs, 'b').matchedSquares,
    [chess, targetMode, blackState.targetSpecs]
  )

  const combinedMatchedSquares = useMemo(
    () => Array.from(new Set([...whiteMatchedSquares, ...blackMatchedSquares])),
    [whiteMatchedSquares, blackMatchedSquares]
  )

  const handleSelectOpponentType = (nextType: 'bot' | 'hotseat') => {
    if (nextType === opponentType) return
    soundEffects.playUiClick()
    cancelPremovesAndTimer()
    if (nextType === 'bot' && opponentType === 'hotseat' && turnCount > 0) {
      setUsedAssist(true)
    }
    setOpponentType(nextType)
  }

  const applyMoveAndEvaluate = (
    from: Square,
    to: Square,
    promotion?: PieceSymbol,
    overrideChess?: Chess,
    overrideWhite?: SideSabotageState,
    overrideBlack?: SideSabotageState,
    overrideTurnCount?: number,
    assistUsedOverride?: boolean
  ) => {
    if (!overrideChess && settledRef.current) return
    const baseChess = overrideChess
      ? new Chess(overrideChess.fen())
      : buildChessWithHistory(baseFen, sanHistory)
    let moved = null
    try {
      moved = baseChess.move({ from, to, promotion })
    } catch {
      return
    }
    if (!moved) return

    const prevWhite = overrideWhite ?? whiteState
    const prevBlack = overrideBlack ?? blackState
    const nextTurnCount = (overrideTurnCount ?? turnCount) + 1
    let nextWhite = prevWhite
    let nextBlack = prevBlack
    const newLogs: ObstructionLogItem[] = []
    let latestClash: ClashBannerState | null = null

    const wFeas = checkTargetFeasibility(baseChess, targetMode, nextWhite.targetSpecs, undefined, 'w')
    if (!wFeas.feasible) {
      const nextRerolls = nextWhite.rerollCount + 1
      const addedPenalty = calculateRerollPenalty(nextRerolls)
      const rolledSpecs = rerollDynamicTarget(
        baseChess,
        'w',
        targetMode,
        nextTurnCount + nextRerolls,
        nextBlack.targetSpecs.map((s) => s.square)
      )
      const msg = `White obstructed (${wFeas.reason ?? 'target impossible'})! -${addedPenalty} pts penalty → Pattern #${nextWhite.variationIndex + 1} dealt.`
      nextWhite = {
        ...nextWhite,
        targetSpecs: rolledSpecs,
        variationIndex: nextWhite.variationIndex + 1,
        rerollCount: nextRerolls,
        penaltyPoints: nextWhite.penaltyPoints + addedPenalty,
        rerollHistory: [msg, ...nextWhite.rerollHistory],
      }
      newLogs.push({ id: `w-${Date.now()}-${nextTurnCount}`, color: 'w', message: msg })
      latestClash = {
        id: `clash-w-${Date.now()}-${nextTurnCount}`,
        victim: 'w',
        penalty: addedPenalty,
        headline: `SABOTAGED! -${addedPenalty} pts · New Pattern!`,
        detail: `White lost a required piece (${wFeas.reason ?? 'pattern broken'}) and received Pattern #${nextWhite.variationIndex}.`,
      }
    }

    const bFeas = checkTargetFeasibility(baseChess, targetMode, nextBlack.targetSpecs, undefined, 'b')
    if (!bFeas.feasible) {
      const nextRerolls = nextBlack.rerollCount + 1
      const addedPenalty = calculateRerollPenalty(nextRerolls)
      const rolledSpecs = rerollDynamicTarget(
        baseChess,
        'b',
        targetMode,
        nextTurnCount + nextRerolls * 7,
        nextWhite.targetSpecs.map((s) => s.square)
      )
      const blackLabel = opponentType === 'bot' ? vesper.name : 'Black'
      const msg = `${blackLabel} obstructed (${bFeas.reason ?? 'target impossible'})! -${addedPenalty} pts penalty → Pattern #${nextBlack.variationIndex + 1} dealt.`
      nextBlack = {
        ...nextBlack,
        targetSpecs: rolledSpecs,
        variationIndex: nextBlack.variationIndex + 1,
        rerollCount: nextRerolls,
        penaltyPoints: nextBlack.penaltyPoints + addedPenalty,
        rerollHistory: [msg, ...nextBlack.rerollHistory],
      }
      newLogs.push({ id: `b-${Date.now()}-${nextTurnCount}`, color: 'b', message: msg })
      latestClash = {
        id: `clash-b-${Date.now()}-${nextTurnCount}`,
        victim: 'b',
        penalty: addedPenalty,
        headline: `SABOTAGED! -${addedPenalty} pts · New Pattern!`,
        detail: `${blackLabel}’s pattern cracked (${bFeas.reason ?? 'target blocked'}) and rerolled to Pattern #${nextBlack.variationIndex}!`,
      }
    }

    nextWhite = recalculateSidePoints(baseChess, nextWhite, targetMode)
    nextBlack = recalculateSidePoints(baseChess, nextBlack, targetMode)

    const moverColor: Color = moved.color
    const prevMover = moverColor === 'w' ? prevWhite : prevBlack
    const nextMover = moverColor === 'w' ? nextWhite : nextBlack
    const prevRival = moverColor === 'w' ? prevBlack : prevWhite
    const nextRival = moverColor === 'w' ? nextBlack : nextWhite
    const moverRerolled = nextMover.rerollCount > prevMover.rerollCount
    const rivalRerolled = nextRival.rerollCount > prevRival.rerollCount
    const moverLockedTarget = !moverRerolled && nextMover.matchedCount > prevMover.matchedCount
    const moverLostTarget = !moverRerolled && nextMover.matchedCount < prevMover.matchedCount
    const isTargetCapture =
      Boolean(moved.captured) &&
      (prevMover.targetSpecs.some((s) => s.square === moved.to) ||
        nextMover.targetSpecs.some((s) => s.square === moved.to) ||
        prevRival.targetSpecs.some((s) => s.square === moved.to) ||
        rivalRerolled)

    const moveAnnotation: LastMoveAnnotation =
      !moverRerolled && (moverLockedTarget || isTargetCapture)
        ? { square: moved.to, badge: '!!', color: '#14b8a6' }
        : moverRerolled || moverLostTarget
          ? { square: moved.to, badge: '?!', color: '#f59e0b' }
          : { square: moved.to, badge: '✓', color: '#22c55e' }

    const whiteLockedNew = newLogs.length === 0 && nextWhite.matchedCount > prevWhite.matchedCount
    const blackLockedNew = newLogs.length === 0 && nextBlack.matchedCount > prevBlack.matchedCount
    const targetLockedIn = whiteLockedNew || blackLockedNew
    const isCastle = moved.flags.includes('k') || moved.flags.includes('q')
    const isPromotion = Boolean(moved.promotion)

    let nextStreak = whiteFlowStreak
    if (moved.color === 'w') {
      nextStreak = whiteLockedNew ? whiteFlowStreak + 1 : 0
      setWhiteFlowStreak(nextStreak)
    }

    if (overrideChess) {
      setBaseFen(overrideChess.fen())
      setSanHistory([moved.san])
    } else {
      setSanHistory((prev) => [...prev, moved.san])
    }
    setFen(baseChess.fen())
    setTurnCount(nextTurnCount)
    setLastMove({ from: moved.from, to: moved.to })
    setLastMoveAnnotation(moveAnnotation)
    setHintSquares(null)
    setWhiteState(nextWhite)
    setBlackState(nextBlack)
    if (newLogs.length > 0) {
      setObstructionLogs((prev) => [...newLogs, ...prev].slice(0, 8))
    }
    if (latestClash) {
      triggerClashBanner(latestClash)
    }

    const matchRes = resolveMatchOutcome({
      chess: baseChess,
      whiteState: nextWhite,
      blackState: nextBlack,
      targetMode,
      turnCount: nextTurnCount,
      maxTurns: MAX_SABOTAGE_TURNS,
    })

    if (matchRes.ended) {
      settledRef.current = true
      cancelPremovesAndTimer()
      setOutcome(matchRes)
      const effectiveUsedAssist = assistUsedOverride ?? usedAssist
      const rankedVictoryEligible = opponentType === 'bot' && !effectiveUsedAssist

      if (matchRes.winner === 'draw') {
        setVesperExpression('impressed')
        setVesperQuote(pickCharacterLine(vesper, 'onCloseCall', nextTurnCount + seedCounter))
        soundEffects.playUiClick()
      } else if (opponentType === 'bot' && matchRes.winner === 'b') {
        setVesperExpression('cheering')
        setVesperQuote(pickCharacterLine(vesper, 'onDefeat', nextTurnCount + seedCounter))
        soundEffects.playDefeat()
      } else {
        setVesperExpression('impressed')
        setVesperQuote(pickCharacterLine(vesper, 'onVictory', nextTurnCount + seedCounter))
        soundEffects.playVictory()
        haptics.victory()
        fireConfetti({ particleCount: 70, spread: 75, y: 0.6 })
        if (rankedVictoryEligible && matchRes.winner === 'w') {
          onMatchWon(120)
        }
      }
      return
    }

    // Reactive Vesper banter on obstruction clashes, clean locks, or close duels
    if (latestClash?.victim === 'w') {
      setVesperExpression('cheering')
      setVesperQuote(pickCharacterLine(vesper, 'onRivalCounter', nextTurnCount + nextWhite.rerollCount))
    } else if (latestClash?.victim === 'b') {
      setVesperExpression('impressed')
      setVesperQuote(pickCharacterLine(vesper, 'onFlowStreak', nextTurnCount + nextBlack.rerollCount))
    } else if (whiteLockedNew) {
      setVesperExpression('impressed')
      setVesperQuote(pickCharacterLine(vesper, 'onFlowStreak', nextTurnCount + nextWhite.matchedCount))
    } else if (
      nextTurnCount >= 6 &&
      (Math.abs(nextWhite.netPoints - nextBlack.netPoints) <= 150 || nextTurnCount >= 65)
    ) {
      setVesperExpression('neutral')
      setVesperQuote(pickCharacterLine(vesper, 'onCloseCall', nextTurnCount))
    } else if (blackLockedNew) {
      setVesperExpression('cheering')
      setVesperQuote(pickCharacterLine(vesper, 'onRivalCounter', nextTurnCount + nextBlack.matchedCount))
    }

    if (newLogs.length > 0) {
      soundEffects.playObstructionWarning()
      haptics.blocked()
    } else {
      if (baseChess.inCheck()) {
        soundEffects.playCheck()
        haptics.capture()
      } else if (isPromotion) {
        soundEffects.playPromote()
        haptics.lockIn(2)
      } else if (isCastle) {
        soundEffects.playCastle()
        haptics.move()
      } else if (targetLockedIn) {
        soundEffects.playSnapMatch(Math.max(1, nextStreak))
        haptics.lockIn(Math.max(1, nextStreak))
      } else if (moved.captured) {
        soundEffects.playCapture(undefined, moved.piece)
        haptics.capture()
      } else {
        soundEffects.playMove(undefined, moved.piece)
        haptics.move()
      }

      if (targetLockedIn && (baseChess.inCheck() || isPromotion || isCastle)) {
        soundEffects.playSnapMatch(Math.max(1, nextStreak))
      }
    }
  }

  const handlePlayerAttemptMove = (
    from: Square,
    to: Square,
    promotion?: PieceSymbol
  ) => {
    if (outcome?.ended || settledRef.current) return
    const liveChess = buildChessWithHistory(baseFen, sanHistory)
    if (liveChess.isGameOver()) return
    if (playerSide && liveChess.turn() !== playerSide) return
    applyMoveAndEvaluate(from, to, promotion)
  }

  const playerMoveHandlerRef = useRef(handlePlayerAttemptMove)
  playerMoveHandlerRef.current = handlePlayerAttemptMove

  const runNextPremoveRef = useRef<() => void>(() => {})
  runNextPremoveRef.current = () => {
    premoveTimerRef.current = null
    if (!playerSide || outcome?.ended || settledRef.current) return
    const nextPremove = premoveQueue[0]
    if (!nextPremove) return
    const probe = buildChessWithHistory(baseFen, sanHistory)
    if (probe.turn() !== playerSide || probe.isGameOver()) return

    const pieceAtFrom = probe.get(nextPremove.from)
    const resolvedPromotion: PieceSymbol | undefined =
      nextPremove.promotion ??
      (pieceAtFrom?.type === 'p' &&
      (nextPremove.to[1] === '8' || nextPremove.to[1] === '1')
        ? 'q'
        : undefined)

    let validMove: Move | null = null
    try {
      validMove = probe.move({
        from: nextPremove.from,
        to: nextPremove.to,
        promotion: resolvedPromotion,
      })
    } catch {
      validMove = null
    }

    if (!validMove) {
      setPremoveQueue([])
      soundEffects.playBlocked()
      setNudge(
        'Your queued premove was no longer legal after your rival’s move — premoves cleared.'
      )
      return
    }

    setPremoveQueue((prev) => prev.slice(1))
    playerMoveHandlerRef.current(
      nextPremove.from,
      nextPremove.to,
      validMove.promotion
    )
  }

  useEffect(() => {
    if (!playerSide || outcome?.ended || settledRef.current) return
    if (premoveQueue.length === 0) return
    if (chess.turn() !== playerSide || chess.isGameOver()) return

    premoveTimerRef.current = window.setTimeout(() => {
      runNextPremoveRef.current()
    }, 35)

    return () => {
      if (premoveTimerRef.current !== null) {
        window.clearTimeout(premoveTimerRef.current)
        premoveTimerRef.current = null
      }
    }
  }, [fen, premoveQueue, playerSide, outcome, chess])

  useEffect(() => {
    if (outcome?.ended || opponentType !== 'bot' || chess.turn() !== 'b') return
    botTimerRef.current = window.setTimeout(() => {
      const botMove = chooseSabotageBotMove(chess, blackState, whiteState, targetMode)
      if (botMove) {
        applyMoveAndEvaluate(botMove.from, botMove.to, botMove.promotion)
      }
    }, 450)
    return () => {
      if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, outcome, opponentType])

  const handlePlayOneSmartMove = () => {
    if (outcome?.ended) return
    if (playerSide && chess.turn() === playerSide) {
      cancelPremovesAndTimer()
    }
    setUsedAssist(true)
    const activeState = chess.turn() === 'w' ? whiteState : blackState
    const otherState = chess.turn() === 'w' ? blackState : whiteState
    const smart = chooseSabotageBotMove(chess, activeState, otherState, targetMode)
    if (smart) {
      applyMoveAndEvaluate(
        smart.from,
        smart.to,
        smart.promotion,
        undefined,
        undefined,
        undefined,
        undefined,
        true
      )
    }
  }

  const handleSimulateObstructionReroll = () => {
    if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
    cancelPremovesAndTimer()
    soundEffects.playUiClick()
    setUsedAssist(true)
    const demoFen = '4k3/2q5/8/8/2B5/8/8/4K1N1 b - - 0 1'
    const demoChess = new Chess(demoFen)
    const demoWhiteSpecs = [
      { square: 'c4' as const, piece: targetMode === 'lit-cells' ? undefined : ('b' as const), color: 'w' as const },
      { square: 'f3' as const, piece: targetMode === 'lit-cells' ? undefined : ('n' as const), color: 'w' as const },
      { square: 'e2' as const, piece: targetMode === 'lit-cells' ? undefined : ('k' as const), color: 'w' as const },
    ]
    const demoBlackSpecs = [
      { square: 'c4' as const, piece: targetMode === 'lit-cells' ? undefined : ('q' as const), color: 'b' as const },
      { square: 'd7' as const, piece: targetMode === 'lit-cells' ? undefined : ('k' as const), color: 'b' as const },
    ]

    const baseW = recalculateSidePoints(demoChess, createInitialSideState('w', demoWhiteSpecs), targetMode)
    const baseB = recalculateSidePoints(demoChess, createInitialSideState('b', demoBlackSpecs), targetMode)
    setOpponentType('hotseat')
    settledRef.current = false
    setSelectedPiece(null)
    setOutcome(null)
    setObstructionLogs([])
    applyMoveAndEvaluate('c7', 'c4', undefined, demoChess, baseW, baseB, 5, true)
    setNudge(
      'Rule Example: Black captured White’s required Bishop on c4! White took a -150 penalty and automatically received Pattern #2.'
    )
  }

  const handleLoadCheckmatePointsTest = () => {
    if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
    cancelPremovesAndTimer()
    soundEffects.playUiClick()
    setUsedAssist(true)
    settledRef.current = false
    const mateSetupFen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2'
    const mateChess = new Chess(mateSetupFen)
    const wSpecs = [
      { square: 'f3' as const, piece: targetMode === 'lit-cells' ? undefined : ('p' as const), color: 'w' as const },
      { square: 'g4' as const, piece: targetMode === 'lit-cells' ? undefined : ('p' as const), color: 'w' as const },
      { square: 'c4' as const, piece: targetMode === 'lit-cells' ? undefined : ('b' as const), color: 'w' as const },
    ]
    const bSpecs = [
      { square: 'c5' as const, piece: targetMode === 'lit-cells' ? undefined : ('b' as const), color: 'b' as const },
      { square: 'f6' as const, piece: targetMode === 'lit-cells' ? undefined : ('n' as const), color: 'b' as const },
      { square: 'd5' as const, piece: targetMode === 'lit-cells' ? undefined : ('p' as const), color: 'b' as const },
    ]

    const wState = recalculateSidePoints(mateChess, createInitialSideState('w', wSpecs), targetMode)
    const bState = recalculateSidePoints(
      mateChess,
      {
        ...createInitialSideState('b', bSpecs),
        variationIndex: 3,
        rerollCount: 2,
        penaltyPoints: 450,
      },
      targetMode
    )

    setOpponentType('hotseat')
    setBaseFen(mateSetupFen)
    setSanHistory([])
    setFen(mateSetupFen)
    setTurnCount(3)
    setSelectedPiece(null)
    setWhiteState(wState)
    setBlackState(bState)
    setOutcome(null)
    setLastMove(null)
    setLastMoveAnnotation(null)
    setClashBanner(null)
    setHintSquares({ from: 'd8', to: 'h4' })
    setObstructionLogs([
      {
        id: 'test-mate-log',
        color: 'b',
        message: 'Checkmate-on-Points Example: Black sits at -450 pts vs White +667 pts. Move Black Queen d8 → h4 to deliver Checkmate and see who wins on points!',
      },
    ])
    setNudge(
      'Move the highlighted Black Queen from d8 to h4 (Checkmate!), or click "Deliver Checkmate" inside How Rules Work.'
    )
  }

  const botChosenSkin: PieceSkinId = useMemo(() => {
    const candidate = SABOTAGE_BOT_SKINS[(seedCounter - 1) % SABOTAGE_BOT_SKINS.length]
    return candidate === skinId ? 'sakura' : candidate
  }, [seedCounter, skinId])

  const activeBlackSkinId: PieceSkinId =
    opponentType === 'hotseat' ? hotseatBlackSkin : botChosenSkin

  const boardSizeClass =
    viewMode === '3d'
      ? 'w-full max-w-[780px]'
      : 'w-full max-w-[min(660px,calc(100vh-11rem))]'

  const turnCounterClass =
    turnCount >= 75
      ? 'bg-rose-500/20 text-rose-200 border-rose-400/60 animate-pulse'
      : turnCount >= 65
        ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
        : 'bg-[#21201d] text-stone-200 border-[#3d3b38]'

  const botBeatPlayer = Boolean(outcome?.ended && opponentType === 'bot' && outcome.winner === 'b')
  const isDrawOutcome = Boolean(outcome?.ended && outcome.winner === 'draw')

  const blackDisplayName = opponentType === 'bot' ? `${vesper.name} · ${vesper.title}` : 'Player 2 (Black)'
  const blackShortName = opponentType === 'bot' ? vesper.name : 'Black'

  // Live Tug-of-War Momentum calculation (includes +500 completion bonus once match ends)
  const displayWhiteNet = outcome?.ended ? outcome.whiteFinalPoints : whiteState.netPoints
  const displayBlackNet = outcome?.ended ? outcome.blackFinalPoints : blackState.netPoints
  const netDelta = displayWhiteNet - displayBlackNet
  const whiteMomentumPct = Math.max(10, Math.min(90, Math.round(50 + netDelta / 22)))
  const blackMomentumPct = 100 - whiteMomentumPct

  const topSide: Color = sabotageOrientation === 'w' ? 'b' : 'w'
  const bottomSide: Color = sabotageOrientation

  const sidesConfig = [
    {
      label: 'You (White)',
      shortLabel: 'White',
      state: whiteState,
      displayNetPoints: displayWhiteNet,
      matchedSquares: whiteMatchedSquares,
      pieceSkin: skinId,
      accent: 'sky' as const,
      isVesper: false,
    },
    {
      label: blackDisplayName,
      shortLabel: blackShortName,
      state: blackState,
      displayNetPoints: displayBlackNet,
      matchedSquares: blackMatchedSquares,
      pieceSkin: activeBlackSkinId,
      accent: 'fuchsia' as const,
      isVesper: opponentType === 'bot',
    },
  ]

  return (
    <div className="space-y-2.5">
      <div className="rc-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
            <Swords className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-sm font-extrabold text-white">
                1v1 Sabotage · {initialTargets.formationName}
              </h2>
              <span
                data-testid="sabotage-ranked-badge"
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  isRankedMatch
                    ? 'bg-[#81b64c]/15 text-[#a3d160] border-[#81b64c]/45'
                    : 'bg-amber-500/15 text-amber-200 border-amber-400/45'
                }`}
              >
                {isRankedMatch ? (
                  <>
                    <ShieldCheck className="w-3 h-3" /> Ranked vs {vesper.name}
                  </>
                ) : (
                  'Practice / Hotseat — Unranked'
                )}
              </span>
              <span
                data-testid="sabotage-turn-counter"
                className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${turnCounterClass}`}
              >
                <Clock className="w-3 h-3" />
                Turn {turnCount} / {MAX_SABOTAGE_TURNS}
              </span>
            </div>
            <p className="text-[11px] text-stone-400 hidden xl:block">
              Mirrored targets on one shared board — break your rival’s pattern to deal escalating point penalties.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <ViewModeToggle value={viewMode} onChange={onChangeViewMode} size="sm" />

          <button
            type="button"
            onClick={() => handleSelectOpponentType('bot')}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
              opponentType === 'bot'
                ? 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]'
                : 'bg-[#21201d] text-stone-300 border-[#3d3b38]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-rose-400" />
            vs {vesper.name}
          </button>
          <button
            type="button"
            onClick={() => handleSelectOpponentType('hotseat')}
            className={`inline-flex items-center justify-center gap-1 px-2.5 min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
              opponentType === 'hotseat'
                ? 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/50'
                : 'bg-[#21201d] text-stone-300 border-[#3d3b38]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            2P Hotseat
          </button>

          {opponentType === 'hotseat' && (
            <select
              value={hotseatBlackSkin}
              onChange={(e) => {
                soundEffects.playUiClick()
                setHotseatBlackSkin(e.target.value as PieceSkinId)
              }}
              aria-label="Player 2 piece style"
              className="px-2.5 min-h-[40px] max-w-full rounded-lg bg-[#21201d] border border-fuchsia-400/40 text-xs font-semibold text-fuchsia-200"
            >
              {PIECE_SKINS.map((s) => (
                <option key={s.id} value={s.id}>
                  P2 Pieces: {s.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={targetMode}
            onChange={(e) => {
              soundEffects.playUiClick()
              setTargetMode(e.target.value as TargetMode)
            }}
            aria-label="Sabotage target rule"
            className="px-2.5 min-h-[40px] max-w-full rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-semibold text-stone-200"
          >
            <option value="spotlight">Spotlight Pieces</option>
            <option value="lit-cells">Zone Targets</option>
          </select>

          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              const next = !showGhostOverlay
              setShowGhostOverlay(next)
              onToggleGhostDefault(next)
            }}
            className={`inline-flex items-center justify-center gap-1 px-2.5 min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
              showGhostOverlay
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                : 'bg-[#21201d] text-stone-300 border-[#3d3b38]'
            }`}
          >
            {showGhostOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Overlay
          </button>

          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              setRulesDrawerOpen((v) => !v)
            }}
            aria-expanded={rulesDrawerOpen}
            className={`inline-flex items-center justify-center gap-1 px-2.5 min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
              rulesDrawerOpen
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                : 'bg-[#21201d] text-stone-300 border-[#3d3b38] hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            How Rules Work
          </button>

          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              setSeedCounter((s) => s + 1)
            }}
            className="inline-flex items-center justify-center gap-1 px-2.5 min-h-[40px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-stone-100 border border-[#4a4742] text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Match
          </button>
        </div>
      </div>

      {/* Collapsible How Rules Work Drawer (interactive rule walkthroughs strictly gated as Unranked) */}
      {rulesDrawerOpen && (
        <div
          data-testid="sabotage-rules-drawer"
          className="rounded-xl bg-[#21201d] border border-[#3d3b38] px-3.5 py-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-amber-200">
              How 1v1 Sabotage Works (Interactive Examples · Unranked)
            </span>
            <span className="text-[11px] text-stone-400">
              Break a rival’s required piece → escalating penalty (<strong className="text-rose-300">-150 → -300 → -450</strong>) &amp; fresh pattern. Highest Net Points wins!
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlayOneSmartMove}
              disabled={Boolean(outcome?.ended)}
              className="chess-btn-primary inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg disabled:opacity-40 text-xs cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Watch 1 Smart Move ({chess.turn() === 'w' ? 'White' : 'Black'})
            </button>

            <button
              type="button"
              onClick={handleSimulateObstructionReroll}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 text-xs font-semibold cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              See Obstruction Penalty Example
            </button>

            <button
              type="button"
              onClick={handleLoadCheckmatePointsTest}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 text-xs font-semibold cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              See Checkmate-on-Points Example
            </button>

            {hintSquares?.from === 'd8' && hintSquares?.to === 'h4' && !outcome?.ended && (
              <button
                type="button"
                onClick={() => {
                  setUsedAssist(true)
                  applyMoveAndEvaluate('d8', 'h4', undefined, undefined, undefined, undefined, undefined, true)
                }}
                className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-rose-600 text-white font-bold text-xs shadow cursor-pointer animate-pulse"
              >
                Deliver Checkmate (Qh4#) &amp; Check Winner!
              </button>
            )}
          </div>
        </div>
      )}

      {outcome?.ended && (
        <div
          data-testid="sabotage-outcome-banner"
          className={`rounded-xl bg-[#302e2b] border-2 p-4 shadow-2xl ${
            botBeatPlayer
              ? 'border-rose-500'
              : isDrawOutcome
                ? 'border-amber-400'
                : 'border-[#81b64c]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {opponentType === 'bot' ? (
                <CharacterPortrait
                  characterId="vesper"
                  expression={botBeatPlayer ? 'cheering' : 'impressed'}
                  size="md"
                />
              ) : (
                <Trophy
                  className={`w-6 h-6 shrink-0 ${isDrawOutcome ? 'text-stone-300' : 'text-amber-400'}`}
                />
              )}
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-white">{outcome.headline}</h3>
                <p className="text-xs text-stone-200">
                  {outcome.explanation}
                  {outcome.winner === 'w' && isRankedMatch
                    ? ' · Earned +120 Coins & +12 Competitive Elo!'
                    : !isRankedMatch
                      ? ' · Practice / Hotseat — Unranked (no Coins or Elo awarded).'
                      : ''}
                </p>
                {opponentType === 'bot' && (
                  <p className="text-xs italic text-rose-200/90 mt-1">
                    {vesper.name}: &ldquo;{vesperQuote}&rdquo;
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setSeedCounter((s) => s + 1)
              }}
              className="chess-btn-primary px-4 min-h-[40px] rounded-lg text-xs cursor-pointer"
            >
              Play Rematch
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 flex flex-col items-center gap-2">
          {/* Dramatic Clash Callout Banner on Obstruction Reroll */}
          {clashBanner && (
            <div
              key={clashBanner.id}
              data-testid="sabotage-clash-banner"
              role="status"
              className={`${boardSizeClass} rounded-xl px-3.5 py-2.5 border-2 shadow-lg flex items-center justify-between gap-3 animate-pulse ${
                clashBanner.victim === 'w'
                  ? 'bg-rose-950/80 border-rose-400 text-rose-100'
                  : 'bg-amber-950/80 border-amber-400 text-amber-100'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Flame
                  className={`w-5 h-5 shrink-0 ${
                    clashBanner.victim === 'w' ? 'text-rose-300' : 'text-amber-300'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black tracking-wide uppercase">
                    {clashBanner.headline}
                  </div>
                  <div className="text-[11px] opacity-90 truncate">{clashBanner.detail}</div>
                </div>
              </div>
              <span className="shrink-0 font-mono font-black text-xs px-2 py-0.5 rounded bg-black/35 border border-white/15">
                -{clashBanner.penalty} pts
              </span>
            </div>
          )}

          {/* Tug-of-War Momentum Bar directly above the board */}
          <div
            data-testid="sabotage-momentum-bar"
            className={`${boardSizeClass} rounded-xl bg-[#21201d] border border-[#3d3b38] px-3 py-2 space-y-1.5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-bold">
              <span className="text-sky-300 tabular-nums">
                White · {whiteMomentumPct}%
                <span className="hidden sm:inline ml-1.5 font-mono text-stone-300">
                  ({displayWhiteNet} pts)
                </span>
              </span>
              <span className="text-[10px] uppercase tracking-wider font-extrabold text-stone-400">
                {netDelta === 0
                  ? 'Dead Even'
                  : netDelta > 0
                    ? `White +${netDelta}`
                    : `${blackShortName} +${Math.abs(netDelta)}`}
              </span>
              <span className="text-rose-300 tabular-nums">
                <span className="hidden sm:inline mr-1.5 font-mono text-stone-300">
                  ({displayBlackNet} pts)
                </span>
                {blackMomentumPct}% · {blackShortName}
              </span>
            </div>
            <div className="relative h-2.5 w-full rounded-full overflow-hidden bg-[#161512] flex">
              <div
                className="h-full bg-gradient-to-r from-sky-500 via-sky-400 to-[#81b64c] transition-all duration-500 ease-out"
                style={{ width: `${whiteMomentumPct}%` }}
              />
              <div
                className="h-full bg-gradient-to-r from-rose-500 via-fuchsia-500 to-rose-600 transition-all duration-500 ease-out"
                style={{ width: `${blackMomentumPct}%` }}
              />
              {/* Tug-of-War Spark Knot */}
              <span
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] transition-all duration-500"
                style={{ left: `${whiteMomentumPct}%` }}
              />
            </div>
          </div>

          {/* Compact Mobile Score & Target Summary (< lg) right above the board */}
          <div
            data-testid="sabotage-mobile-summary"
            className={`${boardSizeClass} lg:hidden grid grid-cols-2 gap-2`}
          >
            {sidesConfig.map(({ shortLabel, state, displayNetPoints, matchedSquares, pieceSkin, accent }) => {
              const isTurn = chess.turn() === state.color && !outcome?.ended
              const negative = displayNetPoints < 0
              return (
                <div
                  key={`mob-${state.color}`}
                  className={`rounded-lg px-2.5 py-2 border ${
                    isTurn
                      ? accent === 'sky'
                        ? 'bg-[#302e2b] border-sky-400/70'
                        : 'bg-[#302e2b] border-fuchsia-400/70'
                      : 'bg-[#21201d] border-[#3d3b38]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-bold text-white truncate">
                      {shortLabel} ({state.matchedCount}/{state.totalTargets})
                    </span>
                    <span
                      className={`font-mono font-extrabold tabular-nums ${
                        negative ? 'text-rose-400' : 'text-[#a3d160]'
                      }`}
                    >
                      {displayNetPoints} pts
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {state.targetSpecs.map((spec) => (
                      <TargetSpecChip
                        key={`mob-${state.color}-${spec.square}`}
                        spec={spec}
                        sideColor={state.color}
                        matched={matchedSquares.includes(spec.square)}
                        pieceSkinId={pieceSkin}
                      />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Top Player Plate */}
          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs`}>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {topSide === 'b' && opponentType === 'bot' ? (
                <CharacterPortrait
                  characterId="vesper"
                  expression={vesperExpression}
                  size="sm"
                />
              ) : (
                <span
                  className={`w-3 h-3 rounded-sm border shrink-0 ${
                    topSide === 'b'
                      ? 'bg-[#2f2d2a] border-stone-500'
                      : 'bg-white border-stone-400'
                  }`}
                />
              )}
              <span className="font-bold text-stone-100 truncate">
                {topSide === 'b' ? blackDisplayName : 'You (White)'}
              </span>
              <CapturedPiecesStrip
                chess={chess}
                side={topSide}
                whiteSkinId={skinId}
                blackSkinId={activeBlackSkinId}
              />
            </div>
            {chess.turn() === topSide && !outcome?.ended && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-sky-600/90 text-white">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                {topSide === 'b' && opponentType === 'bot' ? `${vesper.name} Plotting…` : 'Turn'}
              </span>
            )}
          </div>

          <ChessBoardView
            chess={chess}
            interactive={isMatchLive}
            orientation={sabotageOrientation}
            skinId={skinId}
            whiteSkinId={skinId}
            blackSkinId={activeBlackSkinId}
            boardThemeId={boardThemeId}
            vfxId={vfxId}
            viewMode={viewMode}
            showGhostOverlay={showGhostOverlay}
            targetMode={targetMode}
            targetSpecs={combinedSpecs}
            matchedSquares={combinedMatchedSquares}
            hintSquares={hintSquares}
            lastMove={lastMove}
            lastMoveAnnotation={lastMoveAnnotation}
            flowStreak={whiteFlowStreak}
            premoves={premoveQueue}
            premoveColor={isMatchLive ? playerSide : null}
            onQueuePremove={handleQueuePremove}
            onClearPremoves={handleClearPremoves}
            onSelectPiece={(p) => setSelectedPiece(p)}
            onAttemptMove={(from, to, promo) => playerMoveHandlerRef.current(from, to, promo)}
            onNudge={(msg) => setNudge(msg)}
            sizeClass={boardSizeClass}
          />

          {/* Bottom Player Plate */}
          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs`}>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {bottomSide === 'b' && opponentType === 'bot' ? (
                <CharacterPortrait
                  characterId="vesper"
                  expression={vesperExpression}
                  size="sm"
                />
              ) : (
                <span
                  className={`w-3 h-3 rounded-sm border shrink-0 ${
                    bottomSide === 'w'
                      ? 'bg-white border-stone-400'
                      : 'bg-[#2f2d2a] border-stone-500'
                  }`}
                />
              )}
              <span className="font-bold text-white truncate">
                {bottomSide === 'w' ? 'You (White)' : blackDisplayName}
              </span>
              <CapturedPiecesStrip
                chess={chess}
                side={bottomSide}
                whiteSkinId={skinId}
                blackSkinId={activeBlackSkinId}
              />
            </div>
            <div className="flex items-center gap-2">
              {chess.inCheck() && (
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                  IN CHECK
                </span>
              )}
              {chess.turn() === bottomSide && !outcome?.ended && (
                <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-[#81b64c] text-white">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  Your Turn
                </span>
              )}
            </div>
          </div>

          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2`}>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setSabotageOrientation((o) => (o === 'w' ? 'b' : 'w'))
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-[#302e2b] border border-[#4a4742] text-xs font-semibold text-stone-200 cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5" /> Flip Board
              </button>
              <span
                className={`inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-lg border text-xs font-mono font-bold ${turnCounterClass}`}
              >
                <Clock className="w-3.5 h-3.5" />
                {turnCount}/{MAX_SABOTAGE_TURNS}
              </span>
            </div>
            {nudge && (
              <div className="flex-1 min-w-[200px] max-w-full rounded-lg bg-[#302e2b] border border-[#4a4742] px-3 py-2 text-xs text-stone-200 break-words">
                {nudge}
              </div>
            )}
          </div>

          {selectedPiece && (
            <div className={`${boardSizeClass} rounded-lg bg-[#21201d] border border-sky-500/35 px-3.5 py-2 text-xs text-sky-100`}>
              {getPieceMovementGuide(selectedPiece)}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-2.5">
          {/* Vesper Rival Banter Card (when playing vs Vesper) */}
          {opponentType === 'bot' && (
            <div
              data-testid="sabotage-vesper-card"
              className="rounded-xl bg-[#302e2b] border border-rose-500/40 p-3 flex items-start gap-3"
            >
              <CharacterPortrait
                characterId="vesper"
                expression={vesperExpression}
                size="md"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">{vesper.name}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-200 border border-rose-400/35">
                    {vesper.title}
                  </span>
                </div>
                <p className="text-xs text-stone-200 leading-relaxed italic">
                  &ldquo;{vesperQuote}&rdquo;
                </p>
              </div>
            </div>
          )}

          {/* Live Scoreboard Cards docked in right sidebar */}
          {sidesConfig.map(({ label, state, displayNetPoints, matchedSquares, pieceSkin, accent, isVesper }) => {
            const isTurn = chess.turn() === state.color && !outcome?.ended
            const negative = displayNetPoints < 0
            return (
              <div
                key={state.color}
                className={`rounded-xl p-3 border transition ${
                  isTurn
                    ? accent === 'sky'
                      ? 'bg-[#302e2b] border-sky-400/70 shadow-lg'
                      : 'bg-[#302e2b] border-fuchsia-400/70 shadow-lg'
                    : 'bg-[#302e2b]/70 border-[#3d3b38]'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    {isVesper ? (
                      <CharacterPortrait
                        characterId="vesper"
                        expression={vesperExpression}
                        size="sm"
                      />
                    ) : (
                      <span
                        className={`w-3 h-3 rounded-full border shrink-0 ${
                          state.color === 'w'
                            ? 'bg-white border-stone-400'
                            : 'bg-[#21201d] border-stone-400'
                        }`}
                      />
                    )}
                    <span className="text-xs font-bold text-white truncate">{label}</span>
                    {isTurn && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#81b64c] text-white shrink-0">
                        Turn
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-stone-400 shrink-0">
                    Pattern #{state.variationIndex}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-xs font-mono">
                  <div className="rounded-lg bg-[#21201d] px-2 py-1.5 border border-[#3d3b38]">
                    <div className="text-[10px] font-sans text-stone-400">Match</div>
                    <div className="font-bold text-[#a3d160] tabular-nums">+{state.proximityPoints}</div>
                  </div>
                  <div className="rounded-lg bg-[#21201d] px-2 py-1.5 border border-[#3d3b38]">
                    <div className="text-[10px] font-sans text-stone-400">
                      Penalties{state.rerollCount > 0 ? ` (${state.rerollCount})` : ''}
                    </div>
                    <div className="font-bold text-rose-400 tabular-nums">-{state.penaltyPoints}</div>
                  </div>
                  <div className="rounded-lg bg-[#21201d] px-2 py-1.5 border border-[#3d3b38]">
                    <div className="text-[10px] font-sans text-stone-400">Net</div>
                    <div
                      data-testid={`net-points-${state.color}`}
                      className={`font-extrabold tabular-nums ${
                        negative ? 'text-rose-400' : 'text-white'
                      }`}
                    >
                      {displayNetPoints}
                    </div>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {state.targetSpecs.map((spec) => (
                    <TargetSpecChip
                      key={`${state.color}-${spec.square}`}
                      spec={spec}
                      sideColor={state.color}
                      matched={matchedSquares.includes(spec.square)}
                      pieceSkinId={pieceSkin}
                    />
                  ))}
                </div>
              </div>
            )
          })}

          <div className="rc-card p-3.5 space-y-2">
            <h3 className="text-xs font-bold text-white">Sabotage Clash Feed</h3>
            {obstructionLogs.length === 0 ? (
              <p className="text-xs text-stone-400 leading-relaxed">
                Block or capture a rival’s required piece to hit them with escalating penalties (
                <code className="text-rose-300">-150 → -300</code>) and deal them a brand-new pattern.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {obstructionLogs.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-lg p-2 text-xs border ${
                      item.color === 'w'
                        ? 'bg-sky-950/40 border-sky-500/30 text-sky-100'
                        : 'bg-fuchsia-950/40 border-fuchsia-500/30 text-fuchsia-100'
                    }`}
                  >
                    {item.message}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rc-card p-3 text-xs text-stone-300 space-y-1">
            <div className="font-bold text-white">Checkmate &amp; Turn Limit Rule</div>
            <p className="text-stone-400 leading-relaxed">
              Checkmate or reaching <strong>Turn {MAX_SABOTAGE_TURNS}</strong> ends the duel immediately and crowns whoever holds higher{' '}
              <strong>Net Points</strong>!
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
