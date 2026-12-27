import { useCallback, useEffect, useRef, useState } from 'react'
import { AMBIENT_MOODS, ambientSoundscapes } from '../audio/ambientSoundscapes'
import { soundEffects } from '../audio/soundEffects'
import {
  BOARD_THEMES,
  ENVIRONMENTS,
  PIECE_SKINS,
  VFX_EFFECTS,
  getBoardTheme,
  getEnvironment,
} from '../config/cosmetics'
import {
  CLUB_COIN_MULTIPLIER,
  createDefaultEntitlements,
  getProductById,
  isStylePackSkuId,
  isValidSkuId,
} from '../config/monetization'
import { evaluateUnlockedStamps, getStampById } from '../config/stamps'
import { UI_THEMES } from '../config/uiThemes'
import {
  applyDailyQuestEvents,
  getLocalDateKey,
  markDailyQuestClaimed,
  normalizeDailyQuestState,
  type DailyQuestEventType,
} from '../engine/dailyQuests'
import {
  createBaseGuestProfile,
  syncProfileToBackend,
} from '../services/cloudSyncService'
import type {
  AmbientMoodId,
  BoardThemeId,
  BoardViewMode,
  CustomBlueprintItem,
  EloSource,
  EntitlementProvider,
  EnvironmentId,
  LinkedChessAccount,
  MonetizationSkuId,
  PersonalBestRecord,
  PieceSkinId,
  PlayerEntitlements,
  PlayerProfile,
  UiThemeId,
  VfxId,
} from '../types/game'
import { haptics } from '../utils/haptics'

const STORAGE_KEY = 'rechess_profile_v1'
const DEFAULT_SFX_VOLUME = 0.8
const DEFAULT_AMBIENT_VOLUME = 0.45
const MAX_STREAK_FREEZES = 2

export interface SolveRecordMeta {
  stars?: number
  rewinds?: number
  modeEvent?: DailyQuestEventType
}

export interface DailyStreakResolution {
  nextStreak: number
  nextFreezes: number
  shieldUsed: boolean
  earnedShield: boolean
}

export function clampElo(elo: number): number {
  if (!Number.isFinite(elo)) return 800
  return Math.max(400, Math.min(3000, Math.round(elo)))
}

function clampUnitVolume(vol: unknown, fallback: number): number {
  if (typeof vol !== 'number' || !Number.isFinite(vol)) return fallback
  return Math.max(0, Math.min(1, vol))
}

function clampStreakFreezes(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0
  return Math.max(0, Math.min(MAX_STREAK_FREEZES, Math.floor(val)))
}

function clampNonNegativeInt(val: unknown, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback
  return Math.max(0, Math.floor(val))
}

function getOffsetDateStr(dateStr: string, offsetDays: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utcDate = new Date(Date.UTC(year, month - 1, day))
  if (Number.isNaN(utcDate.getTime())) return null
  utcDate.setUTCDate(utcDate.getUTCDate() + offsetDays)
  const y = utcDate.getUTCFullYear()
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0')
  const d = String(utcDate.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Resolves the next daily streak and Streak Shield grace-valve state.
 * - Same day: preserves streak & shields unchanged.
 * - Consecutive day (1 day gap): increments streak and grants +1 Streak Shield
 *   on every 3-day streak milestone (capped at 2).
 * - Club Pass (`hasUnlimitedShields = true`) with any skipped day(s) and `prevStreak > 0`:
 *   preserves & increments the streak WITHOUT consuming `streakFreezes` and flags `shieldUsed`.
 * - Single missed day (2 day gap) with `streakFreezes > 0` and `prevStreak > 0`:
 *   consumes 1 Streak Shield, preserves & increments the streak, and flags `shieldUsed`.
 * - 2+ missed days or 0 shields on a missed day: resets streak to 1.
 */
export function resolveDailyStreakUpdate(
  prevStreak: number,
  lastDailyDate: string | undefined,
  dateStr: string,
  streakFreezes = 0,
  hasUnlimitedShields = false
): DailyStreakResolution {
  const safePrev = clampNonNegativeInt(prevStreak, 0)
  const safeFreezes = clampStreakFreezes(streakFreezes)

  if (lastDailyDate === dateStr) {
    return {
      nextStreak: safePrev,
      nextFreezes: safeFreezes,
      shieldUsed: false,
      earnedShield: false,
    }
  }

  // Westward timezone travel / local clock behind last recorded date: preserve existing streak
  if (
    lastDailyDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(lastDailyDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateStr) &&
    dateStr < lastDailyDate
  ) {
    return {
      nextStreak: safePrev,
      nextFreezes: safeFreezes,
      shieldUsed: false,
      earnedShield: false,
    }
  }

  const yesterdayStr = getOffsetDateStr(dateStr, -1)
  if (yesterdayStr && lastDailyDate === yesterdayStr) {
    const nextStreak = safePrev + 1
    const earnedShield =
      nextStreak > 0 && nextStreak % 3 === 0 && safeFreezes < MAX_STREAK_FREEZES
    return {
      nextStreak,
      nextFreezes: earnedShield ? safeFreezes + 1 : safeFreezes,
      shieldUsed: false,
      earnedShield,
    }
  }

  // Club Pass Unlimited Streak Shields: any skipped day(s) keep the streak alive without consuming freezes
  if (
    hasUnlimitedShields &&
    safePrev > 0 &&
    lastDailyDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(lastDailyDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateStr) &&
    dateStr > lastDailyDate
  ) {
    return {
      nextStreak: safePrev + 1,
      nextFreezes: safeFreezes,
      shieldUsed: true,
      earnedShield: false,
    }
  }

  const twoDaysAgoStr = getOffsetDateStr(dateStr, -2)
  if (twoDaysAgoStr && lastDailyDate === twoDaysAgoStr && safePrev > 0 && safeFreezes > 0) {
    return {
      nextStreak: safePrev + 1,
      nextFreezes: safeFreezes - 1,
      shieldUsed: true,
      earnedShield: false,
    }
  }

  return {
    nextStreak: 1,
    nextFreezes: safeFreezes,
    shieldUsed: false,
    earnedShield: false,
  }
}

/**
 * Computes the next daily streak from the previous streak, last solved local date,
 * today's local date (`YYYY-MM-DD`), optional Streak Shield count, and optional Club Pass unlimited shields.
 */
export function computeNextDailyStreak(
  prevStreak: number,
  lastDailyDate: string | undefined,
  dateStr: string,
  streakFreezes = 0,
  hasUnlimitedShields = false
): number {
  return resolveDailyStreakUpdate(
    prevStreak,
    lastDailyDate,
    dateStr,
    streakFreezes,
    hasUnlimitedShields
  ).nextStreak
}

export function isBetterPersonalBest(
  existing: PersonalBestRecord | undefined,
  moves: number,
  ms: number
): boolean {
  if (!Number.isFinite(moves) || moves <= 0) return false
  const cleanMoves = Math.round(moves)
  if (cleanMoves <= 0) return false
  const cleanMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0
  if (!existing) return true
  if (cleanMoves < existing.bestMoves) return true
  if (cleanMoves === existing.bestMoves && cleanMs > 0 && (existing.bestMs <= 0 || cleanMs < existing.bestMs)) {
    return true
  }
  return false
}

function resolveValidAmbientMood(mood: unknown): AmbientMoodId {
  if (typeof mood === 'string' && AMBIENT_MOODS.some((m) => m.id === mood)) {
    return mood as AmbientMoodId
  }
  return 'off'
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const MAX_PERSONAL_BESTS = 200
const MAX_CUSTOM_BLUEPRINTS = 50
const MAX_COMPLETED_DAILY_KEYS = 365
const MAX_UPVOTED_BLUEPRINT_IDS = 200
const MAX_DISPLAY_NAME_LENGTH = 40

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false
  const proto = Object.getPrototypeOf(val)
  return proto === Object.prototype || proto === null
}

function sanitizeStringArray(raw: unknown, maxLen?: number): string[] {
  if (!Array.isArray(raw)) return []
  const filtered = raw.filter(
    (item): item is string =>
      typeof item === 'string' && item.length > 0 && !FORBIDDEN_KEYS.has(item)
  )
  return typeof maxLen === 'number' && filtered.length > maxLen
    ? filtered.slice(-maxLen)
    : filtered
}

function sanitizeStoryStars(raw: unknown): Record<string, number> {
  if (!isPlainObject(raw)) return {}
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_KEYS.has(k)) continue
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[k] = Math.min(3, Math.floor(v))
    }
  }
  return out
}

function sanitizeCustomBlueprints(raw: unknown): CustomBlueprintItem[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (item): item is CustomBlueprintItem =>
        isPlainObject(item) &&
        typeof item.id === 'string' &&
        !FORBIDDEN_KEYS.has(item.id) &&
        typeof item.title === 'string' &&
        Array.isArray(item.movesSan)
    )
    .slice(0, MAX_CUSTOM_BLUEPRINTS)
}

function boundPersonalBests(
  records: Record<string, PersonalBestRecord>
): Record<string, PersonalBestRecord> {
  const entries = Object.entries(records).filter(([k]) => !FORBIDDEN_KEYS.has(k))
  if (entries.length <= MAX_PERSONAL_BESTS) {
    const out: Record<string, PersonalBestRecord> = {}
    for (const [k, v] of entries) out[k] = v
    return out
  }
  entries.sort((a, b) => (b[1].achievedAt ?? '').localeCompare(a[1].achievedAt ?? ''))
  const out: Record<string, PersonalBestRecord> = {}
  for (const [k, v] of entries.slice(0, MAX_PERSONAL_BESTS)) {
    out[k] = v
  }
  return out
}

function sanitizePersonalBests(
  raw: unknown
): Record<string, PersonalBestRecord> {
  if (!isPlainObject(raw)) return {}
  const out: Record<string, PersonalBestRecord> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_KEYS.has(k)) continue
    if (!isPlainObject(v)) continue
    const rec = v as Partial<PersonalBestRecord>
    if (typeof rec.bestMoves === 'number' && Number.isFinite(rec.bestMoves)) {
      const cleanMoves = Math.round(rec.bestMoves)
      if (cleanMoves > 0) {
        out[k] = {
          bestMoves: cleanMoves,
          bestMs: clampNonNegativeInt(rec.bestMs, 0),
          achievedAt: typeof rec.achievedAt === 'string' ? rec.achievedAt : new Date().toISOString(),
        }
      }
    }
  }
  return boundPersonalBests(out)
}

function sanitizeLinkedChessAccount(raw: unknown): LinkedChessAccount | undefined {
  if (!isPlainObject(raw)) return undefined
  if (raw.platform !== 'chess.com' && raw.platform !== 'lichess') return undefined
  if (typeof raw.username !== 'string' || !raw.username.trim()) return undefined
  if (typeof raw.rating !== 'number' || !Number.isFinite(raw.rating)) return undefined
  if (typeof raw.syncedAt !== 'string') return undefined
  const verificationMethod =
    raw.verificationMethod === 'chesscom-profile-code' ||
    raw.verificationMethod === 'lichess-oauth' ||
    raw.verificationMethod === 'lichess-profile-code'
      ? raw.verificationMethod
      : undefined
  return {
    platform: raw.platform,
    username: raw.username.trim().slice(0, 30),
    rating: Math.max(100, Math.min(3500, Math.round(raw.rating))),
    syncedAt: raw.syncedAt.slice(0, 40),
    verified: raw.verified === true ? true : undefined,
    verificationMethod,
    ownerUid: typeof raw.ownerUid === 'string' ? raw.ownerUid.slice(0, 128) : undefined,
  }
}

function sanitizeEntitlements(raw: unknown): PlayerEntitlements {
  if (!isPlainObject(raw)) {
    return createDefaultEntitlements()
  }

  const ownedPacks = Array.from(
    new Set<MonetizationSkuId>(
      sanitizeStringArray(raw.ownedPacks).filter((id): id is MonetizationSkuId =>
        isStylePackSkuId(id)
      )
    )
  )

  let purchasedAt: Record<string, string> | undefined
  if (isPlainObject(raw.purchasedAt)) {
    const cleanDates: Record<string, string> = {}
    for (const [k, v] of Object.entries(raw.purchasedAt)) {
      if (FORBIDDEN_KEYS.has(k) || !isValidSkuId(k)) continue
      if (typeof v === 'string' && v.trim().length > 0) {
        cleanDates[k] = v.trim().slice(0, 40)
      }
    }
    if (Object.keys(cleanDates).length > 0) {
      purchasedAt = cleanDates
    }
  }

  const provider: EntitlementProvider | undefined =
    raw.provider === 'paddle' ||
    raw.provider === 'lemonsqueezy' ||
    raw.provider === 'revenuecat' ||
    raw.provider === 'google-play' ||
    raw.provider === 'apple-appstore' ||
    raw.provider === 'preview-local'
      ? raw.provider
      : undefined

  return {
    hasClubPass: raw.hasClubPass === true,
    hasCosmeticsVault: raw.hasCosmeticsVault === true,
    ownedPacks,
    ...(purchasedAt ? { purchasedAt } : {}),
    ...(provider ? { provider } : {}),
  }
}

function applyClubCoinBoost(
  coins: number,
  profile: Pick<PlayerProfile, 'entitlements'>
): number {
  const safe = clampNonNegativeInt(coins, 0)
  if (safe <= 0) return 0
  return profile.entitlements?.hasClubPass ? Math.round(safe * CLUB_COIN_MULTIPLIER) : safe
}

function withEvaluatedStamps(profile: PlayerProfile): PlayerProfile {
  const unlockedStamps = evaluateUnlockedStamps(profile)
  const equippedValid =
    profile.equippedTitle &&
    unlockedStamps.some((id) => {
      if (id === profile.equippedTitle) return true
      const stamp = getStampById(id)
      return stamp?.title.toLowerCase() === profile.equippedTitle?.toLowerCase()
    })
      ? profile.equippedTitle
      : undefined
  return {
    ...profile,
    unlockedStamps,
    equippedTitle: equippedValid,
  }
}

function hydrateProfile(rawInput: Partial<PlayerProfile> | null | undefined): PlayerProfile {
  const base = createBaseGuestProfile()
  const parsed: Partial<PlayerProfile> = isPlainObject(rawInput)
    ? (rawInput as Partial<PlayerProfile>)
    : {}

  const sanitizedEntitlements = sanitizeEntitlements(parsed.entitlements)

  const validSkinIds = new Set<string>(PIECE_SKINS.map((s) => s.id))
  const validBoardIds = new Set<string>(BOARD_THEMES.map((b) => b.id))
  const validVfxIds = new Set<string>(VFX_EFFECTS.map((v) => v.id))
  const validEnvIds = new Set<string>(ENVIRONMENTS.map((e) => e.id))

  const mergedSkins = Array.from(
    new Set<PieceSkinId>([
      'staunton',
      ...(sanitizedEntitlements.hasCosmeticsVault ? PIECE_SKINS.map((s) => s.id) : []),
      ...(sanitizeStringArray(parsed.unlockedSkins).filter((id) =>
        validSkinIds.has(id)
      ) as PieceSkinId[]),
    ])
  )
  const mergedBoards = Array.from(
    new Set<BoardThemeId>([
      'emerald-club',
      'architect-cyan',
      'lichess-classic',
      ...(sanitizedEntitlements.hasCosmeticsVault ? BOARD_THEMES.map((b) => b.id) : []),
      ...(sanitizeStringArray(parsed.unlockedBoards).filter((id) =>
        validBoardIds.has(id)
      ) as BoardThemeId[]),
    ])
  )
  const mergedVfx = Array.from(
    new Set<VfxId>([
      'emerald-snap',
      ...(sanitizedEntitlements.hasCosmeticsVault ? VFX_EFFECTS.map((v) => v.id) : []),
      ...(sanitizeStringArray(parsed.unlockedVfx).filter((id) =>
        validVfxIds.has(id)
      ) as VfxId[]),
    ])
  )
  const mergedEnvs = Array.from(
    new Set<EnvironmentId>([
      'studio',
      ...(sanitizedEntitlements.hasCosmeticsVault ? ENVIRONMENTS.map((e) => e.id) : []),
      ...(sanitizeStringArray(parsed.unlockedEnvironments).filter((id) =>
        validEnvIds.has(id)
      ) as EnvironmentId[]),
    ])
  )

  const validSkin = PIECE_SKINS.some((s) => s.id === parsed.equippedSkin)
    ? (parsed.equippedSkin as PieceSkinId)
    : 'staunton'
  const validBoard = BOARD_THEMES.some((b) => b.id === parsed.equippedBoard)
    ? (parsed.equippedBoard as BoardThemeId)
    : 'emerald-club'
  const validVfx = VFX_EFFECTS.some((v) => v.id === parsed.equippedVfx)
    ? (parsed.equippedVfx as VfxId)
    : 'emerald-snap'
  const validEnv = ENVIRONMENTS.some((e) => e.id === parsed.equippedEnvironment)
    ? (parsed.equippedEnvironment as EnvironmentId)
    : 'studio'
  const validUiTheme = UI_THEMES.some((t) => t.id === parsed.uiTheme)
    ? (parsed.uiTheme as UiThemeId)
    : 'classic-club'

  const validEloSource: EloSource =
    parsed.eloSource === 'placement-test' ||
    parsed.eloSource === 'chess.com' ||
    parsed.eloSource === 'lichess' ||
    parsed.eloSource === 'uncalibrated'
      ? parsed.eloSource
      : 'uncalibrated'

  const validAuthProvider: PlayerProfile['authProvider'] =
    parsed.authProvider === 'email' ||
    parsed.authProvider === 'google' ||
    parsed.authProvider === 'guest'
      ? parsed.authProvider
      : 'guest'

  const parsedLinked = sanitizeLinkedChessAccount(parsed.linkedChessAccount)

  const hasLegacyUnverifiedLink =
    (validEloSource === 'chess.com' || validEloSource === 'lichess') &&
    !parsedLinked?.verified

  const safeDailyStreak = clampNonNegativeInt(parsed.dailyStreak, 0)
  const safeBestDailyStreak = Math.max(
    safeDailyStreak,
    clampNonNegativeInt(parsed.bestDailyStreak, safeDailyStreak)
  )

  const rawQuest = parsed.dailyQuestState
  const sanitizedDailyQuestState =
    isPlainObject(rawQuest) &&
    typeof rawQuest.dateStr === 'string' &&
    rawQuest.dateStr.trim().length > 0
      ? normalizeDailyQuestState(
          rawQuest as unknown as PlayerProfile['dailyQuestState'],
          rawQuest.dateStr
        )
      : undefined

  // Explicitly populate ONLY allowlisted PlayerProfile fields (never spread untrusted parsed keys)
  const hydrated: PlayerProfile = {
    uid:
      typeof parsed.uid === 'string' && parsed.uid.trim() && !FORBIDDEN_KEYS.has(parsed.uid.trim())
        ? parsed.uid.trim().slice(0, 128)
        : base.uid,
    email:
      typeof parsed.email === 'string' && parsed.email.trim()
        ? parsed.email.trim().slice(0, 160)
        : undefined,
    displayName:
      typeof parsed.displayName === 'string' && parsed.displayName.trim()
        ? parsed.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH)
        : base.displayName,
    authProvider: validAuthProvider,
    coins: clampNonNegativeInt(parsed.coins, base.coins),
    competitiveElo: hasLegacyUnverifiedLink
      ? 800
      : clampElo(typeof parsed.competitiveElo === 'number' ? parsed.competitiveElo : 800),
    eloSource: hasLegacyUnverifiedLink ? 'uncalibrated' : validEloSource,
    linkedChessAccount: hasLegacyUnverifiedLink ? undefined : parsedLinked,
    mentorKarma: clampNonNegativeInt(parsed.mentorKarma, 50),
    unlockedSkins: mergedSkins,
    unlockedBoards: mergedBoards,
    unlockedVfx: mergedVfx,
    unlockedEnvironments: mergedEnvs,
    equippedSkin: validSkin,
    equippedBoard: validBoard,
    equippedVfx: validVfx,
    equippedEnvironment: validEnv,
    uiTheme: validUiTheme,
    boardViewMode:
      parsed.boardViewMode === '3d' ||
      (parsed.boardViewMode as string) === '2.5d'
        ? '3d'
        : '2d',
    completedDailyKeys: sanitizeStringArray(parsed.completedDailyKeys, MAX_COMPLETED_DAILY_KEYS),
    dailyStreak: safeDailyStreak,
    lastDailyDate:
      typeof parsed.lastDailyDate === 'string' && parsed.lastDailyDate.trim()
        ? parsed.lastDailyDate.trim().slice(0, 20)
        : undefined,
    bestDailyStreak: safeBestDailyStreak,
    streakFreezes: clampStreakFreezes(parsed.streakFreezes),
    completedAcademyIds: sanitizeStringArray(parsed.completedAcademyIds),
    storyStars: sanitizeStoryStars(parsed.storyStars),
    storyUnlockAll: Boolean(parsed.storyUnlockAll ?? false),
    completedDetectiveIds: sanitizeStringArray(parsed.completedDetectiveIds),
    customBlueprints: sanitizeCustomBlueprints(parsed.customBlueprints),
    upvotedBlueprintIds: sanitizeStringArray(parsed.upvotedBlueprintIds, MAX_UPVOTED_BLUEPRINT_IDS),
    puzzlesSolved: clampNonNegativeInt(parsed.puzzlesSolved, 0),
    sabotageWins: clampNonNegativeInt(parsed.sabotageWins, 0),
    coopGamesCompleted: clampNonNegativeInt(parsed.coopGamesCompleted, 0),
    tournamentsWon: clampNonNegativeInt(parsed.tournamentsWon, 0),
    soundMuted: Boolean(parsed.soundMuted ?? false),
    ghostOverlayDefault: parsed.ghostOverlayDefault !== false,
    ambientMood: resolveValidAmbientMood(parsed.ambientMood),
    ambientVisualsEnabled: parsed.ambientVisualsEnabled !== false,
    hapticsEnabled: parsed.hapticsEnabled !== false,
    premovesEnabled: parsed.premovesEnabled !== false,
    sfxVolume: clampUnitVolume(parsed.sfxVolume, DEFAULT_SFX_VOLUME),
    ambientVolume: clampUnitVolume(parsed.ambientVolume, DEFAULT_AMBIENT_VOLUME),
    autoMatchMood: Boolean(parsed.autoMatchMood ?? false),
    hasCompletedIntroHook: Boolean(parsed.hasCompletedIntroHook ?? false),
    personalBests: sanitizePersonalBests(parsed.personalBests),
    unlockedStamps: sanitizeStringArray(parsed.unlockedStamps),
    equippedTitle: typeof parsed.equippedTitle === 'string' ? parsed.equippedTitle.slice(0, 64) : undefined,
    dailyQuestState: sanitizedDailyQuestState,
    maxFlowStreak: clampNonNegativeInt(parsed.maxFlowStreak, 0),
    solvedWithMoodCount: clampNonNegativeInt(parsed.solvedWithMoodCount, 0),
    zeroRewindThreeStarCount: clampNonNegativeInt(parsed.zeroRewindThreeStarCount, 0),
    entitlements: sanitizedEntitlements,
  }

  return withEvaluatedStamps(hydrated)
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createBaseGuestProfile()
    const parsed = JSON.parse(raw, (key, value) =>
      FORBIDDEN_KEYS.has(key) ? undefined : value
    ) as unknown
    if (!isPlainObject(parsed)) return createBaseGuestProfile()
    return hydrateProfile(parsed as Partial<PlayerProfile>)
  } catch {
    return createBaseGuestProfile()
  }
}

function isAmbientActiveForProfile(profile: PlayerProfile): boolean {
  return !profile.soundMuted && (profile.ambientMood ?? 'off') !== 'off'
}

export function useProfileStore() {
  const [profile, setProfile] = useState<PlayerProfile>(loadProfile)
  const [lastStreakShieldSaved, setLastStreakShieldSaved] = useState(false)
  const profileRef = useRef(profile)
  profileRef.current = profile
  const soundMutedRef = useRef(profile.soundMuted)
  soundMutedRef.current = profile.soundMuted
  const personalBestsRef = useRef<Record<string, PersonalBestRecord>>(
    profile.personalBests ?? {}
  )
  personalBestsRef.current = profile.personalBests ?? {}

  // Reactive audio, haptics, material surface, and ambient soundscape synchronization
  useEffect(() => {
    const sfxVol = clampUnitVolume(profile.sfxVolume, DEFAULT_SFX_VOLUME)
    const ambVol = clampUnitVolume(profile.ambientVolume, DEFAULT_AMBIENT_VOLUME)
    const mood = resolveValidAmbientMood(profile.ambientMood)
    const boardCfg = getBoardTheme(profile.equippedBoard)

    soundEffects.setMuted(profile.soundMuted)
    soundEffects.setVolume(sfxVol)
    soundEffects.setSurface(boardCfg.surface)

    ambientSoundscapes.setMuted(profile.soundMuted)
    ambientSoundscapes.setVolume(ambVol)
    ambientSoundscapes.setMood(mood)

    haptics.setEnabled(profile.hapticsEnabled !== false)
  }, [
    profile.soundMuted,
    profile.sfxVolume,
    profile.ambientVolume,
    profile.ambientMood,
    profile.equippedBoard,
    profile.hapticsEnabled,
  ])

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const themeCfg =
        UI_THEMES.find((t) => t.id === profile.uiTheme) ?? UI_THEMES[0]
      document.documentElement.dataset.uiTheme = themeCfg.id
      document.documentElement.dataset.themeMode = themeCfg.mode
    }
  }, [profile.uiTheme])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
    } catch {
      // Ignore storage quota errors
    }
    const timer = window.setTimeout(() => {
      void syncProfileToBackend(profile)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [profile])

  const applyAuthProfile = useCallback((loaded: PlayerProfile) => {
    setLastStreakShieldSaved(false)
    setProfile(hydrateProfile(loaded))
  }, [])

  const updateDisplayName = useCallback((name: string) => {
    const clean = name.trim().slice(0, MAX_DISPLAY_NAME_LENGTH)
    if (!clean) return
    setProfile((prev) => ({ ...prev, displayName: clean }))
  }, [])

  const setCompetitiveElo = useCallback(
    (elo: number, source: EloSource, linked?: LinkedChessAccount) => {
      setProfile((prev) => ({
        ...prev,
        competitiveElo: clampElo(elo),
        eloSource: source,
        linkedChessAccount: linked ?? prev.linkedChessAccount,
      }))
    },
    []
  )

  const unlinkChessAccount = useCallback(() => {
    setProfile((prev) => {
      const wasLinkedElo = prev.eloSource === 'chess.com' || prev.eloSource === 'lichess'
      return {
        ...prev,
        linkedChessAccount: undefined,
        eloSource: wasLinkedElo ? 'uncalibrated' : prev.eloSource,
        competitiveElo: wasLinkedElo ? 800 : prev.competitiveElo,
      }
    })
  }, [])

  const awardMentorKarma = useCallback((amount: number) => {
    if (!Number.isFinite(amount)) return
    const delta = Math.round(amount)
    setProfile((prev) =>
      withEvaluatedStamps({
        ...prev,
        mentorKarma: Math.max(0, prev.mentorKarma + delta),
      })
    )
  }, [])

  const awardCoins = useCallback((amount: number) => {
    if (!Number.isFinite(amount)) return
    const delta = Math.round(amount)
    setProfile((prev) => ({
      ...prev,
      coins: Math.max(0, prev.coins + delta),
    }))
  }, [])

  const recordPuzzleSolved = useCallback(
    (coinReward: number, meta?: SolveRecordMeta) => {
      const safeCoins = clampNonNegativeInt(coinReward, 0)
      const todayKey = getLocalDateKey()
      setProfile((prev) => {
        const events: DailyQuestEventType[] = ['any_solve']
        if (meta?.modeEvent) events.push(meta.modeEvent)
        if ((meta?.stars ?? 0) >= 3) events.push('three_star_or_flow')

        const solvedWithMoodCount =
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0)
        const zeroRewindThreeStarCount =
          (prev.zeroRewindThreeStarCount ?? 0) +
          ((meta?.stars ?? 0) >= 3 && meta?.rewinds === 0 ? 1 : 0)

        return withEvaluatedStamps({
          ...prev,
          coins: prev.coins + applyClubCoinBoost(safeCoins, prev),
          puzzlesSolved: prev.puzzlesSolved + 1,
          solvedWithMoodCount,
          zeroRewindThreeStarCount,
          dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, events),
        })
      })
    },
    []
  )

  const recordDailySolved = useCallback(
    (dailyKey: string, dateStr: string, coinReward: number, meta?: SolveRecordMeta) => {
      const safeCoins = clampNonNegativeInt(coinReward, 0)
      const snap = profileRef.current
      if (!snap.completedDailyKeys.includes(dailyKey)) {
        const previewRes = resolveDailyStreakUpdate(
          snap.dailyStreak,
          snap.lastDailyDate,
          dateStr,
          snap.streakFreezes ?? 0,
          Boolean(snap.entitlements?.hasClubPass)
        )
        setLastStreakShieldSaved(previewRes.shieldUsed)
      }

      setProfile((prev) => {
        const alreadyCompleted = prev.completedDailyKeys.includes(dailyKey)
        const earnedZeroRewindThreeStar =
          (meta?.stars ?? 0) >= 3 && meta?.rewinds === 0 ? 1 : 0

        if (alreadyCompleted) {
          const replayEvents: DailyQuestEventType[] = []
          if ((meta?.stars ?? 0) >= 3) replayEvents.push('three_star_or_flow')
          const moodInc = isAmbientActiveForProfile(prev) ? 1 : 0
          if (earnedZeroRewindThreeStar === 0 && replayEvents.length === 0 && moodInc === 0) {
            return prev
          }
          return withEvaluatedStamps({
            ...prev,
            solvedWithMoodCount: (prev.solvedWithMoodCount ?? 0) + moodInc,
            zeroRewindThreeStarCount:
              (prev.zeroRewindThreeStarCount ?? 0) + earnedZeroRewindThreeStar,
            dailyQuestState:
              replayEvents.length > 0
                ? applyDailyQuestEvents(prev.dailyQuestState, dateStr, replayEvents)
                : prev.dailyQuestState,
          })
        }

        const streakRes = resolveDailyStreakUpdate(
          prev.dailyStreak,
          prev.lastDailyDate,
          dateStr,
          prev.streakFreezes ?? 0,
          Boolean(prev.entitlements?.hasClubPass)
        )

        const events: DailyQuestEventType[] = ['daily_solve']
        if ((meta?.stars ?? 0) >= 3) events.push('three_star_or_flow')
        const solvedWithMoodCount =
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0)
        const zeroRewindThreeStarCount =
          (prev.zeroRewindThreeStarCount ?? 0) + earnedZeroRewindThreeStar

        // Never regress lastDailyDate backwards on westward timezone travel
        const nextLastDailyDate =
          prev.lastDailyDate &&
          /^\d{4}-\d{2}-\d{2}$/.test(prev.lastDailyDate) &&
          /^\d{4}-\d{2}-\d{2}$/.test(dateStr) &&
          dateStr < prev.lastDailyDate
            ? prev.lastDailyDate
            : dateStr

        return withEvaluatedStamps({
          ...prev,
          coins: prev.coins + applyClubCoinBoost(safeCoins, prev),
          completedDailyKeys: [...prev.completedDailyKeys, dailyKey].slice(
            -MAX_COMPLETED_DAILY_KEYS
          ),
          dailyStreak: streakRes.nextStreak,
          bestDailyStreak: Math.max(prev.bestDailyStreak ?? 0, streakRes.nextStreak),
          streakFreezes: streakRes.nextFreezes,
          lastDailyDate: nextLastDailyDate,
          puzzlesSolved: prev.puzzlesSolved + 1,
          solvedWithMoodCount,
          zeroRewindThreeStarCount,
          dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, dateStr, events),
        })
      })
    },
    []
  )

  const dismissStreakShieldNotice = useCallback(() => {
    setLastStreakShieldSaved(false)
  }, [])

  const recordAcademySolved = useCallback(
    (lessonId: string, coinReward: number, meta?: SolveRecordMeta) => {
      const safeCoins = clampNonNegativeInt(coinReward, 0)
      const todayKey = getLocalDateKey()
      setProfile((prev) => {
        const alreadyDone = prev.completedAcademyIds.includes(lessonId)
        const events: DailyQuestEventType[] = ['any_solve']
        if ((meta?.stars ?? 0) >= 3) events.push('three_star_or_flow')
        const solvedWithMoodCount =
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0)
        const zeroRewindThreeStarCount =
          (prev.zeroRewindThreeStarCount ?? 0) +
          ((meta?.stars ?? 0) >= 3 && meta?.rewinds === 0 ? 1 : 0)
        return withEvaluatedStamps({
          ...prev,
          coins: alreadyDone ? prev.coins : prev.coins + applyClubCoinBoost(safeCoins, prev),
          mentorKarma: alreadyDone ? prev.mentorKarma : prev.mentorKarma + 15,
          completedAcademyIds: alreadyDone
            ? prev.completedAcademyIds
            : [...prev.completedAcademyIds, lessonId],
          puzzlesSolved: alreadyDone ? prev.puzzlesSolved : prev.puzzlesSolved + 1,
          solvedWithMoodCount,
          zeroRewindThreeStarCount,
          dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, events),
        })
      })
    },
    []
  )

  const recordStoryStageSolved = useCallback(
    (stageKey: string, stars: number, coinReward: number, meta?: SolveRecordMeta) => {
      const safeCoins = clampNonNegativeInt(coinReward, 0)
      const safeStars = clampNonNegativeInt(stars, 0)
      const todayKey = getLocalDateKey()
      setProfile((prev) => {
        const prevStars = prev.storyStars[stageKey] ?? 0
        const resolvedStars = Math.min(3, Math.max(safeStars, clampNonNegativeInt(meta?.stars, 0)))
        const nextStars = Math.max(prevStars, resolvedStars)
        const isFirstCompletion = prevStars === 0
        const events: DailyQuestEventType[] = ['story_solve']
        if (resolvedStars >= 3) events.push('three_star_or_flow')

        const solvedWithMoodCount =
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0)
        const zeroRewindThreeStarCount =
          (prev.zeroRewindThreeStarCount ?? 0) +
          (resolvedStars >= 3 && meta?.rewinds === 0 ? 1 : 0)

        const baseReward = isFirstCompletion ? safeCoins : Math.round(safeCoins * 0.2)

        return withEvaluatedStamps({
          ...prev,
          coins: prev.coins + applyClubCoinBoost(baseReward, prev),
          storyStars: { ...prev.storyStars, [stageKey]: nextStars },
          puzzlesSolved: isFirstCompletion ? prev.puzzlesSolved + 1 : prev.puzzlesSolved,
          solvedWithMoodCount,
          zeroRewindThreeStarCount,
          dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, events),
        })
      })
    },
    []
  )

  const toggleStoryUnlockAll = useCallback(() => {
    setProfile((prev) => ({ ...prev, storyUnlockAll: !prev.storyUnlockAll }))
  }, [])

  const recordDetectiveSolved = useCallback(
    (caseId: string, coinReward: number, meta?: SolveRecordMeta) => {
      const safeCoins = clampNonNegativeInt(coinReward, 0)
      const todayKey = getLocalDateKey()
      setProfile((prev) => {
        const done = prev.completedDetectiveIds.includes(caseId)
        const events: DailyQuestEventType[] = ['detective_solve']
        if ((meta?.stars ?? 0) >= 3) events.push('three_star_or_flow')
        const solvedWithMoodCount =
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0)
        const zeroRewindThreeStarCount =
          (prev.zeroRewindThreeStarCount ?? 0) +
          ((meta?.stars ?? 0) >= 3 && meta?.rewinds === 0 ? 1 : 0)

        return withEvaluatedStamps({
          ...prev,
          coins: done ? prev.coins : prev.coins + applyClubCoinBoost(safeCoins, prev),
          completedDetectiveIds: done
            ? prev.completedDetectiveIds
            : [...prev.completedDetectiveIds, caseId],
          puzzlesSolved: done ? prev.puzzlesSolved : prev.puzzlesSolved + 1,
          solvedWithMoodCount,
          zeroRewindThreeStarCount,
          dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, events),
        })
      })
    },
    []
  )

  const publishCustomBlueprint = useCallback((item: CustomBlueprintItem) => {
    setProfile((prev) =>
      withEvaluatedStamps({
        ...prev,
        coins: prev.coins + 25,
        mentorKarma: prev.mentorKarma + 25,
        customBlueprints: [item, ...prev.customBlueprints].slice(0, MAX_CUSTOM_BLUEPRINTS),
      })
    )
  }, [])

  const toggleUpvoteBlueprint = useCallback((id: string) => {
    if (!id || FORBIDDEN_KEYS.has(id)) return
    setProfile((prev) => {
      const exists = prev.upvotedBlueprintIds.includes(id)
      return {
        ...prev,
        upvotedBlueprintIds: exists
          ? prev.upvotedBlueprintIds.filter((x) => x !== id)
          : [...prev.upvotedBlueprintIds, id].slice(-MAX_UPVOTED_BLUEPRINT_IDS),
      }
    })
  }, [])

  const deleteCustomBlueprint = useCallback((id: string) => {
    setProfile((prev) => ({
      ...prev,
      customBlueprints: prev.customBlueprints.filter((x) => x.id !== id),
    }))
  }, [])

  const recordSabotageWin = useCallback((coinReward: number, ranked = true) => {
    const safeCoins = clampNonNegativeInt(coinReward, 0)
    const todayKey = getLocalDateKey()
    setProfile((prev) =>
      withEvaluatedStamps({
        ...prev,
        coins: prev.coins + applyClubCoinBoost(safeCoins, prev),
        sabotageWins: prev.sabotageWins + 1,
        competitiveElo: ranked
          ? clampElo(prev.competitiveElo + 12)
          : clampElo(prev.competitiveElo),
        eloSource:
          ranked && prev.eloSource === 'uncalibrated' ? 'placement-test' : prev.eloSource,
        solvedWithMoodCount:
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0),
        dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, ['any_solve']),
      })
    )
  }, [])

  const recordRaceWin = useCallback(
    (coinReward: number, eloGainOrRanked: number | boolean = 10, ranked = true) => {
      const safeCoins = clampNonNegativeInt(coinReward, 0)
      const isRanked =
        typeof eloGainOrRanked === 'boolean' ? eloGainOrRanked : ranked
      const rawDelta = typeof eloGainOrRanked === 'number' ? eloGainOrRanked : 10
      const delta = Number.isFinite(rawDelta) ? Math.round(rawDelta) : 10
      const todayKey = getLocalDateKey()
      setProfile((prev) =>
        withEvaluatedStamps({
          ...prev,
          coins: prev.coins + applyClubCoinBoost(safeCoins, prev),
          competitiveElo: isRanked
            ? clampElo(prev.competitiveElo + delta)
            : clampElo(prev.competitiveElo),
          eloSource:
            isRanked && prev.eloSource === 'uncalibrated'
              ? 'placement-test'
              : prev.eloSource,
          puzzlesSolved: prev.puzzlesSolved + 1,
          solvedWithMoodCount:
            (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0),
          dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, ['any_solve']),
        })
      )
    },
    []
  )

  const recordCoopCompleted = useCallback((coinReward: number, karmaReward: number) => {
    const safeCoins = clampNonNegativeInt(coinReward, 0)
    const safeKarma = clampNonNegativeInt(karmaReward, 0)
    const todayKey = getLocalDateKey()
    setProfile((prev) =>
      withEvaluatedStamps({
        ...prev,
        coins: prev.coins + applyClubCoinBoost(safeCoins, prev),
        mentorKarma: prev.mentorKarma + safeKarma,
        coopGamesCompleted: prev.coopGamesCompleted + 1,
        puzzlesSolved: prev.puzzlesSolved + 1,
        solvedWithMoodCount:
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0),
        dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, ['coop_solve']),
      })
    )
  }, [])

  const recordTournamentWin = useCallback(
    (coinReward: number, karmaReward: number, eloGain: number, ranked = true) => {
      const safeCoins = clampNonNegativeInt(coinReward, 0)
      const safeKarma = clampNonNegativeInt(karmaReward, 0)
      const safeEloGain = Number.isFinite(eloGain) ? Math.round(eloGain) : 0
      const todayKey = getLocalDateKey()
      setProfile((prev) =>
        withEvaluatedStamps({
          ...prev,
          coins: prev.coins + applyClubCoinBoost(safeCoins, prev),
          mentorKarma: prev.mentorKarma + safeKarma,
          competitiveElo: ranked
            ? clampElo(prev.competitiveElo + safeEloGain)
            : clampElo(prev.competitiveElo),
          eloSource:
            ranked && prev.eloSource === 'uncalibrated'
              ? 'placement-test'
              : prev.eloSource,
          tournamentsWon: prev.tournamentsWon + 1,
          puzzlesSolved: prev.puzzlesSolved + 1,
          solvedWithMoodCount:
            (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0),
          dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, ['any_solve']),
        })
      )
    },
    []
  )

  const recordPersonalBest = useCallback((key: string, moves: number, ms: number): boolean => {
    const cleanKey = key.trim()
    if (!cleanKey || FORBIDDEN_KEYS.has(cleanKey) || !Number.isFinite(moves) || moves <= 0) {
      return false
    }
    const cleanMoves = Math.round(moves)
    if (cleanMoves <= 0) return false
    const cleanMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0
    const isNew = isBetterPersonalBest(personalBestsRef.current[cleanKey], cleanMoves, cleanMs)
    if (!isNew) return false

    const nextRec: PersonalBestRecord = {
      bestMoves: cleanMoves,
      bestMs: cleanMs,
      achievedAt: new Date().toISOString(),
    }
    personalBestsRef.current = boundPersonalBests({
      ...personalBestsRef.current,
      [cleanKey]: nextRec,
    })

    setProfile((prev) => {
      const current = prev.personalBests?.[cleanKey]
      if (!isBetterPersonalBest(current, cleanMoves, cleanMs)) {
        return prev
      }
      return {
        ...prev,
        personalBests: boundPersonalBests({
          ...(prev.personalBests ?? {}),
          [cleanKey]: nextRec,
        }),
      }
    })
    return true
  }, [])

  const recordFlowStreak = useCallback((streak: number) => {
    const clean = clampNonNegativeInt(streak, 0)
    if (clean <= 0) return
    const todayKey = getLocalDateKey()
    setProfile((prev) => {
      const nextMax = Math.max(prev.maxFlowStreak ?? 0, clean)
      const nextDailyQuestState =
        clean >= 2
          ? applyDailyQuestEvents(prev.dailyQuestState, todayKey, ['three_star_or_flow'])
          : prev.dailyQuestState
      return withEvaluatedStamps({
        ...prev,
        maxFlowStreak: nextMax,
        dailyQuestState: nextDailyQuestState,
      })
    })
  }, [])

  const claimDailyQuest = useCallback((questId: string, dateStr?: string) => {
    const targetDate = dateStr ?? getLocalDateKey()
    setProfile((prev) => {
      const res = markDailyQuestClaimed(prev.dailyQuestState, targetDate, questId)
      if (!res.claimed) return prev
      return withEvaluatedStamps({
        ...prev,
        coins: prev.coins + res.reward,
        dailyQuestState: res.nextState,
      })
    })
  }, [])

  const equipTitle = useCallback((titleId: string | undefined) => {
    setProfile((prev) => {
      if (!titleId) {
        return { ...prev, equippedTitle: undefined }
      }
      const unlocked = new Set(evaluateUnlockedStamps(prev))
      const matchedStamp =
        getStampById(titleId) ??
        Array.from(unlocked)
          .map((id) => getStampById(id))
          .find((s) => s?.title.toLowerCase() === titleId.trim().toLowerCase())
      if (!matchedStamp || !unlocked.has(matchedStamp.id)) {
        return prev
      }
      return {
        ...prev,
        unlockedStamps: Array.from(unlocked),
        equippedTitle: matchedStamp.id,
      }
    })
  }, [])

  const unlockAndEquipSkin = useCallback((skinId: PieceSkinId, price: number) => {
    const cfg = PIECE_SKINS.find((s) => s.id === skinId)
    if (!cfg || !Number.isFinite(price) || price < 0) return
    const safePrice = Math.round(price)
    setProfile((prev) => {
      if (prev.unlockedSkins.includes(skinId)) {
        return { ...prev, equippedSkin: skinId }
      }
      if (cfg.karmaRequired && prev.mentorKarma < cfg.karmaRequired) {
        return prev
      }
      if (prev.coins < safePrice) return prev
      return {
        ...prev,
        coins: prev.coins - safePrice,
        unlockedSkins: [...prev.unlockedSkins, skinId],
        equippedSkin: skinId,
      }
    })
  }, [])

  const unlockAndEquipBoard = useCallback((boardId: BoardThemeId, price: number) => {
    const cfg = BOARD_THEMES.find((b) => b.id === boardId)
    if (!cfg || !Number.isFinite(price) || price < 0) return
    const safePrice = Math.round(price)
    setProfile((prev) => {
      if (prev.unlockedBoards.includes(boardId)) {
        return { ...prev, equippedBoard: boardId }
      }
      if (cfg.karmaRequired && prev.mentorKarma < cfg.karmaRequired) {
        return prev
      }
      if (prev.coins < safePrice) return prev
      return {
        ...prev,
        coins: prev.coins - safePrice,
        unlockedBoards: [...prev.unlockedBoards, boardId],
        equippedBoard: boardId,
      }
    })
  }, [])

  const unlockAndEquipVfx = useCallback((vfxId: VfxId, price: number) => {
    const cfg = VFX_EFFECTS.find((v) => v.id === vfxId)
    if (!cfg || !Number.isFinite(price) || price < 0) return
    const safePrice = Math.round(price)
    setProfile((prev) => {
      if (prev.unlockedVfx.includes(vfxId)) {
        return { ...prev, equippedVfx: vfxId }
      }
      if (prev.coins < safePrice) return prev
      return {
        ...prev,
        coins: prev.coins - safePrice,
        unlockedVfx: [...prev.unlockedVfx, vfxId],
        equippedVfx: vfxId,
      }
    })
  }, [])

  const unlockAndEquipEnvironment = useCallback(
    (envId: EnvironmentId, price: number) => {
      const cfg = ENVIRONMENTS.find((e) => e.id === envId)
      if (!cfg || !Number.isFinite(price) || price < 0) return
      const safePrice = Math.round(price)
      setProfile((prev) => {
        const unlocked = prev.unlockedEnvironments ?? ['studio']
        const alreadyUnlocked = unlocked.includes(envId)
        if (!alreadyUnlocked && prev.coins < safePrice) return prev

        const shouldAutoMatch =
          Boolean(prev.autoMatchMood) && (prev.ambientMood ?? 'off') !== 'off'
        const nextMood = shouldAutoMatch
          ? getEnvironment(envId).defaultMood
          : prev.ambientMood

        return {
          ...prev,
          coins: alreadyUnlocked ? prev.coins : prev.coins - safePrice,
          unlockedEnvironments: alreadyUnlocked ? unlocked : [...unlocked, envId],
          equippedEnvironment: envId,
          ambientMood: nextMood,
        }
      })
    },
    []
  )

  const toggleSound = useCallback(() => {
    const willUnmute = soundMutedRef.current
    if (willUnmute) {
      soundEffects.setMuted(false)
      ambientSoundscapes.setMuted(false)
      soundEffects.unlockAudio()
      ambientSoundscapes.unlockAudio()
      soundEffects.playUiClick()
    }
    setProfile((prev) => ({ ...prev, soundMuted: !prev.soundMuted }))
  }, [])

  const setAmbientMood = useCallback((mood: AmbientMoodId) => {
    const valid = resolveValidAmbientMood(mood)
    setProfile((prev) => ({ ...prev, ambientMood: valid }))
  }, [])

  const setAmbientVisualsEnabled = useCallback((enabled: boolean) => {
    setProfile((prev) => ({ ...prev, ambientVisualsEnabled: Boolean(enabled) }))
  }, [])

  const setHapticsEnabled = useCallback((enabled: boolean) => {
    const next = Boolean(enabled)
    haptics.setEnabled(next)
    setProfile((prev) => ({ ...prev, hapticsEnabled: next }))
  }, [])

  const setPremovesEnabled = useCallback((enabled: boolean) => {
    setProfile((prev) => ({ ...prev, premovesEnabled: Boolean(enabled) }))
  }, [])

  const setSfxVolume = useCallback((vol: number) => {
    const clamped = clampUnitVolume(vol, DEFAULT_SFX_VOLUME)
    setProfile((prev) => ({ ...prev, sfxVolume: clamped }))
  }, [])

  const setAmbientVolume = useCallback((vol: number) => {
    const clamped = clampUnitVolume(vol, DEFAULT_AMBIENT_VOLUME)
    setProfile((prev) => ({ ...prev, ambientVolume: clamped }))
  }, [])

  const setAutoMatchMood = useCallback((enabled: boolean) => {
    const nextEnabled = Boolean(enabled)
    setProfile((prev) => {
      const shouldSyncMood = nextEnabled && (prev.ambientMood ?? 'off') !== 'off'
      return {
        ...prev,
        autoMatchMood: nextEnabled,
        ambientMood: shouldSyncMood
          ? getEnvironment(prev.equippedEnvironment).defaultMood
          : prev.ambientMood,
      }
    })
  }, [])

  const completeIntroHook = useCallback((welcomeCoins = 50) => {
    setProfile((prev) => {
      if (prev.hasCompletedIntroHook) return prev
      const bonus = Number.isFinite(welcomeCoins) ? Math.max(0, Math.round(welcomeCoins)) : 0
      return {
        ...prev,
        coins: prev.coins + bonus,
        hasCompletedIntroHook: true,
      }
    })
  }, [])

  const setGhostOverlayDefault = useCallback((enabled: boolean) => {
    setProfile((prev) => ({ ...prev, ghostOverlayDefault: enabled }))
  }, [])

  const setBoardViewMode = useCallback((mode: BoardViewMode) => {
    setProfile((prev) => ({ ...prev, boardViewMode: mode }))
  }, [])

  const setUiTheme = useCallback((theme: UiThemeId) => {
    setProfile((prev) => ({ ...prev, uiTheme: theme }))
  }, [])

  const grantEntitlement = useCallback(
    (skuId: MonetizationSkuId, provider: EntitlementProvider = 'preview-local') => {
      if (!isValidSkuId(skuId)) return
      const validProvider: EntitlementProvider =
        provider === 'paddle' ||
        provider === 'lemonsqueezy' ||
        provider === 'revenuecat' ||
        provider === 'google-play' ||
        provider === 'apple-appstore' ||
        provider === 'preview-local'
          ? provider
          : 'preview-local'

      setProfile((prev) => {
        const currentEnt = sanitizeEntitlements(prev.entitlements)
        const nowIso = new Date().toISOString()
        const nextPurchasedAt: Record<string, string> = {
          ...(currentEnt.purchasedAt ?? {}),
        }
        if (!nextPurchasedAt[skuId]) {
          nextPurchasedAt[skuId] = nowIso
        }

        if (skuId === 'club-pass-lifetime') {
          const nextEntitlements: PlayerEntitlements = {
            ...currentEnt,
            hasClubPass: true,
            purchasedAt: nextPurchasedAt,
            provider: validProvider,
          }
          return withEvaluatedStamps({
            ...prev,
            entitlements: nextEntitlements,
          })
        }

        if (skuId === 'cosmetics-vault-lifetime') {
          const nextEntitlements: PlayerEntitlements = {
            ...currentEnt,
            hasCosmeticsVault: true,
            purchasedAt: nextPurchasedAt,
            provider: validProvider,
          }
          return withEvaluatedStamps({
            ...prev,
            unlockedSkins: Array.from(
              new Set<PieceSkinId>([...prev.unlockedSkins, ...PIECE_SKINS.map((s) => s.id)])
            ),
            unlockedBoards: Array.from(
              new Set<BoardThemeId>([...prev.unlockedBoards, ...BOARD_THEMES.map((b) => b.id)])
            ),
            unlockedVfx: Array.from(
              new Set<VfxId>([...prev.unlockedVfx, ...VFX_EFFECTS.map((v) => v.id)])
            ),
            unlockedEnvironments: Array.from(
              new Set<EnvironmentId>([
                ...(prev.unlockedEnvironments ?? ['studio']),
                ...ENVIRONMENTS.map((e) => e.id),
              ])
            ),
            entitlements: nextEntitlements,
          })
        }

        const product = getProductById(skuId)
        if (!product.packContents) return prev

        const alreadyOwnedPack = currentEnt.ownedPacks.includes(skuId)
        const bonusCoins = alreadyOwnedPack ? 0 : clampNonNegativeInt(product.packContents.bonusCoins, 0)
        const nextOwnedPacks = alreadyOwnedPack
          ? currentEnt.ownedPacks
          : [...currentEnt.ownedPacks, skuId]

        const nextEntitlements: PlayerEntitlements = {
          ...currentEnt,
          ownedPacks: nextOwnedPacks,
          purchasedAt: nextPurchasedAt,
          provider: validProvider,
        }

        return withEvaluatedStamps({
          ...prev,
          coins: prev.coins + bonusCoins,
          unlockedSkins: Array.from(
            new Set<PieceSkinId>([...prev.unlockedSkins, ...product.packContents.skins])
          ),
          unlockedBoards: Array.from(
            new Set<BoardThemeId>([...prev.unlockedBoards, ...product.packContents.boards])
          ),
          unlockedVfx: Array.from(
            new Set<VfxId>([...prev.unlockedVfx, ...product.packContents.vfx])
          ),
          unlockedEnvironments: Array.from(
            new Set<EnvironmentId>([
              ...(prev.unlockedEnvironments ?? ['studio']),
              ...product.packContents.environments,
            ])
          ),
          entitlements: nextEntitlements,
        })
      })
    },
    []
  )

  const applyRestoredEntitlements = useCallback((serverEntitlements: PlayerEntitlements) => {
    const clean = sanitizeEntitlements(serverEntitlements)
    setProfile((prev) => {
      let nextSkins = [...prev.unlockedSkins]
      let nextBoards = [...prev.unlockedBoards]
      let nextVfx = [...prev.unlockedVfx]
      let nextEnvironments = [...(prev.unlockedEnvironments ?? ['studio'])]

      if (clean.hasCosmeticsVault) {
        nextSkins = [...nextSkins, ...PIECE_SKINS.map((s) => s.id)]
        nextBoards = [...nextBoards, ...BOARD_THEMES.map((b) => b.id)]
        nextVfx = [...nextVfx, ...VFX_EFFECTS.map((v) => v.id)]
        nextEnvironments = [...nextEnvironments, ...ENVIRONMENTS.map((e) => e.id)]
      }

      for (const packSku of clean.ownedPacks) {
        const product = getProductById(packSku)
        if (product.packContents) {
          nextSkins = [...nextSkins, ...product.packContents.skins]
          nextBoards = [...nextBoards, ...product.packContents.boards]
          nextVfx = [...nextVfx, ...product.packContents.vfx]
          nextEnvironments = [...nextEnvironments, ...product.packContents.environments]
        }
      }

      return withEvaluatedStamps({
        ...prev,
        unlockedSkins: Array.from(new Set<PieceSkinId>(nextSkins)),
        unlockedBoards: Array.from(new Set<BoardThemeId>(nextBoards)),
        unlockedVfx: Array.from(new Set<VfxId>(nextVfx)),
        unlockedEnvironments: Array.from(new Set<EnvironmentId>(nextEnvironments)),
        entitlements: clean,
      })
    })
  }, [])

  return {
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
    grantEntitlement,
    applyRestoredEntitlements,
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
  }
}
