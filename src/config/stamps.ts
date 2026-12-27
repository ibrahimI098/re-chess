import type { PlayerProfile } from '../types/game'

export type StampId =
  | 'first-blueprint'
  | 'rainy-day-thinker'
  | 'clean-sweep'
  | 'zero-rewind-craft'
  | 'flow-architect'
  | 'kind-mentor'
  | 'noir-sleuth'
  | 'world-traveler'
  | 'saboteur'
  | 'week-of-calm'
  | 'grand-artisan'
  | 'custom-sculptor'
  | 'club-founder'

export type StampMotif =
  | 'compass'
  | 'raindrop'
  | 'sunburst'
  | 'feather'
  | 'lightning'
  | 'lantern'
  | 'magnifier'
  | 'castle'
  | 'swords'
  | 'flame'
  | 'crown'
  | 'chisel'

export interface StampDefinition {
  id: StampId
  title: string
  requirement: string
  flavor: string
  inkHex: string
  motif: StampMotif
  evaluate: (profile: PlayerProfile) => boolean
  getProgress: (profile: PlayerProfile) => { current: number; target: number }
}

function hasCleanDailySweep(completedDailyKeys: string[]): boolean {
  const byDate = new Map<string, Set<string>>()
  for (const key of completedDailyKeys) {
    const match = /^(\d{4}-\d{2}-\d{2})-(easy|standard|master)$/.exec(key)
    if (!match) continue
    const [, dateStr, tier] = match
    let set = byDate.get(dateStr)
    if (!set) {
      set = new Set<string>()
      byDate.set(dateStr, set)
    }
    set.add(tier)
    if (set.size >= 3) return true
  }
  return false
}

function getBestDailyTierCount(completedDailyKeys: string[]): number {
  const byDate = new Map<string, Set<string>>()
  let best = 0
  for (const key of completedDailyKeys) {
    const match = /^(\d{4}-\d{2}-\d{2})-(easy|standard|master)$/.exec(key)
    if (!match) continue
    const [, dateStr, tier] = match
    let set = byDate.get(dateStr)
    if (!set) {
      set = new Set<string>()
      byDate.set(dateStr, set)
    }
    set.add(tier)
    if (set.size > best) best = set.size
  }
  return best
}

function getWorldOneClearedCount(storyStars: Record<string, number>): number {
  let count = 0
  for (let s = 1; s <= 30; s++) {
    if ((storyStars[`w1-s${s}`] ?? 0) > 0) {
      count++
    }
  }
  return count
}

export const ARCHITECT_STAMPS: StampDefinition[] = [
  {
    id: 'first-blueprint',
    title: 'First Blueprint',
    requirement: 'Solve your first blueprint',
    flavor: 'Every grandmaster studio begins with a single quiet move.',
    inkHex: '#34d399',
    motif: 'compass',
    evaluate: (p) => p.puzzlesSolved >= 1,
    getProgress: (p) => ({ current: Math.min(1, p.puzzlesSolved), target: 1 }),
  },
  {
    id: 'rainy-day-thinker',
    title: 'Rainy Day Thinker',
    requirement: 'Solve a board with an ambient soundscape on',
    flavor: 'Soft rain, warm wood, and unhurried calculation.',
    inkHex: '#38bdf8',
    motif: 'raindrop',
    evaluate: (p) => (p.solvedWithMoodCount ?? 0) >= 1,
    getProgress: (p) => ({
      current: Math.min(1, p.solvedWithMoodCount ?? 0),
      target: 1,
    }),
  },
  {
    id: 'clean-sweep',
    title: 'Clean Sweep',
    requirement: 'Complete all 3 Daily tiers in one day',
    flavor: 'Easy, Tactical, and Master — stamped before midnight.',
    inkHex: '#fbbf24',
    motif: 'sunburst',
    evaluate: (p) => hasCleanDailySweep(p.completedDailyKeys),
    getProgress: (p) => ({
      current: Math.min(3, getBestDailyTierCount(p.completedDailyKeys)),
      target: 3,
    }),
  },
  {
    id: 'zero-rewind-craft',
    title: 'Zero-Rewind Craft',
    requirement: 'Earn a 3★ solve with zero rewinds',
    flavor: 'Steady hands from opening move to final lock-in.',
    inkHex: '#a3d160',
    motif: 'feather',
    evaluate: (p) => (p.zeroRewindThreeStarCount ?? 0) >= 1,
    getProgress: (p) => ({
      current: Math.min(1, p.zeroRewindThreeStarCount ?? 0),
      target: 1,
    }),
  },
  {
    id: 'flow-architect',
    title: 'Flow Architect',
    requirement: 'Hit a 3× Lock Flow streak in a board',
    flavor: 'Three consecutive pieces clicking straight into destiny.',
    inkHex: '#f59e0b',
    motif: 'lightning',
    evaluate: (p) => (p.maxFlowStreak ?? 0) >= 3,
    getProgress: (p) => ({
      current: Math.min(3, p.maxFlowStreak ?? 0),
      target: 3,
    }),
  },
  {
    id: 'kind-mentor',
    title: 'Kind Mentor',
    requirement: 'Reach 100 Mentor Karma',
    flavor: 'Generous guidance makes the whole chess club warmer.',
    inkHex: '#f472b6',
    motif: 'lantern',
    evaluate: (p) => p.mentorKarma >= 100,
    getProgress: (p) => ({
      current: Math.min(100, Math.max(0, p.mentorKarma)),
      target: 100,
    }),
  },
  {
    id: 'noir-sleuth',
    title: 'Noir Sleuth',
    requirement: 'Solve 3 Detective mysteries',
    flavor: 'Footprints on the diagonals never fool a patient eye.',
    inkHex: '#22d3ee',
    motif: 'magnifier',
    evaluate: (p) => p.completedDetectiveIds.length >= 3,
    getProgress: (p) => ({
      current: Math.min(3, p.completedDetectiveIds.length),
      target: 3,
    }),
  },
  {
    id: 'world-traveler',
    title: 'World Traveler',
    requirement: 'Clear World 1 Boss (Stage 30) or 10 World 1 stages',
    flavor: 'From café tables to classical halls — the journey opens.',
    inkHex: '#c084fc',
    motif: 'castle',
    evaluate: (p) =>
      (p.storyStars['w1-s30'] ?? 0) > 0 || getWorldOneClearedCount(p.storyStars) >= 10,
    getProgress: (p) => {
      const bossDone = (p.storyStars['w1-s30'] ?? 0) > 0
      return {
        current: bossDone ? 10 : Math.min(10, getWorldOneClearedCount(p.storyStars)),
        target: 10,
      }
    },
  },
  {
    id: 'saboteur',
    title: 'Saboteur',
    requirement: 'Win 3 matches in 1v1 Sabotage',
    flavor: 'Sharp counterplay with a mischievous grin.',
    inkHex: '#fb7185',
    motif: 'swords',
    evaluate: (p) => p.sabotageWins >= 3,
    getProgress: (p) => ({ current: Math.min(3, p.sabotageWins), target: 3 }),
  },
  {
    id: 'week-of-calm',
    title: 'Week of Calm',
    requirement: 'Reach a 7-day Daily Streak',
    flavor: 'Seven unhurried mornings with a board and a warm cup.',
    inkHex: '#fb923c',
    motif: 'flame',
    evaluate: (p) => Math.max(p.dailyStreak, p.bestDailyStreak ?? 0) >= 7,
    getProgress: (p) => ({
      current: Math.min(7, Math.max(p.dailyStreak, p.bestDailyStreak ?? 0)),
      target: 7,
    }),
  },
  {
    id: 'grand-artisan',
    title: 'Grand Artisan',
    requirement: 'Solve 25 blueprints across any modes',
    flavor: 'Patterns emerge effortlessly when your eyes know the wood.',
    inkHex: '#facc15',
    motif: 'crown',
    evaluate: (p) => p.puzzlesSolved >= 25,
    getProgress: (p) => ({ current: Math.min(25, p.puzzlesSolved), target: 25 }),
  },
  {
    id: 'custom-sculptor',
    title: 'Custom Sculptor',
    requirement: 'Publish 1 custom blueprint in Creator Shelf',
    flavor: 'A puzzle crafted by hand for another mind to enjoy.',
    inkHex: '#e879f9',
    motif: 'chisel',
    evaluate: (p) => p.customBlueprints.length >= 1,
    getProgress: (p) => ({
      current: Math.min(1, p.customBlueprints.length),
      target: 1,
    }),
  },
  {
    id: 'club-founder',
    title: 'Club Architect',
    requirement: 'Join Re:Chess Club (Lifetime Pass)',
    flavor: 'Founding Club Member — keeping chess cozy, ad-free, and forever fair.',
    inkHex: '#f59e0b',
    motif: 'crown',
    evaluate: (p) => p.entitlements?.hasClubPass === true,
    getProgress: (p) => ({
      current: p.entitlements?.hasClubPass ? 1 : 0,
      target: 1,
    }),
  },
]

const VALID_STAMP_IDS = new Set<string>(ARCHITECT_STAMPS.map((s) => s.id))

export function getStampById(id: string | undefined): StampDefinition | undefined {
  if (!id) return undefined
  return ARCHITECT_STAMPS.find((s) => s.id === id)
}

/**
 * Evaluates all stamps earned by `profile`, preserving any stamps already unlocked
 * so a player never loses an earned passport stamp.
 */
export function evaluateUnlockedStamps(profile: PlayerProfile): string[] {
  const earned = new Set<string>()
  for (const id of profile.unlockedStamps ?? []) {
    if (VALID_STAMP_IDS.has(id)) {
      earned.add(id)
    }
  }
  for (const stamp of ARCHITECT_STAMPS) {
    if (stamp.evaluate(profile)) {
      earned.add(stamp.id)
    }
  }
  // Return in canonical stamp-book order
  return ARCHITECT_STAMPS.map((s) => s.id).filter((id) => earned.has(id))
}

/**
 * Resolves the human-readable Architect Title currently equipped by the player,
 * or `undefined` if none is equipped or unlocked.
 */
export function getEquippedTitleLabel(
  profile: Pick<PlayerProfile, 'equippedTitle' | 'unlockedStamps'>
): string | undefined {
  const raw = profile.equippedTitle?.trim()
  if (!raw) return undefined
  const unlocked = new Set(profile.unlockedStamps ?? [])
  const byId = ARCHITECT_STAMPS.find((s) => s.id === raw)
  if (byId) {
    return unlocked.has(byId.id) ? byId.title : undefined
  }
  const byTitle = ARCHITECT_STAMPS.find((s) => s.title.toLowerCase() === raw.toLowerCase())
  if (byTitle) {
    return unlocked.has(byTitle.id) ? byTitle.title : undefined
  }
  return undefined
}
