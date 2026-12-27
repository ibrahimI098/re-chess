import type { MonetizationSkuId, PlayerEntitlements } from '../types/game'
import { sanitizeEntitlements } from './entitlementIntegrity'
import { loadFirebaseServices } from './firebaseClient'

const SKU_ENV_KEY_MAP: Record<MonetizationSkuId, string> = {
  'club-pass-lifetime': 'VITE_CHECKOUT_URL_CLUB_PASS',
  'cosmetics-vault-lifetime': 'VITE_CHECKOUT_URL_COSMETICS_VAULT',
  'pack-cozy-cabin': 'VITE_CHECKOUT_URL_PACK_COZY_CABIN',
  'pack-tournament-pro': 'VITE_CHECKOUT_URL_PACK_TOURNAMENT_PRO',
  'pack-royal-marble': 'VITE_CHECKOUT_URL_PACK_ROYAL_MARBLE',
  'pack-midnight-neon': 'VITE_CHECKOUT_URL_PACK_MIDNIGHT_NEON',
}

export type BillingPlatform = 'web' | 'android-play' | 'ios-appstore'

export type CheckoutEnvMap = Partial<Record<string, string | undefined>>

export interface CheckoutLaunchResult {
  mode: 'live-redirect' | 'local-preview'
  url?: string
}

export interface BillingPlatformOverrides {
  userAgent?: string
  capacitorPlatform?: string
}

export interface RestorePurchasesResult {
  restored: boolean
  message: string
  entitlements?: PlayerEntitlements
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
 * Detects whether the app is running inside a native Google Play Android build,
 * an Apple App Store iOS build, or standard Web browser.
 */
export function detectBillingPlatform(
  overrides?: BillingPlatformOverrides
): BillingPlatform {
  const capPlatform =
    overrides?.capacitorPlatform ??
    (typeof window !== 'undefined'
      ? (
          window as unknown as {
            Capacitor?: { getPlatform?: () => string; isNativePlatform?: () => boolean }
          }
        ).Capacitor?.getPlatform?.()
      : undefined)

  const normalizedCap = capPlatform?.trim().toLowerCase()
  if (normalizedCap === 'android') return 'android-play'
  if (normalizedCap === 'ios') return 'ios-appstore'

  const ua =
    overrides?.userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')

  if (/Android/i.test(ua) && /(; wv\)|Capacitor|ReChessAndroid|TWA)/i.test(ua)) {
    return 'android-play'
  }
  if (
    /(iPhone|iPad|iPod)/i.test(ua) &&
    (/(Capacitor|ReChessIOS)/i.test(ua) || !/Safari/i.test(ua))
  ) {
    return 'ios-appstore'
  }

  return 'web'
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
    parsed.searchParams.set('checkout[custom][sku_id]', skuId)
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
 * Returns `true` when native mobile billing (RevenueCat / Google Play / Apple StoreKit)
 * is configured via environment flags or running inside a native mobile store shell.
 */
function isNativeMobileBillingConfigured(
  envOverrides?: CheckoutEnvMap,
  platformOverride?: BillingPlatform
): boolean {
  const platform = platformOverride ?? detectBillingPlatform()
  if (platform === 'android-play' || platform === 'ios-appstore') {
    return true
  }
  const rcKey = readEnvValue('VITE_REVENUECAT_API_KEY', envOverrides)?.trim()
  const playEnabled = readEnvValue('VITE_GOOGLE_PLAY_BILLING_ENABLED', envOverrides)?.trim()
  const appleEnabled = readEnvValue('VITE_APPLE_IAP_ENABLED', envOverrides)?.trim()
  return Boolean(rcKey) || playEnabled === 'true' || appleEnabled === 'true'
}

/**
 * Returns `false` if `VITE_STRICT_SERVER_ENTITLEMENTS === 'true'` OR if live checkout
 * or native mobile billing is configured; returns `true` otherwise for local/preview testing.
 */
export function isPreviewUnlockAllowed(
  envOverrides?: CheckoutEnvMap,
  platformOverride?: BillingPlatform
): boolean {
  if (readEnvValue('VITE_STRICT_SERVER_ENTITLEMENTS', envOverrides)?.trim() === 'true') {
    return false
  }
  if (isLiveCheckoutConfigured(envOverrides)) {
    return false
  }
  if (isNativeMobileBillingConfigured(envOverrides, platformOverride)) {
    return false
  }
  return true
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

/**
 * Restores server-authoritative entitlements for the signed-in account from Firestore
 * (which is written exclusively by verified webhooks and mobile receipt verifiers).
 */
export async function restorePurchases(uid?: string): Promise<RestorePurchasesResult> {
  const cleanUid = uid?.trim()
  if (!cleanUid || cleanUid.startsWith('guest-') || cleanUid.startsWith('local-')) {
    return {
      restored: false,
      message: 'Sign in with a cloud account to restore verified purchases across devices.',
    }
  }

  const services = await loadFirebaseServices()
  if (services.mode !== 'firebase-cloud' || !services.db || !services.sdk) {
    return {
      restored: false,
      message: 'Cloud sync is offline. Connect Firebase to restore verified purchases.',
    }
  }

  try {
    const { doc, getDoc } = services.sdk.firestore
    const snap = await getDoc(doc(services.db, 'users', cleanUid))
    if (!snap.exists()) {
      return {
        restored: false,
        message: 'No verified purchases found for this account.',
      }
    }

    const data = snap.data() as Record<string, unknown>
    const entitlements = sanitizeEntitlements(data.entitlements)
    const hasAnyEntitlement =
      entitlements.hasClubPass ||
      entitlements.hasCosmeticsVault ||
      entitlements.ownedPacks.length > 0

    if (!hasAnyEntitlement) {
      return {
        restored: false,
        message: 'No verified purchases found for this account.',
        entitlements,
      }
    }

    return {
      restored: true,
      message: 'Verified purchases restored from your Re:Chess cloud account.',
      entitlements,
    }
  } catch {
    return {
      restored: false,
      message: 'Unable to reach the purchase server right now. Please try again shortly.',
    }
  }
}

