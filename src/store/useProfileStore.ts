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
import { UI_THEMES } from '../config/uiThemes'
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
  PieceSkinId,
  PlayerProfile,
  UiThemeId,
  VfxId,
} from '../types/game'

const STORAGE_KEY = 'rechess_profile_v1'
const DEFAULT_SFX_VOLUME = 0.8
const DEFAULT_AMBIENT_VOLUME = 0.45

export function clampElo(elo: number): number {
  if (!Number.isFinite(elo)) return 800
  return Math.max(400, Math.min(3000, Math.round(elo)))
}

function clampUnitVolume(vol: unknown, fallback: number): number {
  if (typeof vol !== 'number' || !Number.isFinite(vol)) return fallback
  return Math.max(0, Math.min(1, vol))
}

function getPreviousDateStr(dateStr: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utcDate = new Date(Date.UTC(year, month - 1, day))
  if (Number.isNaN(utcDate.getTime())) return null
  utcDate.setUTCDate(utcDate.getUTCDate() - 1)
  const y = utcDate.getUTCFullYear()
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0')
  const d = String(utcDate.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Computes the next daily streak from the previous streak, last solved local date,
 * and today's local date (`YYYY-MM-DD`). Increments only on consecutive days,
 * keeps unchanged on the same day, and resets to 1 when days are skipped.
 */
export function computeNextDailyStreak(
  prevStreak: number,
  lastDailyDate: string | undefined,
  dateStr: string
): number {
  if (lastDailyDate === dateStr) {
    return prevStreak
  }
  const yesterdayStr = getPreviousDateStr(dateStr)
  if (yesterdayStr && lastDailyDate === yesterdayStr) {
    return Math.max(0, prevStreak) + 1
  }
  return 1
}

function resolveValidAmbientMood(mood: unknown): AmbientMoodId {
  if (typeof mood === 'string' && AMBIENT_MOODS.some((m) => m.id === mood)) {
    return mood as AmbientMoodId
  }
  return 'off'
}

export function loadProfile(): PlayerProfile {
  const base = createBaseGuestProfile()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>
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
    return {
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
      storyStars: parsed.storyStars ?? {},
      completedDetectiveIds: parsed.completedDetectiveIds ?? [],
      customBlueprints: parsed.customBlueprints ?? [],
      upvotedBlueprintIds: parsed.upvotedBlueprintIds ?? [],
      coopGamesCompleted: parsed.coopGamesCompleted ?? 0,
      tournamentsWon: parsed.tournamentsWon ?? 0,
      soundMuted: Boolean(parsed.soundMuted ?? false),
      ambientMood: resolveValidAmbientMood(parsed.ambientMood),
      sfxVolume: clampUnitVolume(parsed.sfxVolume, DEFAULT_SFX_VOLUME),
      ambientVolume: clampUnitVolume(parsed.ambientVolume, DEFAULT_AMBIENT_VOLUME),
      autoMatchMood: Boolean(parsed.autoMatchMood ?? false),
      hasCompletedIntroHook: Boolean(parsed.hasCompletedIntroHook ?? false),
    }
  } catch {
    return base
  }
}

export function useProfileStore() {
  const [profile, setProfile] = useState<PlayerProfile>(loadProfile)
  const soundMutedRef = useRef(profile.soundMuted)
  soundMutedRef.current = profile.soundMuted

  // Reactive audio, material surface, and ambient soundscape synchronization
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
  }, [
    profile.soundMuted,
    profile.sfxVolume,
    profile.ambientVolume,
    profile.ambientMood,
    profile.equippedBoard,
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
    setProfile({
      ...createBaseGuestProfile(),
      ...loaded,
      competitiveElo: clampElo(loaded.competitiveElo),
      unlockedBoards: Array.from(
        new Set<BoardThemeId>([
          'emerald-club',
          'architect-cyan',
          'lichess-classic',
          ...(loaded.unlockedBoards ?? []),
        ])
      ),
      ambientMood: resolveValidAmbientMood(loaded.ambientMood),
      sfxVolume: clampUnitVolume(loaded.sfxVolume, DEFAULT_SFX_VOLUME),
      ambientVolume: clampUnitVolume(loaded.ambientVolume, DEFAULT_AMBIENT_VOLUME),
      autoMatchMood: Boolean(loaded.autoMatchMood ?? false),
      hasCompletedIntroHook: Boolean(loaded.hasCompletedIntroHook ?? false),
    })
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
    setProfile((prev) => ({
      ...prev,
      mentorKarma: Math.max(0, prev.mentorKarma + amount),
    }))
  }, [])

  const awardCoins = useCallback((amount: number) => {
    setProfile((prev) => ({
      ...prev,
      coins: Math.max(0, prev.coins + amount),
    }))
  }, [])

  const recordPuzzleSolved = useCallback((coinReward: number) => {
    setProfile((prev) => ({
      ...prev,
      coins: prev.coins + coinReward,
      puzzlesSolved: prev.puzzlesSolved + 1,
    }))
  }, [])

  const recordDailySolved = useCallback((dailyKey: string, dateStr: string, coinReward: number) => {
    setProfile((prev) => {
      if (prev.completedDailyKeys.includes(dailyKey)) return prev
      const nextStreak = computeNextDailyStreak(
        prev.dailyStreak,
        prev.lastDailyDate,
        dateStr
      )
      return {
        ...prev,
        coins: prev.coins + coinReward,
        completedDailyKeys: [...prev.completedDailyKeys, dailyKey],
        dailyStreak: nextStreak,
        lastDailyDate: dateStr,
        puzzlesSolved: prev.puzzlesSolved + 1,
      }
    })
  }, [])

  const recordAcademySolved = useCallback((lessonId: string, coinReward: number) => {
    setProfile((prev) => {
      const alreadyDone = prev.completedAcademyIds.includes(lessonId)
      return {
        ...prev,
        coins: alreadyDone ? prev.coins : prev.coins + coinReward,
        mentorKarma: alreadyDone ? prev.mentorKarma : prev.mentorKarma + 15,
        completedAcademyIds: alreadyDone
          ? prev.completedAcademyIds
          : [...prev.completedAcademyIds, lessonId],
        puzzlesSolved: alreadyDone ? prev.puzzlesSolved : prev.puzzlesSolved + 1,
      }
    })
  }, [])

  const recordStoryStageSolved = useCallback(
    (stageKey: string, stars: number, coinReward: number) => {
      setProfile((prev) => {
        const prevStars = prev.storyStars[stageKey] ?? 0
        const nextStars = Math.max(prevStars, stars)
        const isFirstCompletion = prevStars === 0
        return {
          ...prev,
          coins: isFirstCompletion
            ? prev.coins + coinReward
            : prev.coins + Math.round(coinReward * 0.2),
          storyStars: { ...prev.storyStars, [stageKey]: nextStars },
          puzzlesSolved: isFirstCompletion ? prev.puzzlesSolved + 1 : prev.puzzlesSolved,
        }
      })
    },
    []
  )

  const toggleStoryUnlockAll = useCallback(() => {
    setProfile((prev) => ({ ...prev, storyUnlockAll: !prev.storyUnlockAll }))
  }, [])

  const recordDetectiveSolved = useCallback((caseId: string, coinReward: number) => {
    setProfile((prev) => {
      const done = prev.completedDetectiveIds.includes(caseId)
      return {
        ...prev,
        coins: done ? prev.coins : prev.coins + coinReward,
        completedDetectiveIds: done
          ? prev.completedDetectiveIds
          : [...prev.completedDetectiveIds, caseId],
        puzzlesSolved: done ? prev.puzzlesSolved : prev.puzzlesSolved + 1,
      }
    })
  }, [])

  const publishCustomBlueprint = useCallback((item: CustomBlueprintItem) => {
    setProfile((prev) => ({
      ...prev,
      coins: prev.coins + 25,
      mentorKarma: prev.mentorKarma + 25,
      customBlueprints: [item, ...prev.customBlueprints],
    }))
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
    setProfile((prev) => ({
      ...prev,
      coins: prev.coins + coinReward,
      sabotageWins: prev.sabotageWins + 1,
      competitiveElo: ranked
        ? clampElo(prev.competitiveElo + 12)
        : clampElo(prev.competitiveElo),
      eloSource:
        ranked && prev.eloSource === 'uncalibrated' ? 'placement-test' : prev.eloSource,
    }))
  }, [])

  const recordRaceWin = useCallback(
    (coinReward: number, eloGainOrRanked: number | boolean = 10, ranked = true) => {
      const isRanked =
        typeof eloGainOrRanked === 'boolean' ? eloGainOrRanked : ranked
      const delta = typeof eloGainOrRanked === 'number' ? eloGainOrRanked : 10
      setProfile((prev) => ({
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
      }))
    },
    []
  )

  const recordCoopCompleted = useCallback((coinReward: number, karmaReward: number) => {
    setProfile((prev) => ({
      ...prev,
      coins: prev.coins + coinReward,
      mentorKarma: prev.mentorKarma + karmaReward,
      coopGamesCompleted: prev.coopGamesCompleted + 1,
      puzzlesSolved: prev.puzzlesSolved + 1,
    }))
  }, [])

  const recordTournamentWin = useCallback(
    (coinReward: number, karmaReward: number, eloGain: number, ranked = true) => {
      setProfile((prev) => ({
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
      }))
    },
    []
  )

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
    unlockAndEquipSkin,
    unlockAndEquipBoard,
    unlockAndEquipVfx,
    unlockAndEquipEnvironment,
    toggleSound,
    setAmbientMood,
    setSfxVolume,
    setAmbientVolume,
    setAutoMatchMood,
    completeIntroHook,
    setGhostOverlayDefault,
    setBoardViewMode,
    setUiTheme,
  }
}
