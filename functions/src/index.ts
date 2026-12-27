import crypto from 'node:crypto'
import { Chess } from 'chess.js'
import { getApps, initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https'

if (getApps().length === 0) {
  initializeApp()
}

const db = getFirestore()

// ============================================================================
// Server-Authoritative SKU Allowlist (Hard Ethical Price Cap <= $4.99 / 499¢)
// ============================================================================

export const MAX_PRICE_CENTS = 499
export const CLUB_COIN_MULTIPLIER = 2
export const MAX_BASE_MATCH_REWARD_COINS = 150
export const MIN_ELO = 100
export const MAX_ELO = 3500

export type MonetizationSkuId =
  | 'club-pass-lifetime'
  | 'cosmetics-vault-lifetime'
  | 'pack-cozy-cabin'
  | 'pack-tournament-pro'
  | 'pack-royal-marble'
  | 'pack-midnight-neon'

export type WebhookProvider = 'revenuecat' | 'lemonsqueezy' | 'paddle'
export type MobilePlatform = 'android-play' | 'ios-appstore'
export type CosmeticCategory = 'skin' | 'board' | 'vfx' | 'environment'

interface SkuCatalogEntry {
  id: MonetizationSkuId
  category: 'club-pass' | 'vault' | 'style-pack'
  maxPriceCents: number
  packContents?: {
    skins: string[]
    boards: string[]
    vfx: string[]
    environments: string[]
    bonusCoins: number
  }
}

export const SKU_ALLOWLIST: Record<MonetizationSkuId, SkuCatalogEntry> = {
  'club-pass-lifetime': {
    id: 'club-pass-lifetime',
    category: 'club-pass',
    maxPriceCents: 499,
  },
  'cosmetics-vault-lifetime': {
    id: 'cosmetics-vault-lifetime',
    category: 'vault',
    maxPriceCents: 499,
  },
  'pack-cozy-cabin': {
    id: 'pack-cozy-cabin',
    category: 'style-pack',
    maxPriceCents: 199,
    packContents: {
      skins: ['dubrovnik'],
      boards: ['dubrovnik-maple'],
      vfx: ['gold-spark'],
      environments: ['cozy-library'],
      bonusCoins: 300,
    },
  },
  'pack-tournament-pro': {
    id: 'pack-tournament-pro',
    category: 'style-pack',
    maxPriceCents: 199,
    packContents: {
      skins: ['ebony-boxwood'],
      boards: ['lichess-classic'],
      vfx: ['emerald-snap'],
      environments: ['studio'],
      bonusCoins: 300,
    },
  },
  'pack-royal-marble': {
    id: 'pack-royal-marble',
    category: 'style-pack',
    maxPriceCents: 249,
    packContents: {
      skins: ['marble-onyx'],
      boards: ['marble-tournament'],
      vfx: ['prism-burst'],
      environments: ['ocean-pavilion'],
      bonusCoins: 400,
    },
  },
  'pack-midnight-neon': {
    id: 'pack-midnight-neon',
    category: 'style-pack',
    maxPriceCents: 249,
    packContents: {
      skins: ['neon'],
      boards: ['midnight-neon'],
      vfx: ['cyber-pulse'],
      environments: ['neon-city'],
      bonusCoins: 400,
    },
  },
}

// Store product ID aliases (Google Play / Apple App Store / RevenueCat product IDs)
const STORE_PRODUCT_ID_ALIAS: Record<string, MonetizationSkuId> = {
  'club-pass-lifetime': 'club-pass-lifetime',
  rechess_club_pass_lifetime: 'club-pass-lifetime',
  'com.rechess.club_pass_lifetime': 'club-pass-lifetime',
  'cosmetics-vault-lifetime': 'cosmetics-vault-lifetime',
  rechess_cosmetics_vault_lifetime: 'cosmetics-vault-lifetime',
  'com.rechess.cosmetics_vault_lifetime': 'cosmetics-vault-lifetime',
  'pack-cozy-cabin': 'pack-cozy-cabin',
  rechess_pack_cozy_cabin: 'pack-cozy-cabin',
  'com.rechess.pack_cozy_cabin': 'pack-cozy-cabin',
  'pack-tournament-pro': 'pack-tournament-pro',
  rechess_pack_tournament_pro: 'pack-tournament-pro',
  'com.rechess.pack_tournament_pro': 'pack-tournament-pro',
  'pack-royal-marble': 'pack-royal-marble',
  rechess_pack_royal_marble: 'pack-royal-marble',
  'com.rechess.pack_royal_marble': 'pack-royal-marble',
  'pack-midnight-neon': 'pack-midnight-neon',
  rechess_pack_midnight_neon: 'pack-midnight-neon',
  'com.rechess.pack_midnight_neon': 'pack-midnight-neon',
  're:chess club — lifetime pass': 'club-pass-lifetime',
  're:chess club - lifetime pass': 'club-pass-lifetime',
  're:chess club': 'club-pass-lifetime',
  'complete cosmetics vault': 'cosmetics-vault-lifetime',
  'cosmetics vault': 'cosmetics-vault-lifetime',
  'cozy cabin style pack': 'pack-cozy-cabin',
  'tournament pro style pack': 'pack-tournament-pro',
  'royal marble style pack': 'pack-royal-marble',
  'midnight neon style pack': 'pack-midnight-neon',
}

// Server-authoritative Blueprint Coin prices mirroring src/config/cosmetics.ts
export const COSMETIC_CATALOG_PRICES: Record<CosmeticCategory, Record<string, number>> = {
  skin: {
    staunton: 0,
    'newspaper-ink': 90,
    minimal: 100,
    blueprint: 120,
    dubrovnik: 130,
    bauhaus: 140,
    'retro-arcade': 150,
    'ebony-boxwood': 160,
    rosewood: 170,
    'copper-patina': 180,
    neon: 220,
    'carved-ivory': 240,
    sakura: 260,
    glacier: 280,
    'marble-onyx': 300,
    chrome: 320,
    'obsidian-gold': 340,
    'sensei-jade': 0,
    'crystal-glass': 390,
    'molten-lava': 420,
    holographic: 450,
  },
  board: {
    'emerald-club': 0,
    'architect-cyan': 0,
    'lichess-classic': 0,
    'newspaper-print': 90,
    'desert-dunes': 100,
    'tournament-blue': 120,
    'broadcast-slate': 130,
    'classic-walnut': 140,
    'dubrovnik-maple': 150,
    'forest-moss': 160,
    'coral-reef': 165,
    'frost-marble': 175,
    'royal-mahogany': 180,
    'marble-tournament': 240,
    'obsidian-gold': 250,
    'sakura-garden': 260,
    'midnight-neon': 280,
    'carrara-marble': 300,
    'glass-arena': 320,
    'dojo-tatami': 0,
    'volcanic-basalt': 390,
    'cyber-grid': 440,
  },
  vfx: {
    'emerald-snap': 0,
    'rose-bloom': 110,
    'gold-spark': 130,
    'frost-nova': 150,
    'cyber-pulse': 170,
    'solar-flare': 220,
    'void-violet': 250,
    'prism-burst': 350,
  },
  environment: {
    studio: 0,
    'rainy-cafe': 95,
    'open-meadow': 120,
    'golden-hour': 140,
    'zen-garden': 150,
    'cozy-library': 165,
    'ocean-pavilion': 220,
    'arctic-dawn': 260,
    'neon-city': 290,
    'deep-cosmos': 400,
  },
}

const CATEGORY_TO_USER_FIELD: Record<CosmeticCategory, string> = {
  skin: 'unlockedSkins',
  board: 'unlockedBoards',
  vfx: 'unlockedVfx',
  environment: 'unlockedEnvironments',
}

// ============================================================================
// Cryptographic & Validation Helpers
// ============================================================================

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false
  }
  return crypto.timingSafeEqual(bufA, bufB)
}

export function verifyHmacSha256Hex(
  payload: Buffer | string,
  expectedSignatureHex: string,
  secret: string
): boolean {
  if (!secret || !expectedSignatureHex) return false
  const normalizedHex = expectedSignatureHex.trim().toLowerCase().replace(/^sha256=/, '')
  if (!/^[0-9a-f]{64}$/.test(normalizedHex)) return false

  const computedHex = crypto.createHmac('sha256', secret).update(payload).digest('hex')
  const a = Buffer.from(computedHex, 'hex')
  const b = Buffer.from(normalizedHex, 'hex')
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

function verifyPaddleSignature(
  rawBody: Buffer | string,
  paddleSignatureHeader: string,
  secret: string
): boolean {
  if (!secret || !paddleSignatureHeader) return false
  const parts = paddleSignatureHeader.split(';').map((p) => p.trim())
  let ts = ''
  let h1 = ''
  for (const part of parts) {
    const [k, v] = part.split('=')
    if (k === 'ts' && v) ts = v
    if (k === 'h1' && v) h1 = v
  }
  if (!ts || !h1) return false
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody
  return verifyHmacSha256Hex(`${ts}:${bodyStr}`, h1, secret)
}

function resolveAllowedSku(rawProductId: unknown): MonetizationSkuId | null {
  if (typeof rawProductId !== 'string') return null
  const clean = rawProductId.trim().toLowerCase()
  const mapped = STORE_PRODUCT_ID_ALIAS[clean]
  if (!mapped) return null
  const entry = SKU_ALLOWLIST[mapped]
  if (!entry || entry.maxPriceCents > MAX_PRICE_CENTS) return null
  return mapped
}

function sanitizeUid(rawUid: unknown): string | null {
  if (typeof rawUid !== 'string') return null
  const clean = rawUid.trim()
  if (!clean || clean.length > 128 || /[/.$]/.test(clean)) return null
  return clean
}

function sanitizeTxId(rawTxId: unknown): string | null {
  if (typeof rawTxId !== 'string') return null
  const clean = rawTxId.trim()
  if (!clean || clean.length > 160 || clean.includes('/')) return null
  return clean
}

function clampElo(val: number): number {
  if (!Number.isFinite(val)) return 800
  return Math.max(MIN_ELO, Math.min(MAX_ELO, Math.round(val)))
}

function mergeUniqueStrings(existing: unknown, additions: string[]): string[] {
  const base = Array.isArray(existing)
    ? existing.filter((x): x is string => typeof x === 'string')
    : []
  return Array.from(new Set([...base, ...additions]))
}

interface GrantEntitlementParams {
  uid: string
  skuId: MonetizationSkuId
  txId: string
  provider: string
  amountCents?: number
  rawPlatform?: string
}

/**
 * Atomically checks `processedTransactions/{txId}` idempotency and grants
 * server-authoritative entitlements on `users/{uid}` within a Firestore transaction.
 */
async function grantServerEntitlementAtomically(
  params: GrantEntitlementParams
): Promise<{ granted: boolean; idempotent: boolean; skuId: MonetizationSkuId }> {
  const skuEntry = SKU_ALLOWLIST[params.skuId]
  if (!skuEntry || skuEntry.maxPriceCents > MAX_PRICE_CENTS) {
    throw new Error(`SKU ${params.skuId} violates <= $4.99 allowlist`)
  }
  if (
    typeof params.amountCents === 'number' &&
    Number.isFinite(params.amountCents) &&
    params.amountCents > MAX_PRICE_CENTS
  ) {
    throw new Error(`Transaction amount ${params.amountCents}c exceeds $4.99 hard cap`)
  }

  const txRef = db.collection('processedTransactions').doc(params.txId)
  const userRef = db.collection('users').doc(params.uid)
  const nowIso = new Date().toISOString()

  return db.runTransaction(async (tx) => {
    const existingTx = await tx.get(txRef)
    if (existingTx.exists) {
      return { granted: false, idempotent: true, skuId: params.skuId }
    }

    const userSnap = await tx.get(userRef)
    const userData = (userSnap.exists ? userSnap.data() : {}) as Record<string, unknown>
    const currentEnt = (userData.entitlements ?? {}) as Record<string, unknown>

    const existingOwnedPacks = Array.isArray(currentEnt.ownedPacks)
      ? currentEnt.ownedPacks.filter((p): p is MonetizationSkuId => typeof p === 'string' && p in SKU_ALLOWLIST)
      : []

    const nextHasClubPass =
      Boolean(currentEnt.hasClubPass) || params.skuId === 'club-pass-lifetime'
    const nextHasCosmeticsVault =
      Boolean(currentEnt.hasCosmeticsVault) || params.skuId === 'cosmetics-vault-lifetime'
    const alreadyOwnedPack = existingOwnedPacks.includes(params.skuId)
    const nextOwnedPacks =
      skuEntry.category === 'style-pack' && !alreadyOwnedPack
        ? [...existingOwnedPacks, params.skuId]
        : existingOwnedPacks

    const existingPurchasedAt =
      currentEnt.purchasedAt && typeof currentEnt.purchasedAt === 'object'
        ? { ...(currentEnt.purchasedAt as Record<string, string>) }
        : {}
    if (!existingPurchasedAt[params.skuId]) {
      existingPurchasedAt[params.skuId] = nowIso
    }

    const nextEntitlements = {
      hasClubPass: nextHasClubPass,
      hasCosmeticsVault: nextHasCosmeticsVault,
      ownedPacks: nextOwnedPacks,
      purchasedAt: existingPurchasedAt,
      provider: params.provider,
      updatedAt: nowIso,
    }

    const userUpdate: Record<string, unknown> = {
      entitlements: nextEntitlements,
      verifiedPurchases: FieldValue.arrayUnion({
        txId: params.txId,
        skuId: params.skuId,
        provider: params.provider,
        platform: params.rawPlatform ?? params.provider,
        amountCents: params.amountCents ?? skuEntry.maxPriceCents,
        verifiedAt: nowIso,
      }),
    }

    // Grant Style Pack cosmetics + bonus coins once (idempotent)
    if (skuEntry.packContents && !alreadyOwnedPack) {
      const currentCoins =
        typeof userData.coins === 'number' && Number.isFinite(userData.coins)
          ? Math.max(0, Math.round(userData.coins))
          : 500
      const nextCoins = currentCoins + skuEntry.packContents.bonusCoins
      userUpdate.coins = nextCoins
      userUpdate.serverWallet = {
        coins: nextCoins,
        updatedAt: nowIso,
      }
      userUpdate.unlockedSkins = mergeUniqueStrings(
        userData.unlockedSkins,
        skuEntry.packContents.skins
      )
      userUpdate.unlockedBoards = mergeUniqueStrings(
        userData.unlockedBoards,
        skuEntry.packContents.boards
      )
      userUpdate.unlockedVfx = mergeUniqueStrings(
        userData.unlockedVfx,
        skuEntry.packContents.vfx
      )
      userUpdate.unlockedEnvironments = mergeUniqueStrings(
        userData.unlockedEnvironments,
        skuEntry.packContents.environments
      )
    }

    // Grant all cosmetics when Cosmetics Vault is unlocked
    if (params.skuId === 'cosmetics-vault-lifetime') {
      userUpdate.unlockedSkins = mergeUniqueStrings(
        userData.unlockedSkins,
        Object.keys(COSMETIC_CATALOG_PRICES.skin)
      )
      userUpdate.unlockedBoards = mergeUniqueStrings(
        userData.unlockedBoards,
        Object.keys(COSMETIC_CATALOG_PRICES.board)
      )
      userUpdate.unlockedVfx = mergeUniqueStrings(
        userData.unlockedVfx,
        Object.keys(COSMETIC_CATALOG_PRICES.vfx)
      )
      userUpdate.unlockedEnvironments = mergeUniqueStrings(
        userData.unlockedEnvironments,
        Object.keys(COSMETIC_CATALOG_PRICES.environment)
      )
    }

    tx.set(userRef, userUpdate, { merge: true })
    tx.set(txRef, {
      txId: params.txId,
      uid: params.uid,
      skuId: params.skuId,
      provider: params.provider,
      amountCents: params.amountCents ?? skuEntry.maxPriceCents,
      processedAt: nowIso,
    })

    return { granted: true, idempotent: false, skuId: params.skuId }
  })
}

// ============================================================================
// 1. verifyPurchaseWebhook (RevenueCat + Lemon Squeezy + Paddle)
// ============================================================================

function detectWebhookProvider(
  queryProvider: unknown,
  headers: Record<string, string | string[] | undefined>
): WebhookProvider | null {
  const q = typeof queryProvider === 'string' ? queryProvider.toLowerCase() : ''
  if (q === 'revenuecat' || q === 'lemonsqueezy' || q === 'paddle') {
    return q
  }
  if (headers['paddle-signature']) return 'paddle'
  if (headers['x-signature']) return 'lemonsqueezy'
  if (headers['x-revenuecat-signature'] || headers.authorization) return 'revenuecat'
  return null
}

function getHeaderString(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const val = headers[name.toLowerCase()]
  if (Array.isArray(val)) return val[0] ?? ''
  return typeof val === 'string' ? val : ''
}

export const verifyPurchaseWebhook = onRequest({ cors: false }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' })
    return
  }

  const provider = detectWebhookProvider(req.query.provider, req.headers)
  if (!provider) {
    res.status(400).json({ error: 'Unknown payment webhook provider' })
    return
  }

  const rawBody: Buffer =
    Buffer.isBuffer(req.rawBody) && req.rawBody.length > 0
      ? req.rawBody
      : Buffer.from(JSON.stringify(req.body ?? {}), 'utf8')

  // Verify cryptographic signature using crypto.timingSafeEqual
  if (provider === 'lemonsqueezy') {
    const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET ?? ''
    const signature = getHeaderString(req.headers, 'x-signature')
    if (!verifyHmacSha256Hex(rawBody, signature, secret)) {
      res.status(401).json({ error: 'Invalid Lemon Squeezy HMAC signature' })
      return
    }
  } else if (provider === 'paddle') {
    const secret = process.env.PADDLE_WEBHOOK_SECRET ?? ''
    const signature = getHeaderString(req.headers, 'paddle-signature')
    if (!verifyPaddleSignature(rawBody, signature, secret)) {
      res.status(401).json({ error: 'Invalid Paddle HMAC signature' })
      return
    }
  } else if (provider === 'revenuecat') {
    const secret = process.env.REVENUECAT_WEBHOOK_SECRET ?? ''
    const hmacSig = getHeaderString(req.headers, 'x-revenuecat-signature')
    const authHeader = getHeaderString(req.headers, 'authorization')
    const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim()
    const validHmac = hmacSig ? verifyHmacSha256Hex(rawBody, hmacSig, secret) : false
    const validBearer = secret && bearerToken ? timingSafeCompareStrings(bearerToken, secret) : false
    if (!validHmac && !validBearer) {
      res.status(401).json({ error: 'Invalid RevenueCat webhook authorization' })
      return
    }
  }

  const body = (req.body ?? {}) as Record<string, unknown>

  // Extract provider-specific fields
  let uid: string | null = null
  let skuId: MonetizationSkuId | null = null
  let txId: string | null = null
  let amountCents: number | undefined

  if (provider === 'revenuecat') {
    const event = (body.event ?? {}) as Record<string, unknown>
    const eventType = String(event.type ?? '')
    const grantableTypes = new Set([
      'INITIAL_PURCHASE',
      'NON_RENEWING_PURCHASE',
      'PRODUCT_CHANGE',
      'UNCANCELLATION',
    ])
    if (!grantableTypes.has(eventType)) {
      res.status(200).json({ ok: true, ignored: eventType || 'non-purchase-event' })
      return
    }
    uid = sanitizeUid(event.app_user_id)
    skuId = resolveAllowedSku(event.product_id)
    txId = sanitizeTxId(event.transaction_id ?? event.id)
    // `event.price` in RevenueCat webhooks is pre-tax USD; only compare when currency is USD (or omitted -> USD)
    const rcCurrency = typeof event.currency === 'string' ? event.currency.toUpperCase() : 'USD'
    if (
      rcCurrency === 'USD' &&
      typeof event.price === 'number' &&
      Number.isFinite(event.price)
    ) {
      amountCents = Math.round(event.price * 100)
    }
  } else if (provider === 'lemonsqueezy') {
    const meta = (body.meta ?? {}) as Record<string, unknown>
    const eventName = String(meta.event_name ?? '')
    if (eventName !== 'order_created') {
      res.status(200).json({ ok: true, ignored: eventName || 'non-order-event' })
      return
    }
    const customData = (meta.custom_data ?? {}) as Record<string, unknown>
    const data = (body.data ?? {}) as Record<string, unknown>
    const attrs = (data.attributes ?? {}) as Record<string, unknown>
    const firstOrderItem = (attrs.first_order_item ?? {}) as Record<string, unknown>

    uid = sanitizeUid(customData.uid)
    skuId = resolveAllowedSku(
      customData.sku_id ?? firstOrderItem.variant_name ?? firstOrderItem.product_name
    )
    txId = sanitizeTxId(`ls_${String(data.id ?? '')}`)
    // Use pre-tax USD subtotal (`subtotal_usd` or `subtotal` when currency === 'USD') so VAT/sales tax on $4.99 is never rejected
    const lsCurrency = typeof attrs.currency === 'string' ? attrs.currency.toUpperCase() : 'USD'
    if (typeof attrs.subtotal_usd === 'number' && Number.isFinite(attrs.subtotal_usd)) {
      amountCents = Math.round(attrs.subtotal_usd)
    } else if (
      lsCurrency === 'USD' &&
      typeof attrs.subtotal === 'number' &&
      Number.isFinite(attrs.subtotal)
    ) {
      amountCents = Math.round(attrs.subtotal)
    }
  } else if (provider === 'paddle') {
    const eventType = String(body.event_type ?? '')
    if (eventType !== 'transaction.completed') {
      res.status(200).json({ ok: true, ignored: eventType || 'non-completed-event' })
      return
    }
    const data = (body.data ?? {}) as Record<string, unknown>
    const customData = (data.custom_data ?? {}) as Record<string, unknown>
    const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : []
    const firstPrice = (items[0]?.price ?? {}) as Record<string, unknown>
    const firstProduct = (items[0]?.product ?? {}) as Record<string, unknown>

    uid = sanitizeUid(customData.uid)
    skuId = resolveAllowedSku(
      customData.sku_id ?? firstPrice.name ?? firstProduct.name ?? firstPrice.id
    )
    txId = sanitizeTxId(`paddle_${String(data.id ?? '')}`)
    // Validate pre-tax subtotal only when transaction currency is USD so VAT/sales tax or JPY/EUR minor units don't false-reject
    const paddleCurrency =
      typeof data.currency_code === 'string' ? data.currency_code.toUpperCase() : 'USD'
    const details = (data.details ?? {}) as Record<string, unknown>
    const totals = (details.totals ?? {}) as Record<string, unknown>
    if (paddleCurrency === 'USD' && totals.subtotal !== undefined) {
      const parsed = Number(totals.subtotal)
      if (Number.isFinite(parsed)) amountCents = Math.round(parsed)
    }
  }

  if (!uid || !skuId || !txId) {
    res.status(400).json({
      error: 'Missing or disallowed uid, skuId (must be <= $4.99 allowlist), or txId',
    })
    return
  }

  if (amountCents !== undefined && amountCents > MAX_PRICE_CENTS) {
    res.status(400).json({ error: 'Pre-tax USD amount exceeds $4.99 ethical price cap' })
    return
  }

  try {
    const result = await grantServerEntitlementAtomically({
      uid,
      skuId,
      txId,
      provider,
      amountCents,
    })
    res.status(200).json({ ok: true, ...result })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process entitlement'
    res.status(500).json({ error: message })
  }
})

// ============================================================================
// 2. verifyMobileReceipt (Google Play Billing & Apple StoreKit 2)
// ============================================================================

interface VerifyMobileReceiptPayload {
  platform: MobilePlatform
  skuId: string
  receiptToken: string
  transactionId: string
}

async function verifyNativeReceiptWithStore(
  platform: MobilePlatform,
  skuId: MonetizationSkuId,
  receiptToken: string,
  uid: string
): Promise<{ verified: boolean; reason?: string }> {
  // Primary unified verification via RevenueCat REST API when configured
  const rcApiKey = process.env.REVENUECAT_SECRET_API_KEY
  if (rcApiKey) {
    const rcResp = await fetch(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`,
      {
        headers: {
          Authorization: `Bearer ${rcApiKey}`,
          'Content-Type': 'application/json',
        },
      }
    )
    if (!rcResp.ok) {
      return { verified: false, reason: `RevenueCat verification failed (${rcResp.status})` }
    }
    const json = (await rcResp.json()) as {
      subscriber?: { non_subscriptions?: Record<string, unknown[]> }
    }
    const nonSubs = json.subscriber?.non_subscriptions ?? {}
    const hasMatch = Object.keys(nonSubs).some((k) => resolveAllowedSku(k) === skuId)
    return hasMatch
      ? { verified: true }
      : { verified: false, reason: 'SKU not found in verified RevenueCat subscriber record' }
  }

  // Direct store verification endpoint hook (Google Play Developer API / App Store Server API)
  const verifierUrl =
    platform === 'android-play'
      ? process.env.GOOGLE_PLAY_VERIFIER_URL
      : process.env.APPLE_STOREKIT_VERIFIER_URL
  const verifierSecret =
    platform === 'android-play'
      ? process.env.GOOGLE_PLAY_VERIFIER_SECRET
      : process.env.APPLE_STOREKIT_VERIFIER_SECRET

  if (verifierUrl && verifierSecret) {
    const resp = await fetch(verifierUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${verifierSecret}`,
      },
      body: JSON.stringify({ platform, skuId, receiptToken, uid }),
    })
    if (!resp.ok) {
      return { verified: false, reason: `Store verifier rejected receipt (${resp.status})` }
    }
    const data = (await resp.json()) as { valid?: boolean }
    return data.valid ? { verified: true } : { verified: false, reason: 'Receipt invalid' }
  }

  return {
    verified: false,
    reason:
      'Store receipt verification credentials (REVENUECAT_SECRET_API_KEY or store verifier) are not configured on the server.',
  }
}

export const verifyMobileReceipt = onCall(async (request) => {
  const uid = sanitizeUid(request.auth?.uid)
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required to verify mobile receipts.')
  }

  const data = (request.data ?? {}) as Partial<VerifyMobileReceiptPayload>
  const platform = data.platform
  if (platform !== 'android-play' && platform !== 'ios-appstore') {
    throw new HttpsError('invalid-argument', 'platform must be android-play or ios-appstore.')
  }

  const skuId = resolveAllowedSku(data.skuId)
  if (!skuId) {
    throw new HttpsError('invalid-argument', 'Disallowed or unknown SKU.')
  }

  const receiptToken = typeof data.receiptToken === 'string' ? data.receiptToken.trim() : ''
  const txId = sanitizeTxId(`${platform}_${String(data.transactionId ?? '')}`)
  if (!receiptToken || receiptToken.length < 16 || !txId) {
    throw new HttpsError('invalid-argument', 'Valid receiptToken and transactionId are required.')
  }

  const verification = await verifyNativeReceiptWithStore(platform, skuId, receiptToken, uid)
  if (!verification.verified) {
    throw new HttpsError(
      'permission-denied',
      verification.reason ?? 'Mobile store receipt verification failed.'
    )
  }

  const result = await grantServerEntitlementAtomically({
    uid,
    skuId,
    txId,
    provider: platform === 'android-play' ? 'google-play' : 'apple-appstore',
    rawPlatform: platform,
  })

  return {
    ok: true,
    ...result,
  }
})

// ============================================================================
// 3. claimMatchReward (Server-Side chess.js Replay + 2x Club Pass Boost)
// ============================================================================

interface ClaimMatchRewardPayload {
  matchId: string
  movesSan: string[]
  startingFen?: string
  expectedTargetFen?: string
  mode?: 'puzzle' | 'daily' | 'story' | 'sabotage' | 'race' | 'coop' | 'tournament'
  baseRewardCoins?: number
  eloDelta?: number
}

export const claimMatchReward = onCall(async (request) => {
  const uid = sanitizeUid(request.auth?.uid)
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required to claim match rewards.')
  }

  const data = (request.data ?? {}) as Partial<ClaimMatchRewardPayload>
  const matchId = sanitizeTxId(data.matchId)
  if (!matchId) {
    throw new HttpsError('invalid-argument', 'A valid matchId is required.')
  }

  if (!Array.isArray(data.movesSan) || data.movesSan.length === 0 || data.movesSan.length > 400) {
    throw new HttpsError(
      'invalid-argument',
      'movesSan must be a non-empty array of between 1 and 400 SAN moves.'
    )
  }
  const movesSan: string[] = data.movesSan

  // Server-authoritative chess.js replay to verify every move is 100% legal
  let chess: Chess
  try {
    chess = data.startingFen ? new Chess(data.startingFen) : new Chess()
  } catch {
    throw new HttpsError('invalid-argument', 'Invalid startingFen supplied.')
  }

  for (let i = 0; i < movesSan.length; i++) {
    const san = movesSan[i]
    if (typeof san !== 'string' || san.trim().length === 0 || san.length > 16) {
      throw new HttpsError('invalid-argument', `Malformed SAN move at ply ${i + 1}.`)
    }
    try {
      const applied = chess.move(san.trim())
      if (!applied) {
        throw new HttpsError('invalid-argument', `Illegal chess move "${san}" at ply ${i + 1}.`)
      }
    } catch (err) {
      if (err instanceof HttpsError) throw err
      throw new HttpsError('invalid-argument', `Illegal chess move "${san}" at ply ${i + 1}.`)
    }
  }

  // Verify match completion: either chess game over, exact target FEN match, or >= 2 legal blueprint plies
  const finalFen = chess.fen()
  const targetFenMatched =
    typeof data.expectedTargetFen === 'string' &&
    data.expectedTargetFen.trim().length > 0 &&
    finalFen.split(' ')[0] === data.expectedTargetFen.trim().split(' ')[0]
  const isCompleted = chess.isGameOver() || targetFenMatched || movesSan.length >= 2

  if (!isCompleted) {
    throw new HttpsError(
      'failed-precondition',
      'Submitted game does not satisfy match completion requirements.'
    )
  }

  const rawBaseCoins =
    typeof data.baseRewardCoins === 'number' && Number.isFinite(data.baseRewardCoins)
      ? Math.round(data.baseRewardCoins)
      : 45
  const clampedBaseCoins = Math.max(1, Math.min(MAX_BASE_MATCH_REWARD_COINS, rawBaseCoins))
  const clampedEloDelta =
    typeof data.eloDelta === 'number' && Number.isFinite(data.eloDelta)
      ? Math.max(-40, Math.min(40, Math.round(data.eloDelta)))
      : 0

  const matchRef = db.collection('processedMatches').doc(matchId)
  const userRef = db.collection('users').doc(uid)
  const leaderboardRef = db.collection('leaderboard').doc(uid)
  const leaderboardEloRef = db.collection('leaderboard_elo').doc(uid)
  const nowIso = new Date().toISOString()

  return db.runTransaction(async (tx) => {
    const existingMatch = await tx.get(matchRef)
    if (existingMatch.exists) {
      throw new HttpsError('already-exists', 'Reward for this matchId has already been claimed.')
    }

    const userSnap = await tx.get(userRef)
    const userData = (userSnap.exists ? userSnap.data() : {}) as Record<string, unknown>
    const serverEntitlements = (userData.entitlements ?? {}) as Record<string, unknown>

    // Server-authoritative 2x boost ONLY if server entitlements.hasClubPass === true
    const hasServerClubPass = serverEntitlements.hasClubPass === true
    const multiplier = hasServerClubPass ? CLUB_COIN_MULTIPLIER : 1
    const awardedCoins = clampedBaseCoins * multiplier

    const currentCoins =
      typeof userData.coins === 'number' && Number.isFinite(userData.coins)
        ? Math.max(0, Math.round(userData.coins))
        : 500
    const nextCoins = currentCoins + awardedCoins

    const currentElo =
      typeof userData.competitiveElo === 'number' && Number.isFinite(userData.competitiveElo)
        ? clampElo(userData.competitiveElo)
        : 800
    const nextElo = clampElo(currentElo + clampedEloDelta)

    const currentPuzzles =
      typeof userData.puzzlesSolved === 'number' && Number.isFinite(userData.puzzlesSolved)
        ? Math.max(0, Math.round(userData.puzzlesSolved))
        : 0
    const currentSabotageWins =
      typeof userData.sabotageWins === 'number' && Number.isFinite(userData.sabotageWins)
        ? Math.max(0, Math.round(userData.sabotageWins))
        : 0
    const currentKarma =
      typeof userData.mentorKarma === 'number' && Number.isFinite(userData.mentorKarma)
        ? Math.max(0, Math.round(userData.mentorKarma))
        : 50

    const isSabotage = data.mode === 'sabotage'
    const nextPuzzles = isSabotage ? currentPuzzles : currentPuzzles + 1
    const nextSabotageWins = isSabotage ? currentSabotageWins + 1 : currentSabotageWins

    tx.set(
      userRef,
      {
        coins: nextCoins,
        competitiveElo: nextElo,
        puzzlesSolved: nextPuzzles,
        sabotageWins: nextSabotageWins,
        serverWallet: {
          coins: nextCoins,
          updatedAt: nowIso,
        },
      },
      { merge: true }
    )

    const leaderboardPayload = {
      uid,
      displayName:
        typeof userData.displayName === 'string' && userData.displayName.trim()
          ? userData.displayName.trim().slice(0, 40)
          : 'Blueprint Architect',
      elo: nextElo,
      eloSource: typeof userData.eloSource === 'string' ? userData.eloSource : 'uncalibrated',
      puzzlesSolved: nextPuzzles,
      sabotageWins: nextSabotageWins,
      mentorKarma: currentKarma,
      updatedAt: nowIso,
    }

    tx.set(leaderboardRef, leaderboardPayload, { merge: true })
    tx.set(leaderboardEloRef, leaderboardPayload, { merge: true })

    tx.set(matchRef, {
      matchId,
      uid,
      mode: data.mode ?? 'puzzle',
      plyCount: movesSan.length,
      finalFen,
      baseRewardCoins: clampedBaseCoins,
      multiplier,
      awardedCoins,
      claimedAt: nowIso,
    })

    return {
      ok: true,
      matchId,
      awardedCoins,
      multiplier,
      coins: nextCoins,
      competitiveElo: nextElo,
      finalFen,
    }
  })
})

// ============================================================================
// 4. purchaseCosmeticWithCoins (Server-Authoritative Coin Deduction)
// ============================================================================

interface PurchaseCosmeticPayload {
  category: CosmeticCategory
  itemId: string
}

export const purchaseCosmeticWithCoins = onCall(async (request) => {
  const uid = sanitizeUid(request.auth?.uid)
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required to purchase cosmetics.')
  }

  const data = (request.data ?? {}) as Partial<PurchaseCosmeticPayload>
  const category = data.category
  if (
    category !== 'skin' &&
    category !== 'board' &&
    category !== 'vfx' &&
    category !== 'environment'
  ) {
    throw new HttpsError('invalid-argument', 'Invalid cosmetic category.')
  }

  const itemId = typeof data.itemId === 'string' ? data.itemId.trim() : ''
  const categoryCatalog = COSMETIC_CATALOG_PRICES[category]
  if (!itemId || !Object.prototype.hasOwnProperty.call(categoryCatalog, itemId)) {
    throw new HttpsError('not-found', `Cosmetic item "${itemId}" not found in ${category} catalog.`)
  }

  const catalogPrice = categoryCatalog[itemId]
  const unlockField = CATEGORY_TO_USER_FIELD[category]
  const userRef = db.collection('users').doc(uid)
  const nowIso = new Date().toISOString()

  return db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef)
    const userData = (userSnap.exists ? userSnap.data() : {}) as Record<string, unknown>
    const entitlements = (userData.entitlements ?? {}) as Record<string, unknown>
    const hasVault = entitlements.hasCosmeticsVault === true

    const currentUnlocked = Array.isArray(userData[unlockField])
      ? (userData[unlockField] as unknown[]).filter((x): x is string => typeof x === 'string')
      : []

    const currentCoins =
      typeof userData.coins === 'number' && Number.isFinite(userData.coins)
        ? Math.max(0, Math.round(userData.coins))
        : 0

    if (currentUnlocked.includes(itemId)) {
      return {
        ok: true,
        alreadyOwned: true,
        itemId,
        category,
        coins: currentCoins,
      }
    }

    const effectiveCost = hasVault ? 0 : catalogPrice
    if (currentCoins < effectiveCost) {
      throw new HttpsError(
        'failed-precondition',
        `Insufficient Blueprint Coins: need ${effectiveCost}, have ${currentCoins}.`
      )
    }

    const nextCoins = currentCoins - effectiveCost
    const nextUnlocked = [...currentUnlocked, itemId]

    tx.set(
      userRef,
      {
        coins: nextCoins,
        [unlockField]: nextUnlocked,
        serverWallet: {
          coins: nextCoins,
          updatedAt: nowIso,
        },
      },
      { merge: true }
    )

    return {
      ok: true,
      alreadyOwned: false,
      itemId,
      category,
      chargedCoins: effectiveCost,
      coins: nextCoins,
    }
  })
})
