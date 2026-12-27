import type { Color, PieceSymbol, Square } from 'chess.js'

export type TargetMode = 'lit-cells' | 'spotlight' | 'full-board'

export type DifficultyTier = 'starter' | 'casual' | 'tactical' | 'architect' | 'grandmaster'

export type BoardViewMode = '2d' | '3d'

export type UiThemeId =
  | 'sunlit-cafe'
  | 'sakura-daylight'
  | 'emerald-lounge'
  | 'walnut-hearth'
  | 'nordic-slate'
  | 'classic-club'

export interface TargetCellSpec {
  square: Square
  /** Omitted in 'lit-cells' mode (any piece of `color` satisfies the cell). */
  piece?: PieceSymbol
  color: Color
}

export interface BlueprintPuzzle {
  id: string
  title: string
  subtitle?: string
  seed: string
  targetFen: string
  targetMode: TargetMode
  targetSpecs: TargetCellSpec[]
  parMoves: number
  solutionSan: string[]
  forgiving: boolean
  coachingNotes?: string[]
  difficulty?: DifficultyTier
  eco?: string
  openingName?: string
  eraOrPlayers?: string
  strategySummary?: string
}

export interface SideSabotageState {
  color: Color
  targetSpecs: TargetCellSpec[]
  variationIndex: number
  rerollCount: number
  penaltyPoints: number
  proximityPoints: number
  matchedCount: number
  totalTargets: number
  netPoints: number
  rerollHistory: string[]
}

export interface SabotageMatchOutcome {
  ended: boolean
  endReason: 'pattern-complete' | 'checkmate' | 'stalemate' | 'draw' | 'turn-limit'
  winner: Color | 'draw'
  whiteFinalPoints: number
  blackFinalPoints: number
  headline: string
  explanation: string
}

export type CosmeticRarity = 'common' | 'rare' | 'epic' | 'legendary'

export type BoardSurface = 'solid' | 'wood' | 'marble' | 'stone' | 'glass' | 'metal'

export type PieceSkinId =
  | 'staunton'
  | 'blueprint'
  | 'neon'
  | 'obsidian-gold'
  | 'minimal'
  | 'sensei-jade'
  | 'crystal-glass'
  | 'marble-onyx'
  | 'rosewood'
  | 'chrome'
  | 'copper-patina'
  | 'sakura'
  | 'molten-lava'
  | 'glacier'
  | 'holographic'
  | 'retro-arcade'
  | 'dubrovnik'
  | 'bauhaus'
  | 'ebony-boxwood'
  | 'carved-ivory'
  | 'newspaper-ink'

export type BoardThemeId =
  | 'emerald-club'
  | 'architect-cyan'
  | 'classic-walnut'
  | 'obsidian-gold'
  | 'frost-marble'
  | 'dojo-tatami'
  | 'glass-arena'
  | 'midnight-neon'
  | 'carrara-marble'
  | 'royal-mahogany'
  | 'coral-reef'
  | 'forest-moss'
  | 'desert-dunes'
  | 'volcanic-basalt'
  | 'sakura-garden'
  | 'cyber-grid'
  | 'lichess-classic'
  | 'tournament-blue'
  | 'dubrovnik-maple'
  | 'newspaper-print'
  | 'broadcast-slate'
  | 'marble-tournament'

export type VfxId =
  | 'emerald-snap'
  | 'gold-spark'
  | 'cyber-pulse'
  | 'rose-bloom'
  | 'frost-nova'
  | 'solar-flare'
  | 'void-violet'
  | 'prism-burst'

export type EnvironmentId =
  | 'studio'
  | 'golden-hour'
  | 'neon-city'
  | 'zen-garden'
  | 'arctic-dawn'
  | 'deep-cosmos'
  | 'rainy-cafe'
  | 'open-meadow'
  | 'cozy-library'
  | 'ocean-pavilion'

export type AmbientMoodId =
  | 'off'
  | 'rainy-window'
  | 'soft-thunderstorm'
  | 'open-meadow'
  | 'cozy-fireplace'
  | 'quiet-cafe'
  | 'ocean-shore'
  | 'night-forest'
  | 'zen-fountain'
  | 'library-study'
  | 'mountain-wind'
  | 'cozy-train'

export type EloSource = 'uncalibrated' | 'placement-test' | 'chess.com' | 'lichess'

export type RaceRule = 'blitz' | 'efficiency'

export type CoopDifficulty = 'easy' | 'hard'

export interface MentorPing {
  from: Square
  to: Square
  message: string
  timestamp: number
}

export interface RoomPlayerState {
  uid: string
  name: string
  elo: number
  side?: Color
  equippedSkin?: PieceSkinId
  matchedCount: number
  totalCount: number
  proximityPoints: number
  moves: number
  finishedMs?: number
}

export interface MultiplayerRoomState {
  roomCode: string
  mode: 'race' | 'coop' | 'royale'
  seed: string
  plyCount: number
  targetMode: TargetMode
  raceRule?: RaceRule
  coopDifficulty?: CoopDifficulty
  sharedFen?: string
  sharedSanHistory?: string[]
  mentorPing?: MentorPing | null
  chatMessages?: Array<{ sender: string; text: string; ts: number }>
  hostUid?: string
  guestUid?: string | null
  players: Record<string, RoomPlayerState>
  updatedAt: number
}

export type VerificationMethod =
  | 'chesscom-profile-code'
  | 'lichess-oauth'
  | 'lichess-profile-code'

export interface LinkedChessAccount {
  platform: 'chess.com' | 'lichess'
  username: string
  rating: number
  syncedAt: string
  verified?: boolean
  verificationMethod?: VerificationMethod
  ownerUid?: string
}

export interface ChessAccountClaim {
  claimKey: string // `${platform}:${username.toLowerCase()}`
  platform: 'chess.com' | 'lichess'
  username: string
  ownerUid: string
  ownerDisplayName: string
  rating: number
  verificationMethod: VerificationMethod
  claimedAt: string
}

export interface AuthUserSummary {
  uid: string
  email?: string
  displayName: string
  isAnonymous: boolean
  provider: 'local' | 'firebase'
}

export interface LeaderboardEntry {
  uid: string
  displayName: string
  elo: number
  eloSource: EloSource
  puzzlesSolved: number
  sabotageWins: number
  mentorKarma: number
  moves?: number
  elapsedMs?: number
  isCurrentUser?: boolean
}

export interface CustomBlueprintItem {
  id: string
  title: string
  creator: string
  strategyNote: string
  targetMode: TargetMode
  movesSan: string[]
  likes: number
  createdAt: string
}

export interface PersonalBestRecord {
  bestMoves: number
  bestMs: number
  achievedAt: string
}

export interface DailyQuestState {
  dateStr: string
  progress: Record<string, number>
  claimedIds: string[]
}

export type MonetizationSkuId =
  | 'club-pass-lifetime'
  | 'cosmetics-vault-lifetime'
  | 'pack-cozy-cabin'
  | 'pack-tournament-pro'
  | 'pack-royal-marble'
  | 'pack-midnight-neon'

export type EntitlementProvider =
  | 'paddle'
  | 'lemonsqueezy'
  | 'revenuecat'
  | 'google-play'
  | 'apple-appstore'
  | 'preview-local'

export interface PlayerEntitlements {
  hasClubPass: boolean
  hasCosmeticsVault: boolean
  ownedPacks: MonetizationSkuId[]
  purchasedAt?: Record<string, string>
  provider?: EntitlementProvider
}

export interface PlayerProfile {
  uid: string
  email?: string
  authProvider: 'guest' | 'email' | 'google'
  displayName: string
  coins: number
  competitiveElo: number
  eloSource: EloSource
  linkedChessAccount?: LinkedChessAccount
  mentorKarma: number
  unlockedSkins: PieceSkinId[]
  unlockedBoards: BoardThemeId[]
  unlockedVfx: VfxId[]
  unlockedEnvironments: EnvironmentId[]
  equippedSkin: PieceSkinId
  equippedBoard: BoardThemeId
  equippedVfx: VfxId
  equippedEnvironment: EnvironmentId
  boardViewMode: BoardViewMode
  uiTheme: UiThemeId
  completedDailyKeys: string[]
  dailyStreak: number
  lastDailyDate?: string
  bestDailyStreak?: number
  streakFreezes?: number
  completedAcademyIds: string[]
  storyStars: Record<string, number>
  storyUnlockAll: boolean
  completedDetectiveIds: string[]
  customBlueprints: CustomBlueprintItem[]
  upvotedBlueprintIds: string[]
  puzzlesSolved: number
  sabotageWins: number
  coopGamesCompleted: number
  tournamentsWon: number
  soundMuted: boolean
  ghostOverlayDefault: boolean
  ambientMood?: AmbientMoodId
  ambientVisualsEnabled?: boolean
  hapticsEnabled?: boolean
  premovesEnabled?: boolean
  sfxVolume?: number
  ambientVolume?: number
  autoMatchMood?: boolean
  hasCompletedIntroHook?: boolean
  personalBests?: Record<string, PersonalBestRecord>
  unlockedStamps?: string[]
  equippedTitle?: string
  dailyQuestState?: DailyQuestState
  maxFlowStreak?: number
  solvedWithMoodCount?: number
  zeroRewindThreeStarCount?: number
  entitlements?: PlayerEntitlements
}

export interface TimedMove {
  san: string
  ms: number
}

export interface GhostChallengePayload {
  seed: string
  plyCount: number
  targetMode: TargetMode
  creatorName: string
  ghostMoves: TimedMove[]
  parMoves: number
  title?: string
  difficulty?: DifficultyTier
  forgiving?: boolean
  solutionSan?: string[]
}

export type AppTab =
  | 'hub'
  | 'story'
  | 'quick-play'
  | 'daily'
  | 'academy'
  | 'sensei'
  | 'detective'
  | 'sabotage'
  | 'race'
  | 'coop'
  | 'royale'
  | 'creator'
  | 'leaderboards'
  | 'account'
  | 'store'
