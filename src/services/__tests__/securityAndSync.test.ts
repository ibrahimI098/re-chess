import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerEntitlements } from '../../types/game'
import {
  createBaseGuestProfile,
  pullProfileFromCloud,
  pushProfileToCloud,
} from '../cloudSyncService'
import {
  PROTECTED_SERVER_USER_FIELDS,
  reconcileServerEntitlements,
  stripProtectedServerFields,
} from '../entitlementIntegrity'
import * as firebaseClient from '../firebaseClient'
import {
  detectBillingPlatform,
  isPreviewUnlockAllowed,
  restorePurchases,
} from '../monetizationService'

const EMPTY_ENV = {
  VITE_STRICT_SERVER_ENTITLEMENTS: undefined,
  VITE_CHECKOUT_URL_CLUB_PASS: undefined,
  VITE_CHECKOUT_URL_COSMETICS_VAULT: undefined,
  VITE_CHECKOUT_URL_PACK_COZY_CABIN: undefined,
  VITE_CHECKOUT_URL_PACK_TOURNAMENT_PRO: undefined,
  VITE_CHECKOUT_URL_PACK_ROYAL_MARBLE: undefined,
  VITE_CHECKOUT_URL_PACK_MIDNIGHT_NEON: undefined,
  VITE_REVENUECAT_API_KEY: undefined,
  VITE_GOOGLE_PLAY_BILLING_ENABLED: undefined,
  VITE_APPLE_IAP_ENABLED: undefined,
}

describe('Zero-Hack Monetization Gate & Platform Detection', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('blocks preview unlocks under strict mode, live checkout, or native mobile billing', () => {
    // Local web preview allowed when nothing is configured
    expect(isPreviewUnlockAllowed(EMPTY_ENV, 'web')).toBe(true)

    // Strict server entitlements flag ALWAYS blocks preview unlocks
    expect(
      isPreviewUnlockAllowed(
        { ...EMPTY_ENV, VITE_STRICT_SERVER_ENTITLEMENTS: 'true' },
        'web'
      )
    ).toBe(false)

    // Live HTTPS checkout URL blocks preview unlocks
    expect(
      isPreviewUnlockAllowed(
        {
          ...EMPTY_ENV,
          VITE_CHECKOUT_URL_CLUB_PASS: 'https://rechess.lemonsqueezy.com/buy/club-pass',
        },
        'web'
      )
    ).toBe(false)

    // Native mobile billing env flags block preview unlocks
    expect(
      isPreviewUnlockAllowed(
        { ...EMPTY_ENV, VITE_REVENUECAT_API_KEY: 'rc_live_abc123' },
        'web'
      )
    ).toBe(false)
    expect(
      isPreviewUnlockAllowed(
        { ...EMPTY_ENV, VITE_GOOGLE_PLAY_BILLING_ENABLED: 'true' },
        'web'
      )
    ).toBe(false)
    expect(
      isPreviewUnlockAllowed({ ...EMPTY_ENV, VITE_APPLE_IAP_ENABLED: 'true' }, 'web')
    ).toBe(false)

    // Running inside Google Play / Apple App Store shells blocks preview unlocks
    expect(isPreviewUnlockAllowed(EMPTY_ENV, 'android-play')).toBe(false)
    expect(isPreviewUnlockAllowed(EMPTY_ENV, 'ios-appstore')).toBe(false)
  })

  it('detects Web vs Android Play vs iOS App Store accurately', () => {
    expect(
      detectBillingPlatform({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36',
      })
    ).toBe('web')

    expect(
      detectBillingPlatform({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
      })
    ).toBe('web')

    expect(detectBillingPlatform({ capacitorPlatform: 'android' })).toBe('android-play')
    expect(detectBillingPlatform({ capacitorPlatform: 'ios' })).toBe('ios-appstore')

    expect(
      detectBillingPlatform({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
      })
    ).toBe('android-play')

    expect(
      detectBillingPlatform({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ReChessIOS/1.0',
      })
    ).toBe('ios-appstore')
  })
})

describe('Server-Wins Anti-Tamper Reconciliation & Cloud Sync', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('wipes forged local hasClubPass, hasCosmeticsVault, and ownedPacks when server says false', () => {
    const forgedLocal: PlayerEntitlements = {
      hasClubPass: true,
      hasCosmeticsVault: true,
      ownedPacks: ['pack-cozy-cabin', 'pack-midnight-neon'],
      provider: 'preview-local',
    }

    const serverDenied: PlayerEntitlements = {
      hasClubPass: false,
      hasCosmeticsVault: false,
      ownedPacks: [],
    }

    const reconciled = reconcileServerEntitlements(forgedLocal, serverDenied)
    expect(reconciled.entitlements).toEqual({
      hasClubPass: false,
      hasCosmeticsVault: false,
      ownedPacks: [],
    })
    expect(reconciled.wasReconciled).toBe(true)
    expect(reconciled.tamperedFields).toEqual([
      'hasClubPass',
      'hasCosmeticsVault',
      'ownedPacks:pack-cozy-cabin',
      'ownedPacks:pack-midnight-neon',
    ])

    // Even when server entitlements doc is undefined (brand-new user), forged local is wiped
    const reconciledEmptyServer = reconcileServerEntitlements(forgedLocal, undefined)
    expect(reconciledEmptyServer.entitlements.hasClubPass).toBe(false)
    expect(reconciledEmptyServer.entitlements.hasCosmeticsVault).toBe(false)
    expect(reconciledEmptyServer.entitlements.ownedPacks).toEqual([])
  })

  it('preserves server-verified entitlements when local storage is stale or empty', () => {
    const serverVerified: PlayerEntitlements = {
      hasClubPass: true,
      hasCosmeticsVault: false,
      ownedPacks: ['pack-royal-marble'],
      provider: 'lemonsqueezy',
      purchasedAt: {
        'club-pass-lifetime': '2026-12-27T00:00:00Z',
        'pack-royal-marble': '2026-12-27T00:05:00Z',
      },
    }

    const reconciled = reconcileServerEntitlements(undefined, serverVerified)
    expect(reconciled.entitlements).toEqual(serverVerified)
    expect(reconciled.tamperedFields).toEqual([])
    expect(reconciled.wasReconciled).toBe(true)
  })

  it('strips protected server fields before client writes', () => {
    const dirty = {
      uid: 'u-1',
      displayName: 'Cheater',
      coins: 500,
      entitlements: { hasClubPass: true, hasCosmeticsVault: true, ownedPacks: [] },
      verifiedPurchases: [{ txId: 'fake' }],
      serverWallet: { coins: 999999 },
      antiCheatFlags: { clean: true },
    }
    const stripped = stripProtectedServerFields(dirty) as Record<string, unknown>
    expect(stripped.uid).toBe('u-1')
    expect(stripped.coins).toBe(500)
    for (const field of PROTECTED_SERVER_USER_FIELDS) {
      expect(stripped[field]).toBeUndefined()
    }
  })

  it('returns clean restorePurchases status for guests, offline sandbox, and verified cloud users', async () => {
    // Guest / missing UID
    const guestRes = await restorePurchases(undefined)
    expect(guestRes.restored).toBe(false)
    expect(guestRes.message).toMatch(/sign in/i)

    const localGuestRes = await restorePurchases('guest-abcdef123456')
    expect(localGuestRes.restored).toBe(false)
    expect(localGuestRes.message).toMatch(/sign in/i)

    // Offline sandbox (no Firebase configured)
    vi.spyOn(firebaseClient, 'loadFirebaseServices').mockResolvedValueOnce({
      mode: 'local-sandbox',
      app: null,
      auth: null,
      db: null,
    })
    const offlineRes = await restorePurchases('firebase-uid-123')
    expect(offlineRes.restored).toBe(false)
    expect(offlineRes.message).toMatch(/offline/i)

    // Connected Firebase cloud with verified Club Pass entitlement
    const getDocMock = vi.fn().mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        entitlements: {
          hasClubPass: true,
          hasCosmeticsVault: false,
          ownedPacks: ['pack-cozy-cabin'],
          provider: 'paddle',
        },
      }),
    })
    vi.spyOn(firebaseClient, 'loadFirebaseServices').mockResolvedValueOnce({
      mode: 'firebase-cloud',
      app: {} as never,
      auth: {} as never,
      db: {} as never,
      sdk: {
        app: {} as never,
        auth: {} as never,
        firestore: {
          doc: vi.fn((_db, col, id) => ({ col, id })),
          getDoc: getDocMock,
        } as never,
      },
    })

    const cloudRes = await restorePurchases('firebase-uid-123')
    expect(cloudRes.restored).toBe(true)
    expect(cloudRes.message).toMatch(/restored/i)
    expect(cloudRes.entitlements).toEqual({
      hasClubPass: true,
      hasCosmeticsVault: false,
      ownedPacks: ['pack-cozy-cabin'],
      provider: 'paddle',
    })
  })

  it('never pushes entitlements to Firestore in pushProfileToCloud and trusts server on pullProfileFromCloud', async () => {
    const setDocMock = vi.fn().mockResolvedValue(undefined)
    const getDocMock = vi.fn().mockResolvedValue({
      exists: () => true,
      data: () => ({
        uid: 'cloud-uid-42',
        displayName: 'CloudPlayer',
        coins: 620,
        entitlements: {
          hasClubPass: false,
          hasCosmeticsVault: false,
          ownedPacks: [],
        },
      }),
    })

    vi.spyOn(firebaseClient, 'loadFirebaseServices').mockResolvedValue({
      mode: 'firebase-cloud',
      app: {} as never,
      auth: {} as never,
      db: {} as never,
      sdk: {
        app: {} as never,
        auth: {} as never,
        firestore: {
          doc: vi.fn((_db, col, id) => ({ col, id })),
          setDoc: setDocMock,
          getDoc: getDocMock,
        } as never,
      },
    })

    const forgedProfile = createBaseGuestProfile({
      uid: 'cloud-uid-42',
      displayName: 'CloudPlayer',
      entitlements: {
        hasClubPass: true,
        hasCosmeticsVault: true,
        ownedPacks: ['pack-cozy-cabin'],
      },
    })

    // 1. pushProfileToCloud must NOT include `entitlements` in users/{uid} write
    await pushProfileToCloud(forgedProfile)
    expect(setDocMock).toHaveBeenCalled()
    const userWriteCall = setDocMock.mock.calls.find((c) => c[0]?.col === 'users')
    expect(userWriteCall).toBeDefined()
    expect(userWriteCall?.[1]).not.toHaveProperty('entitlements')
    expect(userWriteCall?.[1]).not.toHaveProperty('verifiedPurchases')
    expect(userWriteCall?.[1]).not.toHaveProperty('serverWallet')
    expect(userWriteCall?.[1]).not.toHaveProperty('antiCheatFlags')

    // 2. pullProfileFromCloud must overwrite forged local entitlements with server's `false`
    const pulled = await pullProfileFromCloud('cloud-uid-42', forgedProfile)
    expect(pulled).not.toBeNull()
    expect(pulled?.entitlements?.hasClubPass).toBe(false)
    expect(pulled?.entitlements?.hasCosmeticsVault).toBe(false)
    expect(pulled?.entitlements?.ownedPacks).toEqual([])
  })

  it('preserves mobile & RevenueCat entitlement providers and binds checkout[custom][sku_id]', async () => {
    const { getCheckoutUrlForSku } = await import('../monetizationService')
    const url = getCheckoutUrlForSku('pack-royal-marble', 'uid_777', {
      ...EMPTY_ENV,
      VITE_CHECKOUT_URL_PACK_ROYAL_MARBLE: 'https://store.lemonsqueezy.com/buy/royal-marble',
    })
    expect(url).not.toBeNull()
    const parsed = new URL(url!)
    expect(parsed.searchParams.get('checkout[custom][uid]')).toBe('uid_777')
    expect(parsed.searchParams.get('checkout[custom][sku_id]')).toBe('pack-royal-marble')

    for (const provider of ['revenuecat', 'google-play', 'apple-appstore'] as const) {
      const reconciled = reconcileServerEntitlements(undefined, {
        hasClubPass: true,
        hasCosmeticsVault: false,
        ownedPacks: [],
        provider,
      })
      expect(reconciled.entitlements.provider).toBe(provider)
    }
  })

  it('populates hostUid and guestUid on multiplayer rooms for Firestore anti-hijack rules', async () => {
    const { createMultiplayerRoom, joinMultiplayerRoom } = await import(
      '../multiplayerRoomService'
    )
    const created = await createMultiplayerRoom({
      mode: 'race',
      seed: 'polish-room-seed',
      plyCount: 6,
      targetMode: 'spotlight',
      players: {
        'host-uid-1': {
          uid: 'host-uid-1',
          name: 'Host',
          elo: 1200,
          matchedCount: 0,
          totalCount: 4,
          proximityPoints: 0,
          moves: 0,
        },
      },
    })
    expect(created.hostUid).toBe('host-uid-1')
    expect(created.guestUid).toBeNull()

    const joined = await joinMultiplayerRoom(created.roomCode, {
      uid: 'guest-uid-2',
      name: 'Guest',
      elo: 1250,
    })
    expect(joined).not.toBeNull()
    expect(joined?.hostUid).toBe('host-uid-1')
    expect(joined?.guestUid).toBe('guest-uid-2')
  })
})
