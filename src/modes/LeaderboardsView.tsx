import { Award, Calendar, Crown, RefreshCw, Sparkles, Trophy, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import {
  getDailyStandings,
  getGlobalEloStandings,
  getMentorKarmaStandings,
} from '../services/cloudSyncService'
import { getMentorRankTitle } from '../services/eloSyncService'
import type { EloSource, LeaderboardEntry, PlayerProfile } from '../types/game'

interface LeaderboardsViewProps {
  profile: PlayerProfile
  onGoToAccount?: () => void
  onOpenDaily?: () => void
}

type LeaderboardTab = 'elo' | 'daily' | 'karma'

function getTodayKeyPrefix(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatSourcePill(source: EloSource): string {
  switch (source) {
    case 'chess.com':
      return 'Chess.com'
    case 'lichess':
      return 'Lichess'
    case 'placement-test':
      return 'Calibrated'
    default:
      return 'Studio'
  }
}

export function LeaderboardsView({
  profile,
  onGoToAccount,
  onOpenDaily,
}: LeaderboardsViewProps) {
  const [subTab, setSubTab] = useState<LeaderboardTab>('elo')
  const [dailyTier, setDailyTier] = useState<'easy' | 'standard' | 'master'>('easy')
  const [entries, setEntries] = useState<LeaderboardEntry[]>([])
  const [source, setSource] = useState<'firebase' | 'sandbox'>('sandbox')
  const [loading, setLoading] = useState(false)
  const requestIdRef = useRef(0)

  const dailyPar = dailyTier === 'easy' ? 4 : dailyTier === 'standard' ? 6 : 10

  const refresh = useCallback(async () => {
    const reqId = ++requestIdRef.current
    const todayStr = getTodayKeyPrefix()
    setLoading(true)
    try {
      if (subTab === 'elo') {
        const res = await getGlobalEloStandings(profile)
        if (requestIdRef.current !== reqId) return
        setEntries(res.entries)
        setSource(res.source)
      } else if (subTab === 'daily') {
        const res = await getDailyStandings(`${todayStr}-${dailyTier}`, dailyPar, profile)
        if (requestIdRef.current !== reqId) return
        setEntries(res.entries)
        setSource(res.source)
      } else {
        const res = await getMentorKarmaStandings(profile)
        if (requestIdRef.current !== reqId) return
        setEntries(res.entries)
        setSource(res.source)
      }
    } finally {
      if (requestIdRef.current === reqId) {
        setLoading(false)
      }
    }
  }, [subTab, dailyTier, dailyPar, profile])

  useEffect(() => {
    void refresh()
    return () => {
      requestIdRef.current += 1
    }
  }, [refresh])

  const nextRivalNudge = useMemo(() => {
    const userIdx = entries.findIndex((e) => e.isCurrentUser)
    if (userIdx === -1) return null
    if (userIdx === 0) {
      return {
        isLeader: true,
        text: `You're holding #1 in the ${
          subTab === 'daily'
            ? "Today's Daily Standings"
            : subTab === 'karma'
              ? 'Mentor Karma Hall'
              : 'Studio League'
        }! Defend the crown!`,
      }
    }
    const userRow = entries[userIdx]
    const rival = entries[userIdx - 1]
    if (subTab === 'elo') {
      const gap = Math.max(0, rival.elo - userRow.elo)
      return {
        isLeader: false,
        text:
          gap > 0
            ? `Only ${gap} Elo behind ${rival.displayName} (#${userIdx}) — one clean win closes the gap!`
            : `Neck and neck with ${rival.displayName} (#${userIdx}) — one more win jumps you ahead!`,
      }
    }
    if (subTab === 'karma') {
      const gap = Math.max(0, rival.mentorKarma - userRow.mentorKarma)
      return {
        isLeader: false,
        text:
          gap > 0
            ? `Only ${gap} Karma behind ${rival.displayName} (#${userIdx}) — a Co-op or Academy solve puts you ahead!`
            : `Tied on Karma with ${rival.displayName} (#${userIdx}) — one more helpful round takes #${userIdx}!`,
      }
    }
    return {
      isLeader: false,
      text: `Right behind ${rival.displayName} (#${userIdx}) — shave a move or a second on today's Daily to pass them!`,
    }
  }, [entries, subTab])

  const podiumSlots = useMemo(() => {
    if (entries.length < 3) return null
    return [
      {
        rank: 2 as const,
        medal: '🥈',
        entry: entries[1],
        orderClass: 'order-2 sm:order-1',
        cardClass: 'border-stone-400/45 bg-[#262421]',
        liftClass: 'sm:mt-3',
      },
      {
        rank: 1 as const,
        medal: '🥇',
        entry: entries[0],
        orderClass: 'order-1 sm:order-2',
        cardClass:
          'border-amber-400/70 bg-gradient-to-b from-amber-500/15 via-[#2c2821] to-[#21201d] shadow-lg',
        liftClass: '',
      },
      {
        rank: 3 as const,
        medal: '🥉',
        entry: entries[2],
        orderClass: 'order-3',
        cardClass: 'border-amber-700/50 bg-[#262421]',
        liftClass: 'sm:mt-5',
      },
    ]
  }, [entries])

  const renderPodiumMetric = (row: LeaderboardEntry) => {
    if (subTab === 'daily') {
      return `${row.moves ?? dailyPar}m · ${((row.elapsedMs ?? 10000) / 1000).toFixed(1)}s`
    }
    if (subTab === 'karma') {
      return `${row.mentorKarma} Karma`
    }
    return `${row.elo} Elo`
  }

  return (
    <div className="space-y-4">
      <div className="rc-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 shrink-0 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
            <Trophy className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white">Global Leaderboards</h2>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#21201d] border border-[#3d3b38] text-[#a3d160]">
                {source === 'firebase' ? 'Live Cloud League' : 'Studio League'}
              </span>
            </div>
            <p className="text-xs text-stone-400">
              Climb the Studio League by Competitive Elo, Daily Blueprint pace, and Mentor Karma.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {onGoToAccount && (
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                onGoToAccount()
              }}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
            >
              Sync Chess.com / Lichess Elo
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              void refresh()
            }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Category Switcher (wraps cleanly on 375px phones with 40px+ touch targets) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Leaderboard categories"
          className="flex flex-wrap gap-1 w-full sm:w-auto rounded-lg bg-[#21201d] p-1 border border-[#3d3b38]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'elo'}
            onClick={() => {
              soundEffects.playUiClick()
              setSubTab('elo')
            }}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-md text-xs font-bold cursor-pointer transition ${
              subTab === 'elo' ? 'bg-[#81b64c] text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" /> Global Elo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'daily'}
            onClick={() => {
              soundEffects.playUiClick()
              setSubTab('daily')
            }}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-md text-xs font-bold cursor-pointer transition ${
              subTab === 'daily' ? 'bg-[#81b64c] text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" /> Daily Standings
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'karma'}
            onClick={() => {
              soundEffects.playUiClick()
              setSubTab('karma')
            }}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-md text-xs font-bold cursor-pointer transition ${
              subTab === 'karma' ? 'bg-[#81b64c] text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>
              Mentor Karma<span className="hidden sm:inline"> Hall of Fame</span>
            </span>
          </button>
        </div>

        {subTab === 'daily' && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="inline-flex rounded-lg bg-[#21201d] p-1 border border-[#3d3b38]">
              {(['easy', 'standard', 'master'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    setDailyTier(t)
                  }}
                  className={`min-h-[36px] px-2.5 py-1 rounded text-xs font-bold capitalize cursor-pointer ${
                    dailyTier === t ? 'bg-[#81b64c] text-white' : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {onOpenDaily && (
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  onOpenDaily()
                }}
                className="chess-btn-primary min-h-[40px] px-3 py-2 rounded-lg text-xs cursor-pointer"
              >
                Play Today&apos;s Daily →
              </button>
            )}
          </div>
        )}
      </div>

      {/* Warm "Next Rival to Pass" Motivation Banner */}
      {nextRivalNudge && (
        <div
          data-testid="next-rival-banner"
          className={`rounded-xl px-3.5 py-2.5 border flex items-center gap-2.5 text-xs ${
            nextRivalNudge.isLeader
              ? 'bg-amber-500/15 border-amber-400/50 text-amber-100'
              : 'bg-[#81b64c]/12 border-[#81b64c]/40 text-stone-100'
          }`}
        >
          {nextRivalNudge.isLeader ? (
            <Crown className="w-4 h-4 text-amber-300 shrink-0" />
          ) : (
            <Sparkles className="w-4 h-4 text-[#a3d160] shrink-0" />
          )}
          <span className="font-semibold leading-snug">{nextRivalNudge.text}</span>
        </div>
      )}

      {/* Top-3 Medal Podium */}
      {podiumSlots && (
        <div
          data-testid="leaderboard-podium"
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
        >
          {podiumSlots.map(({ rank, medal, entry, orderClass, cardClass, liftClass }) => (
            <div
              key={`podium-${rank}-${entry.uid}`}
              className={`rounded-xl border p-3.5 transition ${orderClass} ${cardClass} ${liftClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-white">
                  <span className="text-base leading-none" aria-hidden="true">
                    {medal}
                  </span>
                  <span>#{rank}</span>
                </span>
                {entry.isCurrentUser ? (
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#81b64c] text-white">
                    YOU
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#21201d] border border-[#3d3b38] text-stone-300">
                    {subTab === 'karma'
                      ? getMentorRankTitle(entry.mentorKarma)
                      : formatSourcePill(entry.eloSource)}
                  </span>
                )}
              </div>
              <div className="mt-2 text-sm font-extrabold text-white truncate">
                {entry.displayName}
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2 text-xs font-mono">
                <span className={rank === 1 ? 'font-black text-amber-300' : 'font-bold text-[#a3d160]'}>
                  {renderPodiumMetric(entry)}
                </span>
                <span className="text-[10px] text-stone-400">
                  {subTab === 'karma' ? `${entry.elo} Elo` : `${entry.mentorKarma} karma`}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Standings Table (responsive stacked mobile cards + 12-col desktop table) */}
      <div className="rc-card overflow-hidden">
        <div className="flex items-center justify-between sm:grid sm:grid-cols-12 px-3 sm:px-4 py-2.5 bg-[#21201d] border-b border-[#3d3b38] text-[11px] font-bold uppercase tracking-wider text-stone-400">
          <div className="sm:col-span-1">#</div>
          <div className="flex-1 pl-2 sm:pl-0 sm:col-span-5">Player</div>
          <div className="text-right sm:col-span-3">
            {subTab === 'daily' ? (
              <>
                Score<span className="hidden sm:inline"> (Moves / Time)</span>
              </>
            ) : subTab === 'karma' ? (
              <>
                <span className="sm:hidden">Karma</span>
                <span className="hidden sm:inline">Elo &amp; Source</span>
              </>
            ) : (
              <>
                Elo<span className="hidden sm:inline"> &amp; Source</span>
              </>
            )}
          </div>
          <div className="hidden sm:block sm:col-span-3 text-right">
            {subTab === 'karma' ? 'Karma & Mentor Rank' : 'Mentor Karma'}
          </div>
        </div>

        <div className="divide-y divide-[#3d3b38] text-xs" data-testid="leaderboard-rows">
          {entries.map((row, idx) => {
            const rankTitle = getMentorRankTitle(row.mentorKarma)
            const sourceLabel = formatSourcePill(row.eloSource)
            return (
              <div
                key={`${row.uid}-${idx}`}
                className={`flex items-center justify-between gap-2.5 sm:grid sm:grid-cols-12 px-3 sm:px-4 py-3 ${
                  row.isCurrentUser ? 'bg-[#81b64c]/15 text-white font-bold' : 'text-stone-200'
                }`}
              >
                {/* Rank */}
                <div className="shrink-0 w-7 sm:w-auto sm:col-span-1 font-mono font-bold text-amber-300">
                  #{idx + 1}
                </div>

                {/* Player Name + Mobile Stacked Secondary Metadata */}
                <div className="min-w-0 flex-1 sm:col-span-5 sm:pr-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate font-semibold">{row.displayName}</span>
                    {row.isCurrentUser && (
                      <span className="shrink-0 text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#81b64c] text-white">
                        YOU
                      </span>
                    )}
                  </div>
                  {/* Secondary metric stacked cleanly on mobile (< sm) */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1 sm:hidden text-[10px]">
                    {subTab === 'elo' && (
                      <>
                        <span className="px-1.5 py-0.5 rounded bg-[#21201d] border border-[#3d3b38] text-stone-400 font-semibold">
                          {sourceLabel}
                        </span>
                        <span className="text-emerald-300 font-mono">
                          {row.mentorKarma} karma
                        </span>
                      </>
                    )}
                    {subTab === 'daily' && (
                      <span className="text-emerald-300 font-mono">
                        {row.mentorKarma} karma
                      </span>
                    )}
                    {subTab === 'karma' && (
                      <>
                        <span className="text-emerald-300 font-semibold">{rankTitle}</span>
                        <span className="text-stone-400 font-mono">· {row.elo} Elo</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Primary Metric Column */}
                <div className="shrink-0 sm:col-span-3 text-right font-mono">
                  {subTab === 'daily' ? (
                    <span className="whitespace-nowrap">
                      {row.moves ?? dailyPar}m · {((row.elapsedMs ?? 10000) / 1000).toFixed(1)}s
                    </span>
                  ) : subTab === 'karma' ? (
                    <>
                      <span className="sm:hidden text-emerald-300 font-extrabold">
                        {row.mentorKarma}
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-1.5">
                        <strong className="text-white">{row.elo}</strong>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#21201d] text-stone-400 font-sans font-semibold">
                          {sourceLabel}
                        </span>
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <strong className="text-white">{row.elo}</strong>
                      <span className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded bg-[#21201d] text-stone-400 font-sans font-semibold">
                        {sourceLabel}
                      </span>
                    </span>
                  )}
                </div>

                {/* Desktop Secondary Metric Column */}
                <div className="hidden sm:block sm:col-span-3 text-right font-mono text-emerald-300">
                  {subTab === 'karma'
                    ? `${row.mentorKarma} · ${rankTitle}`
                    : `${row.mentorKarma} karma`}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

