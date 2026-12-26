import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { fireConfetti, clearConfetti } from '../utils/celebration'
import {
  AlertTriangle,
  ArrowUpDown,
  Bot,
  Clock,
  Eye,
  EyeOff,
  FlaskConical,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  Wand2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { ChessBoardView } from '../components/ChessBoardView'
import { ViewModeToggle } from '../components/ViewModeToggle'
import { PIECE_SKINS, getBoardTheme, getPieceSkin } from '../config/cosmetics'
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
  TargetMode,
  VfxId,
} from '../types/game'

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

const MAX_SABOTAGE_TURNS = 80

const SABOTAGE_BOT_SKINS: PieceSkinId[] = [
  'molten-lava',
  'neon',
  'obsidian-gold',
  'copper-patina',
  'glacier',
  'rosewood',
]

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
  const [opponentType, setOpponentType] = useState<'bot' | 'hotseat'>('bot')
  const [hotseatBlackSkin, setHotseatBlackSkin] = useState<PieceSkinId>('molten-lava')
  const [targetMode, setTargetMode] = useState<TargetMode>('spotlight')
  const [seedCounter, setSeedCounter] = useState(1)
  const [showGhostOverlay, setShowGhostOverlay] = useState<boolean>(ghostOverlayDefault)
  const [sabotageOrientation, setSabotageOrientation] = useState<Color>('w')
  const [labOpen, setLabOpen] = useState(false)
  const [usedAssist, setUsedAssist] = useState(false)

  const [fen, setFen] = useState<string>(() => new Chess().fen())
  const [turnCount, setTurnCount] = useState(0)
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null)
  const [selectedPiece, setSelectedPiece] = useState<PieceSymbol | null>(null)
  const [nudge, setNudge] = useState<string | null>(
    'You are White (bottom). Click a White piece to build your targets while blocking Black!'
  )
  const [hintSquares, setHintSquares] = useState<{ from: Square; to: Square } | null>(null)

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
  const botTimerRef = useRef<number | null>(null)

  const isRankedMatch = opponentType === 'bot' && !usedAssist

  const startFreshMatch = (nextSeed: number, mode: TargetMode) => {
    clearConfetti()
    if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
    const fresh = generateSymmetricSabotageTargets(`sab-${nextSeed}`, mode)
    const freshChess = new Chess()
    setFen(freshChess.fen())
    setTurnCount(0)
    setLastMove(null)
    setHintSquares(null)
    setOutcome(null)
    setUsedAssist(false)
    setObstructionLogs([])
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

  const chess = useMemo(() => new Chess(fen), [fen])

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
    const baseChess = overrideChess ? new Chess(overrideChess.fen()) : new Chess(fen)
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

    const wFeas = checkTargetFeasibility(baseChess, targetMode, nextWhite.targetSpecs, undefined, 'w')
    if (!wFeas.feasible) {
      const nextRerolls = nextWhite.rerollCount + 1
      const addedPenalty = calculateRerollPenalty(nextRerolls)
      const rolledSpecs = rerollDynamicTarget(baseChess, 'w', targetMode, nextTurnCount + nextRerolls)
      const msg = `White obstructed (${wFeas.reason ?? 'target impossible'})! -${addedPenalty} pts penalty → Variation #${nextWhite.variationIndex + 1} generated.`
      nextWhite = {
        ...nextWhite,
        targetSpecs: rolledSpecs,
        variationIndex: nextWhite.variationIndex + 1,
        rerollCount: nextRerolls,
        penaltyPoints: nextWhite.penaltyPoints + addedPenalty,
        rerollHistory: [msg, ...nextWhite.rerollHistory],
      }
      newLogs.push({ id: `w-${Date.now()}-${nextTurnCount}`, color: 'w', message: msg })
    }

    const bFeas = checkTargetFeasibility(baseChess, targetMode, nextBlack.targetSpecs, undefined, 'b')
    if (!bFeas.feasible) {
      const nextRerolls = nextBlack.rerollCount + 1
      const addedPenalty = calculateRerollPenalty(nextRerolls)
      const rolledSpecs = rerollDynamicTarget(baseChess, 'b', targetMode, nextTurnCount + nextRerolls * 7)
      const msg = `Black obstructed (${bFeas.reason ?? 'target impossible'})! -${addedPenalty} pts penalty → Variation #${nextBlack.variationIndex + 1} generated.`
      nextBlack = {
        ...nextBlack,
        targetSpecs: rolledSpecs,
        variationIndex: nextBlack.variationIndex + 1,
        rerollCount: nextRerolls,
        penaltyPoints: nextBlack.penaltyPoints + addedPenalty,
        rerollHistory: [msg, ...nextBlack.rerollHistory],
      }
      newLogs.push({ id: `b-${Date.now()}-${nextTurnCount}`, color: 'b', message: msg })
    }

    nextWhite = recalculateSidePoints(baseChess, nextWhite, targetMode)
    nextBlack = recalculateSidePoints(baseChess, nextBlack, targetMode)

    const targetLockedIn =
      newLogs.length === 0 &&
      (nextWhite.matchedCount > prevWhite.matchedCount ||
        nextBlack.matchedCount > prevBlack.matchedCount)
    const isCastle = moved.flags.includes('k') || moved.flags.includes('q')
    const isPromotion = Boolean(moved.promotion)

    setFen(baseChess.fen())
    setTurnCount(nextTurnCount)
    setLastMove({ from: moved.from, to: moved.to })
    setHintSquares(null)
    setWhiteState(nextWhite)
    setBlackState(nextBlack)
    if (newLogs.length > 0) {
      setObstructionLogs((prev) => [...newLogs, ...prev].slice(0, 8))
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
      setOutcome(matchRes)
      const effectiveUsedAssist = assistUsedOverride ?? usedAssist
      const rankedVictoryEligible = opponentType === 'bot' && !effectiveUsedAssist

      if (matchRes.winner === 'draw') {
        soundEffects.playUiClick()
      } else if (opponentType === 'bot' && matchRes.winner === 'b') {
        soundEffects.playDefeat()
      } else {
        soundEffects.playVictory()
        fireConfetti({ particleCount: 70, spread: 75, y: 0.6 })
        if (rankedVictoryEligible && matchRes.winner === 'w') {
          onMatchWon(120)
        }
      }
      return
    }

    if (newLogs.length > 0) {
      soundEffects.playObstructionWarning()
    } else {
      if (baseChess.inCheck()) {
        soundEffects.playCheck()
      } else if (isPromotion) {
        soundEffects.playPromote()
      } else if (isCastle) {
        soundEffects.playCastle()
      } else if (targetLockedIn) {
        soundEffects.playSnapMatch()
      } else if (moved.captured) {
        soundEffects.playCapture()
      } else {
        soundEffects.playMove()
      }

      if (targetLockedIn && (baseChess.inCheck() || isPromotion || isCastle)) {
        soundEffects.playSnapMatch()
      }
    }
  }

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
    setOutcome(null)
    setObstructionLogs([])
    applyMoveAndEvaluate('c7', 'c4', undefined, demoChess, baseW, baseB, 5, true)
    setNudge(
      'Demo Loaded: Black captured White’s required Bishop on c4! White took a -150 penalty (Net Points dropped!) and received Variation #2 automatically.'
    )
  }

  const handleLoadCheckmatePointsTest = () => {
    if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
    soundEffects.playUiClick()
    setUsedAssist(true)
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
    setFen(mateSetupFen)
    setTurnCount(3)
    setWhiteState(wState)
    setBlackState(bState)
    setOutcome(null)
    setLastMove(null)
    setHintSquares({ from: 'd8', to: 'h4' })
    setObstructionLogs([
      {
        id: 'test-mate-log',
        color: 'b',
        message: 'Checkmate-Points Test Ready: Black sits at -450 pts vs White +667 pts. Move Black Queen d8 → h4 to deliver Checkmate!',
      },
    ])
    setNudge(
      'Click the glowing Black Queen on d8 and move it to h4 (Checkmate!), or press "Deliver Checkmate" in the Playtest Lab.'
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

  const sidesConfig = [
    {
      label: 'White Architect',
      shortLabel: 'White',
      state: whiteState,
      matchedSquares: whiteMatchedSquares,
      accent: 'sky' as const,
    },
    {
      label: opponentType === 'bot' ? 'Black Sabotage Bot' : 'Black Architect',
      shortLabel: opponentType === 'bot' ? 'Bot' : 'Black',
      state: blackState,
      matchedSquares: blackMatchedSquares,
      accent: 'fuchsia' as const,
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
                    <ShieldCheck className="w-3 h-3" /> Ranked vs Bot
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
              Symmetric formations — obstructions drop Net Points; Checkmate resolves on Points.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <ViewModeToggle value={viewMode} onChange={onChangeViewMode} size="sm" />

          <button
            type="button"
            onClick={() => handleSelectOpponentType('bot')}
            className={`inline-flex items-center justify-center gap-1 px-2.5 min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
              opponentType === 'bot'
                ? 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]'
                : 'bg-[#21201d] text-stone-300 border-[#3d3b38]'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            vs Bot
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
            <option value="lit-cells">Lit Cells</option>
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
              setLabOpen((v) => !v)
            }}
            className={`inline-flex items-center justify-center gap-1 px-2.5 min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
              labOpen
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                : 'bg-[#21201d] text-stone-400 border-[#3d3b38] hover:text-stone-200'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Test Lab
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

      {/* Collapsible Rule Test Lab (AI auto-mover & playtest fixtures strictly gated here so ranked stays fair) */}
      {labOpen && (
        <div className="rounded-xl bg-[#21201d] border border-[#3d3b38] px-3.5 py-2.5 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-stone-400 mr-1">
            Rule Test Lab (Unranked):
          </span>
          <button
            type="button"
            onClick={handlePlayOneSmartMove}
            disabled={Boolean(outcome?.ended)}
            className="chess-btn-primary inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg disabled:opacity-40 text-xs cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Play 1 Move ({chess.turn() === 'w' ? 'White' : 'Black'})
          </button>

          <button
            type="button"
            onClick={handleSimulateObstructionReroll}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 text-xs font-semibold cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Simulate Obstruction Re-Roll (Minus Pts)
          </button>

          <button
            type="button"
            onClick={handleLoadCheckmatePointsTest}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 text-xs font-semibold cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Load Checkmate-Points Test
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
              {botBeatPlayer ? (
                <ShieldAlert className="w-6 h-6 text-rose-400 shrink-0" />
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
          {/* Compact Mobile Score & Target Summary (< lg) right above the board */}
          <div
            data-testid="sabotage-mobile-summary"
            className={`${boardSizeClass} lg:hidden grid grid-cols-2 gap-2`}
          >
            {sidesConfig.map(({ shortLabel, state, matchedSquares, accent }) => {
              const isTurn = chess.turn() === state.color && !outcome?.ended
              const negative = state.netPoints < 0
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
                      className={`font-mono font-extrabold ${
                        negative ? 'text-rose-400' : 'text-[#a3d160]'
                      }`}
                    >
                      {state.netPoints} pts
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {state.targetSpecs.map((spec) => {
                      const matched = matchedSquares.includes(spec.square)
                      return (
                        <span
                          key={`mob-${state.color}-${spec.square}`}
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            matched
                              ? 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/60'
                              : 'bg-[#1a1917] text-stone-300 border-[#3d3b38]'
                          }`}
                        >
                          {spec.piece ? spec.piece.toUpperCase() : 'ANY'}@{spec.square}
                        </span>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Top Player Plate */}
          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs`}>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className={`w-3 h-3 rounded-sm border shrink-0 ${
                  sabotageOrientation === 'w'
                    ? 'bg-[#2f2d2a] border-stone-500'
                    : 'bg-white border-stone-400'
                }`}
              />
              <span className="font-bold text-stone-200">
                {sabotageOrientation === 'w'
                  ? opponentType === 'bot'
                    ? 'Black Sabotage Bot'
                    : 'Black Architect (P2)'
                  : 'White Architect (You)'}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200">
                Pieces: {getPieceSkin(sabotageOrientation === 'w' ? activeBlackSkinId : skinId).name}
              </span>
            </div>
            {chess.turn() === (sabotageOrientation === 'w' ? 'b' : 'w') && !outcome?.ended && (
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-sky-600 text-white">
                Active Turn
              </span>
            )}
          </div>

          <ChessBoardView
            chess={chess}
            interactive={
              !outcome?.ended && (opponentType === 'hotseat' || chess.turn() === 'w')
            }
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
            onSelectPiece={(p) => setSelectedPiece(p)}
            onAttemptMove={(from, to, promo) => applyMoveAndEvaluate(from, to, promo)}
            onNudge={(msg) => setNudge(msg)}
            sizeClass={boardSizeClass}
          />

          {/* Bottom Player Plate */}
          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs`}>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className={`w-3 h-3 rounded-sm border shrink-0 ${
                  sabotageOrientation === 'w'
                    ? 'bg-white border-stone-400'
                    : 'bg-[#2f2d2a] border-stone-500'
                }`}
              />
              <span className="font-bold text-white">
                {sabotageOrientation === 'w'
                  ? 'White Architect (You)'
                  : opponentType === 'bot'
                    ? 'Black Sabotage Bot'
                    : 'Black Architect (P2)'}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#81b64c]/15 border border-[#81b64c]/40 text-[#a3d160]">
                Your Pieces: {getPieceSkin(sabotageOrientation === 'w' ? skinId : activeBlackSkinId).name} · Your Board:{' '}
                {getBoardTheme(boardThemeId).name}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {chess.inCheck() && (
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                  IN CHECK
                </span>
              )}
              {chess.turn() === sabotageOrientation && !outcome?.ended && (
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-[#81b64c] text-white">
                  Active Turn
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
          {/* Live Scoreboard Cards docked in right sidebar */}
          {sidesConfig.map(({ label, state, matchedSquares, accent }) => {
            const isTurn = chess.turn() === state.color && !outcome?.ended
            const negative = state.netPoints < 0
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
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-3 h-3 rounded-full border ${
                        state.color === 'w'
                          ? 'bg-white border-stone-400'
                          : 'bg-[#21201d] border-stone-400'
                      }`}
                    />
                    <span className="text-xs font-bold text-white">{label}</span>
                    {isTurn && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#81b64c] text-white">
                        Turn
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-stone-400">
                    Var #{state.variationIndex}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-xs font-mono">
                  <div className="rounded-lg bg-[#21201d] px-2 py-1.5 border border-[#3d3b38]">
                    <div className="text-[10px] text-stone-400">Prox</div>
                    <div className="font-bold text-[#a3d160]">+{state.proximityPoints}</div>
                  </div>
                  <div className="rounded-lg bg-[#21201d] px-2 py-1.5 border border-[#3d3b38]">
                    <div className="text-[10px] text-stone-400">Pen ({state.rerollCount})</div>
                    <div className="font-bold text-rose-400">-{state.penaltyPoints}</div>
                  </div>
                  <div className="rounded-lg bg-[#21201d] px-2 py-1.5 border border-[#3d3b38]">
                    <div className="text-[10px] text-stone-400">Net</div>
                    <div
                      data-testid={`net-points-${state.color}`}
                      className={`font-extrabold ${
                        negative ? 'text-rose-400' : 'text-white'
                      }`}
                    >
                      {state.netPoints}
                    </div>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-1">
                  {state.targetSpecs.map((spec) => {
                    const matched = matchedSquares.includes(spec.square)
                    return (
                      <span
                        key={`${state.color}-${spec.square}`}
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                          matched
                            ? 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/60'
                            : 'bg-[#21201d] text-stone-300 border-[#3d3b38]'
                        }`}
                      >
                        {spec.piece ? spec.piece.toUpperCase() : 'ANY'}@{spec.square}
                      </span>
                    )
                  })}
                </div>
              </div>
            )
          })}

          <div className="rc-card p-3.5 space-y-2">
            <h3 className="text-xs font-bold text-white">Obstruction &amp; Re-Roll Feed</h3>
            {obstructionLogs.length === 0 ? (
              <p className="text-xs text-stone-400 leading-relaxed">
                Whenever you block or capture a required piece, your opponent loses escalating points (
                <code className="text-rose-300">-150 → -300</code>) and receives a new variation.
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
            <div className="font-bold text-white">Universal Checkmate &amp; Turn Limit Rule</div>
            <p className="text-stone-400 leading-relaxed">
              Checkmate or reaching <strong>Turn {MAX_SABOTAGE_TURNS}</strong> ends the board immediately and crowns whoever holds higher{' '}
              <strong>Net Points</strong>!
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
