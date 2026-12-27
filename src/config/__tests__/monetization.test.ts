import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BOARD_THEMES,
  ENVIRONMENTS,
  PIECE_SKINS,
  VFX_EFFECTS,
} from '../cosmetics'
import {
  CLUB_COIN_MULTIPLIER,
  MAX_PRICE_CENTS,
  MONETIZATION_CATALOG,
  PAYMENT_PROCESSORS,
  STYLE_PACK_SKU_IDS,
  VAULT_PRICE_FLOOR_CENTS,
  calculateNetRevenueCents,
  computeCoinEconomySummary,
  createDefaultEntitlements,
  formatUsdCents,
  getEffectivePriceCents,
  type PaymentProcessorId,
} from '../monetization'
import {
  ARCHITECT_STAMPS,
  evaluateUnlockedStamps,
  getEquippedTitleLabel,
} from '../stamps'
import { createBaseGuestProfile } from '../../services/cloudSyncService'
import {
  getCheckoutUrlForSku,
  isLiveCheckoutConfigured,
  launchCheckoutOrPreview,
} from '../../services/monetizationService'
import {
  computeNextDailyStreak,
  loadProfile,
  resolveDailyStreakUpdate,
  useProfileStore,
} from '../../store/useProfileStore'
import { renderShareCardPng } from '../../utils/shareCardGenerator'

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

describe('Fair Monetization Catalog & Hard Price Invariants (<= $4.99)', () => {
  it('enforces MAX_PRICE_CENTS === 499, one-time billing, and integer cents on every SKU', () => {
    expect(MAX_PRICE_CENTS).toBe(499)
    expect(CLUB_COIN_MULTIPLIER).toBe(2)
    expect(MONETIZATION_CATALOG).toHaveLength(6)

    for (const product of MONETIZATION_CATALOG) {
      expect(Number.isInteger(product.basePriceCents)).toBe(true)
      expect(product.basePriceCents).toBeGreaterThan(0)
      expect(product.basePriceCents).toBeLessThanOrEqual(MAX_PRICE_CENTS)
      expect(product.billingType).toBe('one-time')
      expect(product.perks.length).toBeGreaterThanOrEqual(4)
    }

    // Verify all Style Pack cosmetic IDs exist in the live cosmetics catalog
    const skinIds = new Set(PIECE_SKINS.map((s) => s.id))
    const boardIds = new Set(BOARD_THEMES.map((b) => b.id))
    const vfxIds = new Set(VFX_EFFECTS.map((v) => v.id))
    const envIds = new Set(ENVIRONMENTS.map((e) => e.id))

    for (const product of MONETIZATION_CATALOG) {
      if (product.category === 'style-pack') {
        expect(product.packContents).toBeDefined()
        const c = product.packContents!
        expect(c.skins.every((id) => skinIds.has(id))).toBe(true)
        expect(c.boards.every((id) => boardIds.has(id))).toBe(true)
        expect(c.vfx.every((id) => vfxIds.has(id))).toBe(true)
        expect(c.environments.every((id) => envIds.has(id))).toBe(true)
        expect(c.bonusCoins).toBeGreaterThanOrEqual(300)
      }
    }
  })

  it('formats USD cents with zero floating-point drift', () => {
    expect(formatUsdCents(499)).toBe('$4.99')
    expect(formatUsdCents(299)).toBe('$2.99')
    expect(formatUsdCents(249)).toBe('$2.49')
    expect(formatUsdCents(199)).toBe('$1.99')
    expect(formatUsdCents(100)).toBe('$1.00')
    expect(formatUsdCents(5)).toBe('$0.05')
    expect(formatUsdCents(0)).toBe('Owned')
    expect(formatUsdCents(-50)).toBe('Owned')
    expect(formatUsdCents(Number.NaN)).toBe('Owned')
  })

  it('computes Club Pass $2.99 Vault upgrade, Style Pack credit floor, and already-owned rules accurately', () => {
    const empty = createDefaultEntitlements()

    // Base unowned prices
    expect(getEffectivePriceCents('club-pass-lifetime', empty)).toMatchObject({
      priceCents: 499,
      basePriceCents: 499,
      discountCents: 0,
      alreadyOwned: false,
    })
    expect(getEffectivePriceCents('cosmetics-vault-lifetime', empty)).toMatchObject({
      priceCents: 499,
      basePriceCents: 499,
      discountCents: 0,
      alreadyOwned: false,
    })

    // Club Pass holder gets $2.00 (200¢) off Cosmetics Vault -> $2.99 (299¢)
    const clubOnly = { ...empty, hasClubPass: true }
    const clubVault = getEffectivePriceCents('cosmetics-vault-lifetime', clubOnly)
    expect(clubVault.priceCents).toBe(299)
    expect(clubVault.discountCents).toBe(200)
    expect(clubVault.alreadyOwned).toBe(false)
    expect(clubVault.discountReason).toContain('$2.00')
    expect(clubVault.priceCents + clubVault.discountCents).toBe(clubVault.basePriceCents)

    // Club Pass itself is already owned
    expect(getEffectivePriceCents('club-pass-lifetime', clubOnly)).toMatchObject({
      priceCents: 0,
      alreadyOwned: true,
    })

    // 1 Style Pack -> $1.00 off Vault ($3.99)
    const onePack = { ...empty, ownedPacks: ['pack-cozy-cabin' as const] }
    expect(getEffectivePriceCents('cosmetics-vault-lifetime', onePack)).toMatchObject({
      priceCents: 399,
      discountCents: 100,
      alreadyOwned: false,
    })
    expect(getEffectivePriceCents('pack-cozy-cabin', onePack)).toMatchObject({
      priceCents: 0,
      alreadyOwned: true,
    })

    // 2 Style Packs -> $2.00 off Vault ($2.99)
    const twoPacks = {
      ...empty,
      ownedPacks: ['pack-cozy-cabin' as const, 'pack-tournament-pro' as const],
    }
    expect(getEffectivePriceCents('cosmetics-vault-lifetime', twoPacks)).toMatchObject({
      priceCents: 299,
      discountCents: 200,
      alreadyOwned: false,
    })

    // 3 or 4 Style Packs -> capped at $2.00 off (floor $2.99, never negative, never > $4.99)
    const allFourPacks = { ...empty, ownedPacks: [...STYLE_PACK_SKU_IDS] }
    const cappedVault = getEffectivePriceCents('cosmetics-vault-lifetime', allFourPacks)
    expect(cappedVault.priceCents).toBe(VAULT_PRICE_FLOOR_CENTS)
    expect(cappedVault.discountCents).toBe(200)
    expect(cappedVault.priceCents).toBeGreaterThanOrEqual(VAULT_PRICE_FLOOR_CENTS)
    expect(cappedVault.priceCents).toBeLessThanOrEqual(MAX_PRICE_CENTS)

    // Owning Cosmetics Vault marks Vault AND every Style Pack as already owned ($0)
    const withVault = { ...empty, hasCosmeticsVault: true }
    expect(getEffectivePriceCents('cosmetics-vault-lifetime', withVault)).toMatchObject({
      priceCents: 0,
      alreadyOwned: true,
    })
    for (const packId of STYLE_PACK_SKU_IDS) {
      const packPrice = getEffectivePriceCents(packId, withVault)
      expect(packPrice.alreadyOwned).toBe(true)
      expect(packPrice.priceCents).toBe(0)
    }
  })
})

describe('Unit Economics & Payment Processor Integer Math', () => {
  it('calculates exact integer-cent fees, net revenue, and marginPct across all 4 processors', () => {
    const processors = Object.keys(PAYMENT_PROCESSORS) as PaymentProcessorId[]
    expect(processors).toEqual(['lemonsqueezy', 'paddle', 'stripe', 'appstore-small-biz'])

    // $4.99 (499¢)
    expect(calculateNetRevenueCents(499, 'lemonsqueezy')).toEqual({
      grossCents: 499,
      feeCents: 75, // round(24.95) + 50
      netCents: 424,
      marginPct: 85,
    })
    expect(calculateNetRevenueCents(499, 'paddle')).toEqual({
      grossCents: 499,
      feeCents: 75,
      netCents: 424,
      marginPct: 85,
    })
    expect(calculateNetRevenueCents(499, 'stripe')).toEqual({
      grossCents: 499,
      feeCents: 44, // round(14.471) + 30
      netCents: 455,
      marginPct: 91.2,
    })
    expect(calculateNetRevenueCents(499, 'appstore-small-biz')).toEqual({
      grossCents: 499,
      feeCents: 75, // round(74.85) + 0
      netCents: 424,
      marginPct: 85,
    })

    // $2.99 (299¢) discounted Vault upgrade
    expect(calculateNetRevenueCents(299, 'lemonsqueezy')).toEqual({
      grossCents: 299,
      feeCents: 65, // round(14.95) + 50
      netCents: 234,
      marginPct: 78.3,
    })
    expect(calculateNetRevenueCents(299, 'stripe')).toEqual({
      grossCents: 299,
      feeCents: 39, // round(8.671) + 30
      netCents: 260,
      marginPct: 87,
    })

    // $1.99 (199¢) Style Pack
    expect(calculateNetRevenueCents(199, 'paddle')).toEqual({
      grossCents: 199,
      feeCents: 60, // round(9.95) + 50
      netCents: 139,
      marginPct: 69.8,
    })

    // Zero / negative safety + integer invariant across all catalog SKUs
    expect(calculateNetRevenueCents(0, 'stripe')).toEqual({
      grossCents: 0,
      feeCents: 0,
      netCents: 0,
      marginPct: 0,
    })
    for (const product of MONETIZATION_CATALOG) {
      for (const proc of processors) {
        const res = calculateNetRevenueCents(product.basePriceCents, proc)
        expect(Number.isInteger(res.grossCents)).toBe(true)
        expect(Number.isInteger(res.feeCents)).toBe(true)
        expect(Number.isInteger(res.netCents)).toBe(true)
        expect(res.feeCents + res.netCents).toBe(res.grossCents)
        expect(res.netCents).toBeGreaterThan(0)
      }
    }
  })
})

describe('Cosmetic Coin Economy Pacing', () => {
  it('verifies total cosmetic catalog cost, <= 3 free matches to first unlock, and 2x Club pace', () => {
    const summary = computeCoinEconomySummary()
    expect(summary.totalItemCount).toBe(
      PIECE_SKINS.length + BOARD_THEMES.length + VFX_EFFECTS.length + ENVIRONMENTS.length
    )
    expect(summary.totalItemCount).toBe(61)
    expect(summary.totalPaidCoinCost).toBeGreaterThan(0)
    expect(summary.cheapestPaidItemCoins).toBe(90)
    expect(summary.freeMatchesToFirstUnlock).toBeLessThanOrEqual(3)
    expect(summary.clubMatchesToFirstUnlock).toBeLessThanOrEqual(summary.freeMatchesToFirstUnlock)
    expect(summary.clubPaceMultiplier).toBe(2)
    expect(summary.clubMatchesToUnlockAll).toBe(Math.ceil(summary.totalPaidCoinCost / (summary.avgCoinsPerFreeMatch * 2)))
  })
})

describe('Monetization Service (Preview Mode & Live Checkout URLs)', () => {
  it('defaults to Preview Mode when env vars are unset and appends custom UID when HTTPS live URL is configured', () => {
    const emptyEnv = {
      VITE_CHECKOUT_URL_CLUB_PASS: undefined,
      VITE_CHECKOUT_URL_COSMETICS_VAULT: undefined,
      VITE_CHECKOUT_URL_PACK_COZY_CABIN: undefined,
      VITE_CHECKOUT_URL_PACK_TOURNAMENT_PRO: undefined,
      VITE_CHECKOUT_URL_PACK_ROYAL_MARBLE: undefined,
      VITE_CHECKOUT_URL_PACK_MIDNIGHT_NEON: undefined,
    }
    expect(isLiveCheckoutConfigured(emptyEnv)).toBe(false)
    expect(getCheckoutUrlForSku('club-pass-lifetime', 'uid-123', emptyEnv)).toBeNull()
    expect(launchCheckoutOrPreview('club-pass-lifetime', 'uid-123', emptyEnv)).toEqual({
      mode: 'local-preview',
    })

    // Rejects non-HTTPS URLs (e.g. javascript: or http:)
    const unsafeEnv = {
      ...emptyEnv,
      VITE_CHECKOUT_URL_CLUB_PASS: 'javascript:alert(1)',
    }
    expect(getCheckoutUrlForSku('club-pass-lifetime', 'uid-123', unsafeEnv)).toBeNull()

    // Live HTTPS checkout URL safely appends checkout[custom][uid]
    const liveEnv = {
      ...emptyEnv,
      VITE_CHECKOUT_URL_CLUB_PASS: 'https://rechess.lemonsqueezy.com/buy/club-pass-lifetime',
    }
    expect(isLiveCheckoutConfigured(liveEnv)).toBe(true)
    const checkoutUrl = getCheckoutUrlForSku('club-pass-lifetime', 'user_abc_42', liveEnv)
    expect(checkoutUrl).not.toBeNull()
    const parsed = new URL(checkoutUrl!)
    expect(parsed.origin).toBe('https://rechess.lemonsqueezy.com')
    expect(parsed.searchParams.get('checkout[custom][uid]')).toBe('user_abc_42')

    const launchRes = launchCheckoutOrPreview('club-pass-lifetime', 'user_abc_42', liveEnv)
    expect(launchRes.mode).toBe('live-redirect')
    expect(launchRes.url).toBe(checkoutUrl)
  })
})

describe('Founding Club Stamp, Store Perks, Idempotent Entitlements & Clean Share Card', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('unlocks the 13th club-founder stamp ("Club Architect") only when hasClubPass is true', () => {
    expect(ARCHITECT_STAMPS).toHaveLength(13)
    const founderStamp = ARCHITECT_STAMPS.find((s) => s.id === 'club-founder')
    expect(founderStamp).toBeDefined()
    expect(founderStamp?.title).toBe('Club Architect')

    const freeProfile = createBaseGuestProfile()
    expect(evaluateUnlockedStamps(freeProfile)).not.toContain('club-founder')

    const clubProfile = createBaseGuestProfile({
      entitlements: {
        hasClubPass: true,
        hasCosmeticsVault: false,
        ownedPacks: [],
      },
    })
    const unlocked = evaluateUnlockedStamps(clubProfile)
    expect(unlocked).toContain('club-founder')
    expect(
      getEquippedTitleLabel({ equippedTitle: 'club-founder', unlockedStamps: unlocked })
    ).toBe('Club Architect')
  })

  it('protects streaks indefinitely with Club Pass Unlimited Streak Shields without consuming freezes', () => {
    // 5-day gap (May 1 -> May 6) with 0 freezes: Free resets to 1, Club Pass saves & increments!
    const freeMissed = resolveDailyStreakUpdate(7, '2026-05-01', '2026-05-06', 1, false)
    expect(freeMissed.nextStreak).toBe(1)
    expect(freeMissed.shieldUsed).toBe(false)
    expect(freeMissed.nextFreezes).toBe(1)

    const clubSaved = resolveDailyStreakUpdate(7, '2026-05-01', '2026-05-06', 1, true)
    expect(clubSaved.nextStreak).toBe(8)
    expect(clubSaved.shieldUsed).toBe(true)
    expect(clubSaved.nextFreezes).toBe(1) // Freeze NOT consumed!
    expect(computeNextDailyStreak(7, '2026-05-01', '2026-05-06', 0, true)).toBe(8)
  })

  it('integrates 2x Club coin boost, Unlimited Streak Shields, idempotent grantEntitlement, and safe hydration', async () => {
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

    // 1. Grant Cozy Cabin Style Pack -> unlocks 4 cosmetics + 300 bonus coins
    const coinsBeforePack = store.profile.coins
    await act(async () => {
      store.grantEntitlement('pack-cozy-cabin', 'preview-local')
    })
    expect(store.profile.coins).toBe(coinsBeforePack + 300)
    expect(store.profile.entitlements?.ownedPacks).toEqual(['pack-cozy-cabin'])
    expect(store.profile.unlockedSkins).toContain('dubrovnik')
    expect(store.profile.unlockedBoards).toContain('dubrovnik-maple')
    expect(store.profile.unlockedVfx).toContain('gold-spark')
    expect(store.profile.unlockedEnvironments).toContain('cozy-library')

    // Idempotent second grant must NOT double-award bonus coins
    await act(async () => {
      store.grantEntitlement('pack-cozy-cabin', 'preview-local')
    })
    expect(store.profile.coins).toBe(coinsBeforePack + 300)
    expect(store.profile.entitlements?.ownedPacks).toEqual(['pack-cozy-cabin'])

    // 2. Grant Club Pass -> unlocks club-founder stamp, enables 2x coins & unlimited shields
    await act(async () => {
      store.grantEntitlement('club-pass-lifetime', 'lemonsqueezy')
    })
    expect(store.profile.entitlements?.hasClubPass).toBe(true)
    expect(store.profile.entitlements?.provider).toBe('lemonsqueezy')
    expect(store.profile.unlockedStamps).toContain('club-founder')

    // Verify 2x Coin Boost across all 9 gameplay reward methods
    const startCoins = store.profile.coins
    await act(async () => {
      store.recordPuzzleSolved(50) // +100
      store.recordDailySolved('2026-07-01-easy', '2026-07-01', 40) // +80
      store.recordStoryStageSolved('w1-s1', 3, 60) // +120
      store.recordAcademySolved('lesson-1', 30) // +60
      store.recordDetectiveSolved('case-1', 45) // +90
      store.recordSabotageWin(55) // +110
      store.recordRaceWin(35) // +70
      store.recordCoopCompleted(25, 10) // +50
      store.recordTournamentWin(100, 20, 15) // +200
    })
    const expectedBoostedTotal = (50 + 40 + 60 + 30 + 45 + 55 + 35 + 25 + 100) * 2
    expect(store.profile.coins).toBe(startCoins + expectedBoostedTotal)

    // Verify Unlimited Streak Shields in recordDailySolved after a 4-day skip (July 1 -> July 6)
    expect(store.profile.dailyStreak).toBe(1)
    expect(store.profile.streakFreezes).toBe(0)
    await act(async () => {
      store.recordDailySolved('2026-07-06-easy', '2026-07-06', 40)
    })
    expect(store.profile.dailyStreak).toBe(2)
    expect(store.profile.streakFreezes).toBe(0)
    expect(store.lastStreakShieldSaved).toBe(true)

    // 3. Grant Cosmetics Vault -> unlocks ALL 21 skins, 22 boards, 8 VFX, 10 environments
    await act(async () => {
      store.grantEntitlement('cosmetics-vault-lifetime', 'paddle')
    })
    expect(store.profile.entitlements?.hasCosmeticsVault).toBe(true)
    expect(store.profile.unlockedSkins).toHaveLength(PIECE_SKINS.length)
    expect(store.profile.unlockedBoards).toHaveLength(BOARD_THEMES.length)
    expect(store.profile.unlockedVfx).toHaveLength(VFX_EFFECTS.length)
    expect(store.profile.unlockedEnvironments).toHaveLength(ENVIRONMENTS.length)

    // 4. Reload & sanitize corrupt / prototype-polluted entitlements payload
    localStorage.setItem(
      'rechess_profile_v1',
      JSON.stringify({
        entitlements: {
          hasClubPass: 'yes-please',
          hasCosmeticsVault: false,
          ownedPacks: ['pack-cozy-cabin', 'fake-sku', '__proto__'],
          purchasedAt: {
            'pack-cozy-cabin': '2026-12-26T00:00:00Z',
            __proto__: 'evil',
            'unknown-sku': 'ignored',
          },
          provider: 'malicious-provider',
        },
      })
    )
    const sanitized = loadProfile()
    expect(sanitized.entitlements).toEqual({
      hasClubPass: false,
      hasCosmeticsVault: false,
      ownedPacks: ['pack-cozy-cabin'],
      purchasedAt: { 'pack-cozy-cabin': '2026-12-26T00:00:00Z' },
    })

    await act(async () => {
      root.unmount()
    })
    host.remove()
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })

  it('renders Clean Edition hairline mark instead of promotional URL footer when noWatermark is true', async () => {
    const mockCtx = createMockCanvasContext()
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(fakeBlob))

    const blob = await renderShareCardPng({
      title: 'Ruy Lopez',
      moves: 5,
      parMoves: 5,
      shareUrl: 'https://re-chess.app/play',
      noWatermark: true,
    })
    expect(blob).toBe(fakeBlob)
    const drawnTexts = mockCtx.fillText.mock.calls.map((c) => String(c[0]))
    expect(drawnTexts).toContain('Re:Chess Club · Clean Edition')
    expect(drawnTexts.some((t) => t.includes('Sculpt Chess Openings Backwards'))).toBe(false)
    expect(drawnTexts.some((t) => t.includes('re-chess.app'))).toBe(false)
  })
})
