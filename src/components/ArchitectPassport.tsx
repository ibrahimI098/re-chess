import { Award, Check, Flame, Shield, Sparkles, X } from 'lucide-react'
import { soundEffects } from '../audio/soundEffects'
import {
  ARCHITECT_STAMPS,
  evaluateUnlockedStamps,
  getEquippedTitleLabel,
  type StampDefinition,
  type StampMotif,
} from '../config/stamps'
import type { PlayerProfile } from '../types/game'
import { haptics } from '../utils/haptics'

export interface ArchitectPassportProps {
  profile: PlayerProfile
  onEquipTitle: (titleId: string | undefined) => void
}

function StampMotifSvg({ motif, color }: { motif: StampMotif; color: string }) {
  switch (motif) {
    case 'compass':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="24" cy="24" r="9.5" />
          <polygon points="24,16 26.8,24 24,32 21.2,24" fill={color} fillOpacity="0.22" />
          <circle cx="24" cy="24" r="1.6" fill={color} />
        </g>
      )
    case 'raindrop':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M24 14.5 C24 14.5 17 22.5 17 27 a7 7 0 0 0 14 0 C31 22.5 24 14.5 24 14.5 Z" fill={color} fillOpacity="0.2" />
          <path d="M21 27.5 a3 3 0 0 0 3 2.5" />
        </g>
      )
    case 'sunburst':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" fill="none">
          <circle cx="24" cy="24" r="5" fill={color} fillOpacity="0.24" />
          <path d="M24 13.5v3M24 31.5v3M13.5 24h3M31.5 24h3M16.6 16.6l2.1 2.1M29.3 29.3l2.1 2.1M31.4 16.6l-2.1 2.1M18.7 29.3l-2.1 2.1" />
        </g>
      )
    case 'feather':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M31.5 15.5 C25 16 19.5 20 17 28.5 L20.5 29 C26.5 27.5 31 22.5 31.5 15.5 Z" fill={color} fillOpacity="0.2" />
          <path d="M16 32.5 L27.5 19.5" />
        </g>
      )
    case 'lightning':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polygon points="26,14 17.5,25 23.5,25 22,34 30.5,23 24.5,23" fill={color} fillOpacity="0.22" />
        </g>
      )
    case 'lantern':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M20 16h8M21 32h6" />
          <rect x="18.5" y="18.5" width="11" height="11" rx="4" fill={color} fillOpacity="0.2" />
          <path d="M24 13.5V16M24 21.5v5" />
        </g>
      )
    case 'magnifier':
      return (
        <g stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="22.5" cy="22.5" r="6.5" fill={color} fillOpacity="0.18" />
          <path d="M27.3 27.3 L32.5 32.5" />
        </g>
      )
    case 'castle':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M17.5 32.5V20h3v2.5h2.2V20h2.6v2.5h2.2V20h3v12.5Z" fill={color} fillOpacity="0.2" />
          <path d="M22.2 32.5v-4.2a1.8 1.8 0 0 1 3.6 0v4.2" />
        </g>
      )
    case 'swords':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M16 16 L32 32M32 16 L16 32" />
          <path d="M15.5 29l3.5 3.5M29 32.5l3.5-3.5" />
        </g>
      )
    case 'flame':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M24.5 14.5 C27.5 18.5 30.5 21 30.5 25.5 a6.5 6.5 0 0 1-13 0 c0-3 1.8-5.3 3.4-7.2 c0.2 2 1.2 3 2.1 3.2 c-0.5-2.6 0.3-5.1 1.5-7 Z" fill={color} fillOpacity="0.22" />
        </g>
      )
    case 'crown':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M15.5 29.5 L17 19.5 L21.5 23.5 L24 17.5 L26.5 23.5 L31 19.5 L32.5 29.5 Z" fill={color} fillOpacity="0.22" />
          <path d="M16 32h16" />
        </g>
      )
    case 'chisel':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M16.5 31.5 L28 20 L31.5 16.5 L28 16.5 L16.5 28 Z" fill={color} fillOpacity="0.22" />
          <path d="M25.5 19 L29 22.5M15.5 32.5 L19 29" />
        </g>
      )
  }
}

function StampSeal({
  stamp,
  unlocked,
  equipped,
  index,
}: {
  stamp: StampDefinition
  unlocked: boolean
  equipped: boolean
  index: number
}) {
  const color = unlocked ? stamp.inkHex : '#78716c'
  const tiltClass = unlocked ? (index % 2 === 0 ? '-rotate-2' : 'rotate-2') : ''

  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={`w-12 h-12 shrink-0 transition-transform duration-200 ${tiltClass} ${
        equipped ? 'scale-105' : ''
      }`}
    >
      {/* Outer wax/postmark scalloped border */}
      <circle
        cx="24"
        cy="24"
        r="21"
        fill={unlocked ? color : 'transparent'}
        fillOpacity={unlocked ? 0.12 : 0}
        stroke={color}
        strokeWidth={equipped ? 2.2 : 1.6}
        strokeDasharray={unlocked ? '4 2.2' : '3 3.5'}
        strokeOpacity={unlocked ? 0.85 : 0.4}
      />
      {/* Inner crisp ink ring */}
      <circle
        cx="24"
        cy="24"
        r="16.5"
        fill="none"
        stroke={color}
        strokeWidth="1.2"
        strokeOpacity={unlocked ? 0.65 : 0.25}
      />
      <StampMotifSvg motif={stamp.motif} color={color} />
    </svg>
  )
}

export function ArchitectPassport({ profile, onEquipTitle }: ArchitectPassportProps) {
  const unlockedIds = new Set<string>(evaluateUnlockedStamps(profile))
  const unlockedCount = unlockedIds.size
  const totalCount = ARCHITECT_STAMPS.length
  const pct = Math.round((unlockedCount / totalCount) * 100)
  const equippedTitleLabel = getEquippedTitleLabel({
    equippedTitle: profile.equippedTitle,
    unlockedStamps: Array.from(unlockedIds),
  })
  const bestStreak = Math.max(profile.dailyStreak, profile.bestDailyStreak ?? 0)
  const streakFreezes = Math.max(0, profile.streakFreezes ?? 0)

  const handleToggleEquip = (stamp: StampDefinition, isUnlocked: boolean) => {
    if (!isUnlocked) return
    const isCurrentlyEquipped =
      profile.equippedTitle === stamp.id ||
      profile.equippedTitle?.toLowerCase() === stamp.title.toLowerCase()
    soundEffects.playUiClick()
    haptics.claim()
    onEquipTitle(isCurrentlyEquipped ? undefined : stamp.id)
  }

  return (
    <section
      data-testid="architect-passport"
      aria-label="Architect Passport and Milestone Stamps"
      className="rc-card p-4 sm:p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="text-sm font-extrabold text-white tracking-tight">
              Architect Passport
            </h3>
            <span className="text-[11px] font-bold font-mono tabular-nums px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/25">
              {unlockedCount} / {totalCount} Stamps
            </span>
          </div>
          <p className="text-xs text-stone-400 leading-relaxed">
            Cozy milestone ink-stamps earned naturally as you play. Tap any unlocked stamp to wear its title on your profile and share cards.
          </p>
        </div>

        {/* Streak & Shield Summary */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#21201d] border border-[#3d3b38] text-stone-200 tabular-nums"
            title="All-time best daily streak"
          >
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            Best Streak: {bestStreak}d
          </span>
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#21201d] border border-[#3d3b38] text-sky-300 tabular-nums"
            title="Earn 1 Streak Shield every 3-day streak (max 2) — automatically protects 1 missed day"
          >
            <Shield className="w-3.5 h-3.5 text-sky-400" />
            {streakFreezes} {streakFreezes === 1 ? 'Shield' : 'Shields'}
          </span>
        </div>
      </div>

      {/* Progress bar + Equipped Title Strip */}
      <div className="space-y-2">
        <div className="h-2 rounded-full bg-[#21201d] border border-[#3d3b38] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#81b64c] via-emerald-400 to-amber-300 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {equippedTitleLabel ? (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 font-bold">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Equipped Title: {equippedTitleLabel}</span>
              <button
                type="button"
                aria-label="Clear equipped title"
                onClick={() => {
                  soundEffects.playUiClick()
                  onEquipTitle(undefined)
                }}
                className="ml-0.5 -my-1.5 -mr-1.5 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full hover:bg-white/10 text-emerald-200/80 hover:text-white transition cursor-pointer touch-manipulation"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-stone-400">
              {unlockedCount > 0
                ? 'No title equipped yet — tap any stamped seal below to display it.'
                : 'Solve your first board to ink your very first passport stamp.'}
            </span>
          )}
          <span className="text-[11px] font-mono tabular-nums text-stone-400">
            {pct}% stamped
          </span>
        </div>
      </div>

      {/* 12 Collectible Stamps Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {ARCHITECT_STAMPS.map((stamp, idx) => {
          const isUnlocked = unlockedIds.has(stamp.id)
          const isEquipped =
            isUnlocked &&
            (profile.equippedTitle === stamp.id ||
              profile.equippedTitle?.toLowerCase() === stamp.title.toLowerCase())
          const prog = stamp.getProgress(profile)

          return (
            <button
              key={stamp.id}
              type="button"
              disabled={!isUnlocked}
              data-testid={`stamp-card-${stamp.id}`}
              aria-pressed={isEquipped}
              onClick={() => handleToggleEquip(stamp, isUnlocked)}
              className={`text-left rounded-xl p-3 border transition flex items-start gap-3 ${
                isEquipped
                  ? 'bg-emerald-950/35 border-emerald-400/60 shadow-sm cursor-pointer'
                  : isUnlocked
                    ? 'bg-[#21201d] border-[#3d3b38] hover:border-amber-400/50 cursor-pointer'
                    : 'bg-[#21201d]/55 border-[#3d3b38]/60 opacity-70 cursor-default'
              }`}
            >
              <StampSeal
                stamp={stamp}
                unlocked={isUnlocked}
                equipped={isEquipped}
                index={idx}
              />

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`text-xs font-extrabold truncate ${
                      isUnlocked ? 'text-white' : 'text-stone-400'
                    }`}
                  >
                    {stamp.title}
                  </span>
                  {isEquipped ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 shrink-0">
                      <Check className="w-2.5 h-2.5" />
                      Active
                    </span>
                  ) : isUnlocked ? (
                    <span className="text-[10px] font-bold text-amber-300/90 shrink-0">
                      Equip
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono tabular-nums text-stone-500 shrink-0">
                      {prog.current}/{prog.target}
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-stone-400 leading-snug">
                  {stamp.requirement}
                </p>

                {isUnlocked && (
                  <p className="text-[10px] italic text-stone-400/90 leading-snug">
                    “{stamp.flavor}”
                  </p>
                )}
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
