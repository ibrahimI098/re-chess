import { ArrowRight, CheckCircle2, Coins, Shield, Sparkles } from 'lucide-react'
import { soundEffects } from '../audio/soundEffects'
import {
  getDailyQuestStatusList,
  getLocalDateKey,
} from '../engine/dailyQuests'
import type { AppTab, DailyQuestState } from '../types/game'
import { haptics } from '../utils/haptics'

export interface DailyQuestsCardProps {
  dailyQuestState?: DailyQuestState
  dateStr?: string
  streakFreezes?: number
  onClaimQuest: (questId: string) => void
  onNavigate?: (tab: AppTab) => void
}

const ACCENT_BAR_CLASS: Record<'emerald' | 'amber' | 'sky', string> = {
  emerald: 'bg-[#81b64c]',
  amber: 'bg-amber-400',
  sky: 'bg-sky-400',
}

export function DailyQuestsCard({
  dailyQuestState,
  dateStr,
  streakFreezes = 0,
  onClaimQuest,
  onNavigate,
}: DailyQuestsCardProps) {
  const effectiveDate = dateStr ?? getLocalDateKey()
  const quests = getDailyQuestStatusList(dailyQuestState, effectiveDate)
  const claimedCount = quests.filter((q) => q.claimed).length
  const claimableCount = quests.filter((q) => q.claimable).length

  const handleClaim = (questId: string) => {
    soundEffects.playCoinClaim()
    haptics.claim()
    onClaimQuest(questId)
  }

  return (
    <section
      data-testid="daily-quests-card"
      aria-label="Daily Quests"
      className="rc-card p-3.5 sm:p-4 space-y-3"
    >
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          <h3 className="text-xs sm:text-sm font-extrabold text-white tracking-tight">
            Today&apos;s Gentle Quests
          </h3>
          <span className="text-[11px] font-bold font-mono tabular-nums px-2 py-0.5 rounded-full bg-[#21201d] border border-[#3d3b38] text-stone-300">
            {claimedCount}/{quests.length} Claimed
          </span>
          {claimableCount > 0 && (
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/35">
              {claimableCount} Ready!
            </span>
          )}
        </div>

        {streakFreezes > 0 && (
          <span
            className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-500/12 border border-sky-400/25 text-sky-300 tabular-nums"
            title="Streak Shields protect your daily streak if you miss a single day"
          >
            <Shield className="w-3 h-3" />
            {streakFreezes} Streak {streakFreezes === 1 ? 'Shield' : 'Shields'}
          </span>
        )}
      </div>

      {/* 3-Quest Horizontal Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {quests.map((quest) => (
          <div
            key={quest.id}
            data-testid={`daily-quest-${quest.id}`}
            className={`rounded-xl p-3 border transition flex flex-col justify-between gap-2.5 ${
              quest.claimable
                ? 'bg-emerald-950/35 border-[#81b64c]/65 shadow-sm'
                : quest.claimed
                  ? 'bg-[#21201d]/65 border-[#3d3b38]/70 opacity-80'
                  : 'bg-[#21201d] border-[#3d3b38]'
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-white truncate">
                  {quest.title}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold font-mono tabular-nums text-amber-300 shrink-0">
                  <Coins className="w-3 h-3" />+{quest.reward}c
                </span>
              </div>

              <p className="text-[11px] text-stone-400 leading-snug">
                {quest.description}
              </p>
            </div>

            <div className="space-y-2">
              {/* Gentle Progress Track */}
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 rounded-full bg-[#302e2b] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      quest.claimed
                        ? 'bg-stone-500'
                        : ACCENT_BAR_CLASS[quest.accent]
                    }`}
                    style={{ width: `${quest.pct}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono tabular-nums text-stone-400 shrink-0">
                  {quest.current}/{quest.goal}
                </span>
              </div>

              {/* Action Footer */}
              <div className="flex items-center justify-end">
                {quest.claimable ? (
                  <button
                    type="button"
                    data-testid={`claim-quest-${quest.id}`}
                    onClick={() => handleClaim(quest.id)}
                    className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#81b64c] hover:bg-[#95c85c] text-[#17210d] text-xs font-extrabold transition cursor-pointer shadow-sm touch-manipulation"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    Claim +{quest.reward}c
                  </button>
                ) : quest.claimed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300/90 min-h-[36px]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Stamped
                  </span>
                ) : onNavigate ? (
                  <button
                    type="button"
                    data-testid={`go-quest-${quest.id}`}
                    onClick={() => {
                      soundEffects.playUiClick()
                      onNavigate(quest.targetTab)
                    }}
                    className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg bg-[#302e2b]/60 hover:bg-[#3d3b38] text-[11px] font-bold text-[#a3d160] hover:text-white transition cursor-pointer touch-manipulation"
                  >
                    Go
                    <ArrowRight className="w-3 h-3" />
                  </button>
                ) : (
                  <span className="text-[11px] text-stone-500">In progress</span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
