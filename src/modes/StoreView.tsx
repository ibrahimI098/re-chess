import { Chess, type Square } from 'chess.js'
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Coins,
  Crown,
  ExternalLink,
  Eye,
  HeartHandshake,
  Lock,
  Palette,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { ChessBoardView } from '../components/ChessBoardView'
import { Toast } from '../components/Toast'
import { ViewModeToggle } from '../components/ViewModeToggle'
import { ChessPieceSvg } from '../components/pieces/ChessPieceSvg'
import {
  BOARD_THEMES,
  ENVIRONMENTS,
  PIECE_SKINS,
  VFX_EFFECTS,
  getBoardTheme,
  getEnvironment,
  getPieceSkin,
  getVfxConfig,
} from '../config/cosmetics'
import {
  formatUsdCents,
  getEffectivePriceCents,
  getProductById,
} from '../config/monetization'
import { RARITY_META } from '../config/rarity'
import { getSurfaceOverlayStyle } from '../config/surfaces'
import {
  detectBillingPlatform,
  isLiveCheckoutConfigured,
  isPreviewUnlockAllowed,
  launchCheckoutOrPreview,
  restorePurchases,
} from '../services/monetizationService'
import type {
  BoardThemeId,
  BoardViewMode,
  CosmeticRarity,
  EnvironmentId,
  MonetizationSkuId,
  PieceSkinId,
  PlayerEntitlements,
  PlayerProfile,
  TargetCellSpec,
  VfxId,
} from '../types/game'

type StoreCategory = 'pieces' | 'boards' | 'fx' | 'environments'
type FilterMode = 'all' | 'owned' | 'locked'
type SortMode = 'rarity' | 'price'

interface CuratedStyleSet {
  id: string
  skuId: MonetizationSkuId
  name: string
  tagline: string
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  environmentId: EnvironmentId
  swatchFrom: string
  swatchTo: string
  accentHex: string
}

const CURATED_STYLE_SETS: CuratedStyleSet[] = [
  {
    id: 'cozy-cabin',
    skuId: 'pack-cozy-cabin',
    name: 'Cozy Cabin',
    tagline: 'Warm maple, sculpted Dubrovnik & fireside study',
    skinId: 'dubrovnik',
    boardThemeId: 'dubrovnik-maple',
    vfxId: 'gold-spark',
    environmentId: 'cozy-library',
    swatchFrom: '#e9d3b0',
    swatchTo: '#7b4f2b',
    accentHex: '#f59e0b',
  },
  {
    id: 'tournament-pro',
    skuId: 'pack-tournament-pro',
    name: 'Tournament Pro',
    tagline: 'Crisp club walnut & weighted boxwood precision',
    skinId: 'ebony-boxwood',
    boardThemeId: 'lichess-classic',
    vfxId: 'emerald-snap',
    environmentId: 'studio',
    swatchFrom: '#f0d9b5',
    swatchTo: '#b58863',
    accentHex: '#81b64c',
  },
  {
    id: 'midnight-neon',
    skuId: 'pack-midnight-neon',
    name: 'Midnight Neon',
    tagline: 'Synthwave skyline & luminous arcade lock-in',
    skinId: 'neon',
    boardThemeId: 'midnight-neon',
    vfxId: 'cyber-pulse',
    environmentId: 'neon-city',
    swatchFrom: '#1e293b',
    swatchTo: '#0f172a',
    accentHex: '#38bdf8',
  },
  {
    id: 'royal-marble',
    skuId: 'pack-royal-marble',
    name: 'Royal Marble',
    tagline: 'Carved onyx marble beside a sunlit sea pavilion',
    skinId: 'marble-onyx',
    boardThemeId: 'marble-tournament',
    vfxId: 'prism-burst',
    environmentId: 'ocean-pavilion',
    swatchFrom: '#e7e5e4',
    swatchTo: '#57534e',
    accentHex: '#c084fc',
  },
]

const RARITY_ORDER: Record<CosmeticRarity, number> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
}

interface StoreViewProps {
  profile: PlayerProfile
  onBuyOrEquipSkin: (id: PieceSkinId, price: number) => void
  onBuyOrEquipBoard: (id: BoardThemeId, price: number) => void
  onBuyOrEquipVfx: (id: VfxId, price: number) => void
  onBuyOrEquipEnvironment: (id: EnvironmentId, price: number) => void
  onChangeViewMode: (mode: BoardViewMode) => void
  entitlements?: PlayerEntitlements
  onGrantEntitlement?: (
    skuId: MonetizationSkuId,
    provider?: PlayerEntitlements['provider']
  ) => void
  onRestoreEntitlements?: (entitlements: PlayerEntitlements) => void
  onOpenLegal?: (tab: 'pledge' | 'privacy' | 'terms') => void
}

export function StoreView({
  profile,
  onBuyOrEquipSkin,
  onBuyOrEquipBoard,
  onBuyOrEquipVfx,
  onBuyOrEquipEnvironment,
  onChangeViewMode,
  entitlements,
  onGrantEntitlement,
  onRestoreEntitlements,
  onOpenLegal,
}: StoreViewProps) {
  const activeEntitlements = entitlements ?? profile.entitlements
  const liveCheckoutReady = useMemo(() => isLiveCheckoutConfigured(), [])
  const previewUnlockAllowed = useMemo(() => isPreviewUnlockAllowed(), [])
  const billingPlatform = useMemo(() => detectBillingPlatform(), [])
  const billingPlatformLabel =
    billingPlatform === 'android-play'
      ? 'Google Play'
      : billingPlatform === 'ios-appstore'
        ? 'Apple App Store'
        : 'Web'
  const [restoringPurchases, setRestoringPurchases] = useState(false)
  const [activeCategory, setActiveCategory] = useState<StoreCategory>('pieces')
  const [filterMode, setFilterMode] = useState<FilterMode>('all')
  const [sortMode, setSortMode] = useState<SortMode>('rarity')
  const [searchQuery, setSearchQuery] = useState('')
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(true)
  const [fxPulsing, setFxPulsing] = useState(false)
  const [fxResetTick, setFxResetTick] = useState(false)
  const fxTimerRef = useRef<number | null>(null)
  const fxResetTimerRef = useRef<number | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [activeStyleSetId, setActiveStyleSetId] = useState<string | null>(null)

  const [previewSelection, setPreviewSelection] = useState<{
    pieces?: PieceSkinId
    boards?: BoardThemeId
    fx?: VfxId
    environments?: EnvironmentId
  }>({})

  useEffect(() => {
    return () => {
      if (fxTimerRef.current !== null) window.clearTimeout(fxTimerRef.current)
      if (fxResetTimerRef.current !== null) window.clearTimeout(fxResetTimerRef.current)
    }
  }, [])

  const previewChess = useMemo(() => {
    const c = new Chess()
    const line = [
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bc4',
      'Bc5',
      'c3',
      'Nf6',
      'd4',
      'exd4',
      'cxd4',
    ]
    for (const san of line) {
      try {
        const res = c.move(san)
        if (!res) break
      } catch {
        break
      }
    }
    return c
  }, [])

  const previewTargetSpecs: TargetCellSpec[] = useMemo(
    () => [
      { square: 'c4', piece: 'b', color: 'w' },
      { square: 'f3', piece: 'n', color: 'w' },
    ],
    []
  )
  const previewMatched: Square[] = useMemo(() => ['c4', 'f3'], [])

  const previewSkinId = previewSelection.pieces ?? profile.equippedSkin
  const previewBoardId = previewSelection.boards ?? profile.equippedBoard
  const previewVfxId = previewSelection.fx ?? profile.equippedVfx
  const previewEnvId = previewSelection.environments ?? profile.equippedEnvironment

  const activeBoardForSwatch = getBoardTheme(previewBoardId)
  const previewVfxCfg = getVfxConfig(previewVfxId)

  const handleSelectCategory = (id: StoreCategory) => {
    soundEffects.playUiClick()
    setActiveCategory(id)
    if (id === 'environments' && profile.boardViewMode !== '3d') {
      onChangeViewMode('3d')
    }
  }

  const handlePreviewItem = (category: StoreCategory, id: string) => {
    soundEffects.playUiClick()
    setActiveStyleSetId(null)
    setPreviewSelection((prev) => ({
      ...prev,
      [category]: id,
    }))
    setMobilePreviewOpen(true)
  }

  const handleApplyCuratedSet = (set: CuratedStyleSet) => {
    soundEffects.playUiClick()
    setActiveStyleSetId(set.id)
    setPreviewSelection({
      pieces: set.skinId,
      boards: set.boardThemeId,
      fx: set.vfxId,
      environments: set.environmentId,
    })
    setMobilePreviewOpen(true)
    setToastMsg(`Previewing ${set.name} set (Pieces + Board + FX + 3D Scene)`)
  }

  const handleTestLockInFx = () => {
    soundEffects.playSnapMatch()
    setMobilePreviewOpen(true)
    if (fxTimerRef.current !== null) window.clearTimeout(fxTimerRef.current)
    if (fxResetTimerRef.current !== null) window.clearTimeout(fxResetTimerRef.current)

    // Briefly reset matchedSquares so both 2D & 3D lock-in bursts replay cleanly
    setFxResetTick(true)
    setFxPulsing(true)
    fxResetTimerRef.current = window.setTimeout(() => {
      setFxResetTick(false)
    }, 65)
    fxTimerRef.current = window.setTimeout(() => {
      setFxPulsing(false)
    }, 950)
  }

  const handleAction = (params: {
    category: StoreCategory
    id: string
    name: string
    price: number
    karmaRequired?: number
    unlocked: boolean
    equipped: boolean
  }) => {
    const { category, id, name, price, karmaRequired, unlocked, equipped } = params
    if (equipped) return

    setPreviewSelection((prev) => ({ ...prev, [category]: id }))

    const karmaMet = !karmaRequired || profile.mentorKarma >= karmaRequired
    if (!unlocked) {
      if (!karmaMet && karmaRequired) {
        soundEffects.playBlocked()
        setToastMsg(`Requires ${karmaRequired} Mentor Karma in Co-op or Academy`)
        return
      }
      if (profile.coins < price) {
        soundEffects.playBlocked()
        const needed = price - profile.coins
        setToastMsg(`Not enough coins (need ${needed})`)
        return
      }
    }

    if (unlocked) {
      soundEffects.playUiClick()
    } else {
      soundEffects.playSnapMatch()
    }

    if (category === 'pieces') onBuyOrEquipSkin(id as PieceSkinId, price)
    else if (category === 'boards') onBuyOrEquipBoard(id as BoardThemeId, price)
    else if (category === 'fx') onBuyOrEquipVfx(id as VfxId, price)
    else onBuyOrEquipEnvironment(id as EnvironmentId, price)

    setToastMsg(unlocked ? `Equipped ${name}` : `Unlocked ${name}!`)
  }

  const getCtaProps = (params: {
    price: number
    karmaRequired?: number
    unlocked: boolean
    equipped: boolean
  }) => {
    const { price, karmaRequired, unlocked, equipped } = params
    const karmaMet = !karmaRequired || profile.mentorKarma >= karmaRequired
    const canAfford = karmaMet && profile.coins >= price

    if (equipped) {
      return {
        label: 'Equipped',
        cls: 'bg-[#81b64c]/25 text-[#a3d160] border border-[#81b64c]',
        disabled: true,
        isCheck: true,
        isLock: false,
      }
    }
    if (unlocked) {
      return {
        label: 'Equip',
        cls: 'bg-[#21201d] hover:bg-[#3d3b38] text-white border border-[#4a4742]',
        disabled: false,
        isCheck: false,
        isLock: false,
      }
    }
    if (karmaRequired) {
      if (karmaMet) {
        return {
          label: 'Unlock Free with Karma!',
          cls: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
          disabled: false,
          isCheck: false,
          isLock: false,
        }
      }
      return {
        label: `Requires ${karmaRequired} Mentor Karma`,
        cls: 'bg-[#21201d] text-stone-400 border border-[#3d3b38] opacity-75',
        disabled: false,
        isCheck: false,
        isLock: true,
      }
    }
    return {
      label: `Unlock for ${price} Coins`,
      cls: canAfford
        ? 'bg-amber-400 hover:bg-amber-300 text-stone-950'
        : 'bg-[#21201d] text-stone-400 border border-[#3d3b38] opacity-75',
      disabled: false,
      isCheck: false,
      isLock: true,
    }
  }

  const rawItems = useMemo(() => {
    if (activeCategory === 'pieces') {
      return PIECE_SKINS.map((s) => ({
        category: 'pieces' as const,
        id: s.id,
        name: s.name,
        description: s.description,
        price: s.price,
        rarity: s.rarity,
        karmaRequired: s.karmaRequired,
        unlocked: profile.unlockedSkins.includes(s.id),
        equipped: profile.equippedSkin === s.id,
      }))
    }
    if (activeCategory === 'boards') {
      return BOARD_THEMES.map((b) => ({
        category: 'boards' as const,
        id: b.id,
        name: b.name,
        description: b.description,
        price: b.price,
        rarity: b.rarity,
        karmaRequired: b.karmaRequired,
        unlocked: profile.unlockedBoards.includes(b.id),
        equipped: profile.equippedBoard === b.id,
      }))
    }
    if (activeCategory === 'fx') {
      return VFX_EFFECTS.map((v) => ({
        category: 'fx' as const,
        id: v.id,
        name: v.name,
        description: v.description,
        price: v.price,
        rarity: v.rarity,
        karmaRequired: undefined,
        unlocked: profile.unlockedVfx.includes(v.id),
        equipped: profile.equippedVfx === v.id,
      }))
    }
    const unlockedEnvs = profile.unlockedEnvironments ?? ['studio']
    return ENVIRONMENTS.map((e) => ({
      category: 'environments' as const,
      id: e.id,
      name: e.name,
      description: e.description,
      price: e.price,
      rarity: e.rarity,
      karmaRequired: undefined,
      unlocked: unlockedEnvs.includes(e.id),
      equipped: (profile.equippedEnvironment ?? 'studio') === e.id,
    }))
  }, [activeCategory, profile])

  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const filtered = rawItems.filter((item) => {
      if (filterMode === 'owned' && !item.unlocked) return false
      if (filterMode === 'locked' && item.unlocked) return false
      if (query) {
        const haystack = `${item.name} ${item.description} ${item.rarity}`.toLowerCase()
        if (!haystack.includes(query)) return false
      }
      return true
    })
    return [...filtered].sort((a, b) => {
      if (sortMode === 'price') {
        return a.price - b.price || RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity]
      }
      return RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity] || a.price - b.price
    })
  }, [rawItems, filterMode, sortMode, searchQuery])

  const previewedMeta = useMemo(() => {
    if (activeCategory === 'pieces') {
      const s = getPieceSkin(previewSkinId)
      return {
        category: 'pieces' as const,
        id: s.id,
        name: s.name,
        rarity: s.rarity,
        price: s.price,
        karmaRequired: s.karmaRequired,
        unlocked: profile.unlockedSkins.includes(s.id),
        equipped: profile.equippedSkin === s.id,
      }
    }
    if (activeCategory === 'boards') {
      const b = getBoardTheme(previewBoardId)
      return {
        category: 'boards' as const,
        id: b.id,
        name: b.name,
        rarity: b.rarity,
        price: b.price,
        karmaRequired: b.karmaRequired,
        unlocked: profile.unlockedBoards.includes(b.id),
        equipped: profile.equippedBoard === b.id,
      }
    }
    if (activeCategory === 'fx') {
      const v = getVfxConfig(previewVfxId)
      return {
        category: 'fx' as const,
        id: v.id,
        name: v.name,
        rarity: v.rarity,
        price: v.price,
        karmaRequired: undefined,
        unlocked: profile.unlockedVfx.includes(v.id),
        equipped: profile.equippedVfx === v.id,
      }
    }
    const e = getEnvironment(previewEnvId)
    const unlockedEnvs = profile.unlockedEnvironments ?? ['studio']
    return {
      category: 'environments' as const,
      id: e.id,
      name: e.name,
      rarity: e.rarity,
      price: e.price,
      karmaRequired: undefined,
      unlocked: unlockedEnvs.includes(e.id),
      equipped: (profile.equippedEnvironment ?? 'studio') === e.id,
    }
  }, [
    activeCategory,
    previewSkinId,
    previewBoardId,
    previewVfxId,
    previewEnvId,
    profile,
  ])

  const previewCta = getCtaProps(previewedMeta)
  const previewRarity = RARITY_META[previewedMeta.rarity]

  const clubProduct = useMemo(() => getProductById('club-pass-lifetime'), [])
  const vaultProduct = useMemo(() => getProductById('cosmetics-vault-lifetime'), [])
  const clubPrice = useMemo(
    () => getEffectivePriceCents('club-pass-lifetime', activeEntitlements),
    [activeEntitlements]
  )
  const vaultPrice = useMemo(
    () => getEffectivePriceCents('cosmetics-vault-lifetime', activeEntitlements),
    [activeEntitlements]
  )

  const handleRestorePurchases = async () => {
    if (restoringPurchases) return
    soundEffects.playUiClick()
    setRestoringPurchases(true)
    try {
      const result = await restorePurchases(profile.uid)
      if (result.entitlements) {
        onRestoreEntitlements?.(result.entitlements)
      }
      if (result.restored) {
        soundEffects.playCoinClaim()
      }
      setToastMsg(result.message)
    } catch {
      setToastMsg('Could not reach Re:Chess cloud right now. Please try again in a moment.')
    } finally {
      setRestoringPurchases(false)
    }
  }

  const handlePurchaseSku = (skuId: MonetizationSkuId) => {
    const product = getProductById(skuId)
    const priceInfo = getEffectivePriceCents(skuId, activeEntitlements)
    if (priceInfo.alreadyOwned) {
      soundEffects.playUiClick()
      setToastMsg(`${product.shortName} is already owned forever!`)
      return
    }

    const launch = launchCheckoutOrPreview(skuId, profile.uid)
    if (launch.mode === 'live-redirect') {
      soundEffects.playUiClick()
      setToastMsg(`Opening secure checkout for ${product.shortName} (${formatUsdCents(priceInfo.priceCents)})...`)
      return
    }

    if (!previewUnlockAllowed) {
      soundEffects.playBlocked()
      setToastMsg(
        `Server-verified checkout is required on ${billingPlatformLabel}. Sign in or tap Restore Purchases to sync your account.`
      )
      return
    }

    soundEffects.playCoinClaim()
    onGrantEntitlement?.(skuId, 'preview-local')
    setToastMsg(`Unlocked ${product.shortName} (Local Preview)!`)
  }

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rc-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#81b64c]" />
            Cosmetics Workshop
          </h2>
          <p className="text-xs text-stone-400">
            100% Fair · Zero Pay-to-Win. Tap any item to preview it live in 2D or 3D before unlocking!
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold">
            <Coins className="w-4 h-4" />
            Balance: {profile.coins} Blueprint Coins
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold">
            <Award className="w-4 h-4" />
            Mentor Karma: {profile.mentorKarma}
          </div>
        </div>
      </div>

      {/* Supporter & Lifetime Unlocks (All <= $4.99 · No Subscriptions · 0 Ads) */}
      <div
        data-testid="store-supporter-section"
        className="rc-card p-4 sm:p-5 space-y-3.5 border-amber-400/30 bg-gradient-to-br from-[#302e2b] via-[#2b2926] to-[#242320]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Crown className="w-4 h-4 text-amber-300 shrink-0" />
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                Supporter &amp; Lifetime Unlocks
              </h3>
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#81b64c]/20 border border-[#81b64c]/50 text-[#a3d160]">
                All ≤ $4.99 · No Subscriptions · 0 Ads
              </span>
              {!previewUnlockAllowed && (
                <span
                  data-testid="store-server-verified-badge"
                  className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-200"
                >
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  Server-Verified Account Sync (Web · iOS · Android)
                </span>
              )}
            </div>
            <p className="text-xs text-stone-300 leading-relaxed">
              No subscriptions. No ads. Nothing over $4.99. Everything gameplay-related is free forever.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="store-restore-purchases-btn"
              disabled={restoringPurchases}
              onClick={handleRestorePurchases}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-stone-200 text-xs font-bold transition cursor-pointer disabled:opacity-60 shrink-0"
            >
              <RotateCcw
                className={`w-3.5 h-3.5 text-amber-300 shrink-0 ${restoringPurchases ? 'animate-spin' : ''}`}
              />
              {restoringPurchases ? 'Restoring...' : 'Restore Purchases'}
            </button>

            <button
              type="button"
              data-testid="store-fair-play-pledge-btn"
              onClick={() => {
                soundEffects.playUiClick()
                if (onOpenLegal) {
                  onOpenLegal('pledge')
                } else {
                  setToastMsg(
                    '100% Fair Play Pledge: Zero ads, zero subscriptions, nothing over $4.99, and all gameplay is free forever.'
                  )
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-emerald-400/35 text-emerald-200 text-xs font-bold transition cursor-pointer shrink-0"
            >
              <HeartHandshake className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              100% Fair Play Pledge
            </button>
          </div>
        </div>

        {/* 2-Card Flagship Banner: Re:Chess Club Lifetime + Complete Cosmetics Vault */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            {
              product: clubProduct,
              priceInfo: clubPrice,
              accent: 'amber' as const,
              testId: 'sku-card-club-pass-lifetime',
            },
            {
              product: vaultProduct,
              priceInfo: vaultPrice,
              accent: 'emerald' as const,
              testId: 'sku-card-cosmetics-vault-lifetime',
            },
          ].map(({ product, priceInfo, accent, testId }) => {
            const isOwned = priceInfo.alreadyOwned
            const effectiveLabel = formatUsdCents(priceInfo.priceCents)
            const baseLabel = formatUsdCents(priceInfo.basePriceCents)
            const savingsLabel = formatUsdCents(priceInfo.discountCents)
            const hasClubDiscount =
              product.id === 'cosmetics-vault-lifetime' &&
              !isOwned &&
              Boolean(activeEntitlements?.hasClubPass) &&
              priceInfo.discountCents > 0

            return (
              <div
                key={product.id}
                data-testid={testId}
                className={`rounded-xl p-4 border flex flex-col justify-between gap-3 ${
                  isOwned
                    ? 'bg-[#21201d] border-[#81b64c]/60'
                    : accent === 'amber'
                      ? 'bg-[#21201d] border-amber-400/40'
                      : 'bg-[#21201d] border-emerald-400/35'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-white">
                          {product.name}
                        </span>
                        {product.badge && (
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                              accent === 'amber'
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                                : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                            }`}
                          >
                            {product.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-stone-400 mt-0.5 leading-snug">
                        {product.tagline}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      {isOwned ? (
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#a3d160]">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Owned Forever ✓
                        </span>
                      ) : (
                        <div className="flex flex-col items-end">
                          <div className="flex items-baseline gap-1.5">
                            {priceInfo.discountCents > 0 && (
                              <span className="text-xs font-mono line-through text-stone-500">
                                {baseLabel}
                              </span>
                            )}
                            <span className="text-base font-black text-white tabular-nums">
                              {effectiveLabel}
                            </span>
                          </div>
                          <span className="text-[10px] text-stone-400">one-time</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {!isOwned && priceInfo.discountCents > 0 && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#81b64c]/15 border border-[#81b64c]/45 text-[#a3d160] text-[11px] font-bold">
                      <Sparkles className="w-3 h-3 shrink-0" />
                      {hasClubDiscount
                        ? `Club Member Discount: ${effectiveLabel} (Save ${savingsLabel})`
                        : `${priceInfo.discountReason ?? 'Loyalty Credit'}: ${effectiveLabel} (Save ${savingsLabel})`}
                    </div>
                  )}

                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 pt-0.5">
                    {product.perks.map((perk) => (
                      <li
                        key={perk}
                        className="text-[11px] text-stone-300 flex items-start gap-1.5 leading-snug"
                      >
                        <Check className="w-3 h-3 text-[#81b64c] shrink-0 mt-0.5" />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isOwned}
                  data-testid={`purchase-btn-${product.id}`}
                  onClick={() => handlePurchaseSku(product.id)}
                  className={`w-full min-h-[42px] px-4 py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
                    isOwned
                      ? 'bg-[#81b64c]/20 text-[#a3d160] border border-[#81b64c]/60 cursor-default'
                      : accent === 'amber'
                        ? 'bg-amber-400 hover:bg-amber-300 text-stone-950 cursor-pointer'
                        : 'bg-[#81b64c] hover:bg-[#95bb4a] text-white cursor-pointer'
                  }`}
                >
                  {isOwned ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Owned Forever ✓
                    </>
                  ) : liveCheckoutReady ? (
                    <>
                      <ExternalLink className="w-3.5 h-3.5" />
                      Unlock Forever ({effectiveLabel})
                    </>
                  ) : !previewUnlockAllowed ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Server-Verified Checkout ({effectiveLabel})
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Preview Unlock ({effectiveLabel})
                    </>
                  )}
                </button>
              </div>
            )
          })}
        </div>

        {/* Cross-Platform Account Sync Note */}
        <div
          data-testid="store-cross-platform-sync-note"
          className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#3d3b38]/60 text-[11px] text-stone-400"
        >
          <span className="inline-flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5 text-[#81b64c] shrink-0" />
            One Re:Chess Account — purchases &amp; progress sync automatically across Web, Google Play, and Apple App Store.
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#21201d] border border-[#3d3b38] text-stone-300 shrink-0">
            Storefront: {billingPlatformLabel}
          </span>
        </div>
      </div>

      {/* 1-Tap Curated Style Packs (Live Preview + One-Time Pack Unlock $1.99-$2.49) */}
      <div
        data-testid="store-curated-sets"
        className="rc-card p-3.5 sm:p-4 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <h3 className="text-xs sm:text-sm font-extrabold text-white">
              1-Tap Curated Style Packs ($1.99–$2.49)
            </h3>
          </div>
          <span className="text-[11px] text-stone-400">
            Preview Pieces + Board + FX + 3D Scene together · Pack purchases credit toward Vault
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {CURATED_STYLE_SETS.map((set) => {
            const active = activeStyleSetId === set.id
            const packPrice = getEffectivePriceCents(set.skuId, activeEntitlements)
            const packOwned = packPrice.alreadyOwned
            const packPriceLabel = formatUsdCents(packPrice.priceCents)

            return (
              <div
                key={set.id}
                className={`rounded-xl p-2.5 border transition flex flex-col justify-between gap-2 ${
                  active
                    ? 'bg-[#81b64c]/18 border-[#81b64c] ring-1 ring-[#81b64c]/40'
                    : 'bg-[#21201d] border-[#3d3b38] hover:border-stone-500'
                }`}
              >
                <button
                  type="button"
                  data-testid={`curated-set-${set.id}`}
                  onClick={() => handleApplyCuratedSet(set)}
                  className="text-left w-full flex items-center gap-2.5 cursor-pointer"
                >
                  <div
                    style={{
                      background: `linear-gradient(135deg, ${set.swatchFrom} 0%, ${set.swatchTo} 100%)`,
                      boxShadow: `inset 0 0 0 2px ${set.accentHex}88`,
                    }}
                    className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center shadow-inner"
                  >
                    <ChessPieceSvg
                      piece="n"
                      color="w"
                      skinId={set.skinId}
                      className="w-7 h-7"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-white truncate">
                        {set.name}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-[#a3d160] shrink-0" />}
                    </div>
                    <p className="text-[10px] text-stone-400 line-clamp-2 leading-snug mt-0.5">
                      {set.tagline}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 pt-1 border-t border-[#3d3b38]/60">
                  <button
                    type="button"
                    onClick={() => handleApplyCuratedSet(set)}
                    className="px-2.5 py-1.5 min-h-[34px] rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] border border-[#4a4742] text-[11px] font-bold text-stone-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Eye className="w-3 h-3" />
                    Preview
                  </button>
                  <button
                    type="button"
                    disabled={packOwned}
                    data-testid={`purchase-btn-${set.skuId}`}
                    onClick={() => handlePurchaseSku(set.skuId)}
                    className={`flex-1 px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 transition ${
                      packOwned
                        ? 'bg-[#81b64c]/20 text-[#a3d160] border border-[#81b64c]/50 cursor-default'
                        : 'bg-amber-400/90 hover:bg-amber-300 text-stone-950 cursor-pointer'
                    }`}
                  >
                    {packOwned
                      ? 'Owned Forever ✓'
                      : liveCheckoutReady
                        ? `Unlock ${packPriceLabel}`
                        : !previewUnlockAllowed
                          ? `Checkout ${packPriceLabel}`
                          : `Preview Unlock (${packPriceLabel})`}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Category Tabs, Search, Filter Chips & Sort */}
      <div className="rc-card p-3 flex flex-col gap-3">
        <div
          role="tablist"
          aria-label="Cosmetic categories"
          className="flex flex-wrap gap-1.5"
        >
          {[
            {
              id: 'pieces' as const,
              label: `Pieces (${PIECE_SKINS.length})`,
              icon: Sparkles,
              testId: 'store-tab-pieces',
            },
            {
              id: 'boards' as const,
              label: `Boards (${BOARD_THEMES.length})`,
              icon: Palette,
              testId: 'store-tab-boards',
            },
            {
              id: 'fx' as const,
              label: `Lock-In FX (${VFX_EFFECTS.length})`,
              icon: Sparkles,
              testId: 'store-tab-fx',
            },
            {
              id: 'environments' as const,
              label: `3D Environments (${ENVIRONMENTS.length})`,
              icon: Sun,
              testId: 'store-tab-environments',
            },
          ].map(({ id, label, icon: Icon, testId }) => {
            const active = activeCategory === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={testId}
                onClick={() => handleSelectCategory(id)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold transition ${
                  active
                    ? 'bg-[#81b64c] text-white shadow'
                    : 'bg-[#21201d] text-stone-300 hover:bg-[#3d3b38]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search cosmetics"
              placeholder="Search skins, boards, FX..."
              className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-[#81b64c]"
            />
          </div>

          <div className="inline-flex rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38]">
            {(['all', 'owned', 'locked'] as FilterMode[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setFilterMode(f)
                }}
                className={`min-h-[36px] px-2.5 py-1 rounded-md text-xs font-bold capitalize transition ${
                  filterMode === f
                    ? 'bg-[#3d3b38] text-white'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort cosmetics"
            value={sortMode}
            onChange={(e) => {
              soundEffects.playUiClick()
              setSortMode(e.target.value as SortMode)
            }}
            className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-bold text-stone-200 focus:outline-none focus:border-[#81b64c]"
          >
            <option value="rarity">Sort: Rarity</option>
            <option value="price">Sort: Price</option>
          </select>
        </div>
      </div>

      {/* Main Two-Column Catalogue + Mobile-First Sticky Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_410px] gap-5 items-start">
        {/* Card Grid */}
        <div className="order-last lg:order-first">
          {visibleItems.length === 0 ? (
            <div className="rc-card p-8 text-center space-y-3">
              <div className="text-sm font-extrabold text-white">
                No cosmetics match your current filter
              </div>
              <p className="text-xs text-stone-400 max-w-sm mx-auto">
                {searchQuery.trim()
                  ? `Nothing found for "${searchQuery.trim()}" in ${
                      activeCategory === 'pieces'
                        ? 'Pieces'
                        : activeCategory === 'boards'
                          ? 'Boards'
                          : activeCategory === 'fx'
                            ? 'Lock-In FX'
                            : '3D Environments'
                    }.`
                  : filterMode === 'owned'
                    ? 'You have not unlocked any items in this filter yet — switch to All to preview everything!'
                    : 'You already own every item in this category!'}
              </p>
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setFilterMode('all')
                  setSearchQuery('')
                }}
                className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-lg bg-[#81b64c] hover:bg-[#95bb4a] text-xs font-bold text-white transition"
              >
                Show All Items
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {visibleItems.map((item) => {
                const rStyle = RARITY_META[item.rarity]
                const isPreviewed =
                  previewSelection[item.category] === item.id ||
                  (!previewSelection[item.category] && item.equipped)
                const cta = getCtaProps(item)

                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handlePreviewItem(item.category, item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handlePreviewItem(item.category, item.id)
                      }
                    }}
                    className={`rounded-xl p-4 border flex flex-col justify-between gap-3 cursor-pointer transition bg-[#302e2b] ${rStyle.borderClass} ${rStyle.glowClass} ${
                      isPreviewed
                        ? 'border-[#81b64c] ring-1 ring-[#81b64c]/60'
                        : 'border-[#3d3b38] hover:border-stone-500'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${rStyle.badgeClass}`}
                        >
                          {rStyle.label}
                        </span>
                        <div className="flex items-center gap-1">
                          {item.karmaRequired && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                              Karma {item.karmaRequired}
                            </span>
                          )}
                          {isPreviewed && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/40">
                              <Eye className="w-2.5 h-2.5" />
                              Previewing
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Thumbnail Swatch */}
                      {item.category === 'pieces' && (
                        <div
                          style={{
                            background: `linear-gradient(90deg, ${activeBoardForSwatch.darkSquare} 0%, ${activeBoardForSwatch.darkSquare} 33.33%, ${activeBoardForSwatch.lightSquare} 33.33%, ${activeBoardForSwatch.lightSquare} 66.66%, ${activeBoardForSwatch.darkSquare} 66.66%, ${activeBoardForSwatch.darkSquare} 100%)`,
                          }}
                          className="h-16 rounded-lg border border-[#3d3b38] grid grid-cols-3 place-items-center px-1 shadow-inner overflow-hidden"
                        >
                          <ChessPieceSvg
                            piece="k"
                            color="w"
                            skinId={item.id as PieceSkinId}
                            className="w-11 h-11"
                          />
                          <ChessPieceSvg
                            piece="n"
                            color="b"
                            skinId={item.id as PieceSkinId}
                            className="w-11 h-11"
                          />
                          <ChessPieceSvg
                            piece="p"
                            color="b"
                            skinId={item.id as PieceSkinId}
                            className="w-10 h-10"
                          />
                        </div>
                      )}

                      {item.category === 'boards' && (() => {
                        const boardCfg = getBoardTheme(item.id as BoardThemeId)
                        const ov = getSurfaceOverlayStyle(boardCfg.surface)
                        return (
                          <div
                            style={{
                              borderColor: boardCfg.inlayHex ?? boardCfg.frameHex,
                            }}
                            className="h-16 rounded-lg overflow-hidden border-4 grid grid-cols-2 grid-rows-2 relative shadow-inner"
                          >
                            <span style={{ backgroundColor: boardCfg.lightSquare }} className="relative">
                              {ov && <span style={ov} className="absolute inset-0" />}
                            </span>
                            <span style={{ backgroundColor: boardCfg.darkSquare }} className="relative">
                              {ov && <span style={ov} className="absolute inset-0" />}
                            </span>
                            <span style={{ backgroundColor: boardCfg.darkSquare }} className="relative">
                              {ov && <span style={ov} className="absolute inset-0" />}
                            </span>
                            <span style={{ backgroundColor: boardCfg.lightSquare }} className="relative">
                              {ov && <span style={ov} className="absolute inset-0" />}
                            </span>
                          </div>
                        )
                      })()}

                      {item.category === 'fx' && (() => {
                        const vfxCfg = getVfxConfig(item.id as VfxId)
                        return (
                          <div className="h-16 rounded-lg bg-[#21201d] border border-[#3d3b38] flex items-center justify-center">
                            <div
                              style={{
                                borderColor: vfxCfg.hex,
                                boxShadow: `0 0 18px ${vfxCfg.hex}`,
                              }}
                              className="w-10 h-10 rounded-full border-4 flex items-center justify-center"
                            >
                              <div
                                style={{ backgroundColor: vfxCfg.hex }}
                                className="w-3 h-3 rounded-full"
                              />
                            </div>
                          </div>
                        )
                      })()}

                      {item.category === 'environments' && (() => {
                        const envCfg = getEnvironment(item.id as EnvironmentId)
                        return (
                          <div
                            style={{
                              background: `linear-gradient(180deg, ${envCfg.bgTop}, ${envCfg.bgBottom})`,
                            }}
                            className="h-16 rounded-lg border border-[#3d3b38] relative flex items-center justify-center overflow-hidden"
                          >
                            {envCfg.stars && (
                              <span className="absolute top-1.5 right-2 text-[10px] text-white/80">
                                ✦ ✧ ✦
                              </span>
                            )}
                            <ChessPieceSvg
                              piece="k"
                              color="w"
                              skinId={previewSkinId}
                              className="w-11 h-11"
                            />
                          </div>
                        )
                      })()}

                      <div>
                        <div className="text-sm font-extrabold text-white">{item.name}</div>
                        <p className="text-xs text-stone-400 mt-0.5 leading-snug">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={cta.disabled}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleAction(item)
                      }}
                      className={`w-full min-h-[40px] py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${cta.cls}`}
                    >
                      {cta.isCheck && <Check className="w-3.5 h-3.5" />}
                      {cta.isLock && <Lock className="w-3.5 h-3.5" />}
                      {cta.label}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Mobile-First Collapsible + Desktop Sticky Live Preview Panel */}
        <div
          data-testid="store-preview"
          className="order-first lg:order-last rc-card p-3.5 sm:p-4 space-y-3 lg:sticky lg:top-20 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-stone-400">
                Live Preview
              </div>
              <div className="text-sm font-extrabold text-white truncate">
                {previewedMeta.name}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <ViewModeToggle
                value={profile.boardViewMode}
                onChange={(mode) => {
                  soundEffects.playUiClick()
                  onChangeViewMode(mode)
                }}
                size="sm"
              />
              <button
                type="button"
                aria-expanded={mobilePreviewOpen}
                onClick={() => {
                  soundEffects.playUiClick()
                  setMobilePreviewOpen((prev) => !prev)
                }}
                className="lg:hidden inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-bold text-stone-200"
              >
                {mobilePreviewOpen ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" /> Hide
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" /> Show
                  </>
                )}
              </button>
            </div>
          </div>

          <div className={mobilePreviewOpen ? 'space-y-3' : 'hidden lg:block lg:space-y-3'}>
            <div
              className="relative rounded-xl transition-shadow duration-300"
              style={
                fxPulsing
                  ? {
                      boxShadow: `0 0 0 3px ${previewVfxCfg.hex}, 0 0 28px ${previewVfxCfg.hex}`,
                    }
                  : undefined
              }
            >
              <ChessBoardView
                chess={previewChess}
                interactive={false}
                skinId={previewSkinId}
                boardThemeId={previewBoardId}
                vfxId={previewVfxId}
                environmentId={previewEnvId}
                viewMode={profile.boardViewMode}
                showGhostOverlay={true}
                highlightSpecsOnly={true}
                targetMode="spotlight"
                targetSpecs={previewTargetSpecs}
                matchedSquares={fxResetTick ? [] : previewMatched}
                sizeClass="w-full max-w-[320px] lg:max-w-none mx-auto"
              />
              {fxPulsing && (
                <div
                  aria-live="polite"
                  className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full text-[11px] font-extrabold text-white shadow-lg animate-pulse"
                  style={{
                    backgroundColor: 'rgba(15, 20, 18, 0.88)',
                    border: `1.5px solid ${previewVfxCfg.hex}`,
                    boxShadow: `0 0 16px ${previewVfxCfg.hex}`,
                  }}
                >
                  ✦ {previewVfxCfg.name} Lock-In!
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-stone-400">
                  Mode: <strong className="text-stone-200">{profile.boardViewMode.toUpperCase()}</strong> ·{' '}
                  {previewedMeta.equipped ? 'Currently Equipped' : 'Previewing'}
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${previewRarity.badgeClass}`}>
                  {previewRarity.label}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleTestLockInFx}
                  className="flex-1 min-w-[140px] min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-emerald-300 inline-flex items-center justify-center gap-1.5 transition"
                >
                  <Zap className="w-3.5 h-3.5" style={{ color: previewVfxCfg.hex }} />
                  Test Lock-In FX
                </button>

                {!previewedMeta.equipped && (
                  <button
                    type="button"
                    onClick={() => handleAction(previewedMeta)}
                    className={`flex-1 min-w-[140px] min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${previewCta.cls}`}
                  >
                    {previewCta.isLock && <Lock className="w-3.5 h-3.5" />}
                    {previewCta.label === 'Unlock Free with Karma!'
                      ? `Claim (${previewedMeta.karmaRequired} Karma)`
                      : previewCta.label}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <Toast message={toastMsg} onDismiss={() => setToastMsg(null)} />
    </div>
  )
}
