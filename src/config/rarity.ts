import type { CosmeticRarity } from '../types/game'

export interface RarityStyle {
  label: string
  textClass: string
  badgeClass: string
  borderClass: string
  glowClass: string
}

export const RARITY_META: Record<CosmeticRarity, RarityStyle> = {
  common: {
    label: 'Common',
    textClass: 'text-stone-300',
    badgeClass: 'bg-stone-700/60 text-stone-200 border border-stone-500/40',
    borderClass: 'border-t-2 border-t-stone-400/70',
    glowClass: 'shadow-black/20',
  },
  rare: {
    label: 'Rare',
    textClass: 'text-sky-300',
    badgeClass: 'bg-sky-500/20 text-sky-200 border border-sky-400/45',
    borderClass: 'border-t-2 border-t-sky-400',
    glowClass: 'shadow-[0_0_20px_rgba(56,189,248,0.12)]',
  },
  epic: {
    label: 'Epic',
    textClass: 'text-violet-300',
    badgeClass: 'bg-violet-500/20 text-violet-200 border border-violet-400/45',
    borderClass: 'border-t-2 border-t-violet-400',
    glowClass: 'shadow-[0_0_22px_rgba(167,139,250,0.16)]',
  },
  legendary: {
    label: 'Legendary',
    textClass: 'text-amber-300',
    badgeClass: 'bg-amber-500/20 text-amber-200 border border-amber-400/50',
    borderClass: 'border-t-2 border-t-amber-400',
    glowClass: 'shadow-[0_0_24px_rgba(251,191,36,0.2)]',
  },
}
