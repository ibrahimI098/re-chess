import type {
  BoardThemeId,
  EnvironmentId,
  MonetizationSkuId,
  PieceSkinId,
  PlayerEntitlements,
  VfxId,
} from '../types/game'
import {
  BOARD_THEMES,
  ENVIRONMENTS,
  PIECE_SKINS,
  VFX_EFFECTS,
  type BoardThemeConfig,
  type EnvironmentConfig,
  type PieceSkinConfig,
  type VfxConfig,
} from './cosmetics'

/** Hard ethical price cap: NO SKU in Re:Chess may ever exceed $4.99 (499 cents). */
export const MAX_PRICE_CENTS = 499

/** Cosmetic Blueprint Coin multiplier for Re:Chess Club Lifetime Pass owners. */
export const CLUB_COIN_MULTIPLIER = 2

/** Automatic loyalty discount on Cosmetics Vault for Club Pass holders ($2.00 off -> $2.99). */
export const CLUB_VAULT_DISCOUNT_CENTS = 200

/** Credit applied toward Cosmetics Vault per owned Style Pack ($1.00/pack, capped at $2.00). */
export const STYLE_PACK_VAULT_CREDIT_PER_PACK_CENTS = 100
export const STYLE_PACK_VAULT_CREDIT_CAP_CENTS = 200
export const VAULT_PRICE_FLOOR_CENTS = 299

export type MonetizationProductCategory = 'club-pass' | 'vault' | 'style-pack'

export interface StylePackContents {
  skins: PieceSkinId[]
  boards: BoardThemeId[]
  vfx: VfxId[]
  environments: EnvironmentId[]
  bonusCoins: number
}

export interface MonetizationProduct {
  id: MonetizationSkuId
  name: string
  shortName: string
  tagline: string
  category: MonetizationProductCategory
  /** Exact integer USD cents (strictly <= MAX_PRICE_CENTS). */
  basePriceCents: number
  billingType: 'one-time'
  badge?: string
  perks: string[]
  packContents?: StylePackContents
}

export const MONETIZATION_CATALOG: readonly MonetizationProduct[] = [
  {
    id: 'club-pass-lifetime',
    name: 'Re:Chess Club — Lifetime Pass',
    shortName: 'Re:Chess Club',
    tagline: 'One-time forever upgrade — zero subscriptions, zero ads, zero pay-to-win.',
    category: 'club-pass',
    basePriceCents: 499,
    billingType: 'one-time',
    badge: 'Best Value · Lifetime',
    perks: [
      'Playable Daily Archive (any past date)',
      'Unlimited Streak Shields',
      'Custom 32-Player Royale Hosting',
      'HD No-Watermark PNG Share Cards',
      '2× Cosmetic Coin Boost',
      'Founding Club Member Stamp & "Club Architect" Title',
    ],
  },
  {
    id: 'cosmetics-vault-lifetime',
    name: 'Complete Cosmetics Vault',
    shortName: 'Cosmetics Vault',
    tagline: 'Unlock every piece set, board, 3D environment, and lock-in effect forever.',
    category: 'vault',
    basePriceCents: 499,
    billingType: 'one-time',
    badge: 'All 61 Cosmetics',
    perks: [
      'All 21 Piece Skins unlocked forever',
      'All 22 Chess Boards unlocked forever',
      'All 10 3D Environments unlocked forever',
      'All 8 Lock-In FX unlocked forever',
      '$2.00 off for Club Pass members ($2.99)',
    ],
  },
  {
    id: 'pack-cozy-cabin',
    name: 'Cozy Cabin Style Pack',
    shortName: 'Cozy Cabin',
    tagline: 'Warm honey-maple Dubrovnik chessmen beside a hearthside library lamp.',
    category: 'style-pack',
    basePriceCents: 199,
    billingType: 'one-time',
    perks: [
      'Dubrovnik 1950 Piece Skin',
      'Dubrovnik Maple Board',
      'Royal Gold Spark Lock-In FX',
      'Cozy Library 3D Environment',
      '+300 Bonus Blueprint Coins',
    ],
    packContents: {
      skins: ['dubrovnik'],
      boards: ['dubrovnik-maple'],
      vfx: ['gold-spark'],
      environments: ['cozy-library'],
      bonusCoins: 300,
    },
  },
  {
    id: 'pack-tournament-pro',
    name: 'Tournament Pro Style Pack',
    shortName: 'Tournament Pro',
    tagline: 'FIDE-weighted ebony & boxwood setup tuned for calm focus.',
    category: 'style-pack',
    basePriceCents: 199,
    billingType: 'one-time',
    perks: [
      'Championship Ebony Piece Skin',
      'Lichess Classic Board',
      'Tournament Lock FX',
      'Studio Night 3D Environment',
      '+300 Bonus Blueprint Coins',
    ],
    packContents: {
      skins: ['ebony-boxwood'],
      boards: ['lichess-classic'],
      vfx: ['emerald-snap'],
      environments: ['studio'],
      bonusCoins: 300,
    },
  },
  {
    id: 'pack-royal-marble',
    name: 'Royal Marble Style Pack',
    shortName: 'Royal Marble',
    tagline: 'Italian Carrara & volcanic onyx over a breezy sea-glass pavilion.',
    category: 'style-pack',
    basePriceCents: 249,
    billingType: 'one-time',
    perks: [
      'Carrara & Onyx Piece Skin',
      'Grand Marble Board',
      'Prism Burst Lock-In FX',
      'Ocean Pavilion 3D Environment',
      '+400 Bonus Blueprint Coins',
    ],
    packContents: {
      skins: ['marble-onyx'],
      boards: ['marble-tournament'],
      vfx: ['prism-burst'],
      environments: ['ocean-pavilion'],
      bonusCoins: 400,
    },
  },
  {
    id: 'pack-midnight-neon',
    name: 'Midnight Neon Style Pack',
    shortName: 'Midnight Neon',
    tagline: 'Synthwave violet glass and holographic cyan surge in a twilight skyline.',
    category: 'style-pack',
    basePriceCents: 249,
    billingType: 'one-time',
    perks: [
      'Cyber Neon Piece Skin',
      'Midnight Neon Board',
      'Cyber Cyan Surge Lock-In FX',
      'Neon City 3D Environment',
      '+400 Bonus Blueprint Coins',
    ],
    packContents: {
      skins: ['neon'],
      boards: ['midnight-neon'],
      vfx: ['cyber-pulse'],
      environments: ['neon-city'],
      bonusCoins: 400,
    },
  },
] as const

export const VALID_SKU_IDS: readonly MonetizationSkuId[] = MONETIZATION_CATALOG.map((p) => p.id)

export const STYLE_PACK_SKU_IDS: readonly MonetizationSkuId[] = MONETIZATION_CATALOG.filter(
  (p) => p.category === 'style-pack'
).map((p) => p.id)

const VALID_SKU_SET = new Set<string>(VALID_SKU_IDS)
const STYLE_PACK_SET = new Set<string>(STYLE_PACK_SKU_IDS)

export function isValidSkuId(id: unknown): id is MonetizationSkuId {
  return typeof id === 'string' && VALID_SKU_SET.has(id)
}

export function isStylePackSkuId(id: unknown): id is MonetizationSkuId {
  return typeof id === 'string' && STYLE_PACK_SET.has(id)
}

export function getProductById(skuId: MonetizationSkuId): MonetizationProduct {
  const found = MONETIZATION_CATALOG.find((p) => p.id === skuId)
  if (!found) {
    throw new Error(`Unknown monetization SKU: ${String(skuId)}`)
  }
  return found
}

export function createDefaultEntitlements(): PlayerEntitlements {
  return {
    hasClubPass: false,
    hasCosmeticsVault: false,
    ownedPacks: [],
  }
}

/**
 * Formats an integer USD cent value cleanly with zero floating-point drift.
 * Example: `499 -> "$4.99"`, `199 -> "$1.99"`, `0 -> "Owned"`.
 */
export function formatUsdCents(cents: number): string {
  if (!Number.isFinite(cents)) return 'Owned'
  const rounded = Math.round(cents)
  if (rounded <= 0) return 'Owned'
  const dollars = Math.floor(rounded / 100)
  const remainder = rounded % 100
  return `$${dollars}.${String(remainder).padStart(2, '0')}`
}

export interface EffectivePriceResult {
  priceCents: number
  basePriceCents: number
  discountCents: number
  discountReason?: string
  alreadyOwned: boolean
}

/**
 * Computes the exact integer-cent price for a SKU given a player's current entitlements:
 * - Already-owned SKUs (and Style Packs when Cosmetics Vault is owned) cost `0` (`alreadyOwned: true`).
 * - Club Pass holders receive a `$2.00` (`200¢`) discount on Cosmetics Vault (`$2.99`).
 * - Style Pack owners receive `$1.00` (`100¢`) credit per owned pack toward Cosmetics Vault,
 *   capped at `$2.00` (`200¢`) with a floor of `$2.99` (`299¢`).
 * - Guaranteed invariants: `0 <= priceCents <= MAX_PRICE_CENTS` and `priceCents + discountCents === basePriceCents` (when unowned).
 */
export function getEffectivePriceCents(
  skuId: MonetizationSkuId,
  entitlements?: PlayerEntitlements | null
): EffectivePriceResult {
  const product = getProductById(skuId)
  const basePriceCents = Math.max(0, Math.min(MAX_PRICE_CENTS, Math.round(product.basePriceCents)))
  const hasClubPass = Boolean(entitlements?.hasClubPass)
  const hasCosmeticsVault = Boolean(entitlements?.hasCosmeticsVault)
  const ownedStylePacks = new Set<MonetizationSkuId>(
    (entitlements?.ownedPacks ?? []).filter((id): id is MonetizationSkuId => isStylePackSkuId(id))
  )

  if (skuId === 'club-pass-lifetime' && hasClubPass) {
    return {
      priceCents: 0,
      basePriceCents,
      discountCents: basePriceCents,
      discountReason: 'Already owned',
      alreadyOwned: true,
    }
  }

  if (skuId === 'cosmetics-vault-lifetime' && hasCosmeticsVault) {
    return {
      priceCents: 0,
      basePriceCents,
      discountCents: basePriceCents,
      discountReason: 'Already owned',
      alreadyOwned: true,
    }
  }

  if (product.category === 'style-pack' && (hasCosmeticsVault || ownedStylePacks.has(skuId))) {
    return {
      priceCents: 0,
      basePriceCents,
      discountCents: basePriceCents,
      discountReason: hasCosmeticsVault ? 'Included in Cosmetics Vault' : 'Already owned',
      alreadyOwned: true,
    }
  }

  if (skuId === 'cosmetics-vault-lifetime') {
    if (hasClubPass) {
      const priceCents = Math.max(
        VAULT_PRICE_FLOOR_CENTS,
        Math.min(MAX_PRICE_CENTS, basePriceCents - CLUB_VAULT_DISCOUNT_CENTS)
      )
      const discountCents = Math.max(0, basePriceCents - priceCents)
      return {
        priceCents,
        basePriceCents,
        discountCents,
        discountReason: `Club Member Discount (${formatUsdCents(discountCents)} off)`,
        alreadyOwned: false,
      }
    }

    const ownedPackCount = ownedStylePacks.size
    if (ownedPackCount > 0) {
      const creditCents = Math.min(
        STYLE_PACK_VAULT_CREDIT_CAP_CENTS,
        ownedPackCount * STYLE_PACK_VAULT_CREDIT_PER_PACK_CENTS
      )
      const priceCents = Math.max(
        VAULT_PRICE_FLOOR_CENTS,
        Math.min(MAX_PRICE_CENTS, basePriceCents - creditCents)
      )
      const discountCents = Math.max(0, basePriceCents - priceCents)
      return {
        priceCents,
        basePriceCents,
        discountCents,
        discountReason: `Style Pack Credit (${formatUsdCents(discountCents)} off)`,
        alreadyOwned: false,
      }
    }
  }

  return {
    priceCents: basePriceCents,
    basePriceCents,
    discountCents: 0,
    alreadyOwned: false,
  }
}

export type PaymentProcessorId =
  | 'lemonsqueezy'
  | 'paddle'
  | 'stripe'
  | 'appstore-small-biz'

export interface PaymentProcessorConfig {
  id: PaymentProcessorId
  name: string
  /** Fee rate in basis points (100 bps = 1.00%) for exact integer arithmetic. */
  percentBps: number
  /** Decimal rate for display (e.g., 0.05 = 5%). */
  percentRate: number
  /** Fixed per-transaction fee in integer USD cents. */
  fixedFeeCents: number
  actsAsMerchantOfRecord: boolean
}

export const PAYMENT_PROCESSORS: Record<PaymentProcessorId, PaymentProcessorConfig> = {
  lemonsqueezy: {
    id: 'lemonsqueezy',
    name: 'Lemon Squeezy',
    percentBps: 500,
    percentRate: 0.05,
    fixedFeeCents: 50,
    actsAsMerchantOfRecord: true,
  },
  paddle: {
    id: 'paddle',
    name: 'Paddle',
    percentBps: 500,
    percentRate: 0.05,
    fixedFeeCents: 50,
    actsAsMerchantOfRecord: true,
  },
  stripe: {
    id: 'stripe',
    name: 'Stripe',
    percentBps: 290,
    percentRate: 0.029,
    fixedFeeCents: 30,
    actsAsMerchantOfRecord: false,
  },
  'appstore-small-biz': {
    id: 'appstore-small-biz',
    name: 'App Store Small Business',
    percentBps: 1500,
    percentRate: 0.15,
    fixedFeeCents: 0,
    actsAsMerchantOfRecord: true,
  },
}

export interface NetRevenueBreakdown {
  grossCents: number
  feeCents: number
  netCents: number
  marginPct: number
}

/**
 * Calculates exact integer-cent payment processor fees and net revenue with zero float drift.
 */
export function calculateNetRevenueCents(
  grossCents: number,
  processor: PaymentProcessorId
): NetRevenueBreakdown {
  const safeGross = Number.isFinite(grossCents) ? Math.max(0, Math.round(grossCents)) : 0
  if (safeGross === 0) {
    return {
      grossCents: 0,
      feeCents: 0,
      netCents: 0,
      marginPct: 0,
    }
  }

  const cfg = PAYMENT_PROCESSORS[processor]
  const percentageFeeCents = Math.round((safeGross * cfg.percentBps) / 10000)
  const feeCents = Math.min(safeGross, percentageFeeCents + cfg.fixedFeeCents)
  const netCents = safeGross - feeCents
  const marginPct = Math.round((netCents * 1000) / safeGross) / 10

  return {
    grossCents: safeGross,
    feeCents,
    netCents,
    marginPct,
  }
}

export interface CosmeticsCatalogSlice {
  skins: readonly Pick<PieceSkinConfig, 'id' | 'price'>[]
  boards: readonly Pick<BoardThemeConfig, 'id' | 'price'>[]
  vfx: readonly Pick<VfxConfig, 'id' | 'price'>[]
  environments: readonly Pick<EnvironmentConfig, 'id' | 'price'>[]
}

export interface CoinEconomySummary {
  totalItemCount: number
  freeItemCount: number
  paidCoinItemCount: number
  totalPaidCoinCost: number
  cheapestPaidItemCoins: number
  avgCoinsPerFreeMatch: number
  freeMatchesToFirstUnlock: number
  clubMatchesToFirstUnlock: number
  freeMatchesToUnlockAll: number
  clubMatchesToUnlockAll: number
  clubPaceMultiplier: number
}

const DEFAULT_AVG_COINS_PER_FREE_MATCH = 45

/**
 * Computes coin economy metrics across all cosmetics to verify ethical pacing:
 * free players reach their first cosmetic unlock within `<= 3` matches,
 * while Club Pass owners earn cosmetics at a `2×` pace.
 */
export function computeCoinEconomySummary(
  catalog: CosmeticsCatalogSlice = {
    skins: PIECE_SKINS,
    boards: BOARD_THEMES,
    vfx: VFX_EFFECTS,
    environments: ENVIRONMENTS,
  },
  avgCoinsPerFreeMatch = DEFAULT_AVG_COINS_PER_FREE_MATCH
): CoinEconomySummary {
  const allItems = [
    ...catalog.skins,
    ...catalog.boards,
    ...catalog.vfx,
    ...catalog.environments,
  ]
  const paidPrices = allItems
    .map((item) => Math.max(0, Math.round(item.price)))
    .filter((price) => price > 0)

  const totalItemCount = allItems.length
  const paidCoinItemCount = paidPrices.length
  const freeItemCount = totalItemCount - paidCoinItemCount
  const totalPaidCoinCost = paidPrices.reduce((sum, p) => sum + p, 0)
  const cheapestPaidItemCoins = paidPrices.length > 0 ? Math.min(...paidPrices) : 0
  const safeAvgCoins = Math.max(1, Math.round(avgCoinsPerFreeMatch))
  const clubCoinsPerMatch = safeAvgCoins * CLUB_COIN_MULTIPLIER

  return {
    totalItemCount,
    freeItemCount,
    paidCoinItemCount,
    totalPaidCoinCost,
    cheapestPaidItemCoins,
    avgCoinsPerFreeMatch: safeAvgCoins,
    freeMatchesToFirstUnlock:
      cheapestPaidItemCoins > 0 ? Math.ceil(cheapestPaidItemCoins / safeAvgCoins) : 0,
    clubMatchesToFirstUnlock:
      cheapestPaidItemCoins > 0 ? Math.ceil(cheapestPaidItemCoins / clubCoinsPerMatch) : 0,
    freeMatchesToUnlockAll:
      totalPaidCoinCost > 0 ? Math.ceil(totalPaidCoinCost / safeAvgCoins) : 0,
    clubMatchesToUnlockAll:
      totalPaidCoinCost > 0 ? Math.ceil(totalPaidCoinCost / clubCoinsPerMatch) : 0,
    clubPaceMultiplier: CLUB_COIN_MULTIPLIER,
  }
}
