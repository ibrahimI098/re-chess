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
  EnvironmentId,
  LinkedChessAccount,
  PersonalBestRecord,
  PieceSkinId,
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
 * - Single missed day (2 day gap) with `streakFreezes > 0` and `prevStreak > 0`:
 *   consumes 1 Streak Shield, preserves & increments the streak, and flags `shieldUsed`.
 * - 2+ missed days or 0 shields on a missed day: resets streak to 1.
 */
export function resolveDailyStreakUpdate(
  prevStreak: number,
  lastDailyDate: string | undefined,
  dateStr: string,
  streakFreezes = 0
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
 * today's local date (`YYYY-MM-DD`), and optional Streak Shield count.
 */
export function computeNextDailyStreak(
  prevStreak: number,
  lastDailyDate: string | undefined,
  dateStr: string,
  streakFreezes = 0
): number {
  return resolveDailyStreakUpdate(prevStreak, lastDailyDate, dateStr, streakFreezes).nextStreak
}

export function isBetterPersonalBest(
  existing: PersonalBestRecord | undefined,
  moves: number,
  ms: number
): boolean {
  if (!Number.isFinite(moves) || moves <= 0) return false
  const cleanMoves = Math.round(moves)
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

function sanitizePersonalBests(
  raw: unknown
): Record<string, PersonalBestRecord> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, PersonalBestRecord> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue
    const rec = v as Partial<PersonalBestRecord>
    if (typeof rec.bestMoves === 'number' && Number.isFinite(rec.bestMoves) && rec.bestMoves > 0) {
      out[k] = {
        bestMoves: Math.round(rec.bestMoves),
        bestMs: clampNonNegativeInt(rec.bestMs, 0),
        achievedAt: typeof rec.achievedAt === 'string' ? rec.achievedAt : new Date().toISOString(),
      }
    }
  }
  return out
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

function hydrateProfile(parsed: Partial<PlayerProfile>): PlayerProfile {
  const base = createBaseGuestProfile()
  const mergedSkins = Array.from(
    new Set<PieceSkinId>(['staunton', ...(parsed.unlockedSkins ?? [])])
  )
  const mergedBoards = Array.from(
    new Set<BoardThemeId>([
      'emerald-club',
      'architect-cyan',
      'lichess-classic',
      ...(parsed.unlockedBoards ?? []),
    ])
  )
  const mergedVfx = Array.from(
    new Set<VfxId>(['emerald-snap', ...(parsed.unlockedVfx ?? [])])
  )
  const mergedEnvs = Array.from(
    new Set<EnvironmentId>(['studio', ...(parsed.unlockedEnvironments ?? [])])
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

  const hasLegacyUnverifiedLink =
    (parsed.eloSource === 'chess.com' || parsed.eloSource === 'lichess') &&
    !parsed.linkedChessAccount?.verified

  const safeDailyStreak = clampNonNegativeInt(parsed.dailyStreak, 0)
  const safeBestDailyStreak = Math.max(
    safeDailyStreak,
    clampNonNegativeInt(parsed.bestDailyStreak, safeDailyStreak)
  )

  const hydrated: PlayerProfile = {
    ...base,
    ...parsed,
    uid: parsed.uid ?? base.uid,
    authProvider: parsed.authProvider ?? 'guest',
    competitiveElo: hasLegacyUnverifiedLink
      ? 800
      : clampElo(parsed.competitiveElo ?? 800),
    eloSource: hasLegacyUnverifiedLink
      ? 'uncalibrated'
      : (parsed.eloSource ?? 'uncalibrated'),
    linkedChessAccount: hasLegacyUnverifiedLink
      ? undefined
      : parsed.linkedChessAccount,
    mentorKarma: parsed.mentorKarma ?? 50,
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
    dailyStreak: safeDailyStreak,
    bestDailyStreak: safeBestDailyStreak,
    streakFreezes: clampStreakFreezes(parsed.streakFreezes),
    storyStars: parsed.storyStars ?? {},
    completedDetectiveIds: parsed.completedDetectiveIds ?? [],
    customBlueprints: parsed.customBlueprints ?? [],
    upvotedBlueprintIds: parsed.upvotedBlueprintIds ?? [],
    coopGamesCompleted: parsed.coopGamesCompleted ?? 0,
    tournamentsWon: parsed.tournamentsWon ?? 0,
    soundMuted: Boolean(parsed.soundMuted ?? false),
    ambientMood: resolveValidAmbientMood(parsed.ambientMood),
    ambientVisualsEnabled: parsed.ambientVisualsEnabled !== false,
    hapticsEnabled: parsed.hapticsEnabled !== false,
    sfxVolume: clampUnitVolume(parsed.sfxVolume, DEFAULT_SFX_VOLUME),
    ambientVolume: clampUnitVolume(parsed.ambientVolume, DEFAULT_AMBIENT_VOLUME),
    autoMatchMood: Boolean(parsed.autoMatchMood ?? false),
    hasCompletedIntroHook: Boolean(parsed.hasCompletedIntroHook ?? false),
    personalBests: sanitizePersonalBests(parsed.personalBests),
    unlockedStamps: Array.isArray(parsed.unlockedStamps)
      ? parsed.unlockedStamps.filter((x): x is string => typeof x === 'string')
      : [],
    equippedTitle: typeof parsed.equippedTitle === 'string' ? parsed.equippedTitle : undefined,
    dailyQuestState: parsed.dailyQuestState
      ? normalizeDailyQuestState(parsed.dailyQuestState, parsed.dailyQuestState.dateStr)
      : undefined,
    maxFlowStreak: clampNonNegativeInt(parsed.maxFlowStreak, 0),
    solvedWithMoodCount: clampNonNegativeInt(parsed.solvedWithMoodCount, 0),
    zeroRewindThreeStarCount: clampNonNegativeInt(parsed.zeroRewindThreeStarCount, 0),
  }

  return withEvaluatedStamps(hydrated)
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createBaseGuestProfile()
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>
    return hydrateProfile(parsed)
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
    const clean = name.trim()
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
    setProfile((prev) => ({
      ...prev,
      linkedChessAccount: undefined,
      eloSource: 'uncalibrated',
      competitiveElo: 800,
    }))
  }, [])

  const awardMentorKarma = useCallback((amount: number) => {
    setProfile((prev) =>
      withEvaluatedStamps({
        ...prev,
        mentorKarma: Math.max(0, prev.mentorKarma + amount),
      })
    )
  }, [])

  const awardCoins = useCallback((amount: number) => {
    setProfile((prev) => ({
      ...prev,
      coins: Math.max(0, prev.coins + amount),
    }))
  }, [])

  const recordPuzzleSolved = useCallback(
    (coinReward: number, meta?: SolveRecordMeta) => {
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
          coins: prev.coins + coinReward,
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
      const snap = profileRef.current
      if (!snap.completedDailyKeys.includes(dailyKey)) {
        const previewRes = resolveDailyStreakUpdate(
          snap.dailyStreak,
          snap.lastDailyDate,
          dateStr,
          snap.streakFreezes ?? 0
        )
        setLastStreakShieldSaved(previewRes.shieldUsed)
      }

      setProfile((prev) => {
        if (prev.completedDailyKeys.includes(dailyKey)) return prev
        const streakRes = resolveDailyStreakUpdate(
          prev.dailyStreak,
          prev.lastDailyDate,
          dateStr,
          prev.streakFreezes ?? 0
        )

        const events: DailyQuestEventType[] = ['daily_solve']
        if ((meta?.stars ?? 0) >= 3) events.push('three_star_or_flow')
        const solvedWithMoodCount =
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0)
        const zeroRewindThreeStarCount =
          (prev.zeroRewindThreeStarCount ?? 0) +
          ((meta?.stars ?? 0) >= 3 && meta?.rewinds === 0 ? 1 : 0)

        return withEvaluatedStamps({
          ...prev,
          coins: prev.coins + coinReward,
          completedDailyKeys: [...prev.completedDailyKeys, dailyKey],
          dailyStreak: streakRes.nextStreak,
          bestDailyStreak: Math.max(prev.bestDailyStreak ?? 0, streakRes.nextStreak),
          streakFreezes: streakRes.nextFreezes,
          lastDailyDate: dateStr,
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

  const recordAcademySolved = useCallback((lessonId: string, coinReward: number) => {
    const todayKey = getLocalDateKey()
    setProfile((prev) => {
      const alreadyDone = prev.completedAcademyIds.includes(lessonId)
      const solvedWithMoodCount =
        (prev.solvedWithMoodCount ?? 0) +
        (!alreadyDone && isAmbientActiveForProfile(prev) ? 1 : 0)
      return withEvaluatedStamps({
        ...prev,
        coins: alreadyDone ? prev.coins : prev.coins + coinReward,
        mentorKarma: alreadyDone ? prev.mentorKarma : prev.mentorKarma + 15,
        completedAcademyIds: alreadyDone
          ? prev.completedAcademyIds
          : [...prev.completedAcademyIds, lessonId],
        puzzlesSolved: alreadyDone ? prev.puzzlesSolved : prev.puzzlesSolved + 1,
        solvedWithMoodCount,
        dailyQuestState: applyDailyQuestEvents(prev.dailyQuestState, todayKey, ['any_solve']),
      })
    })
  }, [])

  const recordStoryStageSolved = useCallback(
    (stageKey: string, stars: number, coinReward: number, meta?: SolveRecordMeta) => {
      const todayKey = getLocalDateKey()
      setProfile((prev) => {
        const prevStars = prev.storyStars[stageKey] ?? 0
        const resolvedStars = Math.max(stars, meta?.stars ?? 0)
        const nextStars = Math.max(prevStars, resolvedStars)
        const isFirstCompletion = prevStars === 0
        const events: DailyQuestEventType[] = ['story_solve']
        if (resolvedStars >= 3) events.push('three_star_or_flow')

        const solvedWithMoodCount =
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0)
        const zeroRewindThreeStarCount =
          (prev.zeroRewindThreeStarCount ?? 0) +
          (resolvedStars >= 3 && meta !== undefined && (meta.rewinds ?? 0) === 0 ? 1 : 0)

        return withEvaluatedStamps({
          ...prev,
          coins: isFirstCompletion
            ? prev.coins + coinReward
            : prev.coins + Math.round(coinReward * 0.2),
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
      const todayKey = getLocalDateKey()
      setProfile((prev) => {
        const done = prev.completedDetectiveIds.includes(caseId)
        const events: DailyQuestEventType[] = ['detective_solve']
        if ((meta?.stars ?? 0) >= 3) events.push('three_star_or_flow')
        const solvedWithMoodCount =
          (prev.solvedWithMoodCount ?? 0) + (isAmbientActiveForProfile(prev) ? 1 : 0)
        const zeroRewindThreeStarCount =
          (prev.zeroRewindThreeStarCount ?? 0) +
          ((meta?.stars ?? 0) >= 3 && (meta?.rewinds ?? 0) === 0 ? 1 : 0)

        return withEvaluatedStamps({
          ...prev,
          coins: done ? prev.coins : prev.coins + coinReward,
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
        customBlueprints: [item, ...prev.customBlueprints],
      })
    )
  }, [])

  const toggleUpvoteBlueprint = useCallback((id: string) => {
    setProfile((prev) => {
      const exists = prev.upvotedBlueprintIds.includes(id)
      return {
        ...prev,
        upvotedBlueprintIds: exists
          ? prev.upvotedBlueprintIds.filter((x) => x !== id)
          : [...prev.upvotedBlueprintIds, id],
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
    const todayKey = getLocalDateKey()
    setProfile((prev) =>
      withEvaluatedStamps({
        ...prev,
        coins: prev.coins + coinReward,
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
      const isRanked =
        typeof eloGainOrRanked === 'boolean' ? eloGainOrRanked : ranked
      const delta = typeof eloGainOrRanked === 'number' ? eloGainOrRanked : 10
      const todayKey = getLocalDateKey()
      setProfile((prev) =>
        withEvaluatedStamps({
          ...prev,
          coins: prev.coins + coinReward,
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
    const todayKey = getLocalDateKey()
    setProfile((prev) =>
      withEvaluatedStamps({
        ...prev,
        coins: prev.coins + coinReward,
        mentorKarma: prev.mentorKarma + karmaReward,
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
      const todayKey = getLocalDateKey()
      setProfile((prev) =>
        withEvaluatedStamps({
          ...prev,
          coins: prev.coins + coinReward,
          mentorKarma: prev.mentorKarma + karmaReward,
          competitiveElo: ranked
            ? clampElo(prev.competitiveElo + eloGain)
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
    if (!cleanKey || !Number.isFinite(moves) || moves <= 0) return false
    const cleanMoves = Math.round(moves)
    const cleanMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0
    const isNew = isBetterPersonalBest(personalBestsRef.current[cleanKey], cleanMoves, cleanMs)
    if (!isNew) return false

    const nextRec: PersonalBestRecord = {
      bestMoves: cleanMoves,
      bestMs: cleanMs,
      achievedAt: new Date().toISOString(),
    }
    personalBestsRef.current = { ...personalBestsRef.current, [cleanKey]: nextRec }

    setProfile((prev) => {
      const current = prev.personalBests?.[cleanKey]
      if (!isBetterPersonalBest(current, cleanMoves, cleanMs)) {
        return prev
      }
      return {
        ...prev,
        personalBests: {
          ...(prev.personalBests ?? {}),
          [cleanKey]: nextRec,
        },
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
    setProfile((prev) => {
      if (prev.unlockedSkins.includes(skinId)) {
        return { ...prev, equippedSkin: skinId }
      }
      if (cfg?.karmaRequired && prev.mentorKarma < cfg.karmaRequired) {
        return prev
      }
      if (prev.coins < price) return prev
      return {
        ...prev,
        coins: prev.coins - price,
        unlockedSkins: [...prev.unlockedSkins, skinId],
        equippedSkin: skinId,
      }
    })
  }, [])

  const unlockAndEquipBoard = useCallback((boardId: BoardThemeId, price: number) => {
    const cfg = BOARD_THEMES.find((b) => b.id === boardId)
    setProfile((prev) => {
      if (prev.unlockedBoards.includes(boardId)) {
        return { ...prev, equippedBoard: boardId }
      }
      if (cfg?.karmaRequired && prev.mentorKarma < cfg.karmaRequired) {
        return prev
      }
      if (prev.coins < price) return prev
      return {
        ...prev,
        coins: prev.coins - price,
        unlockedBoards: [...prev.unlockedBoards, boardId],
        equippedBoard: boardId,
      }
    })
  }, [])

  const unlockAndEquipVfx = useCallback((vfxId: VfxId, price: number) => {
    setProfile((prev) => {
      if (prev.unlockedVfx.includes(vfxId)) {
        return { ...prev, equippedVfx: vfxId }
      }
      if (prev.coins < price) return prev
      return {
        ...prev,
        coins: prev.coins - price,
        unlockedVfx: [...prev.unlockedVfx, vfxId],
        equippedVfx: vfxId,
      }
    })
  }, [])

  const unlockAndEquipEnvironment = useCallback(
    (envId: EnvironmentId, price: number) => {
      setProfile((prev) => {
        const unlocked = prev.unlockedEnvironments ?? ['studio']
        const alreadyUnlocked = unlocked.includes(envId)
        if (!alreadyUnlocked && prev.coins < price) return prev

        const shouldAutoMatch =
          Boolean(prev.autoMatchMood) && (prev.ambientMood ?? 'off') !== 'off'
        const nextMood = shouldAutoMatch
          ? getEnvironment(envId).defaultMood
          : prev.ambientMood

        return {
          ...prev,
          coins: alreadyUnlocked ? prev.coins : prev.coins - price,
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
    toggleSound,
    setAmbientMood,
    setAmbientVisualsEnabled,
    setHapticsEnabled,
    setSfxVolume,
    setAmbientVolume,
    setAutoMatchMood,
    completeIntroHook,
    setGhostOverlayDefault,
    setBoardViewMode,
    setUiTheme,
  }
}
