import type { ChessAccountClaim, LeaderboardEntry, PlayerProfile } from '../types/game'
import { validateChessUsername } from './eloSyncService'
import {
  reconcileServerEntitlements,
  stripProtectedServerFields,
} from './entitlementIntegrity'
import { loadFirebaseServices } from './firebaseClient'

const LOCAL_ACCOUNTS_KEY = 'rechess_accounts_v1'
const LOCAL_DAILY_KEY = 'rechess_daily_scores_v1'
const LOCAL_CLAIMS_KEY = 'rechess_claimed_chess_v1'
const MAX_LOCAL_DAILY_DATES = 30
const MAX_LOCAL_DAILY_ENTRIES_PER_KEY = 50
const MAX_LOCAL_CLAIMS = 100
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

interface StoredLocalAccount {
  uid: string
  email: string
  passwordHash: string
  passwordSalt?: string
  profile: PlayerProfile
}

function legacySimpleHash(pw: string): string {
  let h = 2166136261
  for (let i = 0; i < pw.length; i++) {
    h ^= pw.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16)
}

function generateRandomHex(byteLen: number): string {
  const bytes = new Uint8Array(byteLen)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < byteLen; i++) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
}

async function hashLocalPassword(password: string, salt: string): Promise<string> {
  const material = `rechess-local-v2|${salt}|${password}`
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof crypto.subtle.digest === 'function'
  ) {
    try {
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(material)
      )
      const bytes = new Uint8Array(digest)
      let hex = ''
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0')
      }
      return `sha256:${hex}`
    } catch {
      // Fall back below in restricted contexts
    }
  }
  return `fnv1a:${legacySimpleHash(material)}`
}

async function verifyLocalPassword(
  password: string,
  record: StoredLocalAccount
): Promise<boolean> {
  if (!record.passwordSalt) {
    return record.passwordHash === legacySimpleHash(password)
  }
  const expected = await hashLocalPassword(password, record.passwordSalt)
  if (record.passwordHash === expected) return true
  // Fallback check if stored under fnv1a on non-HTTPS and verified later on HTTPS
  if (record.passwordHash.startsWith('fnv1a:')) {
    return record.passwordHash === `fnv1a:${legacySimpleHash(`rechess-local-v2|${record.passwordSalt}|${password}`)}`
  }
  return false
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false
  const proto = Object.getPrototypeOf(val)
  return proto === Object.prototype || proto === null
}

function safeJsonParse(raw: string): unknown {
  return JSON.parse(raw, (key, value) => (FORBIDDEN_KEYS.has(key) ? undefined : value))
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k)) continue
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
    const parsed = safeJsonParse(raw)
    return isPlainObject(parsed) ? (parsed as Record<string, StoredLocalAccount>) : {}
  } catch {
    return {}
  }
}

function saveLocalAccounts(map: Record<string, StoredLocalAccount>) {
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(stripUndefinedDeep(map)))
  } catch {
    // Ignore quota limits
  }
}

function pruneLocalDailyMap(
  map: Record<string, LeaderboardEntry[]>
): Record<string, LeaderboardEntry[]> {
  const dateSet = new Set<string>()
  const dateKeyPattern = /^(\d{4}-\d{2}-\d{2})-/
  for (const key of Object.keys(map)) {
    if (FORBIDDEN_KEYS.has(key)) continue
    const match = dateKeyPattern.exec(key)
    if (match) dateSet.add(match[1])
  }
  const allowedDates = new Set(
    Array.from(dateSet)
      .sort((a, b) => b.localeCompare(a))
      .slice(0, MAX_LOCAL_DAILY_DATES)
  )

  const pruned: Record<string, LeaderboardEntry[]> = {}
  for (const [key, list] of Object.entries(map)) {
    if (FORBIDDEN_KEYS.has(key) || !Array.isArray(list)) continue
    const match = dateKeyPattern.exec(key)
    if (match && !allowedDates.has(match[1])) continue
    pruned[key] = list.slice(0, MAX_LOCAL_DAILY_ENTRIES_PER_KEY)
  }
  return pruned
}

function loadLocalDailyMap(): Record<string, LeaderboardEntry[]> {
  try {
    const raw = localStorage.getItem(LOCAL_DAILY_KEY)
    if (!raw) return {}
    const parsed = safeJsonParse(raw)
    return isPlainObject(parsed) ? (parsed as Record<string, LeaderboardEntry[]>) : {}
  } catch {
    return {}
  }
}

function saveLocalDailyMap(map: Record<string, LeaderboardEntry[]>) {
  try {
    const pruned = pruneLocalDailyMap(map)
    localStorage.setItem(LOCAL_DAILY_KEY, JSON.stringify(stripUndefinedDeep(pruned)))
  } catch {
    // Ignore quota limits
  }
}

function loadLocalClaims(): Record<string, ChessAccountClaim> {
  try {
    const raw = localStorage.getItem(LOCAL_CLAIMS_KEY)
    if (!raw) return {}
    const parsed = safeJsonParse(raw)
    return isPlainObject(parsed) ? (parsed as Record<string, ChessAccountClaim>) : {}
  } catch {
    return {}
  }
}

function saveLocalClaims(map: Record<string, ChessAccountClaim>) {
  try {
    const entries = Object.entries(map)
      .filter(([k]) => !FORBIDDEN_KEYS.has(k))
      .sort((a, b) => (b[1].claimedAt ?? '').localeCompare(a[1].claimedAt ?? ''))
      .slice(0, MAX_LOCAL_CLAIMS)
    const bounded: Record<string, ChessAccountClaim> = {}
    for (const [k, v] of entries) {
      bounded[k] = v
    }
    localStorage.setItem(LOCAL_CLAIMS_KEY, JSON.stringify(stripUndefinedDeep(bounded)))
  } catch {
    // Ignore quota limits
  }
}

export function normalizeChessClaimKey(
  platform: 'chess.com' | 'lichess',
  username: string
): string {
  const clean = validateChessUsername(username, platform).toLowerCase()
  return `${platform}:${clean}`
}

/**
 * Looks up whether a Chess.com or Lichess username is already claimed by a Re:Chess account.
 */
export async function getChessAccountClaim(
  platform: 'chess.com' | 'lichess',
  username: string
): Promise<ChessAccountClaim | null> {
  let claimKey: string
  try {
    claimKey = normalizeChessClaimKey(platform, username)
  } catch {
    return null
  }
  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    try {
      const { doc, getDoc } = services.sdk.firestore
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
  const clean = validateChessUsername(username, platform)
  const existing = await getChessAccountClaim(platform, clean)
  if (existing && existing.ownerUid !== requesterUid) {
    throw new Error(
      `This ${platform} account (@${clean}) is already verified and locked to another Re:Chess player (${existing.ownerDisplayName}). No two players can claim the same account.`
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
  const validUsername = validateChessUsername(claim.username, claim.platform)
  const expectedKey = normalizeChessClaimKey(claim.platform, validUsername)
  await assertChessAccountAvailableForUid(
    claim.platform,
    validUsername,
    claim.ownerUid
  )

  const services = await loadFirebaseServices()
  const cleanClaim: ChessAccountClaim = stripUndefinedDeep({
    ...claim,
    username: validUsername,
    claimKey: expectedKey,
  })
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    const { doc, setDoc } = services.sdk.firestore
    await setDoc(doc(services.db, 'claimed_chess_accounts', cleanClaim.claimKey), cleanClaim)
  }

  const claims = loadLocalClaims()
  for (const [k, existing] of Object.entries(claims)) {
    if (existing.ownerUid === cleanClaim.ownerUid && k !== cleanClaim.claimKey) {
      delete claims[k]
      if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
        try {
          const { deleteDoc, doc } = services.sdk.firestore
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
  const claimKey = normalizeChessClaimKey(platform, username)
  const existing = await getChessAccountClaim(platform, username)
  if (existing && existing.ownerUid !== requesterUid) {
    throw new Error('Only the verified owner can unlink this account.')
  }
  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    const { deleteDoc, doc } = services.sdk.firestore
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
  const services = await loadFirebaseServices()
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
      if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
        try {
          const { doc, setDoc } = services.sdk.firestore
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
    uid: `guest-${generateRandomHex(6)}`,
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
    entitlements: {
      hasClubPass: false,
      hasCosmeticsVault: false,
      ownedPacks: [],
    },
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
  const cleanName = (displayName.trim() || cleanEmail.split('@')[0] || 'Architect').slice(0, 40)
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.')
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.')
  }

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.auth && services.db && services.sdk) {
    const { createUserWithEmailAndPassword, updateProfile } = services.sdk.auth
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
  if (Object.prototype.hasOwnProperty.call(accounts, cleanEmail)) {
    throw new Error('An account with this email already exists in Local Sandbox.')
  }
  const uid = `local-${legacySimpleHash(cleanEmail)}-${Date.now().toString(36)}`
  const salt = generateRandomHex(16)
  const passwordHash = await hashLocalPassword(password, salt)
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
    passwordSalt: salt,
    passwordHash,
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

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.auth && services.db && services.sdk) {
    const { signInWithEmailAndPassword } = services.sdk.auth
    const { doc, getDoc } = services.sdk.firestore
    const cred = await signInWithEmailAndPassword(services.auth, cleanEmail, password)
    const snap = await getDoc(doc(services.db, 'users', cred.user.uid))
    if (snap.exists()) {
      const remote = snap.data() as PlayerProfile
      const { entitlements } = reconcileServerEntitlements(undefined, remote.entitlements)
      return {
        ...remote,
        entitlements,
      }
    }
    return createBaseGuestProfile({
      uid: cred.user.uid,
      email: cleanEmail,
      authProvider: 'email',
      displayName: cred.user.displayName || cleanEmail.split('@')[0],
    })
  }

  const accounts = loadLocalAccounts()
  const record = Object.prototype.hasOwnProperty.call(accounts, cleanEmail)
    ? accounts[cleanEmail]
    : undefined
  if (!record || !(await verifyLocalPassword(password, record))) {
    throw new Error('Invalid email or password (Local Sandbox).')
  }
  return record.profile
}

export async function loginWithGoogle(
  currentProfile: PlayerProfile
): Promise<PlayerProfile> {
  const services = await loadFirebaseServices()
  if (services.mode !== 'firebase-cloud' || !services.auth || !services.db || !services.sdk) {
    throw new Error(
      'Google Sign-In requires a connected Firebase project. Paste your free Firebase config below first, or use Local Sandbox Email/Guest!'
    )
  }

  const { GoogleAuthProvider, signInWithPopup } = services.sdk.auth
  const { doc, getDoc } = services.sdk.firestore
  const provider = new GoogleAuthProvider()
  const cred = await signInWithPopup(services.auth, provider)
  const snap = await getDoc(doc(services.db, 'users', cred.user.uid))
  if (snap.exists()) {
    const remote = snap.data() as PlayerProfile
    const { entitlements } = reconcileServerEntitlements(
      currentProfile.entitlements,
      remote.entitlements
    )
    return {
      ...remote,
      entitlements,
    }
  }
  const googleDisplayName = (cred.user.displayName || 'Google Architect').slice(0, 40)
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
  const cleanName = (displayName?.trim() || 'Guest Architect').slice(0, 40)
  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.auth && services.sdk) {
    try {
      const { signInAnonymously } = services.sdk.auth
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
  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.auth && services.sdk) {
    try {
      const { signOut } = services.sdk.auth
      await signOut(services.auth)
    } catch {
      // Ignore signout issues
    }
  }
  return createBaseGuestProfile()
}

/**
 * Pushes non-privileged client profile fields to Firestore.
 * NEVER writes server-authoritative fields (`entitlements`, `verifiedPurchases`,
 * `serverWallet`, `antiCheatFlags`) so client syncs cannot tamper with purchases
 * and always comply with production Firestore security rules.
 */
export async function pushProfileToCloud(profile: PlayerProfile): Promise<void> {
  // Always update local account store if email-backed
  if (profile.email) {
    const emailKey = profile.email.toLowerCase()
    const accounts = loadLocalAccounts()
    const existing = Object.prototype.hasOwnProperty.call(accounts, emailKey)
      ? accounts[emailKey]
      : undefined
    if (existing) {
      accounts[emailKey] = { ...existing, profile }
      saveLocalAccounts(accounts)
    }
  }

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    try {
      const { doc, setDoc } = services.sdk.firestore
      const cleanProfile = stripProtectedServerFields(
        stripUndefinedDeep(profile) as unknown as Record<string, unknown>
      )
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

/**
 * Pulls a player's cloud profile from Firestore and reconciles entitlements using
 * server-wins anti-tamper logic (wiping any locally forged entitlements).
 */
export async function pullProfileFromCloud(
  uid: string,
  localProfile?: PlayerProfile
): Promise<PlayerProfile | null> {
  const cleanUid = uid.trim()
  if (!cleanUid) return null

  const services = await loadFirebaseServices()
  if (services.mode !== 'firebase-cloud' || !services.db || !services.sdk) {
    return null
  }

  try {
    const { doc, getDoc } = services.sdk.firestore
    const snap = await getDoc(doc(services.db, 'users', cleanUid))
    if (!snap.exists()) {
      return null
    }
    const remote = snap.data() as PlayerProfile
    const { entitlements } = reconcileServerEntitlements(
      localProfile?.entitlements,
      remote.entitlements
    )
    const merged: PlayerProfile = {
      ...(localProfile ?? createBaseGuestProfile({ uid: cleanUid })),
      ...remote,
      uid: cleanUid,
      entitlements,
    }
    if (merged.email) {
      const emailKey = merged.email.toLowerCase()
      const accounts = loadLocalAccounts()
      const existing = Object.prototype.hasOwnProperty.call(accounts, emailKey)
        ? accounts[emailKey]
        : undefined
      if (existing) {
        accounts[emailKey] = { ...existing, profile: merged }
        saveLocalAccounts(accounts)
      }
    }
    return merged
  } catch {
    return null
  }
}

export async function syncProfileToBackend(profile: PlayerProfile): Promise<void> {
  return pushProfileToCloud(profile)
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

  if (!FORBIDDEN_KEYS.has(dailyKey)) {
    const map = loadLocalDailyMap()
    const existingList = Array.isArray(map[dailyKey]) ? map[dailyKey] : []
    const prevLocal = existingList.find((x) => x.uid === profile.uid)
    if (isBetterDailyScore(safeMoves, safeElapsedMs, prevLocal)) {
      const list = existingList.filter((x) => x.uid !== profile.uid)
      list.push(entry)
      map[dailyKey] = list
      saveLocalDailyMap(map)
    }
  }

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    try {
      const { doc, getDoc, setDoc } = services.sdk.firestore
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

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    try {
      const { collection, getDocs, limit, orderBy, query } = services.sdk.firestore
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

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    try {
      const { collection, getDocs, limit, orderBy, query } = services.sdk.firestore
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

  const rawLocalList = !FORBIDDEN_KEYS.has(dailyKey)
    ? loadLocalDailyMap()[dailyKey]
    : undefined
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

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    try {
      const { collection, getDocs, limit, orderBy, query } = services.sdk.firestore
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
