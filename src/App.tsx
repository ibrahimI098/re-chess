import {
  Award,
  Box,
  Brain,
  Calendar,
  Coins,
  Crown,
  Flag,
  Flame,
  GraduationCap,
  Hammer,
  Home,
  LayoutGrid,
  Map,
  RotateCcw,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { ambientSoundscapes, type CozyPreset } from './audio/ambientSoundscapes'
import { soundEffects } from './audio/soundEffects'
import { AmbientAtmosphereCanvas } from './components/AmbientAtmosphereCanvas'
import { AudioMoodDrawer } from './components/AudioMoodDrawer'
import { CosmeticsContext } from './components/CosmeticsContext'
import { DailyQuestsCard } from './components/DailyQuestsCard'
import { LegalModal, type LegalTab } from './components/LegalModal'
import { MiniOnboardingBoard } from './components/MiniOnboardingBoard'
import { ThemePicker } from './components/ThemePicker'
import {
  BOARD_THEMES,
  ENVIRONMENTS,
  PIECE_SKINS,
  VFX_EFFECTS,
} from './config/cosmetics'
import { getEquippedTitleLabel } from './config/stamps'
import { getUiTheme } from './config/uiThemes'
import { hasPendingLichessOAuthCallback } from './services/eloSyncService'
import { useProfileStore } from './store/useProfileStore'
import type {
  AppTab,
  CustomBlueprintItem,
  GhostChallengePayload,
} from './types/game'
import {
  clearChallengeFromUrl,
  decodeChallengeFromUrl,
  decodeCustomBlueprintFromUrl,
} from './utils/challengeUrl'
import { getRankTitleFromElo } from './utils/rankTitle'

const AcademyView = lazy(() =>
  import('./modes/AcademyView').then((m) => ({ default: m.AcademyView }))
)
const AccountAndRankingView = lazy(() =>
  import('./modes/AccountAndRankingView').then((m) => ({
    default: m.AccountAndRankingView,
  }))
)
const CoopArenaView = lazy(() =>
  import('./modes/CoopArenaView').then((m) => ({ default: m.CoopArenaView }))
)
const CreatorStudioView = lazy(() =>
  import('./modes/CreatorStudioView').then((m) => ({
    default: m.CreatorStudioView,
  }))
)
const DailyBoardView = lazy(() =>
  import('./modes/DailyBoardView').then((m) => ({ default: m.DailyBoardView }))
)
const DetectiveModeView = lazy(() =>
  import('./modes/DetectiveModeView').then((m) => ({
    default: m.DetectiveModeView,
  }))
)
const LeaderboardsView = lazy(() =>
  import('./modes/LeaderboardsView').then((m) => ({
    default: m.LeaderboardsView,
  }))
)
const ParallelRaceView = lazy(() =>
  import('./modes/ParallelRaceView').then((m) => ({
    default: m.ParallelRaceView,
  }))
)
const QuickPlayView = lazy(() =>
  import('./modes/QuickPlayView').then((m) => ({ default: m.QuickPlayView }))
)
const SabotageArenaView = lazy(() =>
  import('./modes/SabotageArenaView').then((m) => ({
    default: m.SabotageArenaView,
  }))
)
const SenseiCoachView = lazy(() =>
  import('./modes/SenseiCoachView').then((m) => ({ default: m.SenseiCoachView }))
)
const StoreView = lazy(() =>
  import('./modes/StoreView').then((m) => ({ default: m.StoreView }))
)
const StoryModeView = lazy(() =>
  import('./modes/StoryModeView').then((m) => ({ default: m.StoryModeView }))
)
const TournamentRoyaleView = lazy(() =>
  import('./modes/TournamentRoyaleView').then((m) => ({
    default: m.TournamentRoyaleView,
  }))
)

interface NavItemConfig {
  id: AppTab
  label: string
  icon: typeof Home
  badge?: string
}

const NAV_GROUPS: Array<{ title: string; items: NavItemConfig[] }> = [
  {
    title: 'Play',
    items: [
      { id: 'hub', label: 'Home Hub', icon: Home },
      { id: 'story', label: 'Story Mode', icon: Map, badge: '240' },
      { id: 'quick-play', label: 'Quick Play', icon: Sparkles },
      { id: 'daily', label: 'Daily Board', icon: Calendar },
    ],
  },
  {
    title: 'Learn',
    items: [
      { id: 'academy', label: 'Academy', icon: GraduationCap },
      { id: 'sensei', label: 'Sensei Coach', icon: Brain },
      { id: 'detective', label: 'Detective', icon: Search },
    ],
  },
  {
    title: 'Compete',
    items: [
      { id: 'sabotage', label: '1v1 Sabotage', icon: Swords },
      { id: 'race', label: '1v1 Race', icon: Flag },
      { id: 'coop', label: '2P Co-op', icon: Users },
      { id: 'royale', label: 'Royale Cup', icon: Crown, badge: '32P' },
      { id: 'leaderboards', label: 'Leaderboards', icon: Trophy },
    ],
  },
  {
    title: 'You',
    items: [
      { id: 'creator', label: 'Creator Shelf', icon: Hammer },
      { id: 'account', label: 'Profile & Cloud', icon: UserCheck },
      { id: 'store', label: 'Store', icon: ShoppingBag },
    ],
  },
]

const NAV_ITEMS: NavItemConfig[] = NAV_GROUPS.flatMap((g) => g.items)
const PRIMARY_MOBILE_TABS = new Set<AppTab>(['hub', 'story', 'daily', 'quick-play'])

const TAB_SUBTITLES: Record<AppTab, string> = {
  hub: 'Your cozy tabletop desk for sculpting real chess masterpieces',
  story: 'Eight historical worlds & handcrafted rivals at your own pace',
  'quick-play': 'Instant master openings with chainable flow-streak rewards',
  daily: 'Three fresh global blueprints every 24 hours · stamp your passport',
  academy: 'Warm interactive lessons from your very first knight hop',
  sensei: 'Calm strategic harmony guidance without move spoilers',
  detective: 'Forensic chess mysteries with witness clues & blindfold cases',
  sabotage: 'Playful tug-of-war duels where disruption shifts the score',
  race: 'Zero-luck identical blueprints against pace-matched sprinters',
  coop: 'Side-by-side teamwork with mentor pings or silent telepathy',
  royale: 'Four elimination rounds under rising board pressure',
  leaderboards: 'Studio standings, daily speed tables & mentor karma hall',
  creator: 'Sculpt custom positions and share playable puzzle links',
  account: 'Architect Passport stamps, verified chess ratings & saves',
  store: 'Curated wood, marble, lighting & VFX sets with live preview',
}

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  if (hour >= 17 && hour < 22) return 'Good evening'
  return 'Quiet night'
}

export function App() {
  const {
    profile,
    lastStreakShieldSaved,
    dismissStreakShieldNotice,
    applyAuthProfile,
    updateDisplayName,
    setCompetitiveElo,
    unlinkChessAccount,
    awardMentorKarma,
    awardCoins,
    recordPuzzleSolved,
    recordDailySolved,
    recordAcademySolved,
    recordStoryStageSolved,
    toggleStoryUnlockAll,
    recordDetectiveSolved,
    publishCustomBlueprint,
    toggleUpvoteBlueprint,
    deleteCustomBlueprint,
    recordSabotageWin,
    recordRaceWin,
    recordCoopCompleted,
    recordTournamentWin,
    recordPersonalBest,
    recordFlowStreak,
    claimDailyQuest,
    equipTitle,
    unlockAndEquipSkin,
    unlockAndEquipBoard,
    unlockAndEquipVfx,
    unlockAndEquipEnvironment,
    toggleSound,
    setAmbientMood,
    setAmbientVisualsEnabled,
    setHapticsEnabled,
    setPremovesEnabled,
    setSfxVolume,
    setAmbientVolume,
    setAutoMatchMood,
    completeIntroHook,
    setGhostOverlayDefault,
    setBoardViewMode,
    setUiTheme,
    grantEntitlement,
    applyRestoredEntitlements,
  } = useProfileStore()

  const [activeTab, setActiveTab] = useState<AppTab>('hub')
  const [modesDrawerOpen, setModesDrawerOpen] = useState(false)
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null)
  const [showIntroWidget, setShowIntroWidget] = useState<boolean>(
    () => !profile.hasCompletedIntroHook
  )
  const [incomingGhost, setIncomingGhost] = useState<GhostChallengePayload | null>(null)
  const [incomingBlueprint, setIncomingBlueprint] = useState<CustomBlueprintItem | null>(
    null
  )

  const hasClubPass = Boolean(profile.entitlements?.hasClubPass)
  const openLegalModal = (tab: LegalTab) => {
    soundEffects.playUiClick()
    setModesDrawerOpen(false)
    setLegalModalTab(tab)
  }

  const soundMutedRef = useRef(profile.soundMuted)
  soundMutedRef.current = profile.soundMuted

  // Global first-gesture WebAudio unlock for mobile Safari/Chrome (stays armed until unmuted)
  useEffect(() => {
    const removeUnlockListeners = () => {
      window.removeEventListener('pointerdown', handleFirstGesture)
      window.removeEventListener('touchend', handleFirstGesture)
      window.removeEventListener('keydown', handleFirstGesture)
    }
    const handleFirstGesture = () => {
      if (soundMutedRef.current) return
      soundEffects.unlockAudio()
      ambientSoundscapes.unlockAudio()
      removeUnlockListeners()
    }
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true })
    window.addEventListener('touchend', handleFirstGesture, { passive: true })
    window.addEventListener('keydown', handleFirstGesture)
    return removeUnlockListeners
  }, [])

  // Dismiss mobile Modes bottom sheet on Escape key
  useEffect(() => {
    if (!modesDrawerOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        setModesDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [modesDrawerOpen])

  useEffect(() => {
    if (hasPendingLichessOAuthCallback()) {
      setActiveTab('account')
      return
    }
    const decodedGhost = decodeChallengeFromUrl()
    if (decodedGhost) {
      setIncomingGhost(decodedGhost)
      setActiveTab('quick-play')
      return
    }
    const decodedBp = decodeCustomBlueprintFromUrl()
    if (decodedBp) {
      setIncomingBlueprint(decodedBp)
      setActiveTab('creator')
    }
  }, [])

  const totalStoryStars = Object.values(profile.storyStars).reduce((a, b) => a + b, 0)
  const storyElo = 400 + totalStoryStars * 3
  const storyRank = getRankTitleFromElo(storyElo)

  // Scan World 1..8, Stage 1..30 to find the lowest unstarred stage (1..240)
  const nextStoryStageNum = useMemo(() => {
    for (let w = 1; w <= 8; w++) {
      for (let s = 1; s <= 30; s++) {
        if (!((profile.storyStars[`w${w}-s${s}`] ?? 0) > 0)) {
          return (w - 1) * 30 + s
        }
      }
    }
    return 240
  }, [profile.storyStars])

  const computeLocalDateKey = () => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  const [todayLocalKey, setTodayLocalKey] = useState<string>(computeLocalDateKey)

  useEffect(() => {
    const syncDateKey = () => {
      const next = computeLocalDateKey()
      setTodayLocalKey((prev) => (prev === next ? prev : next))
    }
    const timer = window.setInterval(syncDateKey, 60_000)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDateKey()
      }
    }
    window.addEventListener('focus', syncDateKey)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', syncDateKey)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const solvedDailyTodayCount = useMemo(() => {
    const uniqueToday = new Set(
      profile.completedDailyKeys.filter((k) => k.startsWith(`${todayLocalKey}-`))
    )
    return Math.min(3, uniqueToday.size)
  }, [profile.completedDailyKeys, todayLocalKey])

  const totalCosmeticCatalogCount =
    PIECE_SKINS.length + BOARD_THEMES.length + VFX_EFFECTS.length + ENVIRONMENTS.length

  const navigateTo = (tab: AppTab) => {
    soundEffects.playUiClick()
    setActiveTab(tab)
    setModesDrawerOpen(false)
  }

  const handleStartSelfGhostRace = (payload: GhostChallengePayload) => {
    setIncomingGhost(payload)
    setActiveTab('quick-play')
  }

  const handleClearGhost = () => {
    setIncomingGhost(null)
    clearChallengeFromUrl()
  }

  const handleClearIncomingBlueprint = () => {
    setIncomingBlueprint(null)
    clearChallengeFromUrl()
  }

  const isSecondaryModeActive = !PRIMARY_MOBILE_TABS.has(activeTab)
  const activeUiTheme = getUiTheme(profile.uiTheme)
  const equippedTitleLabel = getEquippedTitleLabel(profile)
  const timeGreeting = getTimeOfDayGreeting()

  const handleApplyCozyPreset = (preset: CozyPreset) => {
    soundEffects.unlockAudio()
    ambientSoundscapes.unlockAudio()
    setAmbientMood(preset.moodId)
    setUiTheme(preset.uiThemeId)
    if (profile.unlockedEnvironments.includes(preset.environmentId)) {
      unlockAndEquipEnvironment(preset.environmentId, 0)
    }
  }

  const premovesEnabled = profile.premovesEnabled !== false

  const cosmeticsContextValue = useMemo(
    () => ({
      environmentId: profile.equippedEnvironment,
      ambientMood: profile.ambientMood ?? 'off',
      ambientVisualsEnabled: profile.ambientVisualsEnabled ?? true,
      hasClubPass,
      premovesEnabled,
      onSetPremovesEnabled: setPremovesEnabled,
    }),
    [
      profile.equippedEnvironment,
      profile.ambientMood,
      profile.ambientVisualsEnabled,
      hasClubPass,
      premovesEnabled,
      setPremovesEnabled,
    ]
  )

  useEffect(() => {
    if (typeof document === 'undefined') return
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (meta && activeUiTheme.previewBg) {
      meta.content = activeUiTheme.previewBg
    }
  }, [activeUiTheme])

  return (
    <div className="min-h-[100dvh] chess-studio-bg text-stone-100 flex flex-col lg:flex-row">
      {/* Feather-light living ambient atmosphere behind interactive surfaces */}
      <AmbientAtmosphereCanvas
        mood={profile.ambientMood ?? 'off'}
        enabled={profile.ambientVisualsEnabled ?? true}
        themeMode={activeUiTheme.mode}
      />

      {/* Desktop Left Sidebar Rail */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-[#1b1a18] border-r border-[#3d3b38] z-40">
        <div className="p-4 border-b border-[#302e2b]">
          <button
            type="button"
            onClick={() => navigateTo('hub')}
            className="flex items-center gap-2.5 text-left cursor-pointer w-full"
          >
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#95bb4a] to-[#5e8e33] flex items-center justify-center text-white font-black text-base shadow-[0_3px_0_#436624]">
              R:C
            </div>
            <div>
              <div className="text-base font-black tracking-tight text-white leading-none">
                Re:Chess
              </div>
              <div className="text-[11px] text-[#a3d160] font-semibold mt-0.5">
                Tactile Chess Puzzle Studio
              </div>
            </div>
          </button>
        </div>

        <nav className="flex-1 p-2.5 space-y-3 overflow-y-auto">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <div className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-stone-500">
                {group.title}
              </div>
              {group.items.map(({ id, label, icon: Icon, badge }) => {
                const active = activeTab === id
                const computedBadge =
                  id === 'daily' ? `${solvedDailyTodayCount}/3` : badge
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigateTo(id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#81b64c]/15 text-white border-l-[3px] border-[#81b64c]'
                        : 'text-stone-300 hover:bg-[#2a2825] hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${active ? 'text-[#81b64c]' : 'text-stone-400'}`} />
                      {label}
                    </span>
                    {computedBadge && (
                      <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[#81b64c]/20 text-[#a3d160]">
                        {computedBadge}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar Bottom Profile & Competitive Elo */}
        <div className="p-3 border-t border-[#302e2b] space-y-2 text-xs">
          <button
            type="button"
            onClick={() => navigateTo('account')}
            className="w-full text-left rounded-lg bg-[#262421] hover:bg-[#302e2b] border border-[#3d3b38] p-2.5 space-y-1 transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span className="text-stone-400 truncate">{profile.displayName}</span>
                {hasClubPass && (
                  <span
                    data-testid="sidebar-club-badge"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-black tracking-wider shrink-0"
                  >
                    <Crown className="w-2.5 h-2.5" />
                    CLUB
                  </span>
                )}
              </span>
              <span className="font-mono font-extrabold tabular-nums text-[#a3d160] shrink-0">
                {profile.competitiveElo}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-stone-400">
              <span className="truncate">
                {equippedTitleLabel ? `★ ${equippedTitleLabel}` : `Story: ${storyElo} (${storyRank})`}
              </span>
            </div>
          </button>

          <button
            type="button"
            data-testid="perspective-cycle"
            onClick={() => {
              soundEffects.playUiClick()
              setBoardViewMode(profile.boardViewMode === '2d' ? '3d' : '2d')
            }}
            className="w-full inline-flex items-center justify-between px-3 py-2 rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Box className="w-3.5 h-3.5 text-[#81b64c]" />
              Perspective
            </span>
            <span className="text-[#a3d160] uppercase">{profile.boardViewMode}</span>
          </button>

          <div className="flex items-center justify-center gap-1.5 pt-0.5 text-[10px] text-stone-500">
            <button
              type="button"
              data-testid="sidebar-legal-pledge"
              onClick={() => openLegalModal('pledge')}
              className="hover:text-stone-300 transition cursor-pointer"
            >
              Fair Play
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              data-testid="sidebar-legal-privacy"
              onClick={() => openLegalModal('privacy')}
              className="hover:text-stone-300 transition cursor-pointer"
            >
              Privacy
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              data-testid="sidebar-legal-terms"
              onClick={() => openLegalModal('terms')}
              className="hover:text-stone-300 transition cursor-pointer"
            >
              Terms
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="relative flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Compact Single-Row Top Bar */}
        <header className="sticky top-0 z-[45] border-b border-[#3d3b38]">
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[#1b1a18]/85 backdrop-blur-xl pointer-events-none"
          />
          <div className="max-w-[1400px] mx-auto px-3 sm:px-4 h-[54px] flex items-center justify-between gap-2">
            {/* Mobile Brand */}
            <button
              type="button"
              onClick={() => navigateTo('hub')}
              aria-label="Go to Re:Chess Home Hub"
              className="flex lg:hidden items-center gap-2 text-left cursor-pointer min-h-[38px] shrink-0 touch-manipulation"
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#95bb4a] to-[#5e8e33] flex items-center justify-center text-white font-black text-sm shadow-[0_2px_0_#436624]">
                R:C
              </div>
              <span className="hidden sm:inline text-sm font-black text-white">Re:Chess</span>
            </button>

            <div className="hidden lg:flex items-center gap-2 text-xs text-stone-300 min-w-0">
              <span className="font-bold text-white truncate">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </span>
              <span className="text-stone-600">·</span>
              <span className="truncate">{TAB_SUBTITLES[activeTab]}</span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <ThemePicker
                value={profile.uiTheme}
                onChange={setUiTheme}
              />

              <AudioMoodDrawer
                mood={profile.ambientMood ?? 'off'}
                sfxVolume={profile.sfxVolume ?? 0.8}
                ambientVolume={profile.ambientVolume ?? 0.45}
                muted={profile.soundMuted}
                autoMatchMood={Boolean(profile.autoMatchMood)}
                ambientVisualsEnabled={profile.ambientVisualsEnabled ?? true}
                hapticsEnabled={profile.hapticsEnabled ?? true}
                premovesEnabled={profile.premovesEnabled !== false}
                onSelectMood={setAmbientMood}
                onChangeSfxVolume={setSfxVolume}
                onChangeAmbientVolume={setAmbientVolume}
                onToggleMute={toggleSound}
                onToggleAutoMatch={() => setAutoMatchMood(!profile.autoMatchMood)}
                onToggleAmbientVisuals={setAmbientVisualsEnabled}
                onToggleHaptics={setHapticsEnabled}
                onTogglePremoves={setPremovesEnabled}
                onApplyCozyPreset={handleApplyCozyPreset}
              />

              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setBoardViewMode(profile.boardViewMode === '2d' ? '3d' : '2d')
                }}
                aria-label={`Switch board view mode (current ${profile.boardViewMode.toUpperCase()})`}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 min-h-[38px] rc-btn-ghost text-xs font-bold touch-manipulation"
              >
                <Box className="w-3.5 h-3.5 text-[#81b64c]" />
                <span>{profile.boardViewMode.toUpperCase()}</span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('account')}
                title="Mentor Karma"
                className="hidden md:inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs font-bold hover:bg-emerald-500/25 transition"
              >
                <Award className="w-3.5 h-3.5 text-emerald-300" />
                <span>{profile.mentorKarma}</span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('daily')}
                title="Daily Streak"
                className="hidden md:inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-200 text-xs font-bold hover:bg-orange-500/25 transition"
              >
                <Flame className="w-3.5 h-3.5 text-orange-400" />
                <span>{profile.dailyStreak}</span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('store')}
                title="Blueprint Coins — Open Workshop"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[38px] rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs font-bold hover:bg-amber-500/25 transition touch-manipulation"
              >
                <Coins className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{profile.coins}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-[1400px] w-full mx-auto px-3 sm:px-4 pt-3.5 pb-28 lg:pb-6">
          <CosmeticsContext.Provider value={cosmeticsContextValue}>
          {/* Warm Streak Shield Auto-Save Notice */}
          {lastStreakShieldSaved && (
            <div
              data-testid="streak-shield-banner"
              role="status"
              className="mb-3 rc-card px-3.5 py-2.5 border-sky-400/50 bg-sky-500/12 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-xs text-sky-100">
                <Shield className="w-4 h-4 text-sky-300 shrink-0" />
                <span>
                  <strong className="text-white">Streak Shield Activated!</strong> Your Streak
                  Shield kept your{' '}
                  <strong className="tabular-nums text-sky-200">
                    {profile.dailyStreak}-day
                  </strong>{' '}
                  streak safe.
                </span>
              </div>
              <button
                type="button"
                aria-label="Dismiss streak shield notice"
                onClick={() => {
                  soundEffects.playUiClick()
                  dismissStreakShieldNotice()
                }}
                className="p-1 rounded-lg text-sky-200 hover:text-white hover:bg-sky-500/20 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeTab === 'hub' && (
            <div className="space-y-5">
              {/* 10-Second Interactive First-Time Onboarding Hook */}
              {showIntroWidget && (
                <MiniOnboardingBoard
                  className="mb-1 scroll-mb-28"
                  skinId={profile.equippedSkin}
                  welcomeBonusClaimed={Boolean(profile.hasCompletedIntroHook)}
                  onComplete={(coins) => completeIntroHook(coins)}
                  onStartStory={() => {
                    setShowIntroWidget(false)
                    navigateTo('story')
                  }}
                  onPlayDaily={() => {
                    setShowIntroWidget(false)
                    navigateTo('daily')
                  }}
                  onDismiss={() => {
                    setShowIntroWidget(false)
                    completeIntroHook(0)
                  }}
                />
              )}

              {/* Warm, Inviting Player Studio Hero */}
              <div className="rc-card p-5 sm:p-7 shadow-xl">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                  <div className="max-w-2xl space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div
                        data-testid="home-greeting-pill"
                        className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#81b64c]/15 border border-[#81b64c]/40 text-[#a3d160] text-xs font-bold"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {timeGreeting}, {profile.displayName}
                        </span>
                        {hasClubPass && (
                          <span
                            data-testid="home-club-badge"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] font-black tracking-wider"
                          >
                            <Crown className="w-2.5 h-2.5" />
                            CLUB
                          </span>
                        )}
                      </div>
                      {equippedTitleLabel && (
                        <span
                          data-testid="home-equipped-title"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-extrabold"
                        >
                          <Award className="w-3 h-3 text-amber-300" />
                          {equippedTitleLabel}
                        </span>
                      )}
                      {!showIntroWidget && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEffects.playUiClick()
                            setShowIntroWidget(true)
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-stone-300 hover:text-white bg-[#21201d] border border-[#3d3b38] hover:border-[#81b64c] transition cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3 text-[#81b64c]" />
                          Replay 10s Tutorial
                        </button>
                      )}
                    </div>
                    <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                      Relax, explore, and sculpt{' '}
                      <span className="font-editorial text-[#a3d160]">
                        real chess masterpieces
                      </span>
                      .
                    </h1>
                    <p className="text-sm text-stone-300 leading-relaxed">
                      {profile.dailyStreak > 0
                        ? `Your ${profile.dailyStreak}-day streak is glowing — pick a calm atmosphere, play in crisp 2D or sculpted Staunton 3D, and move at your own rhythm.`
                        : 'Zero chess memorization needed — pick a cozy atmosphere, play in crisp 2D or sculpted Staunton 3D, or team up with friends at your own pace.'}
                    </p>

                    <div className="pt-2 flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => navigateTo('story')}
                        className="chess-btn-primary inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl text-sm cursor-pointer"
                      >
                        <Map className="w-4 h-4" />
                        Continue Story · Stage #{nextStoryStageNum}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateTo('quick-play')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#21201d] hover:bg-[#3d3b38] text-stone-100 border border-[#4a4742] font-bold text-sm transition cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4 text-[#81b64c]" />
                        Quick Match
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateTo('daily')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#21201d] hover:bg-[#3d3b38] text-amber-200 border border-amber-400/40 font-bold text-sm transition cursor-pointer"
                      >
                        <Calendar className="w-4 h-4" />
                        {solvedDailyTodayCount === 3
                          ? 'Daily Board (3/3 ✓)'
                          : solvedDailyTodayCount > 0
                            ? `Daily Board (${solvedDailyTodayCount}/3)`
                            : "Today's Daily Board"}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateTo('coop')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#21201d] hover:bg-[#3d3b38] text-sky-200 border border-sky-400/40 font-bold text-sm transition cursor-pointer"
                      >
                        <Users className="w-4 h-4" />
                        2P Co-op &amp; Multiplayer
                      </button>
                    </div>
                  </div>

                  {/* Live Career Snapshot */}
                  <div className="grid grid-cols-2 gap-2.5 lg:w-72 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigateTo('story')}
                      className="text-left rounded-xl p-3 bg-[#21201d] border border-[#3d3b38] hover:border-[#81b64c] transition cursor-pointer"
                    >
                      <div className="text-[11px] font-semibold text-stone-400">Story Stars</div>
                      <div className="text-lg font-black text-white font-mono tabular-nums mt-0.5">
                        {totalStoryStars} <span className="text-xs text-[#a3d160]">★</span>
                      </div>
                      <div className="text-[10px] text-stone-400 truncate">{storyRank}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('leaderboards')}
                      className="text-left rounded-xl p-3 bg-[#21201d] border border-[#3d3b38] hover:border-[#81b64c] transition cursor-pointer"
                    >
                      <div className="text-[11px] font-semibold text-stone-400">Competitive Elo</div>
                      <div className="text-lg font-black text-[#a3d160] font-mono tabular-nums mt-0.5">
                        {profile.competitiveElo}
                      </div>
                      <div className="text-[10px] text-stone-400 truncate tabular-nums">
                        {profile.puzzlesSolved} {profile.puzzlesSolved === 1 ? 'board' : 'boards'} solved
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('daily')}
                      className="text-left rounded-xl p-3 bg-[#21201d] border border-[#3d3b38] hover:border-[#81b64c] transition cursor-pointer"
                    >
                      <div className="text-[11px] font-semibold text-stone-400">Daily Streak</div>
                      <div className="text-lg font-black text-white font-mono tabular-nums mt-0.5">
                        {profile.dailyStreak}d
                      </div>
                      <div className="text-[10px] text-stone-400 tabular-nums">
                        {solvedDailyTodayCount === 3
                          ? '3/3 Daily ✓'
                          : `${solvedDailyTodayCount}/3 Daily today`}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('store')}
                      className="text-left rounded-xl p-3 bg-[#21201d] border border-[#3d3b38] hover:border-[#81b64c] transition cursor-pointer"
                    >
                      <div className="text-[11px] font-semibold text-stone-400">Workshop</div>
                      <div className="text-lg font-black text-amber-300 font-mono tabular-nums mt-0.5">
                        {profile.coins}c
                      </div>
                      <div className="text-[10px] text-stone-400 tabular-nums">
                        {profile.unlockedSkins.length +
                          profile.unlockedBoards.length +
                          profile.unlockedVfx.length +
                          profile.unlockedEnvironments.length}{' '}
                        items owned
                      </div>
                    </button>
                  </div>
                </div>
              </div>

              {/* Cozy 3-Goal Daily Quests Strip */}
              <DailyQuestsCard
                dailyQuestState={profile.dailyQuestState}
                dateStr={todayLocalKey}
                streakFreezes={profile.streakFreezes ?? 0}
                onClaimQuest={(questId) => claimDailyQuest(questId, todayLocalKey)}
                onNavigate={navigateTo}
              />

              {/* Researched 6-Palette Interface Theme Switcher */}
              <ThemePicker
                variant="showcase"
                value={profile.uiTheme}
                onChange={setUiTheme}
                onSuggestBoard={(suggestedId) => {
                  const boardCfg = BOARD_THEMES.find((b) => b.id === suggestedId)
                  if (boardCfg && profile.unlockedBoards.includes(suggestedId)) {
                    unlockAndEquipBoard(suggestedId, 0)
                  } else {
                    navigateTo('store')
                  }
                }}
              />

              {/* Airy 3-Section Cozy Studio Mode Shelf */}
              <div className="space-y-5">
                {[
                  {
                    sectionTitle: 'Solo Craft',
                    sectionSubtitle: 'Unhurried puzzles, historical worlds & daily rituals',
                    gridClass: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
                    cards: [
                      {
                        tab: 'story' as AppTab,
                        icon: Map,
                        color: 'text-[#a3d160]',
                        title: 'Story Campaign (240)',
                        desc: 'Play White or Black across 8 historical worlds and handcrafted rivals.',
                      },
                      {
                        tab: 'quick-play' as AppTab,
                        icon: Sparkles,
                        color: 'text-emerald-400',
                        title: 'Quick Play Studio',
                        desc: 'Instant real-chess openings across 5 tiers with chainable flow streaks.',
                      },
                      {
                        tab: 'daily' as AppTab,
                        icon: Calendar,
                        color: 'text-amber-400',
                        title: 'Daily Blueprints',
                        desc: '3 fresh global puzzles every 24h with a 3-Stamp Passport & Streak Shields.',
                      },
                    ],
                  },
                  {
                    sectionTitle: 'Learn & Mystery',
                    sectionSubtitle: 'Friendly coaching, strategic harmony & noir forensics',
                    gridClass: 'grid-cols-1 sm:grid-cols-3',
                    cards: [
                      {
                        tab: 'academy' as AppTab,
                        icon: GraduationCap,
                        color: 'text-sky-400',
                        title: 'Zero-to-Chess Academy',
                        desc: '8 friendly interactive lessons with Coach Daniel from knight hops to castling.',
                      },
                      {
                        tab: 'sensei' as AppTab,
                        icon: Brain,
                        color: 'text-amber-300',
                        title: 'Sensei Strategic Coach',
                        desc: 'Master Kenji guides your Position Harmony without ever spoiling moves.',
                      },
                      {
                        tab: 'detective' as AppTab,
                        icon: Search,
                        color: 'text-cyan-400',
                        title: 'Crime Scene Detective',
                        desc: '10 noir dossiers with witness clues, capture counts & mystery blindfold.',
                      },
                    ],
                  },
                  {
                    sectionTitle: 'Compete & Create',
                    sectionSubtitle: 'Playful head-to-head arenas, co-op, custom shelves & workshop',
                    gridClass: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
                    cards: [
                      {
                        tab: 'sabotage' as AppTab,
                        icon: Swords,
                        color: 'text-rose-400',
                        title: '1v1 Sabotage Arena',
                        desc: 'Disrupt your rival’s blueprint for tug-of-war swings; checkmate settles on points!',
                      },
                      {
                        tab: 'race' as AppTab,
                        icon: Flag,
                        color: 'text-sky-400',
                        title: '1v1 Parallel Race',
                        desc: '0%-luck identical blueprints in Blitz Speed or Efficiency Golf vs rivals.',
                      },
                      {
                        tab: 'coop' as AppTab,
                        icon: Users,
                        color: 'text-emerald-400',
                        title: '2P Co-op (Mentor & Silent)',
                        desc: 'Team up with GM Mark & Sam via guidance arrows or pure Silent Telepathy.',
                      },
                      {
                        tab: 'royale' as AppTab,
                        icon: Crown,
                        color: 'text-amber-400',
                        title: '32-Player Royale Cup',
                        desc: 'Survive progressive elimination cutoffs round-by-round to claim the podium.',
                      },
                      {
                        tab: 'creator' as AppTab,
                        icon: Hammer,
                        color: 'text-fuchsia-400',
                        title: 'Creator Studio & Shelf',
                        desc: 'Sculpt custom 2D/3D blueprints, test-play live & share playable links.',
                      },
                      {
                        tab: 'leaderboards' as AppTab,
                        icon: Trophy,
                        color: 'text-amber-300',
                        title: 'Global Leaderboards',
                        desc: 'Top-3 podiums, Studio League Elo, daily speed standings & Karma Hall.',
                      },
                      {
                        tab: 'account' as AppTab,
                        icon: UserCheck,
                        color: 'text-emerald-300',
                        title: 'Profile & Cloud Sync',
                        desc: 'Collect Architect Passport stamps, verify Chess.com/Lichess Elo & sync.',
                      },
                      {
                        tab: 'store' as AppTab,
                        icon: ShoppingBag,
                        color: 'text-amber-300',
                        title: 'Cosmetics Workshop',
                        desc: `${totalCosmeticCatalogCount} skins, boards, VFX & 3D rooms with 1-tap curated style sets.`,
                      },
                    ],
                  },
                ].map((section) => (
                  <section key={section.sectionTitle} className="space-y-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
                      <h2 className="text-sm font-extrabold text-white tracking-tight">
                        {section.sectionTitle}
                      </h2>
                      <span className="text-xs text-stone-400">{section.sectionSubtitle}</span>
                    </div>
                    <div className={`grid ${section.gridClass} gap-3`}>
                      {section.cards.map((card) => {
                        const Icon = card.icon
                        return (
                          <button
                            key={card.tab}
                            type="button"
                            onClick={() => navigateTo(card.tab)}
                            className="rc-card-interactive text-left p-4 hover:border-[#81b64c] cursor-pointer space-y-1.5"
                          >
                            <Icon className={`w-5 h-5 ${card.color}`} />
                            <div className="text-sm font-extrabold text-white">{card.title}</div>
                            <p className="text-xs text-stone-400 leading-relaxed">{card.desc}</p>
                          </button>
                        )
                      })}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          )}

          {activeTab !== 'hub' && (
            <Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  className="rc-card p-6 sm:p-8 flex items-center justify-center gap-3 text-xs font-bold text-stone-300"
                >
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-full border-2 border-[#81b64c] border-t-transparent animate-spin"
                  />
                  <span>Preparing studio board…</span>
                </div>
              }
            >
          {activeTab === 'story' && (
            <StoryModeView
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              ghostOverlayDefault={profile.ghostOverlayDefault}
              onToggleGhostDefault={setGhostOverlayDefault}
              storyStars={profile.storyStars}
              storyUnlockAll={profile.storyUnlockAll}
              onToggleUnlockAll={toggleStoryUnlockAll}
              onStageSolved={recordStoryStageSolved}
              playerDisplayName={profile.displayName}
              architectTitle={equippedTitleLabel}
              onRecordPersonalBest={recordPersonalBest}
              onFlowStreak={recordFlowStreak}
            />
          )}

          {activeTab === 'quick-play' && (
            <QuickPlayView
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              ghostOverlayDefault={profile.ghostOverlayDefault}
              onToggleGhostDefault={setGhostOverlayDefault}
              onPuzzleSolved={recordPuzzleSolved}
              incomingGhost={incomingGhost}
              onClearIncomingGhost={handleClearGhost}
              onStartSelfGhostRace={handleStartSelfGhostRace}
              playerDisplayName={profile.displayName}
              architectTitle={equippedTitleLabel}
              onRecordPersonalBest={recordPersonalBest}
              onFlowStreak={recordFlowStreak}
            />
          )}

          {activeTab === 'daily' && (
            <DailyBoardView
              profile={profile}
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              ghostOverlayDefault={profile.ghostOverlayDefault}
              onToggleGhostDefault={setGhostOverlayDefault}
              completedDailyKeys={profile.completedDailyKeys}
              dailyStreak={profile.dailyStreak}
              onDailySolved={recordDailySolved}
              onOpenLeaderboards={() => navigateTo('leaderboards')}
              architectTitle={equippedTitleLabel}
              onRecordPersonalBest={recordPersonalBest}
              onFlowStreak={recordFlowStreak}
              onNavigateTab={navigateTo}
              hasClubPass={hasClubPass}
              onOpenStore={() => navigateTo('store')}
            />
          )}

          {activeTab === 'academy' && (
            <AcademyView
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              ghostOverlayDefault={profile.ghostOverlayDefault}
              onToggleGhostDefault={setGhostOverlayDefault}
              completedAcademyIds={profile.completedAcademyIds}
              onLessonSolved={recordAcademySolved}
              onOpenStory={() => navigateTo('story')}
              playerDisplayName={profile.displayName}
              architectTitle={equippedTitleLabel}
              onRecordPersonalBest={recordPersonalBest}
              onFlowStreak={recordFlowStreak}
            />
          )}

          {activeTab === 'sensei' && (
            <SenseiCoachView
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              ghostOverlayDefault={profile.ghostOverlayDefault}
              onToggleGhostDefault={setGhostOverlayDefault}
              onPuzzleSolved={(reward, meta) =>
                recordPuzzleSolved(reward, { ...meta, modeEvent: 'sensei_solve' })
              }
              playerDisplayName={profile.displayName}
              architectTitle={equippedTitleLabel}
              onRecordPersonalBest={recordPersonalBest}
              onFlowStreak={recordFlowStreak}
            />
          )}

          {activeTab === 'detective' && (
            <DetectiveModeView
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              ghostOverlayDefault={profile.ghostOverlayDefault}
              onToggleGhostDefault={setGhostOverlayDefault}
              completedDetectiveIds={profile.completedDetectiveIds}
              onCaseSolved={recordDetectiveSolved}
              playerDisplayName={profile.displayName}
              architectTitle={equippedTitleLabel}
              onRecordPersonalBest={recordPersonalBest}
              onFlowStreak={recordFlowStreak}
            />
          )}

          {activeTab === 'sabotage' && (
            <SabotageArenaView
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              ghostOverlayDefault={profile.ghostOverlayDefault}
              onToggleGhostDefault={setGhostOverlayDefault}
              onMatchWon={recordSabotageWin}
            />
          )}

          {activeTab === 'race' && (
            <ParallelRaceView
              profile={profile}
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              onToggleGhostDefault={setGhostOverlayDefault}
              onRaceWon={recordRaceWin}
            />
          )}

          {activeTab === 'coop' && (
            <CoopArenaView
              profile={profile}
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              onToggleGhostDefault={setGhostOverlayDefault}
              onCoopCompleted={recordCoopCompleted}
            />
          )}

          {activeTab === 'royale' && (
            <TournamentRoyaleView
              profile={profile}
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              onToggleGhostDefault={setGhostOverlayDefault}
              onTournamentWon={recordTournamentWin}
              onAwardRoundCoins={awardCoins}
              hasClubPass={hasClubPass}
            />
          )}

          {activeTab === 'creator' && (
            <CreatorStudioView
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              ghostOverlayDefault={profile.ghostOverlayDefault}
              onToggleGhostDefault={setGhostOverlayDefault}
              displayName={profile.displayName}
              customBlueprints={profile.customBlueprints}
              upvotedBlueprintIds={profile.upvotedBlueprintIds}
              incomingBlueprint={incomingBlueprint}
              onClearIncomingBlueprint={handleClearIncomingBlueprint}
              onPublishBlueprint={publishCustomBlueprint}
              onToggleUpvote={toggleUpvoteBlueprint}
              onDeleteBlueprint={deleteCustomBlueprint}
              onPuzzleSolved={recordPuzzleSolved}
              architectTitle={equippedTitleLabel}
              onRecordPersonalBest={recordPersonalBest}
              onFlowStreak={recordFlowStreak}
            />
          )}

          {activeTab === 'leaderboards' && (
            <LeaderboardsView
              profile={profile}
              onGoToAccount={() => navigateTo('account')}
              onOpenDaily={() => navigateTo('daily')}
            />
          )}

          {activeTab === 'account' && (
            <AccountAndRankingView
              profile={profile}
              skinId={profile.equippedSkin}
              boardThemeId={profile.equippedBoard}
              vfxId={profile.equippedVfx}
              viewMode={profile.boardViewMode}
              onChangeViewMode={setBoardViewMode}
              onToggleGhostDefault={setGhostOverlayDefault}
              onApplyAuthProfile={applyAuthProfile}
              onUpdateDisplayName={updateDisplayName}
              onSetCompetitiveElo={setCompetitiveElo}
              onUnlinkChessAccount={unlinkChessAccount}
              onAwardMentorKarma={(k, c) => {
                awardMentorKarma(k)
                if (c) awardCoins(c)
              }}
              onEquipTitle={equipTitle}
            />
          )}

          {activeTab === 'store' && (
            <StoreView
              profile={profile}
              onBuyOrEquipSkin={unlockAndEquipSkin}
              onBuyOrEquipBoard={unlockAndEquipBoard}
              onBuyOrEquipVfx={unlockAndEquipVfx}
              onBuyOrEquipEnvironment={unlockAndEquipEnvironment}
              onChangeViewMode={setBoardViewMode}
              entitlements={profile.entitlements}
              onGrantEntitlement={grantEntitlement}
              onRestoreEntitlements={applyRestoredEntitlements}
              onOpenLegal={openLegalModal}
            />
          )}
            </Suspense>
          )}
          </CosmeticsContext.Provider>

          <footer className="mt-8 pt-4 border-t border-[#302e2b]/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
            <span>Re:Chess · 100% Free to Play · Zero Ads · Zero Subscriptions</span>
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                data-testid="footer-legal-pledge"
                onClick={() => openLegalModal('pledge')}
                className="hover:text-stone-300 transition cursor-pointer"
              >
                Fair Play
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                data-testid="footer-legal-privacy"
                onClick={() => openLegalModal('privacy')}
                className="hover:text-stone-300 transition cursor-pointer"
              >
                Privacy
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                data-testid="footer-legal-terms"
                onClick={() => openLegalModal('terms')}
                className="hover:text-stone-300 transition cursor-pointer"
              >
                Terms
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (< lg) */}
      <nav
        aria-label="Mobile Navigation"
        data-testid="mobile-bottom-nav"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 pb-safe bg-[#1b1a18]/95 backdrop-blur-xl border-t border-[#3d3b38]"
      >
        <div className="grid grid-cols-5 max-w-lg mx-auto">
          {[
            { id: 'hub' as AppTab, label: 'Home', icon: Home },
            { id: 'story' as AppTab, label: 'Story', icon: Map },
            {
              id: 'daily' as AppTab,
              label: 'Daily',
              icon: Calendar,
              badge: `${solvedDailyTodayCount}/3`,
            },
            { id: 'quick-play' as AppTab, label: 'Quick', icon: Sparkles },
          ].map(({ id, label, icon: Icon, badge }) => {
            const active = activeTab === id && !modesDrawerOpen
            return (
              <button
                key={id}
                type="button"
                data-testid={`mobile-nav-${id}`}
                onClick={() => navigateTo(id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[54px] px-1 text-[11px] font-bold transition touch-manipulation ${
                  active ? 'text-[#a3d160]' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <span className="relative inline-flex">
                  <Icon className="w-5 h-5" />
                  {badge && (
                    <span className="absolute -top-1.5 -right-3.5 text-[9px] font-mono font-extrabold px-1 rounded-full bg-[#81b64c] text-white leading-tight">
                      {badge}
                    </span>
                  )}
                </span>
                <span>{label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#81b64c]"
                  />
                )}
              </button>
            )
          })}

          <button
            type="button"
            data-testid="mobile-nav-modes"
            aria-expanded={modesDrawerOpen}
            aria-haspopup="dialog"
            onClick={() => {
              soundEffects.playUiClick()
              setModesDrawerOpen((prev) => !prev)
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[54px] px-1 text-[11px] font-bold transition touch-manipulation ${
              modesDrawerOpen || isSecondaryModeActive
                ? 'text-[#a3d160]'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
            <span>Modes</span>
            {(modesDrawerOpen || isSecondaryModeActive) && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#81b64c]"
              />
            )}
          </button>
        </div>
      </nav>

      {/* Mobile Slide-Up Modes Sheet Drawer (< lg) */}
      {modesDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div
            aria-hidden="true"
            data-testid="mobile-modes-backdrop"
            onClick={() => setModesDrawerOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
          />

          <div
            role="dialog"
            aria-label="All Re:Chess Modes and Stats"
            data-testid="mobile-modes-drawer"
            className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl max-h-[85dvh] flex flex-col rc-card shadow-2xl pb-safe overflow-hidden"
          >
            {/* Drag Pill */}
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-[#4a4742]" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#3d3b38] shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-white truncate">
                  All Studio Modes
                </h2>
                <p className="text-[11px] text-stone-400 truncate flex items-center gap-1.5">
                  <span className="truncate">{profile.displayName}</span>
                  {hasClubPass && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-black tracking-wider shrink-0">
                      <Crown className="w-2.5 h-2.5" />
                      CLUB
                    </span>
                  )}
                  <span className="shrink-0">
                    · Story {storyElo} ({storyRank})
                  </span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modes menu"
                onClick={() => setModesDrawerOpen(false)}
                className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-stone-300 hover:text-white hover:bg-[#302e2b] transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="overflow-y-auto overscroll-contain px-3.5 py-3.5 pb-6 space-y-4">
              {/* Quick Player Stats Strip */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo('account')}
                  className="rounded-xl p-2.5 bg-[#21201d] border border-[#3d3b38] text-left min-h-[54px]"
                >
                  <div className="text-[10px] font-semibold text-stone-400">Comp. Elo</div>
                  <div className="text-sm font-black font-mono text-[#a3d160]">
                    {profile.competitiveElo}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('account')}
                  className="rounded-xl p-2.5 bg-[#21201d] border border-emerald-400/25 text-left min-h-[54px]"
                >
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                    <Award className="w-3 h-3" />
                    Karma
                  </div>
                  <div className="text-sm font-black font-mono text-white">
                    {profile.mentorKarma}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('daily')}
                  className="rounded-xl p-2.5 bg-[#21201d] border border-orange-400/25 text-left min-h-[54px]"
                >
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-orange-300">
                    <Flame className="w-3 h-3" />
                    Streak
                  </div>
                  <div className="text-sm font-black font-mono text-white">
                    {profile.dailyStreak}d · {solvedDailyTodayCount}/3
                  </div>
                </button>
              </div>

              {/* Grouped All-15 Modes */}
              {NAV_GROUPS.map((group) => (
                <div key={group.title} className="space-y-1.5">
                  <div className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                    {group.title}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {group.items.map(({ id, label, icon: Icon, badge }) => {
                      const active = activeTab === id
                      const computedBadge =
                        id === 'daily' ? `${solvedDailyTodayCount}/3` : badge
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => navigateTo(id)}
                          className={`flex items-center justify-between gap-1 px-2.5 py-2.5 min-h-[44px] rounded-xl border text-[11px] sm:text-xs font-bold transition touch-manipulation ${
                            active
                              ? 'border-[#81b64c] bg-[#81b64c]/15 text-white'
                              : 'border-[#3d3b38] bg-[#21201d] text-stone-200 hover:bg-[#302e2b]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                active ? 'text-[#81b64c]' : 'text-stone-400'
                              }`}
                            />
                            <span className="leading-tight text-left">{label}</span>
                          </span>
                          {computedBadge && (
                            <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-[#81b64c]/20 text-[#a3d160] shrink-0">
                              {computedBadge}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}

              <div className="pt-2 border-t border-[#302e2b] flex items-center justify-center gap-2 text-[11px] text-stone-400">
                <button
                  type="button"
                  onClick={() => openLegalModal('pledge')}
                  className="hover:text-white transition"
                >
                  Fair Play
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => openLegalModal('privacy')}
                  className="hover:text-white transition"
                >
                  Privacy
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => openLegalModal('terms')}
                  className="hover:text-white transition"
                >
                  Terms
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <LegalModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab ?? 'pledge'}
        onClose={() => setLegalModalTab(null)}
      />
    </div>
  )
}

export default App
