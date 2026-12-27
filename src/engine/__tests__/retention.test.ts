import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArchitectPassport } from '../../components/ArchitectPassport'
import { DailyQuestsCard } from '../../components/DailyQuestsCard'
import {
  ARCHITECT_STAMPS,
  evaluateUnlockedStamps,
  getEquippedTitleLabel,
} from '../../config/stamps'
import { createBaseGuestProfile } from '../../services/cloudSyncService'
import {
  computeNextDailyStreak,
  isBetterPersonalBest,
  loadProfile,
  resolveDailyStreakUpdate,
  useProfileStore,
} from '../../store/useProfileStore'
import { haptics } from '../../utils/haptics'
import {
  buildWordleShareText,
  renderShareCardPng,
} from '../../utils/shareCardGenerator'
import {
  applyDailyQuestEvent,
  canClaimDailyQuest,
  getDailyQuestsForDate,
  getDailyQuestStatusList,
  getLocalDateKey,
  markDailyQuestClaimed,
} from '../dailyQuests'

function createMockCanvasContext() {
  const gradientStub = { addColorStop: vi.fn() }
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(() => gradientStub),
    createRadialGradient: vi.fn(() => gradientStub),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
  }
}

describe('Daily Quests Engine', () => {
  it('generates 3 deterministic date-seeded quests and rotates the 3rd explore quest across days', () => {
    const q1 = getDailyQuestsForDate('2026-12-26')
    const q1Again = getDailyQuestsForDate('2026-12-26')
    expect(q1).toEqual(q1Again)
    expect(q1).toHaveLength(3)
    expect(q1[0].id).toBe('warmup_solve')
    expect(q1[0].reward).toBe(35)
    expect(q1[1].id).toBe('craft_flow')
    expect(q1[1].reward).toBe(45)
    expect(q1[2].reward).toBe(60)

    const rotatedExploreIds = new Set<string>()
    for (let day = 20; day < 25; day++) {
      rotatedExploreIds.add(getDailyQuestsForDate(`2026-12-${day}`)[2].id)
    }
    expect(rotatedExploreIds.size).toBe(5)
  })

  it('tracks quest progress, allows 1-time claiming, and resets cleanly on a new date', () => {
    const date = '2026-12-26'
    const state1 = applyDailyQuestEvent(undefined, date, 'any_solve')
    expect(canClaimDailyQuest(state1, date, 'warmup_solve')).toBe(true)
    expect(canClaimDailyQuest(state1, date, 'craft_flow')).toBe(false)

    const claimed1 = markDailyQuestClaimed(state1, date, 'warmup_solve')
    expect(claimed1.claimed).toBe(true)
    expect(claimed1.reward).toBe(35)
    expect(canClaimDailyQuest(claimed1.nextState, date, 'warmup_solve')).toBe(false)

    // Idempotent second claim yields 0 coins
    const claimedAgain = markDailyQuestClaimed(claimed1.nextState, date, 'warmup_solve')
    expect(claimedAgain.claimed).toBe(false)
    expect(claimedAgain.reward).toBe(0)

    // Next day resets progress cleanly
    const nextDayList = getDailyQuestStatusList(claimed1.nextState, '2026-12-27')
    expect(nextDayList.every((q) => q.current === 0 && !q.claimed)).toBe(true)
  })
})

describe('Streak Shield Grace Valve & Daily Streaks', () => {
  it('awards a Streak Shield every 3-day streak (capped at 2) and saves a single missed day', () => {
    // Reach 3-day streak -> earns 1st shield
    const day3 = resolveDailyStreakUpdate(2, '2026-05-02', '2026-05-03', 0)
    expect(day3.nextStreak).toBe(3)
    expect(day3.nextFreezes).toBe(1)
    expect(day3.earnedShield).toBe(true)
    expect(day3.shieldUsed).toBe(false)

    // Reach 6-day streak -> earns 2nd shield
    const day6 = resolveDailyStreakUpdate(5, '2026-05-05', '2026-05-06', 1)
    expect(day6.nextStreak).toBe(6)
    expect(day6.nextFreezes).toBe(2)
    expect(day6.earnedShield).toBe(true)

    // Reach 9-day streak -> capped at 2 shields
    const day9 = resolveDailyStreakUpdate(8, '2026-05-08', '2026-05-09', 2)
    expect(day9.nextStreak).toBe(9)
    expect(day9.nextFreezes).toBe(2)
    expect(day9.earnedShield).toBe(false)

    // Skip 1 single day (May 9 -> May 11) with 2 shields -> consumes 1 shield, increments streak
    const saved = resolveDailyStreakUpdate(9, '2026-05-09', '2026-05-11', 2)
    expect(saved.nextStreak).toBe(10)
    expect(saved.nextFreezes).toBe(1)
    expect(saved.shieldUsed).toBe(true)
    expect(computeNextDailyStreak(9, '2026-05-09', '2026-05-11', 2)).toBe(10)

    // Skip 1 single day with 0 shields -> resets to 1
    expect(computeNextDailyStreak(9, '2026-05-09', '2026-05-11', 0)).toBe(1)

    // Skip 2+ days (May 9 -> May 12) even with 2 shields -> resets to 1
    const missedTwo = resolveDailyStreakUpdate(9, '2026-05-09', '2026-05-12', 2)
    expect(missedTwo.nextStreak).toBe(1)
    expect(missedTwo.shieldUsed).toBe(false)
    expect(missedTwo.nextFreezes).toBe(2)

    // Westward timezone travel (dateStr < lastDailyDate) preserves existing streak without consuming shields
    const westward = resolveDailyStreakUpdate(9, '2026-05-09', '2026-05-08', 2)
    expect(westward.nextStreak).toBe(9)
    expect(westward.nextFreezes).toBe(2)
    expect(westward.shieldUsed).toBe(false)
  })

  it('hydrates corrupt localStorage payloads safely without crashing or poisoning numeric fields', () => {
    localStorage.setItem('rechess_profile_v1', 'null')
    const fromNull = loadProfile()
    expect(fromNull.coins).toBeGreaterThanOrEqual(0)
    expect(Array.isArray(fromNull.completedDailyKeys)).toBe(true)

    localStorage.setItem(
      'rechess_profile_v1',
      JSON.stringify({
        uid: '',
        displayName: null,
        coins: Number.NaN, // serialized as null
        puzzlesSolved: 'bad',
        mentorKarma: -99,
        completedDailyKeys: null,
        unlockedSkins: { corrupt: true },
        storyStars: { 'w1-s1': 'bad', 'w1-s2': 3 },
        dailyQuestState: {},
      })
    )
    const recovered = loadProfile()
    expect(Number.isFinite(recovered.coins)).toBe(true)
    expect(recovered.coins).toBeGreaterThanOrEqual(0)
    expect(recovered.puzzlesSolved).toBe(0)
    expect(recovered.mentorKarma).toBe(0)
    expect(recovered.completedDailyKeys).toEqual([])
    expect(recovered.unlockedSkins).toContain('staunton')
    expect(recovered.storyStars).toEqual({ 'w1-s2': 3 })
    expect(recovered.dailyQuestState).toBeUndefined()
    localStorage.clear()
  })
})

describe('Personal Bests & Architect Stamps / Titles', () => {
  it('evaluates Personal Best improvements accurately by moves first, then time', () => {
    expect(isBetterPersonalBest(undefined, 6, 12000)).toBe(true)
    const pb = { bestMoves: 6, bestMs: 12000, achievedAt: '2026-12-26T00:00:00Z' }
    expect(isBetterPersonalBest(pb, 5, 18000)).toBe(true) // fewer moves always wins
    expect(isBetterPersonalBest(pb, 6, 9500)).toBe(true) // tied moves, faster time wins
    expect(isBetterPersonalBest(pb, 6, 14000)).toBe(false) // tied moves, slower time loses
    expect(isBetterPersonalBest(pb, 7, 4000)).toBe(false) // more moves loses
  })

  it('defines 13 cozy stamps (12 gameplay + Founding Club), evaluates unlock rules accurately, and resolves equipped titles', () => {
    expect(ARCHITECT_STAMPS).toHaveLength(13)

    const fresh = createBaseGuestProfile()
    expect(evaluateUnlockedStamps(fresh)).toEqual([])
    expect(getEquippedTitleLabel({ equippedTitle: 'first-blueprint', unlockedStamps: [] })).toBeUndefined()

    const seasoned = createBaseGuestProfile({
      puzzlesSolved: 25,
      solvedWithMoodCount: 2,
      completedDailyKeys: [
        '2026-12-26-easy',
        '2026-12-26-standard',
        '2026-12-26-master',
      ],
      zeroRewindThreeStarCount: 1,
      maxFlowStreak: 3,
      mentorKarma: 120,
      completedDetectiveIds: ['case-1', 'case-2', 'case-3'],
      storyStars: { 'w1-s30': 3 },
      sabotageWins: 3,
      bestDailyStreak: 7,
      customBlueprints: [
        {
          id: 'bp-1',
          title: 'Tea House Fork',
          creator: 'Player',
          strategyNote: 'Quiet setup',
          targetMode: 'spotlight',
          movesSan: ['e4', 'e5', 'Nf3', 'Nc6'],
          likes: 0,
          createdAt: '2026-12-26T00:00:00Z',
        },
      ],
    })

    const unlocked = evaluateUnlockedStamps(seasoned)
    expect(unlocked).toHaveLength(12)
    expect(
      getEquippedTitleLabel({
        equippedTitle: 'rainy-day-thinker',
        unlockedStamps: unlocked,
      })
    ).toBe('Rainy Day Thinker')
  })
})

describe('Mobile Micro-Haptics Engine', () => {
  const originalVibrate = navigator.vibrate
  const originalMatchMedia = window.matchMedia

  afterEach(() => {
    haptics.setEnabled(true)
    Object.defineProperty(navigator, 'vibrate', {
      value: originalVibrate,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(window, 'matchMedia', {
      value: originalMatchMedia,
      configurable: true,
      writable: true,
    })
  })

  it('fires semantic vibration patterns when enabled and respects toggle + reduced-motion', () => {
    const vibrateMock = vi.fn(() => true)
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateMock,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(window, 'matchMedia', {
      value: vi.fn(() => ({ matches: false })),
      configurable: true,
      writable: true,
    })

    haptics.setEnabled(true)
    expect(haptics.isEnabled()).toBe(true)
    expect(haptics.pickup()).toBe(true)
    expect(haptics.move()).toBe(true)
    expect(haptics.capture()).toBe(true)
    expect(haptics.lockIn(1)).toBe(true)
    expect(haptics.lockIn(3)).toBe(true)
    expect(haptics.blocked()).toBe(true)
    expect(haptics.victory()).toBe(true)
    expect(haptics.claim()).toBe(true)
    expect(vibrateMock).toHaveBeenCalledTimes(8)

    // Disabled -> zero vibrations
    vibrateMock.mockClear()
    haptics.setEnabled(false)
    expect(haptics.move()).toBe(false)
    expect(vibrateMock).not.toHaveBeenCalled()

    // Reduced motion -> zero vibrations even when enabled
    haptics.setEnabled(true)
    Object.defineProperty(window, 'matchMedia', {
      value: vi.fn(() => ({ matches: true })),
      configurable: true,
      writable: true,
    })
    expect(haptics.victory()).toBe(false)
    expect(vibrateMock).not.toHaveBeenCalled()
  })

  it('is a safe no-op when navigator.vibrate is unavailable', () => {
    Object.defineProperty(navigator, 'vibrate', {
      value: undefined,
      configurable: true,
      writable: true,
    })
    haptics.setEnabled(true)
    expect(() => haptics.move()).not.toThrow()
    expect(haptics.move()).toBe(false)
  })
})

describe('useProfileStore Retention Integration & Share Cards', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('migrates legacy profiles, tracks PBs, Streak Shields, Daily Quests, Stamps, and Titles', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    const host = document.createElement('div')
    document.body.appendChild(host)

    let store!: ReturnType<typeof useProfileStore>
    function Harness() {
      store = useProfileStore()
      return null
    }

    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(Harness))
    })

    // Defaults
    expect(store.profile.ambientVisualsEnabled).toBe(true)
    expect(store.profile.hapticsEnabled).toBe(true)
    expect(store.profile.bestDailyStreak).toBe(0)
    expect(store.profile.streakFreezes).toBe(0)

    // Toggle ambient visuals & haptics
    await act(async () => {
      store.setAmbientVisualsEnabled(false)
      store.setHapticsEnabled(false)
    })
    expect(store.profile.ambientVisualsEnabled).toBe(false)
    expect(store.profile.hapticsEnabled).toBe(false)
    expect(haptics.isEnabled()).toBe(false)

    // Solve with ambient mood active + 3★ zero rewinds -> unlocks stamps & progresses quests
    await act(async () => {
      store.setAmbientMood('rainy-window')
    })
    await act(async () => {
      store.recordPuzzleSolved(50, { stars: 3, rewinds: 0 })
      store.recordFlowStreak(3)
    })

    expect(store.profile.unlockedStamps).toContain('first-blueprint')
    expect(store.profile.unlockedStamps).toContain('rainy-day-thinker')
    expect(store.profile.unlockedStamps).toContain('zero-rewind-craft')
    expect(store.profile.unlockedStamps).toContain('flow-architect')

    // Equip unlocked title
    await act(async () => {
      store.equipTitle('rainy-day-thinker')
    })
    expect(store.profile.equippedTitle).toBe('rainy-day-thinker')
    expect(getEquippedTitleLabel(store.profile)).toBe('Rainy Day Thinker')

    // Claim completed daily quests
    const coinsBeforeClaim = store.profile.coins
    await act(async () => {
      store.claimDailyQuest('warmup_solve')
      store.claimDailyQuest('craft_flow')
    })
    expect(store.profile.coins).toBe(coinsBeforeClaim + 35 + 45)

    // Personal Best tracking
    let firstPb = false
    let worsePb = false
    let fasterPb = false
    await act(async () => {
      firstPb = store.recordPersonalBest('story:w1-s1', 6, 15000)
      worsePb = store.recordPersonalBest('story:w1-s1', 7, 9000)
      fasterPb = store.recordPersonalBest('story:w1-s1', 6, 11200)
    })
    expect(firstPb).toBe(true)
    expect(worsePb).toBe(false)
    expect(fasterPb).toBe(true)
    expect(store.profile.personalBests?.['story:w1-s1']?.bestMs).toBe(11200)

    // Streak Shield Grace Valve end-to-end: 3 consecutive days earn 1 shield, then skip 1 day safely
    await act(async () => {
      store.recordDailySolved('2026-06-01-easy', '2026-06-01', 50)
    })
    await act(async () => {
      store.recordDailySolved('2026-06-02-easy', '2026-06-02', 50)
    })
    await act(async () => {
      store.recordDailySolved('2026-06-03-easy', '2026-06-03', 50)
    })
    expect(store.profile.dailyStreak).toBe(3)
    expect(store.profile.streakFreezes).toBe(1)
    expect(store.lastStreakShieldSaved).toBe(false)

    // Skip June 4, solve June 5 -> shield saves streak!
    await act(async () => {
      store.recordDailySolved('2026-06-05-easy', '2026-06-05', 50)
    })
    expect(store.profile.dailyStreak).toBe(4)
    expect(store.profile.bestDailyStreak).toBe(4)
    expect(store.profile.streakFreezes).toBe(0)
    expect(store.lastStreakShieldSaved).toBe(true)

    await act(async () => {
      store.dismissStreakShieldNotice()
    })
    expect(store.lastStreakShieldSaved).toBe(false)

    // Reload from localStorage preserves retention state cleanly
    const reloaded = loadProfile()
    expect(reloaded.equippedTitle).toBe('rainy-day-thinker')
    expect(reloaded.bestDailyStreak).toBe(4)
    expect(reloaded.personalBests?.['story:w1-s1']?.bestMs).toBe(11200)

    await act(async () => {
      root.unmount()
    })
    host.remove()
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })

  it('renders ArchitectPassport and DailyQuestsCard interactively without errors', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    const host = document.createElement('div')
    document.body.appendChild(host)

    const today = getLocalDateKey()
    const questState = applyDailyQuestEvent(undefined, today, 'any_solve')
    const profile = createBaseGuestProfile({
      puzzlesSolved: 3,
      unlockedStamps: ['first-blueprint'],
      dailyQuestState: questState,
      streakFreezes: 1,
    })

    const onClaim = vi.fn()
    const onEquip = vi.fn()
    const onNavigate = vi.fn()

    const root = createRoot(host)
    await act(async () => {
      root.render(
        createElement(
          'div',
          null,
          createElement(DailyQuestsCard, {
            dailyQuestState: questState,
            dateStr: today,
            streakFreezes: 1,
            onClaimQuest: onClaim,
            onNavigate,
          }),
          createElement(ArchitectPassport, {
            profile,
            onEquipTitle: onEquip,
          })
        )
      )
    })

    expect(host.textContent).toContain("Today's Gentle Quests")
    expect(host.textContent).toContain('Architect Passport')
    expect(host.textContent).toContain('1 / 13 Stamps')

    const claimBtn = host.querySelector('[data-testid="claim-quest-warmup_solve"]') as HTMLButtonElement
    expect(claimBtn).not.toBeNull()
    await act(async () => {
      claimBtn.click()
    })
    expect(onClaim).toHaveBeenCalledWith('warmup_solve')

    const stampBtn = host.querySelector('[data-testid="stamp-card-first-blueprint"]') as HTMLButtonElement
    expect(stampBtn).not.toBeNull()
    await act(async () => {
      stampBtn.click()
    })
    expect(onEquip).toHaveBeenCalledWith('first-blueprint')

    await act(async () => {
      root.unmount()
    })
    host.remove()
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })

  it('displays New PB and Architect Title on both Wordle text share cards and PNG score cards', async () => {
    const params = {
      title: 'Italian Game',
      openingName: 'Italian Game',
      eco: 'C50',
      modeLabel: 'Daily Tactical',
      moves: 6,
      parMoves: 6,
      elapsedMs: 11200,
      streak: 4,
      architectTitle: 'Rainy Day Thinker',
      isNewPersonalBest: true,
    }

    const text = buildWordleShareText(params)
    expect(text).toContain('★ NEW PB!')
    expect(text).toContain('🏅 Rainy Day Thinker')

    const mockCtx = createMockCanvasContext()
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(fakeBlob))

    const blob = await renderShareCardPng(params)
    expect(blob).toBe(fakeBlob)
    const drawnTexts = mockCtx.fillText.mock.calls.map((c) => String(c[0]))
    expect(drawnTexts.some((t) => t.includes('★ NEW PB!'))).toBe(true)
    expect(drawnTexts.some((t) => t.includes('Rainy Day Thinker'))).toBe(true)
  })
})
