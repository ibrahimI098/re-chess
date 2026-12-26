import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore'
import type { ChessAccountClaim, LeaderboardEntry, PlayerProfile } from '../types/game'
import { getFirebaseServices } from './firebaseClient'

const LOCAL_ACCOUNTS_KEY = 'rechess_accounts_v1'
const LOCAL_DAILY_KEY = 'rechess_daily_scores_v1'
const LOCAL_CLAIMS_KEY = 'rechess_claimed_chess_v1'

interface StoredLocalAccount {
  uid: string
  email: string
  passwordHash: string
  profile: PlayerProfile
}

function simpleHash(pw: string): string {
  let h = 2166136261
  for (let i = 0; i < pw.length; i++) {
    h ^= pw.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16)
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v)
      }
    }
    return out as T
  }
  return value
}

function loadLocalAccounts(): Record<string, StoredLocalAccount> {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return isPlainObject(parsed) ? (parsed as Record<string, StoredLocalAccount>) : {}
  } catch {
    return {}
  }
}

function saveLocalAccounts(map: Record<string, StoredLocalAccount>) {
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(map))
  } catch {
    // Ignore quota limits
  }
}

function loadLocalDailyMap(): Record<string, LeaderboardEntry[]> {
  try {
    const raw = localStorage.getItem(LOCAL_DAILY_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return isPlainObject(parsed) ? (parsed as Record<string, LeaderboardEntry[]>) : {}
  } catch {
    return {}
  }
}

function saveLocalDailyMap(map: Record<string, LeaderboardEntry[]>) {
  try {
    localStorage.setItem(LOCAL_DAILY_KEY, JSON.stringify(map))
  } catch {
    // Ignore quota limits
  }
}

function loadLocalClaims(): Record<string, ChessAccountClaim> {
  try {
    const raw = localStorage.getItem(LOCAL_CLAIMS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return isPlainObject(parsed) ? (parsed as Record<string, ChessAccountClaim>) : {}
  } catch {
    return {}
  }
}

function saveLocalClaims(map: Record<string, ChessAccountClaim>) {
  try {
    localStorage.setItem(LOCAL_CLAIMS_KEY, JSON.stringify(map))
  } catch {
    // Ignore quota limits
  }
}

export function normalizeChessClaimKey(
  platform: 'chess.com' | 'lichess',
  username: string
): string {
  return `${platform}:${username.trim().toLowerCase()}`
}

/**
 * Looks up whether a Chess.com or Lichess username is already claimed by a Re:Chess account.
 */
export async function getChessAccountClaim(
  platform: 'chess.com' | 'lichess',
  username: string
): Promise<ChessAccountClaim | null> {
  if (!username.trim()) return null
  const claimKey = normalizeChessClaimKey(platform, username)
  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const snap = await getDoc(doc(services.db, 'claimed_chess_accounts', claimKey))
      return snap.exists() ? (snap.data() as ChessAccountClaim) : null
    } catch {
      // Fallback to local sandbox if Firestore rules disallow or network offline
    }
  }
  return loadLocalClaims()[claimKey] ?? null
}

/**
 * Throws if `username` on `platform` is already verified & locked by another Re:Chess UID.
 */
export async function assertChessAccountAvailableForUid(
  platform: 'chess.com' | 'lichess',
  username: string,
  requesterUid: string
): Promise<void> {
  const existing = await getChessAccountClaim(platform, username)
  if (existing && existing.ownerUid !== requesterUid) {
    throw new Error(
      `This ${platform} account (@${username.trim()}) is already verified and locked to another Re:Chess player (${existing.ownerDisplayName}). No two players can claim the same account.`
    )
  }
}

/**
 * Claims a verified Chess.com or Lichess account exclusively for one Re:Chess UID,
 * releasing any prior account previously held by that same UID.
 */
export async function claimVerifiedChessAccount(
  claim: ChessAccountClaim
): Promise<void> {
  await assertChessAccountAvailableForUid(
    claim.platform,
    claim.username,
    claim.ownerUid
  )

  const services = getFirebaseServices()
  const cleanClaim = stripUndefinedDeep(claim)
  if (services.mode === 'firebase-cloud' && services.db) {
    await setDoc(doc(services.db, 'claimed_chess_accounts', cleanClaim.claimKey), cleanClaim)
  }

  const claims = loadLocalClaims()
  for (const [k, existing] of Object.entries(claims)) {
    if (existing.ownerUid === cleanClaim.ownerUid && k !== cleanClaim.claimKey) {
      delete claims[k]
      if (services.mode === 'firebase-cloud' && services.db) {
        try {
          await deleteDoc(doc(services.db, 'claimed_chess_accounts', k))
        } catch {
          // Ignore best-effort cleanup error
        }
      }
    }
  }

  claims[cleanClaim.claimKey] = cleanClaim
  saveLocalClaims(claims)
}

/**
 * Releases a verified Chess.com or Lichess account claim if requested by its owner UID.
 */
export async function releaseVerifiedChessAccount(
  platform: 'chess.com' | 'lichess',
  username: string,
  requesterUid: string
): Promise<void> {
  const existing = await getChessAccountClaim(platform, username)
  if (existing && existing.ownerUid !== requesterUid) {
    throw new Error('Only the verified owner can unlink this account.')
  }
  const claimKey = normalizeChessClaimKey(platform, username)
  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    await deleteDoc(doc(services.db, 'claimed_chess_accounts', claimKey))
  }

  const claims = loadLocalClaims()
  delete claims[claimKey]
  saveLocalClaims(claims)
}

/**
 * Re-binds verified chess account claims when a Guest upgrades to an authenticated account.
 */
export async function migrateClaimsToNewUid(
  oldUid: string,
  newUid: string,
  newDisplayName: string
): Promise<void> {
  if (!oldUid || oldUid === newUid) return
  const claims = loadLocalClaims()
  const services = getFirebaseServices()
  let changed = false

  for (const [key, claim] of Object.entries(claims)) {
    if (claim.ownerUid === oldUid) {
      const updated: ChessAccountClaim = stripUndefinedDeep({
        ...claim,
        ownerUid: newUid,
        ownerDisplayName: newDisplayName,
      })
      claims[key] = updated
      changed = true
      if (services.mode === 'firebase-cloud' && services.db) {
        try {
          await setDoc(doc(services.db, 'claimed_chess_accounts', key), updated)
        } catch {
          // Ignore offline errors
        }
      }
    }
  }
  if (changed) {
    saveLocalClaims(claims)
  }
}

async function applyUidMigration(
  currentProfile: PlayerProfile,
  newUid: string,
  newDisplayName: string
): Promise<PlayerProfile['linkedChessAccount']> {
  await migrateClaimsToNewUid(currentProfile.uid, newUid, newDisplayName)
  if (currentProfile.linkedChessAccount?.verified) {
    return {
      ...currentProfile.linkedChessAccount,
      ownerUid: newUid,
    }
  }
  return currentProfile.linkedChessAccount
}

const SEEDED_GLOBAL_PLAYERS: LeaderboardEntry[] = [
  {
    uid: 'seed-gm-mark',
    displayName: 'GM_Mark',
    elo: 2180,
    eloSource: 'chess.com',
    puzzlesSolved: 184,
    sabotageWins: 64,
    mentorKarma: 520,
  },
  {
    uid: 'seed-sensei-kaito',
    displayName: 'Kaito_SilentSensei',
    elo: 1965,
    eloSource: 'lichess',
    puzzlesSolved: 142,
    sabotageWins: 49,
    mentorKarma: 440,
  },
  {
    uid: 'seed-tactician-leo',
    displayName: 'LeoKnightRunner',
    elo: 1690,
    eloSource: 'chess.com',
    puzzlesSolved: 96,
    sabotageWins: 31,
    mentorKarma: 265,
  },
  {
    uid: 'seed-club-mina',
    displayName: 'Mina_MorphyFan',
    elo: 1340,
    eloSource: 'placement-test',
    puzzlesSolved: 61,
    sabotageWins: 18,
    mentorKarma: 145,
  },
  {
    uid: 'seed-rookie-sam',
    displayName: 'SamLearningChess',
    elo: 780,
    eloSource: 'placement-test',
    puzzlesSolved: 19,
    sabotageWins: 4,
    mentorKarma: 75,
  },
]

export function createBaseGuestProfile(
  overrides?: Partial<PlayerProfile>
): PlayerProfile {
  return {
    uid: `guest-${Math.random().toString(36).slice(2, 10)}`,
    authProvider: 'guest',
    displayName: 'Blueprint Apprentice',
    coins: 500,
    competitiveElo: 800,
    eloSource: 'uncalibrated',
    mentorKarma: 50,
    unlockedSkins: ['staunton'],
    unlockedBoards: ['emerald-club', 'architect-cyan', 'lichess-classic'],
    unlockedVfx: ['emerald-snap'],
    unlockedEnvironments: ['studio'],
    equippedSkin: 'staunton',
    equippedBoard: 'emerald-club',
    equippedVfx: 'emerald-snap',
    equippedEnvironment: 'studio',
    boardViewMode: '2d',
    uiTheme: 'classic-club',
    completedDailyKeys: [],
    dailyStreak: 0,
    bestDailyStreak: 0,
    streakFreezes: 0,
    completedAcademyIds: [],
    storyStars: {},
    storyUnlockAll: false,
    completedDetectiveIds: [],
    customBlueprints: [],
    upvotedBlueprintIds: [],
    puzzlesSolved: 0,
    sabotageWins: 0,
    coopGamesCompleted: 0,
    tournamentsWon: 0,
    soundMuted: false,
    ambientMood: 'off',
    ambientVisualsEnabled: true,
    hapticsEnabled: true,
    sfxVolume: 0.8,
    ambientVolume: 0.45,
    autoMatchMood: false,
    hasCompletedIntroHook: false,
    ghostOverlayDefault: true,
    personalBests: {},
    unlockedStamps: [],
    equippedTitle: undefined,
    dailyQuestState: undefined,
    maxFlowStreak: 0,
    solvedWithMoodCount: 0,
    zeroRewindThreeStarCount: 0,
    ...overrides,
  }
}

export async function registerAccount(
  email: string,
  password: string,
  displayName: string,
  currentProfile: PlayerProfile
): Promise<PlayerProfile> {
  const cleanEmail = email.trim().toLowerCase()
  const cleanName = displayName.trim() || cleanEmail.split('@')[0] || 'Architect'
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.')
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.')
  }

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.auth && services.db) {
    const cred = await createUserWithEmailAndPassword(services.auth, cleanEmail, password)
    await updateProfile(cred.user, { displayName: cleanName })
    const migratedLink = await applyUidMigration(
      currentProfile,
      cred.user.uid,
      cleanName
    )
    const nextProfile: PlayerProfile = {
      ...currentProfile,
      uid: cred.user.uid,
      email: cleanEmail,
      authProvider: 'email',
      displayName: cleanName,
      linkedChessAccount: migratedLink,
    }
    await syncProfileToBackend(nextProfile)
    return nextProfile
  }

  // Local Sandbox Multi-Account Registry
  const accounts = loadLocalAccounts()
  if (accounts[cleanEmail]) {
    throw new Error('An account with this email already exists in Local Sandbox.')
  }
  const uid = `local-${simpleHash(cleanEmail)}-${Date.now().toString(36)}`
  const migratedLink = await applyUidMigration(currentProfile, uid, cleanName)
  const nextProfile: PlayerProfile = {
    ...currentProfile,
    uid,
    email: cleanEmail,
    authProvider: 'email',
    displayName: cleanName,
    linkedChessAccount: migratedLink,
  }
  accounts[cleanEmail] = {
    uid,
    email: cleanEmail,
    passwordHash: simpleHash(password),
    profile: nextProfile,
  }
  saveLocalAccounts(accounts)
  return nextProfile
}

export async function loginAccount(
  email: string,
  password: string
): Promise<PlayerProfile> {
  const cleanEmail = email.trim().toLowerCase()
  if (!cleanEmail || !password) {
    throw new Error('Enter both email and password.')
  }

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.auth && services.db) {
    const cred = await signInWithEmailAndPassword(services.auth, cleanEmail, password)
    const snap = await getDoc(doc(services.db, 'users', cred.user.uid))
    if (snap.exists()) {
      return snap.data() as PlayerProfile
    }
    return createBaseGuestProfile({
      uid: cred.user.uid,
      email: cleanEmail,
      authProvider: 'email',
      displayName: cred.user.displayName || cleanEmail.split('@')[0],
    })
  }

  const accounts = loadLocalAccounts()
  const record = accounts[cleanEmail]
  if (!record || record.passwordHash !== simpleHash(password)) {
    throw new Error('Invalid email or password (Local Sandbox).')
  }
  return record.profile
}

export async function loginWithGoogle(
  currentProfile: PlayerProfile
): Promise<PlayerProfile> {
  const services = getFirebaseServices()
  if (services.mode !== 'firebase-cloud' || !services.auth || !services.db) {
    throw new Error(
      'Google Sign-In requires a connected Firebase project. Paste your free Firebase config below first, or use Local Sandbox Email/Guest!'
    )
  }

  const provider = new GoogleAuthProvider()
  const cred = await signInWithPopup(services.auth, provider)
  const snap = await getDoc(doc(services.db, 'users', cred.user.uid))
  if (snap.exists()) {
    return snap.data() as PlayerProfile
  }
  const googleDisplayName = cred.user.displayName || 'Google Architect'
  const migratedLink = await applyUidMigration(
    currentProfile,
    cred.user.uid,
    googleDisplayName
  )
  const nextProfile: PlayerProfile = {
    ...currentProfile,
    uid: cred.user.uid,
    email: cred.user.email ?? undefined,
    authProvider: 'google',
    displayName: googleDisplayName,
    linkedChessAccount: migratedLink,
  }
  await syncProfileToBackend(nextProfile)
  return nextProfile
}

export async function loginAsGuest(displayName?: string): Promise<PlayerProfile> {
  const cleanName = displayName?.trim() || 'Guest Architect'
  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.auth) {
    try {
      const cred = await signInAnonymously(services.auth)
      const guestProfile = createBaseGuestProfile({
        uid: cred.user.uid,
        authProvider: 'guest',
        displayName: cleanName,
      })
      await syncProfileToBackend(guestProfile)
      return guestProfile
    } catch {
      // Fallback gracefully if anonymous auth is disabled on the Firebase Console
    }
  }

  return createBaseGuestProfile({
    authProvider: 'guest',
    displayName: cleanName,
  })
}

export async function logoutAccount(): Promise<PlayerProfile> {
  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.auth) {
    try {
      await signOut(services.auth)
    } catch {
      // Ignore signout issues
    }
  }
  return createBaseGuestProfile()
}

export async function syncProfileToBackend(profile: PlayerProfile): Promise<void> {
  // Always update local account store if email-backed
  if (profile.email) {
    const accounts = loadLocalAccounts()
    const existing = accounts[profile.email.toLowerCase()]
    if (existing) {
      accounts[profile.email.toLowerCase()] = { ...existing, profile }
      saveLocalAccounts(accounts)
    }
  }

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const cleanProfile = stripUndefinedDeep(profile)
      await setDoc(doc(services.db, 'users', profile.uid), cleanProfile, { merge: true })
      const lbEntry: LeaderboardEntry = stripUndefinedDeep({
        uid: profile.uid,
        displayName: profile.displayName,
        elo: profile.competitiveElo,
        eloSource: profile.eloSource,
        puzzlesSolved: profile.puzzlesSolved,
        sabotageWins: profile.sabotageWins,
        mentorKarma: profile.mentorKarma,
      })
      await setDoc(doc(services.db, 'leaderboard_elo', profile.uid), lbEntry, {
        merge: true,
      })
    } catch {
      // Graceful offline/permission-rule tolerance
    }
  }
}

function isBetterDailyScore(
  candidateMoves: number,
  candidateMs: number,
  existing?: Pick<LeaderboardEntry, 'moves' | 'elapsedMs'>
): boolean {
  if (!existing || typeof existing.moves !== 'number' || !Number.isFinite(existing.moves)) {
    return true
  }
  if (candidateMoves < existing.moves) return true
  if (candidateMoves > existing.moves) return false
  const prevMs =
    typeof existing.elapsedMs === 'number' && Number.isFinite(existing.elapsedMs)
      ? existing.elapsedMs
      : Number.POSITIVE_INFINITY
  return candidateMs < prevMs
}

export async function submitDailyEntryToBackend(
  dailyKey: string,
  profile: PlayerProfile,
  moves: number,
  elapsedMs: number
): Promise<void> {
  const safeMoves = Number.isFinite(moves) && moves > 0 ? Math.round(moves) : 1
  const safeElapsedMs = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? Math.round(elapsedMs) : 0

  const entry: LeaderboardEntry = stripUndefinedDeep({
    uid: profile.uid,
    displayName: profile.displayName,
    elo: profile.competitiveElo,
    eloSource: profile.eloSource,
    puzzlesSolved: profile.puzzlesSolved,
    sabotageWins: profile.sabotageWins,
    mentorKarma: profile.mentorKarma,
    moves: safeMoves,
    elapsedMs: safeElapsedMs,
  })

  const map = loadLocalDailyMap()
  const existingList = Array.isArray(map[dailyKey]) ? map[dailyKey] : []
  const prevLocal = existingList.find((x) => x.uid === profile.uid)
  if (isBetterDailyScore(safeMoves, safeElapsedMs, prevLocal)) {
    const list = existingList.filter((x) => x.uid !== profile.uid)
    list.push(entry)
    map[dailyKey] = list
    saveLocalDailyMap(map)
  }

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const entryRef = doc(services.db, 'daily_scores', dailyKey, 'entries', profile.uid)
      const prevSnap = await getDoc(entryRef)
      const prevRemote = prevSnap.exists() ? (prevSnap.data() as LeaderboardEntry) : undefined
      if (isBetterDailyScore(safeMoves, safeElapsedMs, prevRemote)) {
        await setDoc(entryRef, entry, { merge: true })
      }
    } catch {
      // Ignore network/permission errors
    }
  }
}

export async function getGlobalEloStandings(
  currentProfile: PlayerProfile
): Promise<{ entries: LeaderboardEntry[]; source: 'firebase' | 'sandbox' }> {
  const userRow: LeaderboardEntry = {
    uid: currentProfile.uid,
    displayName: currentProfile.displayName,
    elo: currentProfile.competitiveElo,
    eloSource: currentProfile.eloSource,
    puzzlesSolved: currentProfile.puzzlesSolved,
    sabotageWins: currentProfile.sabotageWins,
    mentorKarma: currentProfile.mentorKarma,
    isCurrentUser: true,
  }

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const q = query(
        collection(services.db, 'leaderboard_elo'),
        orderBy('elo', 'desc'),
        limit(25)
      )
      const snap = await getDocs(q)
      const remote = snap.docs.map((d) => {
        const data = d.data() as LeaderboardEntry
        return { ...data, isCurrentUser: data.uid === currentProfile.uid }
      })
      const merged = remote.some((r) => r.uid === currentProfile.uid)
        ? remote
        : [...remote, userRow]
      return {
        entries: merged.sort((a, b) => b.elo - a.elo),
        source: 'firebase',
      }
    } catch {
      // Fall through to sandbox
    }
  }

  const localUsers = Object.values(loadLocalAccounts()).map(
    (acc): LeaderboardEntry => ({
      uid: acc.uid,
      displayName: acc.profile.displayName,
      elo: acc.profile.competitiveElo,
      eloSource: acc.profile.eloSource,
      puzzlesSolved: acc.profile.puzzlesSolved,
      sabotageWins: acc.profile.sabotageWins,
      mentorKarma: acc.profile.mentorKarma,
      isCurrentUser: acc.uid === currentProfile.uid,
    })
  )

  const byUid = new Map<string, LeaderboardEntry>()
  for (const s of SEEDED_GLOBAL_PLAYERS) byUid.set(s.uid, s)
  for (const lu of localUsers) byUid.set(lu.uid, lu)
  byUid.set(userRow.uid, userRow)

  return {
    entries: Array.from(byUid.values()).sort((a, b) => b.elo - a.elo),
    source: 'sandbox',
  }
}

export async function getDailyStandings(
  dailyKey: string,
  parMoves: number,
  currentProfile: PlayerProfile
): Promise<{ entries: LeaderboardEntry[]; source: 'firebase' | 'sandbox' }> {
  const seeded: LeaderboardEntry[] = [
    {
      uid: 'seed-gm-mark',
      displayName: 'GM_Mark',
      elo: 2180,
      eloSource: 'chess.com',
      puzzlesSolved: 184,
      sabotageWins: 64,
      mentorKarma: 520,
      moves: parMoves,
      elapsedMs: 9400,
    },
    {
      uid: 'seed-sensei-kaito',
      displayName: 'Kaito_SilentSensei',
      elo: 1965,
      eloSource: 'lichess',
      puzzlesSolved: 142,
      sabotageWins: 49,
      mentorKarma: 440,
      moves: parMoves + 1,
      elapsedMs: 12800,
    },
    {
      uid: 'seed-tactician-leo',
      displayName: 'LeoKnightRunner',
      elo: 1690,
      eloSource: 'chess.com',
      puzzlesSolved: 96,
      sabotageWins: 31,
      mentorKarma: 265,
      moves: parMoves + 2,
      elapsedMs: 16200,
    },
  ]

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const q = query(
        collection(services.db, 'daily_scores', dailyKey, 'entries'),
        orderBy('moves', 'asc'),
        limit(25)
      )
      const snap = await getDocs(q)
      if (!snap.empty) {
        const remote = snap.docs.map((d) => {
          const data = d.data() as LeaderboardEntry
          return { ...data, isCurrentUser: data.uid === currentProfile.uid }
        })
        return {
          entries: remote.sort(
            (a, b) =>
              (a.moves ?? 99) - (b.moves ?? 99) ||
              (a.elapsedMs ?? 999999) - (b.elapsedMs ?? 999999)
          ),
          source: 'firebase',
        }
      }
    } catch {
      // Fallback cleanly
    }
  }

  const rawLocalList = loadLocalDailyMap()[dailyKey]
  const localEntries = (Array.isArray(rawLocalList) ? rawLocalList : []).map((e) => ({
    ...e,
    isCurrentUser: e.uid === currentProfile.uid,
  }))

  const byUid = new Map<string, LeaderboardEntry>()
  for (const s of seeded) byUid.set(s.uid, s)
  for (const le of localEntries) byUid.set(le.uid, le)

  return {
    entries: Array.from(byUid.values()).sort(
      (a, b) =>
        (a.moves ?? 99) - (b.moves ?? 99) ||
        (a.elapsedMs ?? 999999) - (b.elapsedMs ?? 999999)
    ),
    source: 'sandbox',
  }
}

export async function getMentorKarmaStandings(
  currentProfile: PlayerProfile
): Promise<{ entries: LeaderboardEntry[]; source: 'firebase' | 'sandbox' }> {
  const userRow: LeaderboardEntry = {
    uid: currentProfile.uid,
    displayName: currentProfile.displayName,
    elo: currentProfile.competitiveElo,
    eloSource: currentProfile.eloSource,
    puzzlesSolved: currentProfile.puzzlesSolved,
    sabotageWins: currentProfile.sabotageWins,
    mentorKarma: currentProfile.mentorKarma,
    isCurrentUser: true,
  }

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const q = query(
        collection(services.db, 'leaderboard_elo'),
        orderBy('mentorKarma', 'desc'),
        limit(25)
      )
      const snap = await getDocs(q)
      const remote = snap.docs.map((d) => {
        const data = d.data() as LeaderboardEntry
        return { ...data, isCurrentUser: data.uid === currentProfile.uid }
      })
      const merged = remote.some((r) => r.uid === currentProfile.uid)
        ? remote
        : [...remote, userRow]
      return {
        entries: merged.sort((a, b) => b.mentorKarma - a.mentorKarma),
        source: 'firebase',
      }
    } catch {
      // Fall through to sandbox
    }
  }

  const res = await getGlobalEloStandings(currentProfile)
  return {
    entries: [...res.entries].sort((a, b) => b.mentorKarma - a.mentorKarma),
    source: res.source,
  }
}
