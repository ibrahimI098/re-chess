import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { soundEffects } from '../../audio/soundEffects'
import {
  clampElo,
  computeNextDailyStreak,
  loadProfile,
  useProfileStore,
} from '../../store/useProfileStore'
import {
  assertChessAccountAvailableForUid,
  claimVerifiedChessAccount,
  createBaseGuestProfile,
  getChessAccountClaim,
  getDailyStandings,
  getGlobalEloStandings,
  getMentorKarmaStandings,
  loginAccount,
  logoutAccount,
  normalizeChessClaimKey,
  registerAccount,
  releaseVerifiedChessAccount,
  submitDailyEntryToBackend,
} from '../cloudSyncService'
import {
  calculateCalibrationElo,
  fetchChessDotComRating,
  fetchLichessRating,
  generateOwnershipChallengeCode,
  getCoopRoleForElo,
  verifyAndFetchChessDotComAccount,
  verifyAndFetchLichessByBio,
} from '../eloSyncService'
import {
  clearCustomFirebaseConfig,
  parseFirebaseConfigSnippet,
} from '../firebaseClient'

describe('Phase 3 Services (Firebase Parser, Elo Sync & Cloud Sandbox)', () => {
  beforeEach(() => {
    localStorage.clear()
    clearCustomFirebaseConfig()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('parses raw Firebase Console JS snippets and JSON strings accurately', () => {
    const jsSnippet = `
      const firebaseConfig = {
        apiKey: "AIzaSyTestKey123",
        authDomain: "rechess-demo.firebaseapp.com",
        projectId: "rechess-demo",
        appId: "1:999:web:abc"
      };
    `
    const parsedJs = parseFirebaseConfigSnippet(jsSnippet)
    expect(parsedJs).not.toBeNull()
    expect(parsedJs?.apiKey).toBe('AIzaSyTestKey123')
    expect(parsedJs?.projectId).toBe('rechess-demo')

    const parsedJson = parseFirebaseConfigSnippet(
      JSON.stringify({
        apiKey: 'AIzaJsonKey',
        authDomain: 'json.firebaseapp.com',
        projectId: 'json-proj',
      })
    )
    expect(parsedJson?.projectId).toBe('json-proj')
    expect(parseFirebaseConfigSnippet('not valid firebase config')).toBeNull()
  })

  it('parses Chess.com and Lichess public API responses and handles 404 cleanly', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        chess_rapid: { last: { rating: 2745 } },
        chess_blitz: { last: { rating: 3210 } },
      }),
    })
    const chessComRes = await fetchChessDotComRating('Hikaru')
    expect(chessComRes.platform).toBe('chess.com')
    expect(chessComRes.rating).toBe(2745)

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        username: 'DrNykterstein',
        perfs: { blitz: { rating: 3150 } },
      }),
    })
    const lichessRes = await fetchLichessRating('DrNykterstein')
    expect(lichessRes.platform).toBe('lichess')
    expect(lichessRes.rating).toBe(3150)

    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 })
    await expect(fetchChessDotComRating('nonexistent_player_xyz')).rejects.toThrow(
      /not found/i
    )
  })

  it('calibrates Elo from 3 placement stages and assigns correct Co-op roles', () => {
    const strongElo = calculateCalibrationElo([
      { moves: 2, parMoves: 2, elapsedMs: 6000, rewinds: 0 },
      { moves: 4, parMoves: 4, elapsedMs: 11000, rewinds: 0 },
      { moves: 6, parMoves: 6, elapsedMs: 15000, rewinds: 0 },
    ])
    expect(strongElo).toBeGreaterThanOrEqual(1500)
    expect(getCoopRoleForElo(strongElo).role).toBe('High-Elo Mentor')

    const beginnerElo = calculateCalibrationElo([
      { moves: 8, parMoves: 2, elapsedMs: 40000, rewinds: 2 },
      { moves: 10, parMoves: 4, elapsedMs: 45000, rewinds: 1 },
      { moves: 12, parMoves: 6, elapsedMs: 50000, rewinds: 2 },
    ])
    expect(beginnerElo).toBeLessThan(1000)
    expect(getCoopRoleForElo(beginnerElo).role).toBe('Learner')
  })

  it('persists Local Sandbox multi-account profiles and updates Global/Daily/Karma leaderboards', async () => {
    const starter = createBaseGuestProfile({ coins: 777, competitiveElo: 1420, mentorKarma: 185 })
    const registered = await registerAccount(
      'hero@rechess.gg',
      'secret123',
      'HeroArchitect',
      starter
    )
    expect(registered.displayName).toBe('HeroArchitect')
    expect(registered.authProvider).toBe('email')

    const signedOut = await logoutAccount()
    expect(signedOut.authProvider).toBe('guest')

    const relogged = await loginAccount('hero@rechess.gg', 'secret123')
    expect(relogged.displayName).toBe('HeroArchitect')
    expect(relogged.coins).toBe(777)
    expect(relogged.competitiveElo).toBe(1420)

    await submitDailyEntryToBackend('2026-11-19-easy', relogged, 4, 8100)
    const dailyLb = await getDailyStandings('2026-11-19-easy', 4, relogged)
    expect(dailyLb.entries.some((e) => e.displayName === 'HeroArchitect' && e.moves === 4)).toBe(
      true
    )

    const eloLb = await getGlobalEloStandings(relogged)
    expect(eloLb.entries.some((e) => e.displayName === 'HeroArchitect' && e.isCurrentUser)).toBe(
      true
    )

    const karmaLb = await getMentorKarmaStandings(relogged)
    expect(karmaLb.entries[0].mentorKarma).toBeGreaterThanOrEqual(
      karmaLb.entries[karmaLb.entries.length - 1].mentorKarma
    )
  })

  it('requires per-UID ownership proof for Chess.com and Lichess and locks usernames 1-to-1', async () => {
    const codeA = generateOwnershipChallengeCode('uid-alice', 'chess.com', 'Magnus')
    const codeB = generateOwnershipChallengeCode('uid-bob', 'chess.com', 'Magnus')
    expect(codeA).toMatch(/^RECHESS-[A-Z2-9]{6}$/)
    expect(codeB).toMatch(/^RECHESS-[A-Z2-9]{6}$/)
    expect(codeA).not.toBe(codeB)

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    // 1. Chess.com missing code must fail
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ username: 'magnus', location: 'Norway', name: 'Magnus C' }),
    })
    await expect(
      verifyAndFetchChessDotComAccount('Magnus', 'uid-alice')
    ).rejects.toThrow(codeA)

    // 2. Chess.com profile containing Alice's code + stats succeeds
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ username: 'magnus', location: `Oslo ${codeA}` }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ chess_rapid: { last: { rating: 2910 } } }),
      })

    const verifiedChessCom = await verifyAndFetchChessDotComAccount('Magnus', 'uid-alice')
    expect(verifiedChessCom.verified).toBe(true)
    expect(verifiedChessCom.ownerUid).toBe('uid-alice')
    expect(verifiedChessCom.rating).toBe(2910)

    // 3. Lichess missing code fails; bio with code succeeds
    const lichessCodeA = generateOwnershipChallengeCode('uid-alice', 'lichess', 'thibault')
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        username: 'thibault',
        profile: { bio: 'Nothing here' },
        perfs: { blitz: { rating: 1900 } },
      }),
    })
    await expect(
      verifyAndFetchLichessByBio('thibault', 'uid-alice')
    ).rejects.toThrow(lichessCodeA)

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        username: 'thibault',
        profile: { bio: `Re:Chess check ${lichessCodeA}` },
        perfs: { blitz: { rating: 1900 } },
      }),
    })
    const verifiedLichess = await verifyAndFetchLichessByBio('thibault', 'uid-alice')
    expect(verifiedLichess.verified).toBe(true)
    expect(verifiedLichess.rating).toBe(1900)

    // 4. Exclusive 1-to-1 claim lock blocks Bob (case-insensitive) and allows owner migration/release
    await claimVerifiedChessAccount({
      claimKey: normalizeChessClaimKey('chess.com', 'magnus'),
      platform: 'chess.com',
      username: 'magnus',
      ownerUid: 'uid-alice',
      ownerDisplayName: 'Alice',
      rating: 2910,
      verificationMethod: 'chesscom-profile-code',
      claimedAt: new Date().toISOString(),
    })

    await expect(
      assertChessAccountAvailableForUid('chess.com', 'MAGNUS', 'uid-bob')
    ).rejects.toThrow(/already verified and locked/i)
    await expect(
      releaseVerifiedChessAccount('chess.com', 'magnus', 'uid-bob')
    ).rejects.toThrow(/Only the verified owner/i)

    // Migrating Alice's guest profile to registered account updates the claim ownerUid
    const aliceGuest = createBaseGuestProfile({
      uid: 'uid-alice',
      competitiveElo: 2910,
      eloSource: 'chess.com',
      linkedChessAccount: verifiedChessCom,
    })
    const upgradedAlice = await registerAccount(
      'alice@rechess.gg',
      'password123',
      'AliceGM',
      aliceGuest
    )
    expect(upgradedAlice.linkedChessAccount?.ownerUid).toBe(upgradedAlice.uid)
    const migratedClaim = await getChessAccountClaim('chess.com', 'magnus')
    expect(migratedClaim?.ownerUid).toBe(upgradedAlice.uid)

    await releaseVerifiedChessAccount('chess.com', 'magnus', upgradedAlice.uid)
    await expect(
      assertChessAccountAvailableForUid('chess.com', 'magnus', 'uid-bob')
    ).resolves.toBeUndefined()
  })

  it('initializes audio/mood defaults, unlocks lichess-classic, and migrates older saved profiles safely', () => {
    const guest = createBaseGuestProfile()
    expect(guest.unlockedBoards).toContain('lichess-classic')
    expect(guest.ambientMood).toBe('off')
    expect(guest.sfxVolume).toBe(0.8)
    expect(guest.ambientVolume).toBe(0.45)
    expect(guest.autoMatchMood).toBe(false)
    expect(guest.hasCompletedIntroHook).toBe(false)

    // Simulate legacy saved localStorage profile lacking audio fields & lichess-classic
    localStorage.setItem(
      'rechess_profile_v1',
      JSON.stringify({
        uid: 'legacy-u1',
        displayName: 'LegacyPlayer',
        coins: 250,
        competitiveElo: 4500,
        unlockedBoards: ['emerald-club'],
      })
    )
    const loaded = loadProfile()
    expect(loaded.unlockedBoards).toContain('lichess-classic')
    expect(loaded.unlockedBoards).toContain('architect-cyan')
    expect(loaded.ambientMood).toBe('off')
    expect(loaded.sfxVolume).toBe(0.8)
    expect(loaded.ambientVolume).toBe(0.45)
    expect(loaded.autoMatchMood).toBe(false)
    expect(loaded.hasCompletedIntroHook).toBe(false)
    expect(loaded.competitiveElo).toBe(3000)
  })

  it('computes dailyStreak accurately across consecutive days, same-day solves, and skipped days', () => {
    // First-ever solve
    expect(computeNextDailyStreak(0, undefined, '2026-03-01')).toBe(1)
    // Same-day second tier preserves streak
    expect(computeNextDailyStreak(4, '2026-03-01', '2026-03-01')).toBe(4)
    // Consecutive day across month & year boundaries increments streak
    expect(computeNextDailyStreak(4, '2026-02-28', '2026-03-01')).toBe(5)
    expect(computeNextDailyStreak(9, '2025-12-31', '2026-01-01')).toBe(10)
    // Skipped day resets streak back to 1
    expect(computeNextDailyStreak(7, '2026-03-01', '2026-03-03')).toBe(1)
    expect(computeNextDailyStreak(12, '2026-01-10', '2026-02-01')).toBe(1)

    // Elo clamping bounds [400, 3000]
    expect(clampElo(150)).toBe(400)
    expect(clampElo(3800)).toBe(3000)
    expect(clampElo(1425.6)).toBe(1426)
  })

  it('handles useProfileStore audio/mood auto-match, dailyStreak reset, Elo cap, and ranked flags', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    const host = document.createElement('div')
    document.body.appendChild(host)

    let store!: ReturnType<typeof useProfileStore>
    function Harness() {
      store = useProfileStore()
      return null
    }

    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(Harness))
    })

    // 1. Default audio state & intro hook idempotency
    expect(store.profile.ambientMood).toBe('off')
    expect(store.profile.sfxVolume).toBe(0.8)
    expect(store.profile.ambientVolume).toBe(0.45)
    expect(store.profile.autoMatchMood).toBe(false)
    expect(store.profile.hasCompletedIntroHook).toBe(false)

    const coinsBeforeIntro = store.profile.coins
    await act(async () => {
      store.completeIntroHook(50)
    })
    expect(store.profile.hasCompletedIntroHook).toBe(true)
    expect(store.profile.coins).toBe(coinsBeforeIntro + 50)
    await act(async () => {
      store.completeIntroHook(50)
    })
    expect(store.profile.coins).toBe(coinsBeforeIntro + 50)

    // 2. Auto-match mood respects 'off' and syncs when an active mood is playing
    await act(async () => {
      store.setAutoMatchMood(true)
    })
    expect(store.profile.autoMatchMood).toBe(true)
    expect(store.profile.ambientMood).toBe('off')

    await act(async () => {
      store.setAmbientMood('rainy-window')
    })
    expect(store.profile.ambientMood).toBe('rainy-window')

    await act(async () => {
      store.unlockAndEquipEnvironment('zen-garden', 0)
    })
    expect(store.profile.equippedEnvironment).toBe('zen-garden')
    expect(store.profile.ambientMood).toBe('zen-fountain')

    // 3. Volume clamping & surface sync
    await act(async () => {
      store.setSfxVolume(1.5)
      store.setAmbientVolume(-0.2)
      store.unlockAndEquipBoard('carrara-marble', 0)
    })
    expect(store.profile.sfxVolume).toBe(1)
    expect(store.profile.ambientVolume).toBe(0)
    expect(soundEffects.getSurface()).toBe('marble')

    // 4. Daily streak consecutive increment & skipped-day reset
    await act(async () => {
      store.recordDailySolved('2026-04-01-easy', '2026-04-01', 20)
    })
    expect(store.profile.dailyStreak).toBe(1)
    await act(async () => {
      store.recordDailySolved('2026-04-01-hard', '2026-04-01', 30)
    })
    expect(store.profile.dailyStreak).toBe(1)
    await act(async () => {
      store.recordDailySolved('2026-04-02-easy', '2026-04-02', 20)
    })
    expect(store.profile.dailyStreak).toBe(2)
    await act(async () => {
      store.recordDailySolved('2026-04-05-easy', '2026-04-05', 20)
    })
    expect(store.profile.dailyStreak).toBe(1)

    // 5. Unranked / hotseat wins do NOT inflate competitive Elo, and ranked Elo clamps at 3000
    await act(async () => {
      store.setCompetitiveElo(2995, 'placement-test')
    })
    expect(store.profile.competitiveElo).toBe(2995)

    await act(async () => {
      store.recordSabotageWin(0, false)
      store.recordRaceWin(0, false)
    })
    expect(store.profile.competitiveElo).toBe(2995)
    expect(store.profile.sabotageWins).toBe(1)

    await act(async () => {
      store.recordSabotageWin(120, true)
    })
    expect(store.profile.competitiveElo).toBe(3000)

    await act(async () => {
      store.recordRaceWin(90, 15, true)
      store.recordTournamentWin(300, 50, 25, true)
    })
    expect(store.profile.competitiveElo).toBe(3000)

    await act(async () => {
      root.unmount()
    })
    host.remove()
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })
})
