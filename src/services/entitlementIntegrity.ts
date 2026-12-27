import {
  createDefaultEntitlements,
  isStylePackSkuId,
  isValidSkuId,
} from '../config/monetization'
import type {
  EntitlementProvider,
  MonetizationSkuId,
  PlayerEntitlements,
} from '../types/game'

export const PROTECTED_SERVER_USER_FIELDS = [
  'entitlements',
  'verifiedPurchases',
  'serverWallet',
  'antiCheatFlags',
] as const

export type ProtectedServerUserField = (typeof PROTECTED_SERVER_USER_FIELDS)[number]

const PROTECTED_FIELD_SET = new Set<string>(PROTECTED_SERVER_USER_FIELDS)
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const ALLOWED_PROVIDERS = new Set<EntitlementProvider>([
  'paddle',
  'lemonsqueezy',
  'revenuecat',
  'google-play',
  'apple-appstore',
  'preview-local',
])

export interface EntitlementReconciliationResult {
  entitlements: PlayerEntitlements
  tamperedFields: string[]
  wasReconciled: boolean
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false
  const proto = Object.getPrototypeOf(val)
  return proto === Object.prototype || proto === null
}

/**
 * Sanitizes an arbitrary entitlements object (from Firestore or localStorage),
 * stripping prototype-pollution keys, invalid SKUs, and non-boolean flags.
 */
export function sanitizeEntitlements(raw: unknown): PlayerEntitlements {
  if (!isPlainRecord(raw)) {
    return createDefaultEntitlements()
  }

  const hasClubPass = raw.hasClubPass === true
  const hasCosmeticsVault = raw.hasCosmeticsVault === true

  const rawPacks = Array.isArray(raw.ownedPacks) ? raw.ownedPacks : []
  const ownedPacks = Array.from(
    new Set(
      rawPacks.filter(
        (id): id is MonetizationSkuId =>
          typeof id === 'string' && !FORBIDDEN_KEYS.has(id) && isStylePackSkuId(id)
      )
    )
  )

  let purchasedAt: Record<string, string> | undefined
  if (isPlainRecord(raw.purchasedAt)) {
    const cleanDates: Record<string, string> = {}
    for (const [k, v] of Object.entries(raw.purchasedAt)) {
      if (FORBIDDEN_KEYS.has(k) || !isValidSkuId(k)) continue
      if (typeof v === 'string' && v.trim().length > 0 && v.length <= 64) {
        cleanDates[k] = v.trim()
      }
    }
    if (Object.keys(cleanDates).length > 0) {
      purchasedAt = cleanDates
    }
  }

  let provider: EntitlementProvider | undefined
  if (
    typeof raw.provider === 'string' &&
    ALLOWED_PROVIDERS.has(raw.provider as EntitlementProvider)
  ) {
    provider = raw.provider as EntitlementProvider
  }

  const clean: PlayerEntitlements = {
    hasClubPass,
    hasCosmeticsVault,
    ownedPacks,
  }
  if (purchasedAt) clean.purchasedAt = purchasedAt
  if (provider) clean.provider = provider
  return clean
}

/**
 * Server-wins anti-tamper reconciliation.
 * Whenever cloud profile data is synced from Firestore, `serverEntitlements`
 * ALWAYS overrides any locally forged `localStorage` entitlements.
 */
export function reconcileServerEntitlements(
  localEntitlements: PlayerEntitlements | null | undefined,
  serverEntitlements: PlayerEntitlements | null | undefined
): EntitlementReconciliationResult {
  const localClean = sanitizeEntitlements(localEntitlements)
  const serverClean = sanitizeEntitlements(serverEntitlements)
  const tamperedFields: string[] = []

  if (localClean.hasClubPass && !serverClean.hasClubPass) {
    tamperedFields.push('hasClubPass')
  }
  if (localClean.hasCosmeticsVault && !serverClean.hasCosmeticsVault) {
    tamperedFields.push('hasCosmeticsVault')
  }

  const serverPackSet = new Set<MonetizationSkuId>(serverClean.ownedPacks)
  for (const localPack of localClean.ownedPacks) {
    if (!serverPackSet.has(localPack)) {
      tamperedFields.push(`ownedPacks:${localPack}`)
    }
  }

  const localPacksSorted = [...localClean.ownedPacks].sort().join(',')
  const serverPacksSorted = [...serverClean.ownedPacks].sort().join(',')
  const wasReconciled =
    tamperedFields.length > 0 ||
    localClean.hasClubPass !== serverClean.hasClubPass ||
    localClean.hasCosmeticsVault !== serverClean.hasCosmeticsVault ||
    localPacksSorted !== serverPacksSorted ||
    localClean.provider !== serverClean.provider

  return {
    entitlements: serverClean,
    tamperedFields,
    wasReconciled,
  }
}

/**
 * Strips server-authoritative fields (`entitlements`, `verifiedPurchases`,
 * `serverWallet`, `antiCheatFlags`) before any client-side Firestore write so
 * client profile syncs never attempt to mutate protected fields.
 */
export function stripProtectedServerFields<T extends Record<string, unknown>>(
  payload: T
): Omit<T, ProtectedServerUserField> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(payload)) {
    if (FORBIDDEN_KEYS.has(key) || PROTECTED_FIELD_SET.has(key)) {
      continue
    }
    out[key] = value
  }
  return out as Omit<T, ProtectedServerUserField>
}
