import { Calendar, CheckCircle2, Clock, Flame, Trophy } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { DualBoardArena } from '../components/DualBoardArena'
import { generateBlueprint } from '../engine/blueprintGenerator'
import {
  getDailyStandings,
  submitDailyEntryToBackend,
} from '../services/cloudSyncService'
import type {
  BoardThemeId,
  BoardViewMode,
  LeaderboardEntry,
  PieceSkinId,
  PlayerProfile,
  VfxId,
} from '../types/game'

interface DailyBoardViewProps {
  profile: PlayerProfile
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  onToggleGhostDefault: (val: boolean) => void
  completedDailyKeys: string[]
  dailyStreak: number
  onDailySolved: (dailyKey: string, dateStr: string, coinReward: number) => void
  onOpenLeaderboards: () => void
}

type DailyTier = 'easy' | 'standard' | 'master'

const DAILY_TIERS: Array<{
  id: DailyTier
  label: string
  ply: number
  mode: 'lit-cells' | 'spotlight' | 'full-board'
  forgiving: boolean
  reward: number
}> = [
  { id: 'easy', label: 'Daily Easy', ply: 4, mode: 'lit-cells', forgiving: true, reward: 75 },
  { id: 'standard', label: 'Daily Tactical', ply: 6, mode: 'spotlight', forgiving: true, reward: 120 },
  { id: 'master', label: 'Daily Master', ply: 10, mode: 'full-board', forgiving: false, reward: 200 },
]

function getLocalDateKey(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getResetClockState(): { dateStr: string; hoursLeft: string } {
  const now = new Date()
  const midnight = new Date(now)
  midnight.setHours(24, 0, 0, 0)
  const diffMs = Math.max(0, midnight.getTime() - now.getTime())
  const h = Math.floor(diffMs / 3600000)
  const m = Math.floor((diffMs % 3600000) / 60000)
  return {
    dateStr: getLocalDateKey(),
    hoursLeft: `${h}h ${m}m`,
  }
}

export function DailyBoardView({
  profile,
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  onToggleGhostDefault,
  completedDailyKeys,
  dailyStreak,
  onDailySolved,
  onOpenLeaderboards,
}: DailyBoardViewProps) {
  const [clock, setClock] = useState<{ dateStr: string; hoursLeft: string }>(() =>
    getResetClockState()
  )
  const [tier, setTier] = useState<DailyTier>('easy')
  const [standings, setStandings] = useState<LeaderboardEntry[]>([])
  const [refreshNonce, setRefreshNonce] = useState(0)

  // Live 60-second ticker so countdown and midnight date rollover stay accurate
  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(getResetClockState())
    }, 60000)
    return () => window.clearInterval(id)
  }, [])

  const { dateStr, hoursLeft } = clock

  const tierCfg = DAILY_TIERS.find((t) => t.id === tier) ?? DAILY_TIERS[0]
  const dailyKey = `${dateStr}-${tier}`
  const isCompleted = completedDailyKeys.includes(dailyKey)

  const nextUnsolvedTier = useMemo(() => {
    const currentIdx = DAILY_TIERS.findIndex((t) => t.id === tier)
    for (let offset = 1; offset < DAILY_TIERS.length; offset++) {
      const candidate = DAILY_TIERS[(currentIdx + offset) % DAILY_TIERS.length]
      if (!completedDailyKeys.includes(`${dateStr}-${candidate.id}`)) {
        return candidate
      }
    }
    return null
  }, [tier, completedDailyKeys, dateStr])

  useEffect(() => {
    let active = true
    void getDailyStandings(dailyKey, tierCfg.ply, profile).then((res) => {
      if (active) setStandings(res.entries)
    })
    return () => {
      active = false
    }
  }, [dailyKey, tierCfg.ply, profile, refreshNonce])

  const puzzle = useMemo(
    () =>
      generateBlueprint({
        seed: `daily-${dailyKey}`,
        plyCount: tierCfg.ply,
        targetMode: tierCfg.mode,
        forgiving: tierCfg.forgiving,
        subtitle: `${tierCfg.label} · ${dateStr} Real-Game Daily Challenge`,
      }),
    [dailyKey, tierCfg, dateStr]
  )

  const leaderboardRows = useMemo(() => {
    if (standings.length > 0) {
      return standings.map((r) => ({
        name: r.isCurrentUser ? `${r.displayName} (You)` : r.displayName,
        moves: r.moves ?? tierCfg.ply,
        time: `${((r.elapsedMs ?? 12000) / 1000).toFixed(1)}s`,
        isUser: Boolean(r.isCurrentUser),
      }))
    }
    return [
      { name: 'Aria_Architect', moves: tierCfg.ply, time: '9.4s', isUser: false },
      { name: 'KnightRunner', moves: tierCfg.ply + 1, time: '12.8s', isUser: false },
      { name: 'PixelPawn', moves: tierCfg.ply + 2, time: '16.2s', isUser: false },
    ]
  }, [standings, tierCfg.ply])

  return (
    <div className="space-y-2.5">
      <div className="rc-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <Calendar className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-sm font-extrabold text-white">Daily Blueprints</span>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#21201d] text-[#a3d160]">
            {dateStr}
          </span>

          <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-[#1d1c19] border border-[#3a3834] max-w-full">
            {DAILY_TIERS.map((t) => {
              const done = completedDailyKeys.includes(`${dateStr}-${t.id}`)
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTier(t.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] rounded-md text-xs transition cursor-pointer ${
                    tier === t.id
                      ? 'bg-[#81b64c] text-white font-bold'
                      : 'text-stone-300 hover:text-white hover:bg-[#2a2825]'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="text-[10px] opacity-80">+{t.reward}c</span>
                  {done && <CheckCircle2 className="w-3.5 h-3.5 text-white shrink-0" />}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="daily-reset-clock"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-[#21201d] border border-[#3d3b38] text-[11px] font-mono text-stone-300"
          >
            <Clock className="w-3 h-3 text-stone-400" />
            Resets in {hoursLeft}
          </span>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-200 text-xs font-bold">
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            Streak: {dailyStreak} {dailyStreak === 1 ? 'day' : 'days'}
          </div>
        </div>
      </div>

      <DualBoardArena
        puzzle={puzzle}
        skinId={skinId}
        boardThemeId={boardThemeId}
        vfxId={vfxId}
        viewMode={viewMode}
        onChangeViewMode={onChangeViewMode}
        ghostOverlayDefault={ghostOverlayDefault}
        onToggleGhostDefault={onToggleGhostDefault}
        coinReward={isCompleted ? 0 : tierCfg.reward}
        modeLabel="Daily Board"
        dailyStreak={dailyStreak}
        playerDisplayName={profile.displayName}
        extraSolveBadge={isCompleted ? 'Daily Tier Already Claimed Today ✓' : 'Daily Streak Updated!'}
        showPlayNextButton={Boolean(nextUnsolvedTier)}
        onPlayNext={nextUnsolvedTier ? () => setTier(nextUnsolvedTier.id) : undefined}
        playNextLabel={
          nextUnsolvedTier
            ? `Play Next Daily Tier (${nextUnsolvedTier.label}) →`
            : 'Play Next Daily Tier →'
        }
        onSolved={(stats) => {
          onDailySolved(dailyKey, dateStr, tierCfg.reward)
          void submitDailyEntryToBackend(dailyKey, profile, stats.moves, stats.elapsedMs).then(
            () => setRefreshNonce((n) => n + 1)
          )
        }}
      />

      <div className="rc-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Trophy className="w-4 h-4 text-amber-400" />
            Today&apos;s {tierCfg.label} Standings
          </div>
          <button
            type="button"
            onClick={onOpenLeaderboards}
            className="text-xs font-bold text-[#a3d160] hover:underline cursor-pointer min-h-[36px] inline-flex items-center"
          >
            Open Full Global Leaderboards →
          </button>
        </div>
        <div className="divide-y divide-[#3d3b38] text-xs">
          {leaderboardRows.map((row, i) => (
            <div
              key={`${row.name}-${i}`}
              className={`py-2 px-2 flex items-center justify-between rounded ${
                'isUser' in row && row.isUser
                  ? 'bg-[#81b64c]/15 text-[#a3d160] font-bold'
                  : 'text-stone-300'
              }`}
            >
              <span>
                #{i + 1} · {row.name}
              </span>
              <span className="font-mono">
                {row.moves} moves · {row.time}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
