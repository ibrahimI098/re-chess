import { Chess } from 'chess.js'
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { DualBoardArena } from '../components/DualBoardArena'
import { generateBlueprint } from '../engine/blueprintGenerator'
import { evaluateTargetMatch } from '../engine/scoringAndFeasibility'
import { createSeededRng } from '../engine/seededRandom'
import { computeRoyaleRoundCutoffs } from '../services/multiplayerRoomService'
import type {
  BoardThemeId,
  BoardViewMode,
  PieceSkinId,
  PlayerProfile,
  TargetMode,
  VfxId,
} from '../types/game'
import { clearConfetti, fireConfetti } from '../utils/celebration'
import { haptics } from '../utils/haptics'

interface RoyaleRoundClockProps {
  roundKey: string
  roundStartMsRef: MutableRefObject<number>
  roundDurationSec: number
  aiCompletionTimesMs: number[]
  totalAiCount: number
  onTimeout: () => void
}

const RoyaleRoundClock = memo(function RoyaleRoundClock({
  roundKey,
  roundStartMsRef,
  roundDurationSec,
  aiCompletionTimesMs,
  totalAiCount,
  onTimeout,
}: RoyaleRoundClockProps) {
  const onTimeoutRef = useRef(onTimeout)
  onTimeoutRef.current = onTimeout
  const aiCompletionTimesRef = useRef(aiCompletionTimesMs)
  aiCompletionTimesRef.current = aiCompletionTimesMs

  const [clockState, setClockState] = useState<{
    remainingSec: number
    finishedCount: number
  }>(() => ({
    remainingSec: roundDurationSec,
    finishedCount: 0,
  }))

  useEffect(() => {
    setClockState({ remainingSec: roundDurationSec, finishedCount: 0 })
    let lastTickedSec = -1

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - roundStartMsRef.current
      const remainingSec = Math.max(0, Math.ceil((roundDurationSec * 1000 - elapsed) / 1000))

      let finishedCount = 0
      const times = aiCompletionTimesRef.current
      for (let i = 0; i < times.length; i++) {
        if (times[i] <= elapsed) finishedCount++
      }

      setClockState((prev) =>
        prev.remainingSec === remainingSec && prev.finishedCount === finishedCount
          ? prev
          : { remainingSec, finishedCount }
      )

      if (remainingSec > 0 && remainingSec <= 5 && remainingSec !== lastTickedSec) {
        lastTickedSec = remainingSec
        soundEffects.playCountdownTick()
      }

      if (remainingSec <= 0) {
        window.clearInterval(interval)
        onTimeoutRef.current()
      }
    }, 500)

    return () => window.clearInterval(interval)
  }, [roundKey, roundDurationSec, roundStartMsRef])

  const timerUrgent = clockState.remainingSec <= 10

  return (
    <>
      <span
        data-testid="royale-round-timer"
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono font-bold border tabular-nums ${
          timerUrgent
            ? 'bg-rose-500/20 border-rose-400/60 text-rose-300 animate-pulse'
            : 'bg-[#21201d] border-[#3d3b38] text-amber-300'
        }`}
      >
        <Clock className="w-3 h-3" />
        {clockState.remainingSec}s left
      </span>
      <span
        data-testid="royale-contenders-finished"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#21201d] border border-[#3d3b38] font-mono text-sky-300 tabular-nums"
      >
        Contenders Finished: {clockState.finishedCount} / {totalAiCount}
      </span>
    </>
  )
})

interface TournamentRoyaleViewProps {
  profile: PlayerProfile
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  onToggleGhostDefault: (val: boolean) => void
  onTournamentWon: (coinReward: number, karmaReward: number, eloGain: number) => void
  onAwardRoundCoins?: (amount: number) => void
  hasClubPass?: boolean
}

interface Contender {
  id: string
  name: string
  elo: number
  isUser: boolean
  alive: boolean
}

interface RoundStandingRow {
  id: string
  name: string
  elo: number
  isUser: boolean
  completed: boolean
  proximityPoints: number
  moves: number
  elapsedMs: number
  qualified: boolean
}

const CONTENDER_NAMES = [
  'GM_Mark',
  'KaitoSensei',
  'MinaMorphy',
  'KnightRunner',
  'PixelPawn',
  'ViktorRook',
  'SicilianFox',
  'CatalanAce',
  'LondonBrick',
  'ViennaStar',
  'TalWizard',
  'CapablancaFan',
  'EndgameKing',
  'CaroWall',
  'FrenchLock',
  'GiuocoFast',
  'PetrovMirror',
  'BerlinShield',
  'EvansGambit',
  'DragonSlayer',
  'BenkoWave',
  'RetiLine',
  'ScotchMaster',
  'CollePeak',
  'GrunfeldPro',
  'DutchStorm',
  'MorphySpark',
  'Fischer1972',
  'CarlsenTempo',
  'Kasparov99',
  'NimzoBind',
]

export function TournamentRoyaleView({
  profile,
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  onToggleGhostDefault,
  onTournamentWon,
  onAwardRoundCoins,
  hasClubPass = false,
}: TournamentRoyaleViewProps) {
  // Creator Config
  const [lobbySize, setLobbySize] = useState<16 | 30 | 32>(30)
  const [totalRounds, setTotalRounds] = useState<3 | 4 | 5>(5)
  const [finalistsCount, setFinalistsCount] = useState<2 | 3 | 5>(3)
  const [scheduleMode, setScheduleMode] = useState<
    'progressive' | 'lit-cells' | 'spotlight' | 'full-board'
  >('progressive')

  // Live Tournament State
  const [phase, setPhase] = useState<'lobby' | 'playing' | 'round-cutoff' | 'finished'>('lobby')
  const [tournamentId, setTournamentId] = useState(1)
  const [currentRound, setCurrentRound] = useState(1)
  const [contenders, setContenders] = useState<Contender[]>([])
  const [roundStandings, setRoundStandings] = useState<RoundStandingRow[]>([])
  const [userAlive, setUserAlive] = useState(true)
  const [userCurrentEval, setUserCurrentEval] = useState({
    points: 0,
    moves: 0,
  })
  const userCurrentEvalRef = useRef(userCurrentEval)
  userCurrentEvalRef.current = userCurrentEval

  // Round Start & Resolution Guards (isolated from sub-second React re-renders)
  const roundStartMsRef = useRef<number>(Date.now())
  const roundResolvedRef = useRef(false)

  const cutoffs = useMemo(
    () => computeRoyaleRoundCutoffs(lobbySize, totalRounds, finalistsCount),
    [lobbySize, totalRounds, finalistsCount]
  )

  const targetModeForRound = useCallback(
    (roundNum: number): TargetMode => {
      if (scheduleMode !== 'progressive') return scheduleMode
      if (roundNum === totalRounds) return 'full-board'
      if (roundNum <= Math.ceil(totalRounds / 2)) return 'lit-cells'
      return 'spotlight'
    },
    [scheduleMode, totalRounds]
  )

  // Start Round 1 at 4 moves and scale smoothly up to 12 moves
  const roundPlyCount = Math.min(12, 4 + (currentRound - 1) * 2)
  const roundDurationSec = Math.min(75, 45 + (currentRound - 1) * 8)

  const roundPuzzle = useMemo(
    () =>
      generateBlueprint({
        seed: `royale-${tournamentId}-r${currentRound}`,
        plyCount: roundPlyCount,
        targetMode: targetModeForRound(currentRound),
        forgiving: currentRound < totalRounds,
        subtitle: `Royale Round ${currentRound} of ${totalRounds} · Top ${cutoffs[currentRound - 1] ?? 1} Advance`,
      }),
    [tournamentId, currentRound, roundPlyCount, targetModeForRound, totalRounds, cutoffs]
  )

  // Pre-compute deterministic AI contender performances for this round so the live ticker matches standings 100%
  const roundAiSimRows = useMemo(() => {
    const aliveAi = contenders.filter((c) => c.alive && !c.isUser)
    const rng = createSeededRng(`royale-sim-${tournamentId}-r${currentRound}`)
    const maxTimeMs = roundDurationSec * 1000

    return aliveAi.map((c) => {
      const skillFactor = (c.elo - 600) / 1600
      const roll = rng()
      const aiCompleted = roll < 0.55 + skillFactor * 0.4
      const aiMoves =
        roundPuzzle.parMoves +
        (aiCompleted ? Math.floor(rng() * 4) : 5 + Math.floor(rng() * 4))
      const rawTime = Math.round(
        8000 +
          roundPlyCount * 1400 +
          (1 - skillFactor * 0.6) * 22000 +
          rng() * 14000
      )
      const aiTime = aiCompleted
        ? Math.min(maxTimeMs - 1000, rawTime)
        : maxTimeMs
      const aiPoints = aiCompleted ? 1000 : Math.round(450 + rng() * 480)

      return {
        id: c.id,
        name: c.name,
        elo: c.elo,
        isUser: false,
        completed: aiCompleted,
        proximityPoints: aiPoints,
        moves: aiMoves,
        elapsedMs: aiTime,
      }
    })
  }, [contenders, tournamentId, currentRound, roundPuzzle.parMoves, roundPlyCount, roundDurationSec])

  const resolveCurrentRound = useCallback(
    (userResult: {
      completed: boolean
      proximityPoints: number
      moves: number
      elapsedMs: number
    }) => {
      if (roundResolvedRef.current) return
      roundResolvedRef.current = true

      const userContender = contenders.find((c) => c.isUser && c.alive)
      const cutoffCount = cutoffs[currentRound - 1] ?? 1

      const rows: Omit<RoundStandingRow, 'qualified'>[] = [...roundAiSimRows]
      if (userContender) {
        rows.push({
          id: userContender.id,
          name: userContender.name,
          elo: userContender.elo,
          isUser: true,
          completed: userResult.completed,
          proximityPoints: userResult.completed ? 1000 : userResult.proximityPoints,
          moves: userResult.moves,
          elapsedMs: userResult.elapsedMs,
        })
      }

      // Sort: completed first -> higher points -> fewer moves -> faster time
      rows.sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? -1 : 1
        if (a.proximityPoints !== b.proximityPoints) return b.proximityPoints - a.proximityPoints
        if (a.moves !== b.moves) return a.moves - b.moves
        return a.elapsedMs - b.elapsedMs
      })

      const finalized: RoundStandingRow[] = rows.map((row, idx) => ({
        ...row,
        qualified: idx < cutoffCount,
      }))

      const qualifiedIds = new Set(finalized.filter((r) => r.qualified).map((r) => r.id))
      const userRow = finalized.find((r) => r.isUser)
      const userSurvived = Boolean(userRow?.qualified)

      setContenders((prev) =>
        prev.map((c) => ({ ...c, alive: qualifiedIds.has(c.id) }))
      )
      setUserAlive(userSurvived)
      setRoundStandings(finalized)

      if (currentRound >= totalRounds || !userSurvived) {
        setPhase('finished')
        if (userSurvived && currentRound === totalRounds) {
          soundEffects.playVictory()
          haptics.victory()
          fireConfetti({ particleCount: 95, spread: 85, y: 0.55 })
          onTournamentWon(300, 60, 25)
        } else {
          soundEffects.playDefeat()
        }
      } else {
        soundEffects.playVictory()
        haptics.lockIn(2)
        fireConfetti({ particleCount: 45, spread: 60, y: 0.6 })
        if (userResult.completed) {
          onAwardRoundCoins?.(50)
        }
        setPhase('round-cutoff')
      }
    },
    [contenders, cutoffs, currentRound, roundAiSimRows, totalRounds, onTournamentWon, onAwardRoundCoins]
  )

  const aiCompletionTimesMs = useMemo(
    () => roundAiSimRows.filter((r) => r.completed).map((r) => r.elapsedMs),
    [roundAiSimRows]
  )

  const handleRoundTimeout = useCallback(() => {
    resolveCurrentRound({
      completed: false,
      proximityPoints: userCurrentEvalRef.current.points,
      moves: Math.max(1, userCurrentEvalRef.current.moves),
      elapsedMs: roundDurationSec * 1000,
    })
  }, [resolveCurrentRound, roundDurationSec])

  // Reset round start timestamp & resolution guard whenever a new playing round begins
  useEffect(() => {
    if (phase !== 'playing') return
    roundStartMsRef.current = Date.now()
    roundResolvedRef.current = false
  }, [phase, tournamentId, currentRound])

  const handleLaunchTournament = () => {
    clearConfetti()
    soundEffects.playUiClick()
    const aiCount = lobbySize - 1
    const seededAi: Contender[] = Array.from({ length: aiCount }, (_, idx) => ({
      id: `ai-${idx + 1}`,
      name: CONTENDER_NAMES[idx % CONTENDER_NAMES.length] + (idx >= 31 ? '_2' : ''),
      elo: 700 + ((idx * 137) % 1450),
      isUser: false,
      alive: true,
    }))
    const all: Contender[] = [
      {
        id: profile.uid,
        name: profile.displayName,
        elo: profile.competitiveElo,
        isUser: true,
        alive: true,
      },
      ...seededAi,
    ]
    roundStartMsRef.current = Date.now()
    roundResolvedRef.current = false
    setTournamentId((n) => n + 1)
    setContenders(all)
    setCurrentRound(1)
    setUserAlive(true)
    setRoundStandings([])
    setUserCurrentEval({ points: 0, moves: 0 })
    setPhase('playing')
  }

  // Projected Final Cutoff Zone Standing Calculation (decoupled from sub-second clock ticks)
  const advanceCount = cutoffs[currentRound - 1] ?? 1
  const liveCutoffStatus = useMemo(() => {
    const projectedEntries: Array<{
      isUser: boolean
      completed: boolean
      points: number
      moves: number
      elapsedMs: number
    }> = roundAiSimRows.map((r) => ({
      isUser: false,
      completed: r.completed,
      points: r.completed ? 1000 : r.proximityPoints,
      moves: r.moves,
      elapsedMs: r.elapsedMs,
    }))

    const hasStarted = userCurrentEval.moves > 0 || userCurrentEval.points > 0
    projectedEntries.push({
      isUser: true,
      completed: false,
      points: userCurrentEval.points,
      moves: hasStarted ? Math.max(1, userCurrentEval.moves) : Number.MAX_SAFE_INTEGER,
      elapsedMs: Math.max(500, Date.now() - roundStartMsRef.current),
    })

    projectedEntries.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? -1 : 1
      if (a.points !== b.points) return b.points - a.points
      if (a.moves !== b.moves) return a.moves - b.moves
      return a.elapsedMs - b.elapsedMs
    })

    const rankIdx = projectedEntries.findIndex((e) => e.isUser)
    const liveRank = rankIdx >= 0 ? rankIdx + 1 : projectedEntries.length
    const cutoffEntry = projectedEntries[Math.min(advanceCount - 1, projectedEntries.length - 1)]
    const cutoffPoints = cutoffEntry?.points ?? 1000
    const cutoffNeedsCompletion = Boolean(cutoffEntry?.completed)
    const isSafe = hasStarted && liveRank <= advanceCount
    const isBubble = isSafe && advanceCount > 1 && liveRank >= advanceCount - 1
    const pointsGap = Math.max(0, cutoffPoints - userCurrentEval.points)

    return { liveRank, isSafe, isBubble, pointsGap, cutoffPoints, cutoffNeedsCompletion }
  }, [roundAiSimRows, userCurrentEval.points, userCurrentEval.moves, advanceCount])

  const handleArenaStateChange = useCallback(
    (c: Chess, san: string[]) => {
      const ev = evaluateTargetMatch(
        c,
        roundPuzzle.targetFen,
        roundPuzzle.targetMode,
        roundPuzzle.targetSpecs
      )
      setUserCurrentEval({ points: ev.proximityPoints, moves: san.length })
    },
    [roundPuzzle.targetFen, roundPuzzle.targetMode, roundPuzzle.targetSpecs]
  )

  const handleArenaSolved = useCallback(
    (stats: { moves: number }) => {
      const actualElapsedMs = Math.max(500, Date.now() - roundStartMsRef.current)
      resolveCurrentRound({
        completed: true,
        proximityPoints: 1000,
        moves: stats.moves,
        elapsedMs: actualElapsedMs,
      })
    },
    [resolveCurrentRound]
  )

  if (phase === 'lobby') {
    return (
      <div className="space-y-4">
        <div className="rc-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 shrink-0 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
                <Crown className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold text-white">
                  Elimination Royale Tournaments (Up to 32 Players)
                </h2>
                <p className="text-xs text-stone-400">
                  Survive multi-round cutoffs under the clock with zero hints — stay inside the Safe Zone until the Grand Final podium!
                </p>
              </div>
            </div>

            {hasClubPass && (
              <div
                data-testid="royale-club-host-badge"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/45 text-amber-200 text-xs font-bold shrink-0"
              >
                <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Club Host Perks Active</span>
                <span className="text-[10px] font-semibold text-amber-300/90 border-l border-amber-400/35 pl-2">
                  32-Player Private Rooms · 2× Coins
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3 space-y-1.5">
              <label className="font-bold text-stone-300 block">Participants</label>
              <select
                value={lobbySize}
                onChange={(e) => {
                  soundEffects.playUiClick()
                  setLobbySize(Number(e.target.value) as 16 | 30 | 32)
                }}
                aria-label="Tournament participants"
                className="w-full min-h-[40px] px-2.5 py-2 rounded bg-[#302e2b] border border-[#4a4742] text-white font-bold"
              >
                <option value={16}>16 Players</option>
                <option value={30}>30 Players</option>
                <option value={32}>32 Players</option>
              </select>
            </div>

            <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3 space-y-1.5">
              <label className="font-bold text-stone-300 block">Total Rounds</label>
              <select
                value={totalRounds}
                onChange={(e) => {
                  soundEffects.playUiClick()
                  setTotalRounds(Number(e.target.value) as 3 | 4 | 5)
                }}
                aria-label="Tournament rounds"
                className="w-full min-h-[40px] px-2.5 py-2 rounded bg-[#302e2b] border border-[#4a4742] text-white font-bold"
              >
                <option value={3}>3 Rounds</option>
                <option value={4}>4 Rounds</option>
                <option value={5}>5 Rounds</option>
              </select>
            </div>

            <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3 space-y-1.5">
              <label className="font-bold text-stone-300 block">Grand Finalists</label>
              <select
                value={finalistsCount}
                onChange={(e) => {
                  soundEffects.playUiClick()
                  setFinalistsCount(Number(e.target.value) as 2 | 3 | 5)
                }}
                aria-label="Finalists count"
                className="w-full min-h-[40px] px-2.5 py-2 rounded bg-[#302e2b] border border-[#4a4742] text-white font-bold"
              >
                <option value={2}>Top 2 Duel</option>
                <option value={3}>Top 3 Final</option>
                <option value={5}>Top 5 Final</option>
              </select>
            </div>

            <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3 space-y-1.5">
              <label className="font-bold text-stone-300 block">Round Blueprint Rules</label>
              <select
                value={scheduleMode}
                onChange={(e) => {
                  soundEffects.playUiClick()
                  setScheduleMode(
                    e.target.value as 'progressive' | 'lit-cells' | 'spotlight' | 'full-board'
                  )
                }}
                aria-label="Round rules"
                className="w-full min-h-[40px] px-2.5 py-2 rounded bg-[#302e2b] border border-[#4a4742] text-white font-bold"
              >
                <option value="progressive">Progressive (Zone → Spotlight → Full)</option>
                <option value="lit-cells">All Rounds: Zone Targets</option>
                <option value="spotlight">All Rounds: Spotlight Pieces</option>
                <option value="full-board">All Rounds: Full Blueprint</option>
              </select>
            </div>
          </div>

          {/* Bracket Preview */}
          <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3.5 space-y-2">
            <div className="text-xs font-bold text-[#a3d160]">
              Elimination Bracket Preview ({lobbySize} → 1 Champion · 4–{Math.min(12, 4 + (totalRounds - 1) * 2)} Moves)
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="px-2.5 py-1 rounded bg-[#302e2b] border border-[#4a4742] text-white">
                Start: {lobbySize} Players
              </span>
              {cutoffs.map((c, i) => (
                <span
                  key={i}
                  className={`px-2.5 py-1 rounded border ${
                    i === cutoffs.length - 1
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 font-bold'
                      : 'bg-[#302e2b] border-[#3d3b38] text-stone-300'
                  }`}
                >
                  R{i + 1} → {c === 1 ? '1 Champion' : `${c} Advance`}
                </span>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLaunchTournament}
            className="chess-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 rounded-lg text-sm cursor-pointer w-full sm:w-auto"
          >
            <Play className="w-4 h-4" />
            Launch {lobbySize}-Player Royale Tournament
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'round-cutoff' || phase === 'finished') {
    const userWonCrown = phase === 'finished' && userAlive && currentRound === totalRounds
    const qualifiedList = roundStandings.filter((r) => r.qualified)
    const eliminatedList = roundStandings.filter((r) => !r.qualified)
    const userPlacement = roundStandings.findIndex((r) => r.isUser) + 1

    const podiumFirst = roundStandings[0] ?? null
    const podiumSecond = roundStandings[1] ?? null
    const podiumThird = roundStandings[2] ?? null

    // Visual Olympic Podium order: 2nd (left), 1st (center), 3rd (right)
    const podiumSlots = [
      podiumSecond
        ? {
            rank: 2 as const,
            medal: '🥈',
            label: 'Silver · 2nd',
            row: podiumSecond,
            pedestalClass: 'sm:mt-6 border-slate-300/50 bg-gradient-to-b from-slate-400/15 to-[#21201d]',
            stepHeight: 'h-10',
            stepBg: 'bg-slate-400/25 border-t border-slate-300/40 text-slate-200',
          }
        : null,
      podiumFirst
        ? {
            rank: 1 as const,
            medal: '🥇',
            label: currentRound === totalRounds ? 'Grand Champion · 1st' : 'Round Leader · 1st',
            row: podiumFirst,
            pedestalClass: 'border-amber-400/80 bg-gradient-to-b from-amber-500/20 to-[#21201d] shadow-[0_0_24px_rgba(251,191,36,0.18)]',
            stepHeight: 'h-16',
            stepBg: 'bg-amber-400/25 border-t border-amber-300/60 text-amber-200',
          }
        : null,
      podiumThird
        ? {
            rank: 3 as const,
            medal: '🥉',
            label: 'Bronze · 3rd',
            row: podiumThird,
            pedestalClass: 'sm:mt-10 border-amber-700/60 bg-gradient-to-b from-amber-800/20 to-[#21201d]',
            stepHeight: 'h-7',
            stepBg: 'bg-amber-800/30 border-t border-amber-600/40 text-amber-300',
          }
        : null,
    ].filter((slot): slot is NonNullable<typeof slot> => slot !== null)

    return (
      <div className="space-y-4">
        <div
          data-testid="royale-cutoff-banner"
          className={`rounded-xl p-4 sm:p-5 border-2 space-y-3 ${
            userWonCrown
              ? 'bg-[#302e2b] border-amber-400'
              : userAlive
                ? 'bg-[#302e2b] border-[#81b64c]'
                : 'bg-[#302e2b] border-rose-500/60'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {userWonCrown ? (
                <Trophy className="w-8 h-8 text-amber-400 shrink-0" />
              ) : userAlive ? (
                <CheckCircle2 className="w-8 h-8 text-[#a3d160] shrink-0" />
              ) : (
                <ShieldAlert className="w-8 h-8 text-rose-400 shrink-0" />
              )}
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold text-white">
                  {userWonCrown
                    ? 'ROYALE CHAMPION! You Outlasted All Contenders!'
                    : userAlive
                      ? `Round ${currentRound} Complete — QUALIFIED! (${qualifiedList.length} Remain)`
                      : `Eliminated in Round ${currentRound} of ${totalRounds}${userPlacement > 0 ? ` · Finished #${userPlacement}` : ''}`}
                </h2>
                <p className="text-xs text-stone-300">
                  {userWonCrown
                    ? 'Grand Final victory! Earned +300 Blueprint Coins, +60 Mentor Karma & +25 Competitive Elo!'
                    : `${qualifiedList.length} players advanced · ${eliminatedList.length} contenders eliminated this round.`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              {phase === 'round-cutoff' && userAlive && (
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    roundStartMsRef.current = Date.now()
                    roundResolvedRef.current = false
                    setCurrentRound((r) => r + 1)
                    setUserCurrentEval({ points: 0, moves: 0 })
                    setPhase('playing')
                  }}
                  className="chess-btn-primary min-h-[42px] px-5 py-2.5 rounded-lg text-xs cursor-pointer"
                >
                  Enter Round {currentRound + 1} ({qualifiedList.length} Left) →
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setPhase('lobby')
                }}
                className="min-h-[42px] px-4 py-2.5 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
              >
                {phase === 'finished' ? 'Back to Tournament Lobby' : 'Leave Tournament'}
              </button>
            </div>
          </div>
        </div>

        {/* Celebratory 3-Step Grand Final Podium Ceremony */}
        {phase === 'finished' && podiumSlots.length > 0 && (
          <div
            data-testid="royale-podium-ceremony"
            className="rc-card p-4 sm:p-5 space-y-4 overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm sm:text-base font-extrabold text-white">
                  {currentRound === totalRounds
                    ? 'Grand Final Podium Ceremony'
                    : `Round ${currentRound} Top Contenders Podium`}
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200">
                <Sparkles className="w-3 h-3" />
                {userWonCrown
                  ? 'Crown Claimed!'
                  : userPlacement > 0
                    ? `Your Finish: #${userPlacement} of ${roundStandings.length}`
                    : `${lobbySize}-Player Bracket`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-1">
              {podiumSlots.map((slot) => (
                <div
                  key={`podium-${slot.rank}-${slot.row.id}`}
                  className={`rounded-xl border overflow-hidden flex flex-col justify-between transition ${slot.pedestalClass} ${
                    slot.row.isUser ? 'ring-2 ring-[#81b64c]' : ''
                  }`}
                >
                  <div className="p-3.5 text-center space-y-1.5">
                    <div className="text-3xl leading-none" aria-hidden="true">
                      {slot.medal}
                    </div>
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-stone-300">
                      {slot.label}
                    </div>
                    <div className="flex items-center justify-center gap-1.5">
                      <span className="text-sm font-extrabold text-white truncate max-w-[160px]">
                        {slot.row.name}
                      </span>
                      {slot.row.isUser && (
                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#81b64c] text-white shrink-0">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-stone-300 tabular-nums">
                      {slot.row.proximityPoints} pts · {slot.row.moves}m · {(slot.row.elapsedMs / 1000).toFixed(1)}s
                    </div>
                  </div>
                  <div
                    className={`${slot.stepHeight} ${slot.stepBg} flex items-center justify-center font-mono font-black text-base`}
                  >
                    #{slot.rank}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Standings Breakdown (mobile-responsive stacked stats + 12-col desktop table) */}
        <div className="rc-card overflow-hidden">
          <div className="px-3 sm:px-4 py-2.5 bg-[#21201d] border-b border-[#3d3b38] flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-stone-300">
            <span>Round {currentRound} Elimination Standings</span>
            <span className="text-[#a3d160]">
              Qualified: {qualifiedList.length} · Eliminated: {eliminatedList.length}
            </span>
          </div>
          <div
            className="max-h-96 overflow-y-auto divide-y divide-[#3d3b38] text-xs"
            data-testid="royale-standings-list"
          >
            {roundStandings.map((row, idx) => (
              <div
                key={row.id}
                className={`flex items-center justify-between gap-2 sm:grid sm:grid-cols-12 px-3 sm:px-4 py-2.5 ${
                  row.isUser
                    ? 'bg-[#81b64c]/20 text-white font-bold'
                    : row.qualified
                      ? 'text-stone-200'
                      : 'text-stone-500 bg-rose-950/15'
                }`}
              >
                <div className="shrink-0 w-7 sm:w-auto sm:col-span-1 font-mono font-bold">
                  #{idx + 1}
                </div>
                <div className="min-w-0 flex-1 sm:col-span-5 sm:pr-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{row.name}</span>
                    {row.isUser && (
                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-[#81b64c] text-white">
                        YOU
                      </span>
                    )}
                  </div>
                  {/* Stacked move/time stats on narrow mobile (< sm) */}
                  <div className="sm:hidden text-[10px] font-mono opacity-80 mt-0.5">
                    {row.moves} moves · {(row.elapsedMs / 1000).toFixed(1)}s
                  </div>
                </div>
                <div className="hidden sm:block sm:col-span-3 text-right font-mono">
                  {row.moves} moves · {(row.elapsedMs / 1000).toFixed(1)}s
                </div>
                <div className="shrink-0 sm:col-span-3 text-right">
                  <span
                    className={`inline-block text-[10px] font-extrabold uppercase px-2 py-0.5 rounded whitespace-nowrap ${
                      row.qualified
                        ? 'bg-[#81b64c]/25 text-[#a3d160]'
                        : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    {row.qualified ? 'QUALIFIED' : 'ELIMINATED'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  // Active Playing Round
  const aliveCount = contenders.filter((c) => c.alive).length

  return (
    <div className="space-y-4">
      <div className="rc-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
            <Flame className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white">
                Royale Round {currentRound} of {totalRounds}
                {currentRound === totalRounds ? ' (GRAND FINAL!)' : ''}
              </h2>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#21201d] text-[#a3d160] border border-[#3d3b38]">
                <Users className="w-3 h-3 inline mr-1" />
                {aliveCount} Alive → Top {advanceCount} Advance
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <RoyaleRoundClock
                roundKey={`${tournamentId}-${currentRound}`}
                roundStartMsRef={roundStartMsRef}
                roundDurationSec={roundDurationSec}
                aiCompletionTimesMs={aiCompletionTimesMs}
                totalAiCount={Math.max(1, aliveCount - 1)}
                onTimeout={handleRoundTimeout}
              />

              {/* Projected Final Cutoff Badge */}
              <span
                data-testid="royale-cutoff-zone"
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-extrabold text-[11px] border tabular-nums ${
                  !liveCutoffStatus.isSafe
                    ? 'bg-rose-500/20 border-rose-400/70 text-rose-200 animate-pulse'
                    : liveCutoffStatus.isBubble
                      ? 'bg-amber-500/20 border-amber-400/65 text-amber-200'
                      : 'bg-[#81b64c]/20 border-[#81b64c]/70 text-[#a3d160]'
                }`}
              >
                {liveCutoffStatus.isSafe ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    SAFE ZONE{liveCutoffStatus.isBubble ? ' (Bubble)' : ''} · #{liveCutoffStatus.liveRank} / Top {advanceCount}
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    DANGER ZONE · #{liveCutoffStatus.liveRank} / Top {advanceCount}
                    {liveCutoffStatus.cutoffNeedsCompletion
                      ? ' (Finish blueprint to survive)'
                      : liveCutoffStatus.pointsGap > 0
                        ? ` (+${liveCutoffStatus.pointsGap} pts to cutoff ${liveCutoffStatus.cutoffPoints})`
                        : ''}
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            data-testid="royale-lock-in-btn"
            title={
              liveCutoffStatus.isSafe
                ? 'Your current score is projected to survive the cutoff'
                : `Warning: Below projected cutoff (${liveCutoffStatus.cutoffPoints} pts) — locking in now risks elimination`
            }
            onClick={() => {
              soundEffects.playUiClick()
              const actualElapsedMs = Math.max(500, Date.now() - roundStartMsRef.current)
              resolveCurrentRound({
                completed: false,
                proximityPoints: userCurrentEval.points,
                moves: Math.max(1, userCurrentEval.moves),
                elapsedMs: actualElapsedMs,
              })
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
              liveCutoffStatus.isSafe
                ? 'bg-[#21201d] hover:bg-[#3d3b38] border-[#81b64c]/60 text-[#a3d160]'
                : 'bg-rose-950/40 hover:bg-rose-950/65 border-rose-500/50 text-rose-200'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            {liveCutoffStatus.isSafe
              ? 'Lock In Score Early'
              : 'Lock In Score Early (Elimination Risk)'}
          </button>
          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              setPhase('lobby')
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-bold text-stone-400 hover:text-white cursor-pointer"
          >
            Quit
          </button>
        </div>
      </div>

      <DualBoardArena
        puzzle={roundPuzzle}
        skinId={skinId}
        boardThemeId={boardThemeId}
        vfxId={vfxId}
        viewMode={viewMode}
        onChangeViewMode={onChangeViewMode}
        ghostOverlayDefault={profile.ghostOverlayDefault}
        onToggleGhostDefault={onToggleGhostDefault}
        hideHandHoldingHints={true}
        lockTimerOnReset={true}
        suppressVictoryFx={true}
        modeLabel="Royale Cup"
        playerDisplayName={profile.displayName}
        coinReward={0}
        onStateChange={handleArenaStateChange}
        onSolved={handleArenaSolved}
      />
    </div>
  )
}
