import { Chess } from 'chess.js'
import {
  CheckCircle2,
  Clock,
  Copy,
  Flag,
  Gauge,
  RefreshCw,
  Timer,
  Trophy,
  Users,
  Zap,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { CharacterPortrait } from '../components/CharacterPortrait'
import { DualBoardArena } from '../components/DualBoardArena'
import {
  getCharacter,
  pickCharacterLine,
  type CharacterExpression,
  type CharacterId,
} from '../data/characters'
import { generateBlueprint } from '../engine/blueprintGenerator'
import { evaluateTargetMatch } from '../engine/scoringAndFeasibility'
import { createSeededRng } from '../engine/seededRandom'
import {
  createMultiplayerRoom,
  joinMultiplayerRoom,
  subscribeToMultiplayerRoom,
  updateMultiplayerRoom,
} from '../services/multiplayerRoomService'
import type {
  BoardThemeId,
  BoardViewMode,
  MultiplayerRoomState,
  PieceSkinId,
  PlayerProfile,
  RaceRule,
  TargetMode,
  VfxId,
} from '../types/game'
import { clearConfetti, fireConfetti } from '../utils/celebration'
import { copyTextSafely } from '../utils/clipboard'
import { haptics } from '../utils/haptics'

interface ParallelRaceViewProps {
  profile: PlayerProfile
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  onToggleGhostDefault: (val: boolean) => void
  onRaceWon: (coinReward: number, eloGain: number) => void
}

export function ParallelRaceView({
  profile,
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  onToggleGhostDefault,
  onRaceWon,
}: ParallelRaceViewProps) {
  const [opponentType, setOpponentType] = useState<'ai' | 'room'>('ai')
  const [raceRule, setRaceRule] = useState<RaceRule>('blitz')
  const [targetMode, setTargetMode] = useState<TargetMode>('spotlight')
  const [plyCount, setPlyCount] = useState<4 | 6 | 8>(4)
  const [seedIndex, setSeedIndex] = useState(1)

  // Live Room State
  const [roomState, setRoomState] = useState<MultiplayerRoomState | null>(null)
  const [joinCodeInput, setJoinCodeInput] = useState('')
  const [roomNotice, setRoomNotice] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  // Live Telemetry
  const [youState, setYouState] = useState<{
    matched: number
    total: number
    points: number
    moves: number
    finishedMs?: number
  }>({ matched: 0, total: 3, points: 0, moves: 0 })

  const [aiProgress, setAiProgress] = useState<{
    matched: number
    moves: number
    points: number
    finishedMs?: number
  }>({ matched: 0, moves: 0, points: 0 })

  const [waitingForOpponent, setWaitingForOpponent] = useState(false)

  const [raceOutcome, setRaceOutcome] = useState<{
    won: boolean
    headline: string
    details: string
  } | null>(null)

  const [ruleResetNonce, setRuleResetNonce] = useState(0)

  const raceStartRef = useRef<number>(Date.now())
  const outcomeSettledRef = useRef<boolean>(false)
  const raceLockedRef = useRef<boolean>(false)
  const copyTimerRef = useRef<number | null>(null)
  const aiProgressRef = useRef(aiProgress)
  aiProgressRef.current = aiProgress

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  raceLockedRef.current =
    outcomeSettledRef.current || waitingForOpponent || youState.finishedMs !== undefined

  const activeSeed = roomState ? roomState.seed : `race-${plyCount}-${seedIndex}`
  const activeMode = roomState ? roomState.targetMode : targetMode
  const activePly = roomState ? roomState.plyCount : plyCount
  const activeRule = roomState?.raceRule ?? raceRule

  // Named AI sprinter: Bolt for Blitz Speed, Tempo for Efficiency Golf
  const sprinterId: CharacterId = activeRule === 'efficiency' ? 'tempo' : 'bolt'
  const sprinter = useMemo(() => getCharacter(sprinterId), [sprinterId])

  const puzzle = useMemo(
    () =>
      generateBlueprint({
        seed: activeSeed,
        plyCount: activePly,
        targetMode: activeMode,
        forgiving: true,
        subtitle: `1v1 Parallel Race · Identical Real-Chess Blueprint (0% Luck)`,
      }),
    [activeSeed, activePly, activeMode]
  )

  const totalTargets = useMemo(
    () =>
      Math.max(
        1,
        evaluateTargetMatch(
          new Chess(),
          puzzle.targetFen,
          puzzle.targetMode,
          puzzle.targetSpecs
        ).totalCount
      ),
    [puzzle.targetFen, puzzle.targetMode, puzzle.targetSpecs]
  )

  // Compute realistic AI pace scaled to parMoves, rule, and player Elo
  const aiRacePlan = useMemo(() => {
    const rng = createSeededRng(`ai-pace-${puzzle.id}-${activeRule}`)
    const eloFactor = Math.max(0.78, Math.min(1.18, 1.12 - (profile.competitiveElo - 900) / 3600))
    const msPerParMove = activeRule === 'efficiency' ? 3000 : 2600
    const jitter = 0.92 + rng() * 0.18
    const totalFinishMs = Math.round(Math.max(12000, puzzle.parMoves * msPerParMove) * eloFactor * jitter)
    const extraMoves = activeRule === 'efficiency' ? Math.floor(rng() * 2) : Math.floor(rng() * 3)
    const targetMoves = puzzle.parMoves + extraMoves
    const tickMs = Math.max(420, Math.round(totalFinishMs / Math.max(1, totalTargets)))
    return { totalFinishMs, targetMoves, tickMs }
  }, [puzzle.id, puzzle.parMoves, activeRule, profile.competitiveElo, totalTargets])

  // Reset telemetry when puzzle, target count, or active race rule changes
  useEffect(() => {
    clearConfetti()
    raceStartRef.current = Date.now()
    outcomeSettledRef.current = false
    raceLockedRef.current = false
    setYouState({ matched: 0, total: totalTargets, points: 0, moves: 0 })
    setAiProgress({ matched: 0, moves: 0, points: 0 })
    setWaitingForOpponent(false)
    setRaceOutcome(null)
  }, [puzzle.id, totalTargets, activeRule])

  // Simulated Sprinter progression scaled smoothly to parMoves & totalTargets
  useEffect(() => {
    if (opponentType !== 'ai' || raceOutcome) return
    const timer = window.setInterval(() => {
      setAiProgress((prev) => {
        if (prev.finishedMs !== undefined) return prev
        const nextMatched = Math.min(totalTargets, prev.matched + 1)
        const finished = nextMatched >= totalTargets
        const nextMoves = finished
          ? aiRacePlan.targetMoves
          : Math.max(
              prev.moves,
              Math.min(
                aiRacePlan.targetMoves,
                Math.max(1, Math.round((nextMatched / totalTargets) * aiRacePlan.targetMoves))
              )
            )
        return {
          matched: nextMatched,
          moves: nextMoves,
          points: finished ? 1000 : Math.round((nextMatched / totalTargets) * 900),
          finishedMs: finished ? Date.now() - raceStartRef.current : undefined,
        }
      })
    }, aiRacePlan.tickMs)
    return () => window.clearInterval(timer)
  }, [opponentType, raceOutcome, totalTargets, aiRacePlan])

  // Subscribe to Live Room updates
  useEffect(() => {
    if (!roomState?.roomCode) return
    return subscribeToMultiplayerRoom(roomState.roomCode, (updated) => {
      setRoomState(updated)
    })
  }, [roomState?.roomCode])

  const liveOpponent = useMemo(() => {
    if (!roomState) return null
    const others = Object.values(roomState.players).filter((p) => p.uid !== profile.uid)
    return others[0] ?? null
  }, [roomState, profile.uid])

  const liveOpponentRef = useRef(liveOpponent)
  liveOpponentRef.current = liveOpponent

  // Immediately alert & resolve Blitz loss if opponent crosses the finish line first
  useEffect(() => {
    if (outcomeSettledRef.current || raceOutcome || activeRule !== 'blitz') return
    if (youState.finishedMs !== undefined) return

    const oppFinishedMs = opponentType === 'ai' ? aiProgress.finishedMs : liveOpponent?.finishedMs
    if (oppFinishedMs !== undefined) {
      outcomeSettledRef.current = true
      raceLockedRef.current = true
      setWaitingForOpponent(false)
      soundEffects.playObstructionWarning()
      soundEffects.playDefeat()
      const oppLabel = opponentType === 'ai' ? sprinter.name : (liveOpponent?.name ?? 'Opponent')
      setRaceOutcome({
        won: false,
        headline: `${oppLabel} Crossed the Finish Line First!`,
        details: `${oppLabel} finished Blitz in ${(oppFinishedMs / 1000).toFixed(1)}s. Hit Race Again for a rematch!`,
      })
    }
  }, [
    opponentType,
    activeRule,
    aiProgress.finishedMs,
    liveOpponent?.finishedMs,
    liveOpponent?.name,
    youState.finishedMs,
    raceOutcome,
    sprinter.name,
  ])

  // Resolve Live Room Efficiency Golf once BOTH players have finished
  useEffect(() => {
    if (
      outcomeSettledRef.current ||
      raceOutcome ||
      opponentType !== 'room' ||
      activeRule !== 'efficiency' ||
      !waitingForOpponent
    ) {
      return
    }
    if (youState.finishedMs === undefined || liveOpponent?.finishedMs === undefined) return

    outcomeSettledRef.current = true
    raceLockedRef.current = true
    setWaitingForOpponent(false)

    const youMoves = youState.moves
    const oppMoves = liveOpponent.moves
    const youTime = youState.finishedMs
    const oppTime = liveOpponent.finishedMs

    const won =
      youMoves < oppMoves || (youMoves === oppMoves && youTime <= oppTime)

    if (won) {
      soundEffects.playVictory()
      haptics.victory()
      fireConfetti({ particleCount: 65, spread: 75, y: 0.55 })
      onRaceWon(90, 10)
      setRaceOutcome({
        won: true,
        headline: 'You Won the 1v1 Efficiency Golf Race!',
        details: `Your ${youMoves} moves (${(youTime / 1000).toFixed(1)}s) beat ${liveOpponent.name}'s ${oppMoves} moves (${(oppTime / 1000).toFixed(1)}s). +90 Coins & +10 Elo!`,
      })
    } else {
      soundEffects.playDefeat()
      setRaceOutcome({
        won: false,
        headline: `${liveOpponent.name} Won on Efficiency!`,
        details: `Your ${youMoves} moves (${(youTime / 1000).toFixed(1)}s) vs ${liveOpponent.name}'s ${oppMoves} moves (${(oppTime / 1000).toFixed(1)}s).`,
      })
    }
  }, [
    opponentType,
    activeRule,
    waitingForOpponent,
    youState.finishedMs,
    youState.moves,
    liveOpponent?.finishedMs,
    liveOpponent?.moves,
    liveOpponent?.name,
    raceOutcome,
    onRaceWon,
  ])

  const rivalSkinId: PieceSkinId = useMemo(() => {
    if (opponentType === 'room' && liveOpponent?.equippedSkin) {
      return liveOpponent.equippedSkin
    }
    return skinId === 'neon' ? 'chrome' : 'neon'
  }, [opponentType, liveOpponent, skinId])

  const handleCreateRoom = async () => {
    soundEffects.playUiClick()
    const created = await createMultiplayerRoom({
      mode: 'race',
      seed: `race-${plyCount}-${seedIndex}-${Date.now()}`,
      plyCount,
      targetMode,
      raceRule,
      players: {
        [profile.uid]: {
          uid: profile.uid,
          name: profile.displayName,
          elo: profile.competitiveElo,
          equippedSkin: skinId,
          matchedCount: 0,
          totalCount: totalTargets,
          proximityPoints: 0,
          moves: 0,
        },
      },
    })
    setOpponentType('room')
    setRoomState(created)
    setRoomNotice(
      `Room ${created.roomCode} created! Open a second tab or share this code with a friend.`
    )
  }

  const handleJoinRoom = async () => {
    soundEffects.playUiClick()
    const joined = await joinMultiplayerRoom(joinCodeInput, {
      uid: profile.uid,
      name: profile.displayName,
      elo: profile.competitiveElo,
      equippedSkin: skinId,
    })
    if (!joined || joined.mode !== 'race') {
      soundEffects.playBlocked()
      setRoomNotice(`No active 1v1 Race room found for "${joinCodeInput.trim().toUpperCase()}".`)
      return
    }
    soundEffects.playSnapMatch()
    setOpponentType('room')
    setRoomState(joined)
    setRoomNotice(`Joined 1v1 Race Room ${joined.roomCode}!`)
  }

  const activeRoomCode = roomState?.roomCode ?? null

  const handleRaceAgain = useCallback(async () => {
    soundEffects.playUiClick()
    const nextIdx = seedIndex + 1
    setSeedIndex(nextIdx)

    if (opponentType === 'room' && activeRoomCode) {
      const nextSeed = `race-${activePly}-${nextIdx}-${Date.now()}`
      const updated = await updateMultiplayerRoom(activeRoomCode, (prev) => {
        const resetPlayers: MultiplayerRoomState['players'] = {}
        for (const [uid, p] of Object.entries(prev.players)) {
          const { finishedMs: _omitFinishedMs, ...playerBase } = p
          void _omitFinishedMs
          resetPlayers[uid] = {
            ...playerBase,
            matchedCount: 0,
            proximityPoints: 0,
            moves: 0,
          }
        }
        return {
          ...prev,
          seed: nextSeed,
          players: resetPlayers,
          updatedAt: Date.now(),
        }
      })
      if (updated) {
        setRoomState(updated)
      }
      setRoomNotice(`Started fresh rematch blueprint in Room ${activeRoomCode}!`)
    }
  }, [seedIndex, opponentType, activeRoomCode, activePly])

  const handlePlayNext = useCallback(() => {
    void handleRaceAgain()
  }, [handleRaceAgain])

  const handleBoardStateChange = useCallback(
    (chess: Chess, san: string[]) => {
      if (raceLockedRef.current) return

      const ev = evaluateTargetMatch(chess, puzzle.targetFen, puzzle.targetMode, puzzle.targetSpecs)
      setYouState((prev) => {
        if (prev.finishedMs !== undefined) return prev
        return {
          ...prev,
          matched: ev.matchedCount,
          total: ev.totalCount,
          points: ev.proximityPoints,
          moves: san.length,
        }
      })

      if (opponentType === 'room' && activeRoomCode) {
        void updateMultiplayerRoom(activeRoomCode, (prev) => {
          if (prev.players[profile.uid]?.finishedMs !== undefined) {
            return prev
          }
          return {
            ...prev,
            players: {
              ...prev.players,
              [profile.uid]: {
                uid: profile.uid,
                name: profile.displayName,
                elo: profile.competitiveElo,
                equippedSkin: skinId,
                matchedCount: ev.matchedCount,
                totalCount: ev.totalCount,
                proximityPoints: ev.proximityPoints,
                moves: san.length,
              },
            },
          }
        })
      }
    },
    [
      puzzle.targetFen,
      puzzle.targetMode,
      puzzle.targetSpecs,
      opponentType,
      activeRoomCode,
      profile.uid,
      profile.displayName,
      profile.competitiveElo,
      skinId,
    ]
  )

  const handleYouSolved = useCallback(
    (stats: { moves: number; elapsedMs: number }) => {
      if (raceLockedRef.current) return
      raceLockedRef.current = true

      const actualElapsedMs = Math.max(200, Date.now() - raceStartRef.current)
      setYouState((prev) => ({
        ...prev,
        matched: totalTargets,
        total: totalTargets,
        points: 1000,
        moves: stats.moves,
        finishedMs: actualElapsedMs,
      }))

      if (opponentType === 'room' && activeRoomCode) {
        void updateMultiplayerRoom(activeRoomCode, (prev) => ({
          ...prev,
          players: {
            ...prev.players,
            [profile.uid]: {
              uid: profile.uid,
              name: profile.displayName,
              elo: profile.competitiveElo,
              equippedSkin: skinId,
              matchedCount: totalTargets,
              totalCount: totalTargets,
              proximityPoints: 1000,
              moves: stats.moves,
              finishedMs: actualElapsedMs,
            },
          },
        }))
      }

      // If Blitz race was already lost before we finished, keep the defeat outcome intact
      if (outcomeSettledRef.current) return

      const currentLiveOpp = liveOpponentRef.current
      const currentAi = aiProgressRef.current

      // Live Room Efficiency Golf: wait for opponent's move count if they haven't finished yet
      if (opponentType === 'room' && activeRule === 'efficiency' && currentLiveOpp?.finishedMs === undefined) {
        soundEffects.playSnapMatch()
        setWaitingForOpponent(true)
        return
      }

      const oppMoves =
        opponentType === 'room'
          ? (currentLiveOpp?.moves ?? 99)
          : currentAi.finishedMs !== undefined
            ? currentAi.moves
            : aiRacePlan.targetMoves
      const oppFinishedMs =
        opponentType === 'room'
          ? currentLiveOpp?.finishedMs
          : currentAi.finishedMs ?? aiRacePlan.totalFinishMs

      const oppName = opponentType === 'room' ? (currentLiveOpp?.name ?? 'Opponent') : sprinter.name

      let won = true
      if (activeRule === 'blitz') {
        const actualOppFinish =
          opponentType === 'room' ? currentLiveOpp?.finishedMs : currentAi.finishedMs
        if (actualOppFinish !== undefined && actualOppFinish < actualElapsedMs) {
          won = false
        }
      } else {
        // Efficiency Golf: fewest moves wins, tie-broken by time
        if (oppMoves < stats.moves) {
          won = false
        } else if (
          oppMoves === stats.moves &&
          oppFinishedMs !== undefined &&
          oppFinishedMs < actualElapsedMs
        ) {
          won = false
        }
      }

      outcomeSettledRef.current = true
      if (won) {
        soundEffects.playVictory()
        haptics.victory()
        fireConfetti({ particleCount: 65, spread: 75, y: 0.55 })
        onRaceWon(90, 10)
        setRaceOutcome({
          won: true,
          headline: `You Beat ${oppName} in the 1v1 Parallel Race!`,
          details:
            activeRule === 'blitz'
              ? `Solved in ${(actualElapsedMs / 1000).toFixed(1)}s (${stats.moves} moves). +90 Coins & +10 Elo!`
              : `Solved in ${stats.moves} moves (Par ${puzzle.parMoves}) vs ${oppName}’s ${oppMoves} moves in ${(actualElapsedMs / 1000).toFixed(1)}s. +90 Coins & +10 Elo!`,
        })
      } else {
        soundEffects.playDefeat()
        setRaceOutcome({
          won: false,
          headline:
            activeRule === 'blitz'
              ? `${oppName} Crossed the Finish Line First!`
              : `${oppName} Won on Efficiency!`,
          details:
            activeRule === 'blitz'
              ? `Your time: ${(actualElapsedMs / 1000).toFixed(1)}s vs ${oppName}’s ${((oppFinishedMs ?? actualElapsedMs) / 1000).toFixed(1)}s.`
              : `Your moves: ${stats.moves} vs ${oppName}’s ${oppMoves} moves.`,
        })
      }
    },
    [
      totalTargets,
      opponentType,
      activeRoomCode,
      profile.uid,
      profile.displayName,
      profile.competitiveElo,
      skinId,
      activeRule,
      aiRacePlan.targetMoves,
      aiRacePlan.totalFinishMs,
      sprinter.name,
      onRaceWon,
      puzzle.parMoves,
    ]
  )

  // Live Lead / Lag Pace Delta pill calculation (normalized completion ratios)
  const oppMatched = opponentType === 'ai' ? aiProgress.matched : (liveOpponent?.matchedCount ?? 0)
  const oppTotal =
    opponentType === 'ai' ? totalTargets : Math.max(1, liveOpponent?.totalCount ?? totalTargets)
  const oppMovesLive = opponentType === 'ai' ? aiProgress.moves : (liveOpponent?.moves ?? 0)
  const youRatio = youState.matched / Math.max(1, youState.total)
  const oppRatio = oppMatched / oppTotal
  const ratioDelta = youRatio - oppRatio
  const targetDelta =
    Math.abs(ratioDelta) < 0.001
      ? 0
      : ratioDelta > 0
        ? Math.max(1, Math.round(ratioDelta * totalTargets))
        : -Math.max(1, Math.round(Math.abs(ratioDelta) * totalTargets))

  const paceDelta = useMemo(() => {
    if (raceOutcome) {
      return raceOutcome.won
        ? {
            label: 'Photo Finish — You Took the Tape!',
            tone: 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/60',
          }
        : {
            label: 'Outpaced at the Line — Run It Back!',
            tone: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
          }
    }
    if (waitingForOpponent) {
      return {
        label: 'Clubhouse Leader — Waiting for Rival Finish',
        tone: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
      }
    }
    if (opponentType === 'room' && !liveOpponent) {
      return {
        label: 'Waiting at the Starting Gate…',
        tone: 'bg-[#21201d] text-stone-300 border-[#3d3b38]',
      }
    }

    if (activeRule === 'efficiency') {
      if (targetDelta > 0) {
        return {
          label: `Ahead by ${targetDelta} target${targetDelta === 1 ? '' : 's'}!`,
          tone: 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/60',
        }
      }
      if (targetDelta < 0) {
        const behind = Math.abs(targetDelta)
        return {
          label: `Behind by ${behind} — stay sharp!`,
          tone: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
        }
      }
      if (youState.matched > 0 && youState.moves < oppMovesLive) {
        return {
          label: `Cleaner line (-${oppMovesLive - youState.moves} move${oppMovesLive - youState.moves === 1 ? '' : 's'})!`,
          tone: 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/60',
        }
      }
      if (youState.matched > 0 && youState.moves > oppMovesLive) {
        return {
          label: `Neck & neck — tighten up (+${youState.moves - oppMovesLive}m)!`,
          tone: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
        }
      }
      return {
        label: youState.matched === 0 ? 'On your marks — count every move!' : 'Neck & neck!',
        tone: 'bg-amber-500/15 text-amber-200 border-amber-400/45',
      }
    }

    // Blitz Speed
    if (targetDelta >= 2) {
      return {
        label: `Ahead by ${targetDelta} targets — keep flying!`,
        tone: 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/60',
      }
    }
    if (targetDelta === 1) {
      return {
        label: 'Ahead by 1 target!',
        tone: 'bg-[#81b64c]/20 text-[#a3d160] border-[#81b64c]/60',
      }
    }
    if (targetDelta === -1) {
      return {
        label: 'Behind by 1 — push!',
        tone: 'bg-rose-500/20 text-rose-200 border-rose-400/55 animate-pulse',
      }
    }
    if (targetDelta <= -2) {
      return {
        label: `Behind by ${Math.abs(targetDelta)} — sprint!`,
        tone: 'bg-rose-500/25 text-rose-100 border-rose-400/70 animate-pulse',
      }
    }
    if (youState.matched === 0 && oppMatched === 0) {
      return {
        label: 'Neck & neck — sprint to the first lock!',
        tone: 'bg-sky-500/15 text-sky-200 border-sky-400/45',
      }
    }
    if (youState.matched >= totalTargets - 1) {
      return {
        label: 'Photo finish — final target!',
        tone: 'bg-amber-500/25 text-amber-100 border-amber-400/70 animate-pulse',
      }
    }
    return {
      label: 'Neck & neck!',
      tone: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
    }
  }, [
    raceOutcome,
    waitingForOpponent,
    opponentType,
    liveOpponent,
    activeRule,
    targetDelta,
    youState.matched,
    youState.moves,
    oppMatched,
    oppMovesLive,
    totalTargets,
  ])

  // Reactive Sprinter expression & split quote
  const { sprinterExpression, sprinterQuote } = useMemo((): {
    sprinterExpression: CharacterExpression
    sprinterQuote: string
  } => {
    if (raceOutcome) {
      return raceOutcome.won
        ? {
            sprinterExpression: 'impressed',
            sprinterQuote: pickCharacterLine(sprinter, 'onVictory', seedIndex + youState.moves),
          }
        : {
            sprinterExpression: 'cheering',
            sprinterQuote: pickCharacterLine(sprinter, 'onDefeat', seedIndex + aiProgress.moves),
          }
    }
    if (youState.matched === 0 && aiProgress.matched === 0) {
      return { sprinterExpression: 'neutral', sprinterQuote: sprinter.intro }
    }
    if (youState.matched >= totalTargets - 1 || aiProgress.matched >= totalTargets - 1) {
      return {
        sprinterExpression: 'impressed',
        sprinterQuote: pickCharacterLine(sprinter, 'onCloseCall', seedIndex + youState.matched),
      }
    }
    if (targetDelta > 0) {
      return {
        sprinterExpression: 'impressed',
        sprinterQuote: pickCharacterLine(sprinter, 'onFlowStreak', seedIndex + youState.matched),
      }
    }
    if (targetDelta < 0) {
      return {
        sprinterExpression: 'cheering',
        sprinterQuote: pickCharacterLine(sprinter, 'onRivalCounter', seedIndex + aiProgress.matched),
      }
    }
    return {
      sprinterExpression: 'neutral',
      sprinterQuote: pickCharacterLine(sprinter, 'onEncouragement', seedIndex + youState.moves),
    }
  }, [
    raceOutcome,
    sprinter,
    seedIndex,
    youState.matched,
    youState.moves,
    aiProgress.matched,
    aiProgress.moves,
    totalTargets,
    targetDelta,
  ])

  return (
    <div className="space-y-4">
      {/* Mode Header & Room Controls */}
      <div className="rc-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 shrink-0 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-sky-300">
              <Flag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-white">
                1v1 Parallel Race · Pure Skill (0% Luck)
              </h2>
              <p className="text-xs text-stone-400">
                Both racers sculpt the exact same blueprint on separate boards. Pure skill — hints disabled!
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="inline-flex flex-wrap rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38]">
              <button
                type="button"
                disabled={Boolean(roomState)}
                onClick={() => {
                  if (activeRule === 'blitz') return
                  soundEffects.playUiClick()
                  setRaceRule('blitz')
                  setRuleResetNonce((n) => n + 1)
                }}
                className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-bold cursor-pointer disabled:opacity-55 ${
                  activeRule === 'blitz' ? 'bg-[#81b64c] text-white' : 'text-stone-300'
                }`}
              >
                <Timer className="w-3.5 h-3.5" /> Blitz Speed
              </button>
              <button
                type="button"
                disabled={Boolean(roomState)}
                onClick={() => {
                  if (activeRule === 'efficiency') return
                  soundEffects.playUiClick()
                  setRaceRule('efficiency')
                  setRuleResetNonce((n) => n + 1)
                }}
                className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-bold cursor-pointer disabled:opacity-55 ${
                  activeRule === 'efficiency' ? 'bg-[#81b64c] text-white' : 'text-stone-300'
                }`}
              >
                <Zap className="w-3.5 h-3.5" /> Efficiency Golf
              </button>
            </div>

            <select
              value={targetMode}
              disabled={Boolean(roomState)}
              onChange={(e) => {
                soundEffects.playUiClick()
                setTargetMode(e.target.value as TargetMode)
              }}
              aria-label="Race target mode"
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-bold text-stone-200"
            >
              <option value="lit-cells">Zone Targets</option>
              <option value="spotlight">Spotlight Pieces</option>
              <option value="full-board">Full Blueprint</option>
            </select>

            <select
              value={plyCount}
              disabled={Boolean(roomState)}
              onChange={(e) => {
                soundEffects.playUiClick()
                setPlyCount(Number(e.target.value) as 4 | 6 | 8)
              }}
              aria-label="Race move depth"
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-bold text-stone-200"
            >
              <option value={4}>4 Moves</option>
              <option value={6}>6 Moves</option>
              <option value={8}>8 Moves</option>
            </select>

            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setRoomState(null)
                setOpponentType('ai')
                setSeedIndex((s) => s + 1)
              }}
              className="chess-btn-primary inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              New Race
            </button>
          </div>
        </div>

        {/* Named Sprinter vs Live Room Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#3d3b38] text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setOpponentType('ai')
                setRoomState(null)
              }}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg font-bold border cursor-pointer ${
                opponentType === 'ai'
                  ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#a3d160]'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
              }`}
            >
              {activeRule === 'blitz' ? (
                <Timer className="w-3.5 h-3.5 text-sky-300" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-amber-300" />
              )}
              vs {sprinter.name} · {sprinter.title}
            </button>
            <button
              type="button"
              onClick={() => void handleCreateRoom()}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg font-bold border cursor-pointer ${
                opponentType === 'room'
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300 hover:border-stone-500'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> Create Live Race Room
            </button>

            {roomState && (
              <span
                data-testid="race-room-code"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1 rounded bg-[#21201d] border border-sky-500/40 font-mono text-sky-300 font-bold"
              >
                {roomState.roomCode}
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextSafely(roomState.roomCode)
                    if (ok) {
                      soundEffects.playUiClick()
                      setCopiedCode(true)
                      setRoomNotice(`Copied room code ${roomState.roomCode} to clipboard!`)
                      if (copyTimerRef.current !== null) {
                        window.clearTimeout(copyTimerRef.current)
                      }
                      copyTimerRef.current = window.setTimeout(() => {
                        setCopiedCode(false)
                        copyTimerRef.current = null
                      }, 1800)
                    } else {
                      soundEffects.playBlocked()
                      setCopiedCode(false)
                      setRoomNotice(
                        `Could not copy automatically — share room code ${roomState.roomCode} manually.`
                      )
                    }
                  }}
                  aria-label="Copy room code"
                  className="inline-flex items-center gap-1 p-1 hover:text-white cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedCode && <span className="text-[10px]">Copied!</span>}
                </button>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              maxLength={16}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value)}
              placeholder="Room RC-XXXXXX"
              className="w-32 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#21201d] border border-[#4a4742] font-mono text-xs text-white uppercase"
            />
            <button
              type="button"
              onClick={() => void handleJoinRoom()}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] font-bold text-stone-200 cursor-pointer"
            >
              Join Room
            </button>
          </div>
        </div>

        {roomNotice && (
          <div className="text-xs text-sky-200 bg-sky-950/40 border border-sky-500/30 rounded-lg px-3 py-1.5">
            {roomNotice}
          </div>
        )}
      </div>

      {/* Live Lead / Lag Pace Delta Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#21201d] border border-[#3d3b38] px-3.5 py-2">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-stone-300">
          <Gauge className="w-4 h-4 text-sky-300 shrink-0" />
          <span>{activeRule === 'blitz' ? 'Blitz Speed Split' : `Efficiency Golf · Par ${puzzle.parMoves}`}</span>
        </div>
        <span
          data-testid="race-pace-delta"
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border transition-colors ${paceDelta.tone}`}
        >
          {paceDelta.label}
        </span>
      </div>

      {/* Head-to-Head Telemetry */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#302e2b] border border-[#81b64c]/60 p-3.5 space-y-2.5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="font-extrabold text-white">
              You ({profile.displayName}) · {profile.competitiveElo} Elo
            </span>
            <span className="font-mono font-bold text-[#a3d160] tabular-nums">
              {youState.matched}/{youState.total} locked · {youState.moves} moves
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#21201d] overflow-hidden">
            <div
              className="h-full bg-[#81b64c] transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.round((youState.matched / Math.max(1, youState.total)) * 100))}%`,
              }}
            />
          </div>
          <div className="text-[11px] text-stone-400">
            {activeRule === 'blitz'
              ? 'First racer to lock all targets wins the sprint.'
              : `Fewest moves wins (Par ${puzzle.parMoves} · tie-broken by speed).`}
          </div>
        </div>

        <div className="rounded-xl bg-[#302e2b] border border-sky-500/40 p-3.5 space-y-2">
          <div className="flex items-start gap-3">
            {opponentType === 'ai' && (
              <CharacterPortrait
                characterId={sprinterId}
                expression={sprinterExpression}
                size="md"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                <span className="font-extrabold text-white">
                  {opponentType === 'ai'
                    ? `${sprinter.name} · ${sprinter.title}${sprinter.eloTag ? ` (${sprinter.eloTag})` : ''}`
                    : liveOpponent
                      ? `${liveOpponent.name} (${liveOpponent.elo} Elo)`
                      : 'Waiting for opponent to join room…'}
                </span>
                <span className="font-mono font-bold text-sky-300 tabular-nums">
                  {opponentType === 'ai'
                    ? aiProgress.finishedMs != null
                      ? `Finished in ${(aiProgress.finishedMs / 1000).toFixed(1)}s!`
                      : `${aiProgress.matched}/${totalTargets} locked · ${aiProgress.moves} moves`
                    : liveOpponent
                      ? liveOpponent.finishedMs != null
                        ? `Finished · ${liveOpponent.moves}m (${(liveOpponent.finishedMs / 1000).toFixed(1)}s)`
                        : `${liveOpponent.matchedCount}/${liveOpponent.totalCount} locked · ${liveOpponent.moves} moves`
                      : '0/' + totalTargets}
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-[#21201d] overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      opponentType === 'ai'
                        ? Math.round((aiProgress.matched / totalTargets) * 100)
                        : liveOpponent
                          ? Math.round(
                              (liveOpponent.matchedCount / Math.max(1, liveOpponent.totalCount)) * 100
                            )
                          : 0
                    )}%`,
                  }}
                />
              </div>

              {opponentType === 'ai' && (
                <p
                  data-testid="race-sprinter-quote"
                  className="text-[11px] italic text-stone-200/90 leading-snug"
                >
                  &ldquo;{sprinterQuote}&rdquo;
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {waitingForOpponent && !raceOutcome && (
        <div
          data-testid="race-waiting-banner"
          className="rounded-xl p-4 border-2 border-sky-400/70 bg-[#302e2b] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <Clock className="w-6 h-6 text-sky-400 animate-pulse shrink-0" />
            <div>
              <div className="text-sm font-extrabold text-white">
                Finished! Waiting for opponent&apos;s move count...
              </div>
              <div className="text-xs text-stone-300">
                You locked in the blueprint in {youState.moves} moves ({((youState.finishedMs ?? 0) / 1000).toFixed(1)}s). Comparing Efficiency Golf scores once your rival finishes!
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handlePlayNext}
            className="min-h-[38px] px-3.5 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
          >
            Start Rematch
          </button>
        </div>
      )}

      {raceOutcome && (
        <div
          data-testid="race-outcome-banner"
          className={`rounded-xl p-4 border-2 flex flex-wrap items-center justify-between gap-3 ${
            raceOutcome.won
              ? 'bg-[#302e2b] border-[#81b64c]'
              : 'bg-[#302e2b] border-rose-500/70'
          }`}
        >
          <div className="flex items-center gap-3">
            {opponentType === 'ai' ? (
              <CharacterPortrait
                characterId={sprinterId}
                expression={raceOutcome.won ? 'impressed' : 'cheering'}
                size="md"
              />
            ) : raceOutcome.won ? (
              <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-6 h-6 text-rose-400 shrink-0" />
            )}
            <div>
              <div className="text-base font-extrabold text-white">{raceOutcome.headline}</div>
              <div className="text-xs text-stone-300">{raceOutcome.details}</div>
              {opponentType === 'ai' && (
                <div className="text-xs italic text-sky-200/90 mt-0.5">
                  {sprinter.name}: &ldquo;{sprinterQuote}&rdquo;
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handlePlayNext}
            className="chess-btn-primary min-h-[40px] px-4 py-2 rounded-lg text-xs cursor-pointer"
          >
            Race Again
          </button>
        </div>
      )}

      <DualBoardArena
        puzzle={puzzle}
        skinId={skinId}
        opponentSkinId={rivalSkinId}
        boardThemeId={boardThemeId}
        vfxId={vfxId}
        viewMode={viewMode}
        onChangeViewMode={onChangeViewMode}
        ghostOverlayDefault={profile.ghostOverlayDefault}
        onToggleGhostDefault={onToggleGhostDefault}
        hideHandHoldingHints={true}
        lockTimerOnReset={true}
        externalResetNonce={ruleResetNonce}
        suppressVictoryFx={true}
        modeLabel="1v1 Parallel Race"
        playerDisplayName={profile.displayName}
        coinReward={0}
        onStateChange={handleBoardStateChange}
        onSolved={handleYouSolved}
        showPlayNextButton={true}
        onPlayNext={handlePlayNext}
        playNextLabel="Next Parallel Race"
      />
    </div>
  )
}
