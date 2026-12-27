import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Lock,
  Map,
  Search,
  Shield,
  Sparkles,
  Trophy,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { DualBoardArena } from '../components/DualBoardArena'
import { generateBlueprint } from '../engine/blueprintGenerator'
import {
  getDailyStandings,
  submitDailyEntryToBackend,
} from '../services/cloudSyncService'
import type {
  AppTab,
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
  onDailySolved: (
    dailyKey: string,
    dateStr: string,
    coinReward: number,
    meta?: { stars?: number; rewinds?: number }
  ) => void
  onOpenLeaderboards: () => void
  architectTitle?: string
  onRecordPersonalBest?: (key: string, moves: number, ms: number) => boolean
  onFlowStreak?: (streak: number) => void
  onNavigateTab?: (tab: AppTab) => void
  hasClubPass?: boolean
  onOpenStore?: () => void
}

type DailyTier = 'easy' | 'standard' | 'master'

const DAILY_TIERS: Array<{
  id: DailyTier
  label: string
  stampShort: string
  ply: number
  mode: 'lit-cells' | 'spotlight' | 'full-board'
  forgiving: boolean
  reward: number
}> = [
  {
    id: 'easy',
    label: 'Daily Easy',
    stampShort: 'Easy',
    ply: 4,
    mode: 'lit-cells',
    forgiving: true,
    reward: 75,
  },
  {
    id: 'standard',
    label: 'Daily Tactical',
    stampShort: 'Tactical',
    ply: 6,
    mode: 'spotlight',
    forgiving: true,
    reward: 120,
  },
  {
    id: 'master',
    label: 'Daily Master',
    stampShort: 'Master',
    ply: 10,
    mode: 'full-board',
    forgiving: false,
    reward: 200,
  },
]

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

function formatLocalDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getLocalDateKey(): string {
  return formatLocalDateKey(new Date())
}

function getArchiveDates(todayStr: string): Array<{
  dateStr: string
  shortLabel: string
  isToday: boolean
}> {
  const parts = todayStr.split('-').map(Number)
  const base =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date()
  const out: Array<{ dateStr: string; shortLabel: string; isToday: boolean }> = []
  for (let offset = 0; offset < 14; offset++) {
    const d = new Date(base)
    d.setDate(base.getDate() - offset)
    const key = formatLocalDateKey(d)
    const shortLabel =
      offset === 0
        ? 'Today'
        : offset === 1
          ? 'Yesterday'
          : `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`
    out.push({ dateStr: key, shortLabel, isToday: offset === 0 })
  }
  return out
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
  architectTitle,
  onRecordPersonalBest,
  onFlowStreak,
  onNavigateTab,
  hasClubPass = false,
  onOpenStore,
}: DailyBoardViewProps) {
  const [clock, setClock] = useState<{ dateStr: string; hoursLeft: string }>(() =>
    getResetClockState()
  )
  const [tier, setTier] = useState<DailyTier>('easy')
  const [selectedArchiveDate, setSelectedArchiveDate] = useState<string | null>(null)
  const [lockedArchivePromptDate, setLockedArchivePromptDate] = useState<string | null>(null)
  const [standings, setStandings] = useState<LeaderboardEntry[]>([])
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [newPbKey, setNewPbKey] = useState<string | null>(null)

  const profileRef = useRef(profile)
  profileRef.current = profile

  // Live 60-second ticker so countdown and midnight date rollover stay accurate without redundant re-renders
  useEffect(() => {
    const id = window.setInterval(() => {
      setClock((prev) => {
        const next = getResetClockState()
        return prev.dateStr === next.dateStr && prev.hoursLeft === next.hoursLeft
          ? prev
          : next
      })
    }, 60000)
    return () => window.clearInterval(id)
  }, [])

  const { dateStr, hoursLeft } = clock
  const archiveDates = useMemo(() => getArchiveDates(dateStr), [dateStr])
  const activeDateStr = useMemo(() => {
    if (!hasClubPass || !selectedArchiveDate) return dateStr
    return archiveDates.some((d) => d.dateStr === selectedArchiveDate)
      ? selectedArchiveDate
      : dateStr
  }, [hasClubPass, selectedArchiveDate, archiveDates, dateStr])
  const isViewingArchive = activeDateStr !== dateStr

  useEffect(() => {
    if (hasClubPass) {
      setLockedArchivePromptDate(null)
    }
  }, [hasClubPass])

  const tierCfg = DAILY_TIERS.find((t) => t.id === tier) ?? DAILY_TIERS[0]
  const dailyKey = `${activeDateStr}-${tier}`
  const isCompleted = completedDailyKeys.includes(dailyKey)
  const [wasCompletedBeforeSolve, setWasCompletedBeforeSolve] = useState<boolean>(
    () => completedDailyKeys.includes(`${getResetClockState().dateStr}-easy`)
  )

  useEffect(() => {
    setWasCompletedBeforeSolve(completedDailyKeys.includes(dailyKey))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyKey])
  const solvedForDateCount = useMemo(
    () =>
      DAILY_TIERS.filter((t) => completedDailyKeys.includes(`${activeDateStr}-${t.id}`)).length,
    [completedDailyKeys, activeDateStr]
  )
  const isDailySweepComplete = solvedForDateCount === DAILY_TIERS.length
  const bestStreak = Math.max(dailyStreak, profile.bestDailyStreak ?? 0)
  const streakFreezes = profile.streakFreezes ?? 0

  const nextUnsolvedTier = useMemo(() => {
    const currentIdx = DAILY_TIERS.findIndex((t) => t.id === tier)
    for (let offset = 1; offset < DAILY_TIERS.length; offset++) {
      const candidate = DAILY_TIERS[(currentIdx + offset) % DAILY_TIERS.length]
      if (!completedDailyKeys.includes(`${activeDateStr}-${candidate.id}`)) {
        return candidate
      }
    }
    return null
  }, [tier, completedDailyKeys, activeDateStr])

  useEffect(() => {
    let active = true
    void getDailyStandings(dailyKey, tierCfg.ply, profileRef.current).then((res) => {
      if (active) setStandings(res.entries)
    })
    return () => {
      active = false
    }
  }, [dailyKey, tierCfg.ply, profile.uid, profile.displayName, profile.competitiveElo, refreshNonce])

  const puzzle = useMemo(
    () =>
      generateBlueprint({
        seed: `daily-${dailyKey}`,
        plyCount: tierCfg.ply,
        targetMode: tierCfg.mode,
        forgiving: tierCfg.forgiving,
        subtitle: `${tierCfg.label} · ${activeDateStr}${isViewingArchive ? ' Archive' : ' Daily'} Blueprint`,
      }),
    [dailyKey, tierCfg, activeDateStr, isViewingArchive]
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
      { name: 'GM_Mark', moves: tierCfg.ply, time: '9.4s', isUser: false },
      { name: 'KnightRunner', moves: tierCfg.ply + 1, time: '12.8s', isUser: false },
      { name: 'PixelPawn', moves: tierCfg.ply + 2, time: '16.2s', isUser: false },
    ]
  }, [standings, tierCfg.ply])

  return (
    <div className="space-y-2.5">
      <div className="rc-card px-3.5 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <Calendar className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-sm font-extrabold text-white">Daily Blueprints</span>
            <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded bg-[#21201d] text-[#a3d160]">
              {activeDateStr}
              {isViewingArchive ? ' · Archive' : ''}
            </span>
            {hasClubPass && (
              <span
                data-testid="daily-club-2x-pill"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/45 text-amber-200 text-[11px] font-extrabold"
              >
                <Crown className="w-3 h-3 text-amber-300 shrink-0" />
                Club 2× Coins
              </span>
            )}

            <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-[#1d1c19] border border-[#3a3834] max-w-full">
              {DAILY_TIERS.map((t) => {
                const done = completedDailyKeys.includes(`${activeDateStr}-${t.id}`)
                const displayReward = hasClubPass ? t.reward * 2 : t.reward
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      soundEffects.playUiClick()
                      setTier(t.id)
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] rounded-md text-xs transition cursor-pointer ${
                      tier === t.id
                        ? 'bg-[#81b64c] text-white font-bold'
                        : 'text-stone-300 hover:text-white hover:bg-[#2a2825]'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className="text-[10px] font-mono tabular-nums opacity-80">
                      +{displayReward}c
                    </span>
                    {done && <CheckCircle2 className="w-3.5 h-3.5 text-white shrink-0" />}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span
              data-testid="daily-reset-clock"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-[#21201d] border border-[#3d3b38] text-[11px] font-mono tabular-nums text-stone-300"
            >
              <Clock className="w-3 h-3 text-stone-400" />
              Resets in {hoursLeft}
            </span>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-200 text-xs font-bold tabular-nums">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              Streak: {dailyStreak} {dailyStreak === 1 ? 'day' : 'days'}
              {bestStreak > dailyStreak && (
                <span className="text-[10px] font-mono text-orange-300/85 border-l border-orange-400/30 pl-1.5">
                  Best {bestStreak}d
                </span>
              )}
            </div>
            <span
              data-testid="daily-streak-shields"
              title="Earn 1 Streak Shield every 3-day streak (max 2) — automatically protects your streak if you miss a single day"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-sky-500/12 border border-sky-400/30 text-sky-200 text-[11px] font-bold tabular-nums"
            >
              <Shield className="w-3.5 h-3.5 text-sky-300" />
              {streakFreezes} {streakFreezes === 1 ? 'Shield' : 'Shields'}
            </span>
          </div>
        </div>

        {/* Cozy Daily 3-Stamp Passport Bar */}
        <div
          data-testid="daily-passport-bar"
          className="pt-2 border-t border-[#3d3b38]/75 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 text-xs">
            <Award className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="font-extrabold text-stone-100">Daily 3-Stamp Passport</span>
            <span className="text-[11px] font-mono tabular-nums text-stone-400">
              {solvedForDateCount}/3 stamped {isViewingArchive ? `for ${activeDateStr}` : 'today'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {DAILY_TIERS.map((t) => {
              const stamped = completedDailyKeys.includes(`${activeDateStr}-${t.id}`)
              const isSelected = tier === t.id
              return (
                <button
                  key={`stamp-${t.id}`}
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    setTier(t.id)
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold transition cursor-pointer ${
                    stamped
                      ? 'bg-[#81b64c]/20 border-[#81b64c]/60 text-[#a3d160]'
                      : isSelected
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                        : 'bg-[#21201d] border-[#3d3b38] border-dashed text-stone-400 hover:text-stone-200 hover:border-stone-500'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black border ${
                      stamped
                        ? 'bg-[#81b64c] border-[#a3d160] text-stone-950'
                        : 'border-stone-500 text-stone-500'
                    }`}
                  >
                    {stamped ? '✓' : '·'}
                  </span>
                  <span>{t.stampShort}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* 14-Day Playable Daily Archive Picker */}
        <div
          data-testid="daily-archive-picker"
          className="pt-2 border-t border-[#3d3b38]/75 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <span className="font-bold text-stone-200">14-Day Daily Archive</span>
              <span className="text-[11px] text-stone-400">
                {hasClubPass
                  ? 'All 14 days unlocked with Re:Chess Club'
                  : 'Today is free · Past 13 days with Club Pass'}
              </span>
            </div>
            {isViewingArchive && (
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setSelectedArchiveDate(null)
                }}
                className="text-[11px] font-bold text-[#a3d160] hover:underline cursor-pointer"
              >
                Back to Today →
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {archiveDates.map((d) => {
              const isSelected = activeDateStr === d.dateStr
              const isLocked = !d.isToday && !hasClubPass
              const stampsCount = DAILY_TIERS.filter((t) =>
                completedDailyKeys.includes(`${d.dateStr}-${t.id}`)
              ).length
              return (
                <button
                  key={d.dateStr}
                  type="button"
                  data-testid={`daily-archive-day-${d.dateStr}`}
                  onClick={() => {
                    if (isLocked) {
                      soundEffects.playUiClick()
                      setLockedArchivePromptDate(d.dateStr)
                      return
                    }
                    soundEffects.playUiClick()
                    setLockedArchivePromptDate(null)
                    setSelectedArchiveDate(d.isToday ? null : d.dateStr)
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#a3d160]'
                      : isLocked
                        ? 'bg-[#1d1c19] border-[#34322e] text-stone-400 hover:border-amber-400/40 hover:text-amber-200'
                        : 'bg-[#21201d] border-[#3d3b38] text-stone-300 hover:border-stone-500 hover:text-white'
                  }`}
                >
                  {isLocked && <Lock className="w-3 h-3 text-amber-300/80 shrink-0" />}
                  <span>{d.shortLabel}</span>
                  {stampsCount > 0 && (
                    <span className="text-[10px] font-mono tabular-nums text-[#a3d160]">
                      {stampsCount}/3
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {lockedArchivePromptDate && !hasClubPass && (
            <div
              data-testid="daily-archive-club-upsell"
              className="rounded-xl p-3 bg-amber-500/10 border border-amber-400/35 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="flex items-start gap-2 text-xs min-w-0">
                <Crown className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold text-amber-200">
                    Daily Archive ({lockedArchivePromptDate})
                  </div>
                  <p className="text-stone-300 leading-snug">
                    Daily Archive is part of the $4.99 Lifetime Club Pass — one-time, no subscription.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onOpenStore && (
                  <button
                    type="button"
                    data-testid="daily-archive-view-club-btn"
                    onClick={() => {
                      soundEffects.playUiClick()
                      onOpenStore()
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-extrabold transition cursor-pointer"
                  >
                    <Crown className="w-3.5 h-3.5" />
                    View Club Pass
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLockedArchivePromptDate(null)}
                  className="px-2.5 py-1.5 min-h-[36px] rounded-lg bg-[#21201d] hover:bg-[#302e2b] border border-[#3d3b38] text-[11px] font-bold text-stone-300 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Daily Sweep Complete Celebration & Cozy Cross-Mode Invitation */}
      {isDailySweepComplete && (
        <div
          data-testid="daily-sweep-banner"
          className="rc-card p-4 border-amber-400/50 bg-gradient-to-r from-amber-500/12 via-[#81b64c]/12 to-sky-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/45 flex items-center justify-center text-amber-300 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-amber-200">
                Daily Sweep Complete! · 3/3 Stamped
              </div>
              <p className="text-xs text-stone-300 leading-relaxed mt-0.5">
                All 3 Daily Blueprints stamped! Unwind with a Detective mystery or continue Story Mode?
              </p>
            </div>
          </div>

          {onNavigateTab && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  onNavigateTab('detective')
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-[#21201d] hover:bg-[#302e2b] border border-cyan-400/40 text-cyan-200 text-xs font-bold transition cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                Detective Mystery
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  onNavigateTab('story')
                }}
                className="chess-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl text-xs cursor-pointer"
              >
                <Map className="w-3.5 h-3.5" />
                Continue Story
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      <DualBoardArena
        puzzle={puzzle}
        skinId={skinId}
        boardThemeId={boardThemeId}
        vfxId={vfxId}
        viewMode={viewMode}
        onChangeViewMode={onChangeViewMode}
        ghostOverlayDefault={ghostOverlayDefault}
        onToggleGhostDefault={onToggleGhostDefault}
        coinReward={
          wasCompletedBeforeSolve ? 0 : hasClubPass ? tierCfg.reward * 2 : tierCfg.reward
        }
        modeLabel={isViewingArchive ? `Daily Archive · ${activeDateStr}` : 'Daily Board'}
        dailyStreak={dailyStreak}
        playerDisplayName={profile.displayName}
        architectTitle={architectTitle}
        isNewPersonalBest={newPbKey === dailyKey}
        onFlowStreak={onFlowStreak}
        extraSolveBadge={
          wasCompletedBeforeSolve
            ? isViewingArchive
              ? 'Archive Tier Already Stamped ✓'
              : 'Daily Tier Already Claimed Today ✓'
            : isViewingArchive
              ? 'Archive Blueprint Stamped!'
              : 'Daily Streak Updated!'
        }
        showPlayNextButton={Boolean(nextUnsolvedTier)}
        onPlayNext={nextUnsolvedTier ? () => setTier(nextUnsolvedTier.id) : undefined}
        playNextLabel={
          nextUnsolvedTier
            ? `Play Next Daily Tier (${nextUnsolvedTier.label}) →`
            : 'Play Next Daily Tier →'
        }
        onStateChange={(_, san) => {
          if (san.length === 0) {
            setWasCompletedBeforeSolve(isCompleted)
          }
        }}
        onSolved={(stats) => {
          const isNewPb =
            onRecordPersonalBest?.(`daily-${dailyKey}`, stats.moves, stats.elapsedMs) ?? false
          setNewPbKey(isNewPb ? dailyKey : null)
          onDailySolved(dailyKey, dateStr, tierCfg.reward, {
            stars: stats.stars,
            rewinds: stats.rewinds,
          })
          void submitDailyEntryToBackend(dailyKey, profile, stats.moves, stats.elapsedMs).then(
            () => setRefreshNonce((n) => n + 1)
          )
        }}
      />

      <div className="rc-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Trophy className="w-4 h-4 text-amber-400" />
            {isViewingArchive ? `${activeDateStr}` : "Today's"} {tierCfg.label} Standings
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
              <span className="font-mono tabular-nums">
                {row.moves} moves · {row.time}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
