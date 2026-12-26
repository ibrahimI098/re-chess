import { Chess } from 'chess.js'
import {
  Bot,
  CheckCircle2,
  Clock,
  Copy,
  Flag,
  RefreshCw,
  Timer,
  Trophy,
  Users,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { DualBoardArena } from '../components/DualBoardArena'
import { getBoardTheme, getPieceSkin } from '../config/cosmetics'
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

  const raceStartRef = useRef<number>(Date.now())
  const outcomeSettledRef = useRef<boolean>(false)

  const activeSeed = roomState ? roomState.seed : `race-${plyCount}-${seedIndex}`
  const activeMode = roomState ? roomState.targetMode : targetMode
  const activePly = roomState ? roomState.plyCount : plyCount
  const activeRule = roomState?.raceRule ?? raceRule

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

  const totalTargets = Math.max(1, puzzle.targetSpecs.length)

  // Compute realistic AI pace scaled to parMoves, rule, and player Elo (never an unfair 5.6s sprint or 89s crawl)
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

  // Reset telemetry when puzzle/race restarts
  useEffect(() => {
    clearConfetti()
    raceStartRef.current = Date.now()
    outcomeSettledRef.current = false
    setYouState({ matched: 0, total: totalTargets, points: 0, moves: 0 })
    setAiProgress({ matched: 0, moves: 0, points: 0 })
    setWaitingForOpponent(false)
    setRaceOutcome(null)
  }, [puzzle.id, totalTargets])

  // Simulated AI Speed Racer progression scaled smoothly to parMoves & totalTargets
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

  // Immediately alert & resolve Blitz loss if opponent crosses the finish line first
  useEffect(() => {
    if (outcomeSettledRef.current || raceOutcome || activeRule !== 'blitz') return
    if (youState.finishedMs !== undefined) return

    const oppFinishedMs = opponentType === 'ai' ? aiProgress.finishedMs : liveOpponent?.finishedMs
    if (oppFinishedMs !== undefined) {
      outcomeSettledRef.current = true
      setWaitingForOpponent(false)
      soundEffects.playObstructionWarning()
      soundEffects.playDefeat()
      const oppLabel = opponentType === 'ai' ? 'AI Speed Racer' : (liveOpponent?.name ?? 'Opponent')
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
    setWaitingForOpponent(false)

    const youMoves = youState.moves
    const oppMoves = liveOpponent.moves
    const youTime = youState.finishedMs
    const oppTime = liveOpponent.finishedMs

    const won =
      youMoves < oppMoves || (youMoves === oppMoves && youTime <= oppTime)

    if (won) {
      soundEffects.playVictory()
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

  const handleRaceAgain = async () => {
    soundEffects.playUiClick()
    const nextIdx = seedIndex + 1
    setSeedIndex(nextIdx)

    if (opponentType === 'room' && roomState) {
      const nextSeed = `race-${activePly}-${nextIdx}-${Date.now()}`
      const updated = await updateMultiplayerRoom(roomState.roomCode, (prev) => {
        const resetPlayers: MultiplayerRoomState['players'] = {}
        for (const [uid, p] of Object.entries(prev.players)) {
          resetPlayers[uid] = {
            ...p,
            matchedCount: 0,
            proximityPoints: 0,
            moves: 0,
            finishedMs: undefined,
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
      setRoomNotice(`Started fresh rematch blueprint in Room ${roomState.roomCode}!`)
    }
  }

  const handleBoardStateChange = (chess: Chess, san: string[]) => {
    const ev = evaluateTargetMatch(chess, puzzle.targetFen, puzzle.targetMode, puzzle.targetSpecs)
    setYouState((prev) => ({
      ...prev,
      matched: ev.matchedCount,
      total: ev.totalCount,
      points: ev.proximityPoints,
      moves: san.length,
    }))

    if (opponentType === 'room' && roomState) {
      void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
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
            finishedMs: prev.players[profile.uid]?.finishedMs,
          },
        },
      }))
    }
  }

  const handleYouSolved = (stats: { moves: number; elapsedMs: number }) => {
    setYouState((prev) => ({
      ...prev,
      matched: totalTargets,
      points: 1000,
      moves: stats.moves,
      finishedMs: stats.elapsedMs,
    }))

    if (opponentType === 'room' && roomState) {
      void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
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
            finishedMs: stats.elapsedMs,
          },
        },
      }))
    }

    // If Blitz race was already lost before we finished, keep the defeat outcome intact
    if (outcomeSettledRef.current) return

    // Live Room Efficiency Golf: wait for opponent's move count if they haven't finished yet
    if (opponentType === 'room' && activeRule === 'efficiency' && liveOpponent?.finishedMs === undefined) {
      soundEffects.playSnapMatch()
      setWaitingForOpponent(true)
      return
    }

    const oppMoves =
      opponentType === 'room'
        ? (liveOpponent?.moves ?? 99)
        : aiProgress.finishedMs !== undefined
          ? aiProgress.moves
          : aiRacePlan.targetMoves
    const oppFinishedMs =
      opponentType === 'room'
        ? liveOpponent?.finishedMs
        : aiProgress.finishedMs ?? aiRacePlan.totalFinishMs

    let won = true
    if (activeRule === 'blitz') {
      const actualOppFinish = opponentType === 'room' ? liveOpponent?.finishedMs : aiProgress.finishedMs
      if (actualOppFinish !== undefined && actualOppFinish < stats.elapsedMs) {
        won = false
      }
    } else {
      // Efficiency Golf: fewest moves wins, tie-broken by time
      if (oppMoves < stats.moves) {
        won = false
      } else if (oppMoves === stats.moves && oppFinishedMs !== undefined && oppFinishedMs < stats.elapsedMs) {
        won = false
      }
    }

    outcomeSettledRef.current = true
    if (won) {
      soundEffects.playVictory()
      fireConfetti({ particleCount: 65, spread: 75, y: 0.55 })
      onRaceWon(90, 10)
      setRaceOutcome({
        won: true,
        headline: 'You Won the 1v1 Parallel Race!',
        details:
          activeRule === 'blitz'
            ? `Solved in ${(stats.elapsedMs / 1000).toFixed(1)}s (${stats.moves} moves). +90 Coins & +10 Elo!`
            : `Solved in ${stats.moves} moves (Par ${puzzle.parMoves}) vs Rival ${oppMoves} moves in ${(stats.elapsedMs / 1000).toFixed(1)}s. +90 Coins & +10 Elo!`,
      })
    } else {
      soundEffects.playDefeat()
      setRaceOutcome({
        won: false,
        headline:
          activeRule === 'blitz'
            ? 'Opponent Crossed the Finish Line First!'
            : 'Opponent Won on Efficiency!',
        details:
          activeRule === 'blitz'
            ? `Your time: ${(stats.elapsedMs / 1000).toFixed(1)}s vs Opponent ${((oppFinishedMs ?? stats.elapsedMs) / 1000).toFixed(1)}s.`
            : `Your moves: ${stats.moves} vs Opponent ${oppMoves} moves.`,
      })
    }
  }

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
                Both players control White &amp; Black on separate identical boards. Pure skill — hints disabled!
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="inline-flex flex-wrap rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38]">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setRaceRule('blitz')
                }}
                className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                  activeRule === 'blitz' ? 'bg-[#81b64c] text-white' : 'text-stone-300'
                }`}
              >
                <Timer className="w-3.5 h-3.5" /> Blitz Speed
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setRaceRule('efficiency')
                }}
                className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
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
              <option value="lit-cells">Lit Cells</option>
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
              aria-label="Race ply depth"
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

        {/* AI vs Live Room Strip */}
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
              <Bot className="w-3.5 h-3.5" /> vs AI Speed Racer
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
                  onClick={() => {
                    soundEffects.playUiClick()
                    void navigator.clipboard?.writeText(roomState.roomCode)
                    setRoomNotice(`Copied room code ${roomState.roomCode} to clipboard!`)
                  }}
                  aria-label="Copy room code"
                  className="p-1 hover:text-white cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value)}
              placeholder="Room RC-XXXX"
              className="w-28 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#21201d] border border-[#4a4742] font-mono text-xs text-white uppercase"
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

      {/* Head-to-Head Telemetry */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#302e2b] border border-[#81b64c]/60 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="font-extrabold text-white">
              You ({profile.displayName}) · {profile.competitiveElo} Elo
            </span>
            <span className="font-mono font-bold text-[#a3d160]">
              {youState.matched}/{youState.total} matched · {youState.moves} moves
            </span>
          </div>
          <div className="text-[11px] text-stone-400">
            Your Pieces: <strong className="text-stone-200">{getPieceSkin(skinId).name}</strong> · Your Board:{' '}
            <strong className="text-stone-200">{getBoardTheme(boardThemeId).name}</strong>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#21201d] overflow-hidden">
            <div
              className="h-full bg-[#81b64c] transition-all duration-300"
              style={{ width: `${Math.round((youState.matched / Math.max(1, youState.total)) * 100)}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl bg-[#302e2b] border border-sky-500/40 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="font-extrabold text-white">
              {opponentType === 'ai'
                ? 'AI Speed Racer (1450 Elo)'
                : liveOpponent
                  ? `${liveOpponent.name} (${liveOpponent.elo} Elo)`
                  : 'Waiting for opponent to join room...'}
            </span>
            <span className="font-mono font-bold text-sky-300">
              {opponentType === 'ai'
                ? aiProgress.finishedMs != null
                  ? `Finished in ${(aiProgress.finishedMs / 1000).toFixed(1)}s!`
                  : `${aiProgress.matched}/${totalTargets} matched · ${aiProgress.moves} moves`
                : liveOpponent
                  ? liveOpponent.finishedMs != null
                    ? `Finished · ${liveOpponent.moves}m (${(liveOpponent.finishedMs / 1000).toFixed(1)}s)`
                    : `${liveOpponent.matchedCount}/${liveOpponent.totalCount} matched · ${liveOpponent.moves} moves`
                  : '0/' + totalTargets}
            </span>
          </div>
          <div className="text-[11px] text-stone-400">
            Opponent Pieces:{' '}
            <strong className="text-fuchsia-200">{getPieceSkin(rivalSkinId).name}</strong> (shown on your board)
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#21201d] overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-300"
              style={{
                width: `${
                  opponentType === 'ai'
                    ? Math.round((aiProgress.matched / totalTargets) * 100)
                    : liveOpponent
                      ? Math.round(
                          (liveOpponent.matchedCount / Math.max(1, liveOpponent.totalCount)) * 100
                        )
                      : 0
                }%`,
              }}
            />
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
            onClick={() => void handleRaceAgain()}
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
            {raceOutcome.won ? (
              <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-6 h-6 text-rose-400 shrink-0" />
            )}
            <div>
              <div className="text-base font-extrabold text-white">{raceOutcome.headline}</div>
              <div className="text-xs text-stone-300">{raceOutcome.details}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleRaceAgain()}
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
        suppressVictoryFx={true}
        modeLabel="1v1 Parallel Race"
        playerDisplayName={profile.displayName}
        coinReward={0}
        onStateChange={handleBoardStateChange}
        onSolved={handleYouSolved}
        showPlayNextButton={true}
        onPlayNext={() => void handleRaceAgain()}
        playNextLabel="Next Parallel Race"
      />
    </div>
  )
}
