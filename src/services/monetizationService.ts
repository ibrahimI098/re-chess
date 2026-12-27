import type { MonetizationSkuId } from '../types/game'

const SKU_ENV_KEY_MAP: Record<MonetizationSkuId, string> = {
  'club-pass-lifetime': 'VITE_CHECKOUT_URL_CLUB_PASS',
  'cosmetics-vault-lifetime': 'VITE_CHECKOUT_URL_COSMETICS_VAULT',
  'pack-cozy-cabin': 'VITE_CHECKOUT_URL_PACK_COZY_CABIN',
  'pack-tournament-pro': 'VITE_CHECKOUT_URL_PACK_TOURNAMENT_PRO',
  'pack-royal-marble': 'VITE_CHECKOUT_URL_PACK_ROYAL_MARBLE',
  'pack-midnight-neon': 'VITE_CHECKOUT_URL_PACK_MIDNIGHT_NEON',
}

export type CheckoutEnvMap = Partial<Record<string, string | undefined>>

export interface CheckoutLaunchResult {
  mode: 'live-redirect' | 'local-preview'
  url?: string
}

function readEnvValue(envKey: string, envOverrides?: CheckoutEnvMap): string | undefined {
  if (envOverrides && Object.prototype.hasOwnProperty.call(envOverrides, envKey)) {
    return envOverrides[envKey]
  }
  try {
    const metaEnv = (import.meta as unknown as { env?: CheckoutEnvMap }).env
    return metaEnv?.[envKey]
  } catch {
    return undefined
  }
}

/**
 * Resolves the configured HTTPS checkout URL for a given SKU, safely attaching
 * `?checkout[custom][uid]=<uid>` when a player UID is provided.
 * Returns `null` when live checkout is not configured (Preview Mode) or if the URL is invalid.
 */
export function getCheckoutUrlForSku(
  skuId: MonetizationSkuId,
  uid?: string,
  envOverrides?: CheckoutEnvMap
): string | null {
  const envKey = SKU_ENV_KEY_MAP[skuId]
  if (!envKey) return null

  const rawUrl = readEnvValue(envKey, envOverrides)?.trim()
  if (!rawUrl) return null

  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:') {
      return null
    }
    const cleanUid = uid?.trim().slice(0, 128)
    if (cleanUid) {
      parsed.searchParams.set('checkout[custom][uid]', cleanUid)
    }
    return parsed.toString()
  } catch {
    return null
  }
}

/**
 * Returns `true` when at least one SKU has a valid live HTTPS checkout URL configured.
 */
export function isLiveCheckoutConfigured(envOverrides?: CheckoutEnvMap): boolean {
  const skus = Object.keys(SKU_ENV_KEY_MAP) as MonetizationSkuId[]
  return skus.some((skuId) => getCheckoutUrlForSku(skuId, undefined, envOverrides) !== null)
}

/**
 * Launches live external checkout when configured, or signals local Preview Mode
 * so the UI can grant entitlements locally without real charges.
 */
export function launchCheckoutOrPreview(
  skuId: MonetizationSkuId,
  uid?: string,
  envOverrides?: CheckoutEnvMap
): CheckoutLaunchResult {
  const url = getCheckoutUrlForSku(skuId, uid, envOverrides)
  if (!url) {
    return { mode: 'local-preview' }
  }

  if (
    typeof window !== 'undefined' &&
    typeof window.open === 'function' &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  ) {
    try {
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch {
      // Fall through and still return live-redirect URL to caller
    }
  }

  return {
    mode: 'live-redirect',
    url,
  }
}
