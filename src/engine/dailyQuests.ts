import type { AppTab, DailyQuestState } from '../types/game'

export type DailyQuestId =
  | 'warmup_solve'
  | 'craft_flow'
  | 'explore_story'
  | 'explore_daily'
  | 'explore_detective'
  | 'explore_sensei'
  | 'explore_coop'

export type DailyQuestEventType =
  | 'any_solve'
  | 'three_star_or_flow'
  | 'story_solve'
  | 'daily_solve'
  | 'detective_solve'
  | 'sensei_solve'
  | 'coop_solve'

export interface DailyQuestDefinition {
  id: DailyQuestId
  title: string
  description: string
  goal: number
  reward: number
  targetTab: AppTab
  accent: 'emerald' | 'amber' | 'sky'
}

export interface DailyQuestViewItem extends DailyQuestDefinition {
  current: number
  completed: boolean
  claimed: boolean
  claimable: boolean
  pct: number
}

const WARMUP_QUEST: DailyQuestDefinition = {
  id: 'warmup_solve',
  title: 'Warmup Board',
  description: 'Sculpt any 1 blueprint',
  goal: 1,
  reward: 35,
  targetTab: 'quick-play',
  accent: 'emerald',
}

const CRAFT_FLOW_QUEST: DailyQuestDefinition = {
  id: 'craft_flow',
  title: 'Quiet Precision',
  description: 'Earn 3★ on a board or hit a 2× Lock Flow',
  goal: 1,
  reward: 45,
  targetTab: 'story',
  accent: 'amber',
}

const ROTATING_EXPLORE_QUESTS: DailyQuestDefinition[] = [
  {
    id: 'explore_story',
    title: 'Story Chapter',
    description: 'Clear 1 Story Campaign stage',
    goal: 1,
    reward: 60,
    targetTab: 'story',
    accent: 'sky',
  },
  {
    id: 'explore_daily',
    title: 'Daily Ritual',
    description: 'Complete 1 Daily Blueprint',
    goal: 1,
    reward: 60,
    targetTab: 'daily',
    accent: 'sky',
  },
  {
    id: 'explore_detective',
    title: 'Noir Lead',
    description: 'Solve 1 Crime Scene Detective case',
    goal: 1,
    reward: 60,
    targetTab: 'detective',
    accent: 'sky',
  },
  {
    id: 'explore_sensei',
    title: 'Mindful Study',
    description: 'Complete 1 Sensei Coach session',
    goal: 1,
    reward: 60,
    targetTab: 'sensei',
    accent: 'sky',
  },
  {
    id: 'explore_coop',
    title: 'Kindred Minds',
    description: 'Finish 1 Co-op partner blueprint',
    goal: 1,
    reward: 60,
    targetTab: 'coop',
    accent: 'sky',
  },
]

const EVENT_TO_QUEST_IDS: Record<DailyQuestEventType, DailyQuestId[]> = {
  any_solve: ['warmup_solve'],
  three_star_or_flow: ['craft_flow'],
  story_solve: ['warmup_solve', 'explore_story'],
  daily_solve: ['warmup_solve', 'explore_daily'],
  detective_solve: ['warmup_solve', 'explore_detective'],
  sensei_solve: ['warmup_solve', 'explore_sensei'],
  coop_solve: ['warmup_solve', 'explore_coop'],
}

/**
 * Formats a local date as `YYYY-MM-DD`.
 */
export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function hashDateStr(dateStr: string): number {
  let h = 2166136261
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Returns today's deterministic 3 cozy daily quests for a `YYYY-MM-DD` date string.
 * Always includes `warmup_solve`, `craft_flow`, and 1 rotating gentle explore quest.
 */
export function getDailyQuestsForDate(dateStr: string): DailyQuestDefinition[] {
  const cleanDate = dateStr.trim() || getLocalDateKey()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanDate)
  let exploreIndex: number
  if (match) {
    const dayEpoch = Math.floor(
      Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000
    )
    exploreIndex =
      ((dayEpoch % ROTATING_EXPLORE_QUESTS.length) + ROTATING_EXPLORE_QUESTS.length) %
      ROTATING_EXPLORE_QUESTS.length
  } else {
    exploreIndex = hashDateStr(cleanDate) % ROTATING_EXPLORE_QUESTS.length
  }
  return [WARMUP_QUEST, CRAFT_FLOW_QUEST, ROTATING_EXPLORE_QUESTS[exploreIndex]]
}

export function createEmptyDailyQuestState(dateStr: string): DailyQuestState {
  return {
    dateStr,
    progress: {},
    claimedIds: [],
  }
}

export function normalizeDailyQuestState(
  state: DailyQuestState | undefined,
  dateStr: string
): DailyQuestState {
  if (!state || state.dateStr !== dateStr) {
    return createEmptyDailyQuestState(dateStr)
  }
  const safeProgress: Record<string, number> = {}
  if (state.progress && typeof state.progress === 'object') {
    for (const [k, v] of Object.entries(state.progress)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        safeProgress[k] = Math.floor(v)
      }
    }
  }
  const safeClaimed = Array.isArray(state.claimedIds)
    ? Array.from(new Set(state.claimedIds.filter((id): id is string => typeof id === 'string')))
    : []
  return {
    dateStr,
    progress: safeProgress,
    claimedIds: safeClaimed,
  }
}

/**
 * Advances progress on any matching active daily quests for `dateStr`.
 */
export function applyDailyQuestEvents(
  state: DailyQuestState | undefined,
  dateStr: string,
  events: DailyQuestEventType[],
  amount = 1
): DailyQuestState {
  const normalized = normalizeDailyQuestState(state, dateStr)
  const delta = Math.max(1, Math.floor(amount))
  const todaysQuests = getDailyQuestsForDate(dateStr)
  const questById = new Map<string, DailyQuestDefinition>(
    todaysQuests.map((q) => [q.id, q])
  )

  const targetIds = new Set<DailyQuestId>()
  for (const ev of events) {
    for (const id of EVENT_TO_QUEST_IDS[ev] ?? []) {
      if (questById.has(id)) {
        targetIds.add(id)
      }
    }
  }

  if (targetIds.size === 0) {
    return normalized
  }

  const nextProgress = { ...normalized.progress }
  for (const id of targetIds) {
    const quest = questById.get(id)!
    const prev = nextProgress[id] ?? 0
    nextProgress[id] = Math.min(quest.goal, prev + delta)
  }

  return {
    ...normalized,
    progress: nextProgress,
  }
}

export function applyDailyQuestEvent(
  state: DailyQuestState | undefined,
  dateStr: string,
  event: DailyQuestEventType,
  amount = 1
): DailyQuestState {
  return applyDailyQuestEvents(state, dateStr, [event], amount)
}

export function getDailyQuestStatusList(
  state: DailyQuestState | undefined,
  dateStr: string
): DailyQuestViewItem[] {
  const normalized = normalizeDailyQuestState(state, dateStr)
  const quests = getDailyQuestsForDate(dateStr)
  return quests.map((q) => {
    const raw = normalized.progress[q.id] ?? 0
    const current = Math.max(0, Math.min(q.goal, raw))
    const completed = current >= q.goal
    const claimed = normalized.claimedIds.includes(q.id)
    const claimable = completed && !claimed
    const pct = q.goal > 0 ? Math.round((current / q.goal) * 100) : 100
    return {
      ...q,
      current,
      completed,
      claimed,
      claimable,
      pct,
    }
  })
}

export function canClaimDailyQuest(
  state: DailyQuestState | undefined,
  dateStr: string,
  questId: string
): boolean {
  const list = getDailyQuestStatusList(state, dateStr)
  return list.some((item) => item.id === questId && item.claimable)
}

export function markDailyQuestClaimed(
  state: DailyQuestState | undefined,
  dateStr: string,
  questId: string
): { nextState: DailyQuestState; reward: number; claimed: boolean } {
  const normalized = normalizeDailyQuestState(state, dateStr)
  const list = getDailyQuestStatusList(normalized, dateStr)
  const target = list.find((item) => item.id === questId)
  if (!target || !target.claimable) {
    return { nextState: normalized, reward: 0, claimed: false }
  }
  return {
    nextState: {
      ...normalized,
      claimedIds: [...normalized.claimedIds, target.id],
    },
    reward: target.reward,
    claimed: true,
  }
}
