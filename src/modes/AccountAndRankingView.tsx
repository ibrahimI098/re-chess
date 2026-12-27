import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Crown,
  Database,
  ExternalLink,
  KeyRound,
  Link2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Unlink,
  UserPlus,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { ArchitectPassport } from '../components/ArchitectPassport'
import { DualBoardArena } from '../components/DualBoardArena'
import { getEquippedTitleLabel } from '../config/stamps'
import { REAL_CHESS_BLUEPRINTS } from '../data/realChessLibrary'
import { buildBlueprintFromRealLine } from '../engine/blueprintGenerator'
import {
  assertChessAccountAvailableForUid,
  claimVerifiedChessAccount,
  getChessAccountClaim,
  loginAccount,
  loginAsGuest,
  loginWithGoogle,
  logoutAccount,
  normalizeChessClaimKey,
  registerAccount,
  releaseVerifiedChessAccount,
  syncProfileToBackend,
} from '../services/cloudSyncService'
import {
  calculateCalibrationElo,
  completeLichessOAuthCallback,
  generateOwnershipChallengeCode,
  getCoopRoleForElo,
  getMentorRankTitle,
  refreshVerifiedChessRating,
  startLichessOAuthFlow,
  verifyAndFetchChessDotComAccount,
  verifyAndFetchLichessByBio,
  type CalibrationStageResult,
} from '../services/eloSyncService'
import {
  clearCustomFirebaseConfig,
  getActiveFirebaseConfig,
  loadFirebaseServices,
  parseFirebaseConfigSnippet,
  saveCustomFirebaseConfig,
} from '../services/firebaseClient'
import type {
  BoardThemeId,
  BoardViewMode,
  ChessAccountClaim,
  EloSource,
  LinkedChessAccount,
  PieceSkinId,
  PlayerProfile,
  VfxId,
} from '../types/game'
import { copyTextSafely } from '../utils/clipboard'

interface AccountAndRankingViewProps {
  profile: PlayerProfile
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  onToggleGhostDefault: (val: boolean) => void
  onApplyAuthProfile: (next: PlayerProfile) => void
  onUpdateDisplayName: (name: string) => void
  onSetCompetitiveElo: (
    elo: number,
    source: EloSource,
    linked?: LinkedChessAccount
  ) => void
  onUnlinkChessAccount: () => void
  onAwardMentorKarma: (karma: number, bonusCoins?: number) => void
  onEquipTitle?: (titleId: string | undefined) => void
}

function formatAuthProviderLabel(provider: PlayerProfile['authProvider']): string {
  if (provider === 'google') return 'Google Account'
  if (provider === 'email') return 'Email Account'
  return 'Guest Architect'
}

function formatEloSourceLabel(source: EloSource): string {
  switch (source) {
    case 'chess.com':
      return 'Chess.com'
    case 'lichess':
      return 'Lichess'
    case 'placement-test':
      return 'Placement Test'
    default:
      return 'Studio Estimate'
  }
}

const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }
    function isOwner(uid) {
      return isSignedIn() && request.auth.uid == uid;
    }
    function validName(s) {
      return s is string && s.size() >= 1 && s.size() <= 40;
    }
    function validElo(n) {
      return n is int && n >= 400 && n <= 3000;
    }
    function validCount(n) {
      return n is int && n >= 0 && n <= 100000;
    }
    function validEloSource(s) {
      return s in ['uncalibrated', 'placement-test', 'chess.com', 'lichess'];
    }
    function validRoomCode(code) {
      return code.matches('^RC-[A-Z2-9]{4,8}$');
    }
    function validRoomShape(data, code) {
      return data.keys().hasOnly([
          'roomCode', 'mode', 'seed', 'plyCount', 'targetMode',
          'raceRule', 'coopDifficulty', 'sharedFen', 'sharedSanHistory',
          'mentorPing', 'chatMessages', 'players', 'updatedAt'
        ])
        && data.roomCode == code
        && data.mode in ['race', 'coop', 'royale']
        && data.seed is string && data.seed.size() >= 1 && data.seed.size() <= 80
        && data.plyCount is int && data.plyCount >= 1 && data.plyCount <= 60
        && data.targetMode in ['lit-cells', 'spotlight', 'full-board']
        && data.players is map && data.players.size() >= 1
        && ((data.mode == 'royale' && data.players.size() <= 32) || data.players.size() <= 2)
        && data.updatedAt is int
        && (!('sharedFen' in data) || (data.sharedFen is string && data.sharedFen.size() <= 120))
        && (!('sharedSanHistory' in data) || (data.sharedSanHistory is list && data.sharedSanHistory.size() <= 200))
        && (!('chatMessages' in data) || (
          data.chatMessages is list && data.chatMessages.size() <= 50
          && (data.coopDifficulty != 'hard' || data.chatMessages.size() == 0)
        ))
        && (!('mentorPing' in data) || data.mentorPing == null || data.coopDifficulty != 'hard');
    }

    match /users/{userId} {
      allow read: if isOwner(userId);
      allow create, update: if isOwner(userId)
        && request.resource.data.uid == userId
        && validName(request.resource.data.displayName)
        && validElo(request.resource.data.competitiveElo)
        && validEloSource(request.resource.data.eloSource)
        && request.resource.data.coins is int && request.resource.data.coins >= 0 && request.resource.data.coins <= 1000000
        && validCount(request.resource.data.mentorKarma)
        && request.resource.data.keys().size() <= 60
        && (!('customBlueprints' in request.resource.data) || request.resource.data.customBlueprints.size() <= 50)
        // Entitlements are granted strictly by server-side Paddle/Lemon Squeezy webhook Cloud Functions
        && (!('entitlements' in request.resource.data) || (resource != null && request.resource.data.entitlements == resource.data.entitlements));
      allow delete: if isOwner(userId);
    }

    match /leaderboard_elo/{userId} {
      allow read: if true;
      allow create, update: if isOwner(userId)
        && request.resource.data.keys().hasOnly([
          'uid', 'displayName', 'elo', 'eloSource', 'puzzlesSolved', 'sabotageWins', 'mentorKarma'
        ])
        && request.resource.data.uid == userId
        && validName(request.resource.data.displayName)
        && validElo(request.resource.data.elo)
        && validEloSource(request.resource.data.eloSource)
        && validCount(request.resource.data.puzzlesSolved)
        && validCount(request.resource.data.sabotageWins)
        && validCount(request.resource.data.mentorKarma);
      allow delete: if isOwner(userId);
    }

    match /daily_scores/{dailyKey}/entries/{userId} {
      allow read: if true;
      allow create, update: if isOwner(userId)
        && dailyKey.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}-(easy|standard|master)$')
        && request.resource.data.keys().hasOnly([
          'uid', 'displayName', 'elo', 'eloSource', 'puzzlesSolved',
          'sabotageWins', 'mentorKarma', 'moves', 'elapsedMs'
        ])
        && request.resource.data.uid == userId
        && validName(request.resource.data.displayName)
        && validElo(request.resource.data.elo)
        && validEloSource(request.resource.data.eloSource)
        && validCount(request.resource.data.puzzlesSolved)
        && validCount(request.resource.data.sabotageWins)
        && validCount(request.resource.data.mentorKarma)
        && request.resource.data.moves is int && request.resource.data.moves >= 1 && request.resource.data.moves <= 200
        && request.resource.data.elapsedMs is int && request.resource.data.elapsedMs >= 200 && request.resource.data.elapsedMs <= 86400000;
      allow delete: if isOwner(userId);
    }

    match /claimed_chess_accounts/{claimKey} {
      allow get: if true;
      allow list: if false;
      allow create: if isSignedIn()
        && request.resource.data.keys().hasOnly([
          'claimKey', 'platform', 'username', 'ownerUid',
          'ownerDisplayName', 'rating', 'verificationMethod', 'claimedAt'
        ])
        && request.resource.data.ownerUid == request.auth.uid
        && request.resource.data.platform in ['chess.com', 'lichess']
        && request.resource.data.username is string
        && request.resource.data.username.matches('^[A-Za-z0-9_-]{2,30}$')
        && claimKey == request.resource.data.platform + ':' + request.resource.data.username.lower()
        && request.resource.data.claimKey == claimKey
        && validName(request.resource.data.ownerDisplayName)
        && request.resource.data.rating is int && request.resource.data.rating >= 100 && request.resource.data.rating <= 3500
        && request.resource.data.verificationMethod in ['chesscom-profile-code', 'lichess-oauth', 'lichess-profile-code']
        && request.resource.data.claimedAt is string && request.resource.data.claimedAt.size() <= 40;
      allow update: if isSignedIn()
        && resource.data.ownerUid == request.auth.uid
        && request.resource.data.ownerUid == request.auth.uid
        && request.resource.data.claimKey == resource.data.claimKey
        && request.resource.data.platform == resource.data.platform
        && request.resource.data.username == resource.data.username
        && request.resource.data.keys().hasOnly([
          'claimKey', 'platform', 'username', 'ownerUid',
          'ownerDisplayName', 'rating', 'verificationMethod', 'claimedAt'
        ])
        && validName(request.resource.data.ownerDisplayName)
        && request.resource.data.rating is int && request.resource.data.rating >= 100 && request.resource.data.rating <= 3500
        && request.resource.data.verificationMethod in ['chesscom-profile-code', 'lichess-oauth', 'lichess-profile-code']
        && request.resource.data.claimedAt is string && request.resource.data.claimedAt.size() <= 40;
      allow delete: if isSignedIn() && resource.data.ownerUid == request.auth.uid;
    }

    match /rooms/{roomCode} {
      allow get: if isSignedIn() && validRoomCode(roomCode);
      allow list: if false;
      allow create: if isSignedIn()
        && validRoomCode(roomCode)
        && validRoomShape(request.resource.data, roomCode)
        && request.resource.data.players.keys().hasOnly([request.auth.uid])
        && request.resource.data.players[request.auth.uid].uid == request.auth.uid;
      allow update: if isSignedIn()
        && validRoomCode(roomCode)
        && validRoomShape(request.resource.data, roomCode)
        && request.resource.data.roomCode == resource.data.roomCode
        && request.resource.data.mode == resource.data.mode
        && (!('coopDifficulty' in resource.data) || request.resource.data.coopDifficulty == resource.data.coopDifficulty)
        && (
          (request.auth.uid in resource.data.players.keys())
          || (
            resource.data.players.size() < 2
            && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['players', 'updatedAt'])
            && request.resource.data.players.diff(resource.data.players).affectedKeys().hasOnly([request.auth.uid])
            && request.resource.data.players[request.auth.uid].uid == request.auth.uid
          )
        );
      allow delete: if false;
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}`

const WARMUP_KEY_PREFIX = 'rechess_warmup_'

function getLocalDateKey(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function pruneStaleWarmupKeys(todayKey: string): void {
  try {
    if (typeof localStorage === 'undefined') return
    const staleKeys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(WARMUP_KEY_PREFIX) && k !== todayKey) {
        staleKeys.push(k)
      }
    }
    for (const k of staleKeys) {
      localStorage.removeItem(k)
    }
  } catch {
    // Ignore storage errors in private/restricted browser modes
  }
}

function readDailyWarmupCount(todayKey: string): number | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(todayKey)
    const parsed = Number(raw ?? '0')
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0
  } catch {
    return null
  }
}

function writeDailyWarmupCount(todayKey: string, count: number): void {
  try {
    if (typeof localStorage === 'undefined') return
    pruneStaleWarmupKeys(todayKey)
    localStorage.setItem(todayKey, String(count))
  } catch {
    // Ignore quota or restricted storage errors
  }
}

export function AccountAndRankingView({
  profile,
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  onToggleGhostDefault,
  onApplyAuthProfile,
  onUpdateDisplayName,
  onSetCompetitiveElo,
  onUnlinkChessAccount,
  onAwardMentorKarma,
  onEquipTitle,
}: AccountAndRankingViewProps) {
  const [fbTick, setFbTick] = useState(0)
  const activeFirebaseConfig = useMemo(() => {
    void fbTick
    return getActiveFirebaseConfig()
  }, [fbTick])
  const isFirebaseCloud = Boolean(activeFirebaseConfig)
  const activeProjectId = activeFirebaseConfig?.projectId

  // Auth form state
  const [authTab, setAuthTab] = useState<'login' | 'register'>('register')
  const [emailInput, setEmailInput] = useState('')
  const [passwordInput, setPasswordInput] = useState('')
  const [nameInput, setNameInput] = useState(profile.displayName)
  const [authBusy, setAuthBusy] = useState(false)
  const [authMsg, setAuthMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Elo verification & lock state
  const [platform, setPlatform] = useState<'chess.com' | 'lichess'>('chess.com')
  const [chessUsername, setChessUsername] = useState('')
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncMsg, setSyncMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [claimedByOther, setClaimedByOther] = useState<ChessAccountClaim | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  // 3-board calibration state
  const [calibratingIdx, setCalibratingIdx] = useState<number | null>(null)
  const [calibResults, setCalibResults] = useState<CalibrationStageResult[]>([])

  // Firebase config wizard state
  const [configText, setConfigText] = useState('')
  const [fbMsg, setFbMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [copiedRules, setCopiedRules] = useState(false)

  const copyCodeTimerRef = useRef<number | null>(null)
  const copyRulesTimerRef = useRef<number | null>(null)
  const warmupFallbackRef = useRef<{ date: string; count: number }>({ date: '', count: 0 })

  useEffect(() => {
    return () => {
      if (copyCodeTimerRef.current !== null) window.clearTimeout(copyCodeTimerRef.current)
      if (copyRulesTimerRef.current !== null) window.clearTimeout(copyRulesTimerRef.current)
    }
  }, [])

  const coopRole = getCoopRoleForElo(profile.competitiveElo)
  const mentorRank = getMentorRankTitle(profile.mentorKarma)
  const equippedTitleLabel = getEquippedTitleLabel(profile)

  const calibrationPuzzles = useMemo(() => {
    const line1 = REAL_CHESS_BLUEPRINTS[0]
    const line2 = REAL_CHESS_BLUEPRINTS[10]
    const line3 = REAL_CHESS_BLUEPRINTS[20]
    return [
      buildBlueprintFromRealLine(line1, 2, 'lit-cells', {
        id: 'calib-1',
        seed: 'calib-1',
        title: 'Placement Test 1 / 3 · Opening Zones',
      }),
      buildBlueprintFromRealLine(line2, 4, 'spotlight', {
        id: 'calib-2',
        seed: 'calib-2',
        title: 'Placement Test 2 / 3 · Minor Piece Harmony',
      }),
      buildBlueprintFromRealLine(line3, 6, 'spotlight', {
        id: 'calib-3',
        seed: 'calib-3',
        title: 'Placement Test 3 / 3 · Castled Fortress',
      }),
    ]
  }, [])

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthBusy(true)
    setAuthMsg(null)
    try {
      const next = await registerAccount(emailInput, passwordInput, nameInput, profile)
      onApplyAuthProfile(next)
      setAuthMsg({
        type: 'ok',
        text: `Account created and signed in as ${next.displayName}!`,
      })
      setPasswordInput('')
    } catch (err) {
      setAuthMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not create account.',
      })
    } finally {
      setAuthBusy(false)
    }
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthBusy(true)
    setAuthMsg(null)
    try {
      const loaded = await loginAccount(emailInput, passwordInput)
      onApplyAuthProfile(loaded)
      setNameInput(loaded.displayName)
      setAuthMsg({ type: 'ok', text: `Welcome back, ${loaded.displayName}!` })
      setPasswordInput('')
    } catch (err) {
      setAuthMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Sign-in failed.',
      })
    } finally {
      setAuthBusy(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setAuthBusy(true)
    setAuthMsg(null)
    try {
      const next = await loginWithGoogle(profile)
      onApplyAuthProfile(next)
      setNameInput(next.displayName)
      setAuthMsg({ type: 'ok', text: `Signed in via Google as ${next.displayName}!` })
    } catch (err) {
      setAuthMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Google Sign-In failed.',
      })
    } finally {
      setAuthBusy(false)
    }
  }

  const handleGuestOrLogout = async (isLogout: boolean) => {
    setAuthBusy(true)
    setAuthMsg(null)
    try {
      const fresh = isLogout ? await logoutAccount() : await loginAsGuest(nameInput)
      onApplyAuthProfile(fresh)
      setNameInput(fresh.displayName)
      setAuthMsg({
        type: 'ok',
        text: isLogout ? 'Signed out into fresh Guest session.' : 'Guest session active!',
      })
    } finally {
      setAuthBusy(false)
    }
  }

  const persistVerifiedClaim = async (linked: LinkedChessAccount) => {
    const method =
      linked.verificationMethod ??
      (linked.platform === 'chess.com' ? 'chesscom-profile-code' : 'lichess-profile-code')
    await claimVerifiedChessAccount({
      claimKey: normalizeChessClaimKey(linked.platform, linked.username),
      platform: linked.platform,
      username: linked.username,
      ownerUid: profile.uid,
      ownerDisplayName: profile.displayName,
      rating: linked.rating,
      verificationMethod: method,
      claimedAt: new Date().toISOString(),
    })
  }

  // Complete Lichess OAuth 2.0 PKCE redirect callback if present
  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const linked = await completeLichessOAuthCallback(profile.uid)
        if (!linked || !active) return
        await assertChessAccountAvailableForUid(
          linked.platform,
          linked.username,
          profile.uid
        )
        await persistVerifiedClaim(linked)
        if (!active) return
        onSetCompetitiveElo(linked.rating, 'lichess', linked)
        setSyncMsg({
          type: 'ok',
          text: `Lichess OAuth verified! @${linked.username} (${linked.rating} Elo) is now locked exclusively to your Re:Chess account.`,
        })
      } catch (err) {
        if (!active) return
        setSyncMsg({
          type: 'err',
          text: err instanceof Error ? err.message : 'Lichess OAuth verification failed.',
        })
      }
    })()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.uid])

  // Check in real time whether typed username is already claimed by another player
  useEffect(() => {
    let cancelled = false
    const clean = chessUsername.trim()
    if (!clean) {
      setClaimedByOther(null)
      return
    }
    void getChessAccountClaim(platform, clean).then((claim) => {
      if (cancelled) return
      if (claim && claim.ownerUid !== profile.uid) {
        setClaimedByOther(claim)
      } else {
        setClaimedByOther(null)
      }
    })
    return () => {
      cancelled = true
    }
  }, [platform, chessUsername, profile.uid, profile.linkedChessAccount?.username])

  const challengeCode = useMemo(() => {
    if (!chessUsername.trim()) return ''
    return generateOwnershipChallengeCode(profile.uid, platform, chessUsername)
  }, [profile.uid, platform, chessUsername])

  const handleVerifyOwnership = async () => {
    setSyncBusy(true)
    setSyncMsg(null)
    try {
      await assertChessAccountAvailableForUid(platform, chessUsername, profile.uid)
      const linked =
        platform === 'chess.com'
          ? await verifyAndFetchChessDotComAccount(chessUsername, profile.uid)
          : await verifyAndFetchLichessByBio(chessUsername, profile.uid)

      await persistVerifiedClaim(linked)
      onSetCompetitiveElo(linked.rating, linked.platform, linked)
      setClaimedByOther(null)
      setSyncMsg({
        type: 'ok',
        text: `Ownership verified! @${linked.username} (${linked.platform}) is now locked to your account (${linked.rating} Elo). You can remove the code from your profile now.`,
      })
    } catch (err) {
      setSyncMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Ownership verification failed.',
      })
    } finally {
      setSyncBusy(false)
    }
  }

  const handleRefreshVerifiedRating = async () => {
    const linked = profile.linkedChessAccount
    if (!linked) return
    setSyncBusy(true)
    setSyncMsg(null)
    try {
      await assertChessAccountAvailableForUid(
        linked.platform,
        linked.username,
        profile.uid
      )
      const updated = await refreshVerifiedChessRating(linked, profile.uid)
      await persistVerifiedClaim(updated)
      onSetCompetitiveElo(updated.rating, updated.platform, updated)
      setSyncMsg({
        type: 'ok',
        text: `Refreshed @${updated.username} (${updated.platform}) → ${updated.rating} Elo!`,
      })
    } catch (err) {
      setSyncMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Rating refresh failed.',
      })
    } finally {
      setSyncBusy(false)
    }
  }

  const handleUnlinkVerifiedAccount = async () => {
    const linked = profile.linkedChessAccount
    if (!linked) return
    setSyncBusy(true)
    setSyncMsg(null)
    try {
      await releaseVerifiedChessAccount(linked.platform, linked.username, profile.uid)
      onUnlinkChessAccount()
      setSyncMsg({
        type: 'ok',
        text: `Unlinked @${linked.username} (${linked.platform}). Another player can now verify it if they own it.`,
      })
    } catch (err) {
      setSyncMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not unlink account.',
      })
    } finally {
      setSyncBusy(false)
    }
  }

  const handleConnectFirebase = async () => {
    setFbMsg(null)
    const parsed = parseFirebaseConfigSnippet(configText)
    if (!parsed) {
      setFbMsg({
        type: 'err',
        text: 'Could not find apiKey, authDomain, and projectId in your snippet. Paste the full firebaseConfig block from Firebase Console.',
      })
      return
    }
    saveCustomFirebaseConfig(parsed)
    setFbTick((t) => t + 1)
    const liveServices = await loadFirebaseServices()
    if (liveServices.mode !== 'firebase-cloud') {
      setFbMsg({
        type: 'err',
        text: `Could not initialize Firebase project "${parsed.projectId}". Check your apiKey, authDomain, and projectId and try again.`,
      })
      return
    }
    await syncProfileToBackend(profile)
    setFbMsg({
      type: 'ok',
      text: `Connected to Firebase project "${parsed.projectId}"! Auth & Firestore Cloud sync are now live.`,
    })
  }

  const handleDisconnectFirebase = () => {
    clearCustomFirebaseConfig()
    setFbTick((t) => t + 1)
    setFbMsg({
      type: 'ok',
      text: 'Disconnected Firebase config — switched cleanly back to Device Save · Studio League.',
    })
  }

  if (calibratingIdx !== null) {
    const activePuzzle = calibrationPuzzles[calibratingIdx]
    return (
      <div className="space-y-4">
        <div className="rounded-xl bg-[#302e2b] border border-[#81b64c] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-sm font-extrabold text-white">
                Elo Placement Test · Board {calibratingIdx + 1} of 3
              </div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300">
                Official Elo Calibration — Hints Disabled
              </span>
            </div>
            <p className="text-xs text-stone-300">
              Complete all 3 unassisted blueprints to calibrate your official Re:Chess Competitive Elo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              setCalibratingIdx(null)
              setCalibResults([])
            }}
            className="min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
          >
            Cancel Calibration
          </button>
        </div>

        <DualBoardArena
          puzzle={activePuzzle}
          skinId={skinId}
          boardThemeId={boardThemeId}
          vfxId={vfxId}
          viewMode={viewMode}
          onChangeViewMode={onChangeViewMode}
          ghostOverlayDefault={profile.ghostOverlayDefault}
          onToggleGhostDefault={onToggleGhostDefault}
          hideHandHoldingHints={true}
          lockTimerOnReset={true}
          coinReward={0}
          modeLabel="Elo Placement Test"
          playerDisplayName={profile.displayName}
          onSolved={(stats) => {
            const nextResults = [
              ...calibResults,
              {
                moves: stats.moves,
                parMoves: stats.parMoves,
                elapsedMs: stats.elapsedMs,
                rewinds: stats.rewinds,
              },
            ]
            setCalibResults(nextResults)
            if (calibratingIdx >= 2) {
              const newElo = calculateCalibrationElo(nextResults)
              onSetCompetitiveElo(newElo, 'placement-test')
              setCalibratingIdx(null)
              setCalibResults([])
              setSyncMsg({
                type: 'ok',
                text: `3-Board Placement Complete! Your calibrated Elo is ${newElo}.`,
              })
            } else {
              setCalibratingIdx(calibratingIdx + 1)
            }
          }}
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Top Status Banner */}
      <div className="rc-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center border ${
              isFirebaseCloud
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : 'bg-sky-500/15 border-sky-400/40 text-sky-300'
            }`}
          >
            {isFirebaseCloud ? (
              <Cloud className="w-5 h-5" />
            ) : (
              <CloudOff className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white">
                Profile, Elo Sync &amp; Cloud Saves
              </h2>
              <span
                data-testid="cloud-mode-badge"
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  isFirebaseCloud
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                    : 'bg-sky-500/15 text-sky-200 border-sky-400/40'
                }`}
              >
                {isFirebaseCloud
                  ? `Firebase Cloud Connected (${activeProjectId})`
                  : 'Device Save · Studio League'}
              </span>
              <span
                data-testid="club-membership-status-pill"
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  profile.entitlements?.hasClubPass
                    ? 'bg-amber-500/18 text-amber-200 border-amber-400/50'
                    : 'bg-[#21201d] text-stone-300 border-[#3d3b38]'
                }`}
              >
                {profile.entitlements?.hasClubPass && (
                  <Crown className="w-3 h-3 text-amber-300 shrink-0" />
                )}
                {profile.entitlements?.hasClubPass
                  ? 'Re:Chess Club · Lifetime Member'
                  : 'Free Edition — 100% Ad-Free'}
              </span>
            </div>
            <p className="text-xs text-stone-400">
              Collect Architect Stamps, verify your real Chess.com or Lichess rating, or sync saves across devices.
            </p>
          </div>
        </div>
      </div>

      {/* Architect Passport & Milestone Stamps */}
      <ArchitectPassport
        profile={profile}
        onEquipTitle={(titleId) => onEquipTitle?.(titleId)}
      />

      {/* Card 1 & 2 Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Account & Login */}
        <div className="rc-card p-4 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#81b64c]" />
              Player Account
            </h3>
            <span
              data-testid="active-auth-badge"
              title={`Account ID: ${profile.uid}`}
              className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#21201d] border border-[#3d3b38] text-[#a3d160]"
            >
              {formatAuthProviderLabel(profile.authProvider)}
            </span>
          </div>

          <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 text-stone-400 break-all">
                <span>
                  Signed in as <strong className="text-white">{profile.displayName}</strong>
                  {profile.email ? ` (${profile.email})` : ''}
                </span>
                {equippedTitleLabel && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200">
                    {equippedTitleLabel}
                  </span>
                )}
              </div>
              {profile.authProvider !== 'guest' && (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGuestOrLogout(true)}
                  className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 rounded bg-[#302e2b] hover:bg-[#3d3b38] text-rose-300 text-xs font-bold border border-rose-500/30 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" /> Sign Out
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                maxLength={40}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                aria-label="Player Display Name"
                placeholder="Your display name"
                className="flex-1 min-w-[150px] min-h-[40px] px-3 py-2 rounded-lg bg-[#302e2b] border border-[#4a4742] text-xs text-white focus:outline-none focus:border-[#81b64c]"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = nameInput.trim()
                  if (!trimmed) {
                    soundEffects.playBlocked()
                    setAuthMsg({
                      type: 'err',
                      text: 'Display name cannot be blank. Please enter at least 1 character.',
                    })
                    return
                  }
                  soundEffects.playUiClick()
                  setNameInput(trimmed)
                  onUpdateDisplayName(trimmed)
                  setAuthMsg({ type: 'ok', text: `Display name updated to "${trimmed}".` })
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
              >
                Save Name
              </button>
            </div>
          </div>

          {/* Auth Tabs */}
          <div className="inline-flex flex-wrap rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38]">
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setAuthTab('register')
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                authTab === 'register' ? 'bg-[#81b64c] text-white' : 'text-stone-400'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setAuthTab('login')
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                authTab === 'login' ? 'bg-[#81b64c] text-white' : 'text-stone-400'
              }`}
            >
              Sign In
            </button>
          </div>

          <form
            onSubmit={authTab === 'register' ? handleRegister : handleLogin}
            className="space-y-2.5"
          >
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="Email address (e.g. alex@rechess.gg)"
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] border border-[#4a4742] text-xs text-white focus:outline-none focus:border-[#81b64c]"
            />
            <input
              type="password"
              required
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Password (min 6 characters)"
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] border border-[#4a4742] text-xs text-white focus:outline-none focus:border-[#81b64c]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={authBusy}
                className="chess-btn-primary flex-1 min-w-[140px] min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs cursor-pointer"
              >
                {authTab === 'register' ? (
                  <>
                    <UserPlus className="w-3.5 h-3.5" /> Create Account
                  </>
                ) : (
                  <>
                    <LogIn className="w-3.5 h-3.5" /> Sign In
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleSignIn()}
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
              >
                Google Sign-In
              </button>
            </div>
          </form>

          {authMsg && (
            <div
              className={`rounded-lg px-3 py-2 text-xs border ${
                authMsg.type === 'ok'
                  ? 'bg-[#81b64c]/20 border-[#81b64c]/50 text-[#a3d160]'
                  : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              }`}
            >
              {authMsg.text}
            </div>
          )}
        </div>

        {/* Competitive Elo Sync & Mentor Karma */}
        <div className="rc-card p-4 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-[#81b64c]" />
              Competitive Elo &amp; Co-op Pairing Role
            </h3>
            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${coopRole.badgeClass}`}>
              {coopRole.role}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3">
              <div className="text-[11px] text-stone-400">Competitive Elo</div>
              <div
                data-testid="competitive-elo-value"
                className="text-2xl font-black font-mono text-white"
              >
                {profile.competitiveElo}
              </div>
              <div className="text-[10px] text-[#a3d160] font-bold mt-0.5">
                Source: {formatEloSourceLabel(profile.eloSource)}
              </div>
            </div>

            <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3">
              <div className="text-[11px] text-stone-400">Mentor Karma</div>
              <div
                data-testid="mentor-karma-value"
                className="text-2xl font-black font-mono text-emerald-300"
              >
                {profile.mentorKarma}
              </div>
              <div className="text-[10px] text-emerald-400 font-bold mt-0.5">
                Rank: {mentorRank}
              </div>
            </div>
          </div>

          <p className="text-xs text-stone-300">{coopRole.description}</p>

          {/* Verified Chess.com / Lichess Ownership Verification & 1-to-1 Lock */}
          <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-[#81b64c]" />
                Link &amp; Verify Chess.com / Lichess Ownership
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Lock className="w-2.5 h-2.5" /> Anti-Impersonation Lock
              </span>
            </div>

            {profile.linkedChessAccount?.verified && (
              <div
                data-testid="verified-chess-account-card"
                className="rounded-lg bg-[#81b64c]/15 border border-[#81b64c]/60 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-white break-all">
                        @{profile.linkedChessAccount.username}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                        VERIFIED OWNER · LOCKED
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-300 mt-0.5">
                      Platform: <strong className="uppercase">{profile.linkedChessAccount.platform}</strong> · Verified Rating:{' '}
                      <strong className="font-mono text-[#a3d160]">{profile.linkedChessAccount.rating}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={syncBusy}
                      onClick={() => void handleRefreshVerifiedRating()}
                      className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 rounded bg-[#302e2b] hover:bg-[#3d3b38] border border-[#4a4742] text-[11px] font-bold text-white cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncBusy ? 'animate-spin' : ''}`} />
                      Refresh My Rating
                    </button>
                    <button
                      type="button"
                      disabled={syncBusy}
                      onClick={() => void handleUnlinkVerifiedAccount()}
                      className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 rounded bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/40 text-[11px] font-bold text-rose-200 cursor-pointer"
                    >
                      <Unlink className="w-3 h-3" />
                      Unlink Account
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <select
                value={platform}
                onChange={(e) => {
                  soundEffects.playUiClick()
                  setPlatform(e.target.value as 'chess.com' | 'lichess')
                  setSyncMsg(null)
                }}
                aria-label="Chess platform"
                className="min-h-[40px] px-2.5 py-2 rounded-lg bg-[#302e2b] border border-[#4a4742] text-xs font-bold text-white"
              >
                <option value="chess.com">Chess.com</option>
                <option value="lichess">Lichess</option>
              </select>
              <input
                type="text"
                aria-label="Chess username"
                value={chessUsername}
                onChange={(e) => {
                  setChessUsername(e.target.value)
                  setSyncMsg(null)
                }}
                placeholder={
                  platform === 'chess.com'
                    ? 'Your Chess.com username'
                    : 'Your Lichess username'
                }
                className="flex-1 min-w-[150px] min-h-[40px] px-3 py-2 rounded-lg bg-[#302e2b] border border-[#4a4742] text-xs text-white focus:outline-none focus:border-[#81b64c]"
              />
            </div>

            {platform === 'lichess' && !claimedByOther && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#302e2b] border border-[#4a4742] p-2.5 text-xs">
                <div className="text-stone-300">
                  <strong className="text-white">Option 1 (Instant):</strong> Sign in directly with Lichess to prove ownership.
                </div>
                <button
                  type="button"
                  data-testid="lichess-oauth-btn"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncMsg(null)
                    try {
                      await startLichessOAuthFlow(profile.uid)
                    } catch (err) {
                      setSyncMsg({
                        type: 'err',
                        text:
                          err instanceof Error
                            ? err.message
                            : 'Could not start Lichess OAuth sign-in. Ensure you are on HTTPS with browser storage enabled, or use Option 2 below.',
                      })
                    }
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#81b64c] hover:bg-[#6fa03f] text-xs font-bold text-white cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Sign in with Lichess (OAuth 2.0)
                </button>
              </div>
            )}

            {claimedByOther && (
              <div
                data-testid="account-already-claimed-banner"
                className="rounded-lg bg-rose-950/60 border border-rose-500/50 p-3 text-xs text-rose-200 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white">Account Already Taken:</strong>{' '}
                  <code>@{claimedByOther.username}</code> on{' '}
                  <strong className="uppercase">{claimedByOther.platform}</strong> is already verified and locked to Re:Chess player{' '}
                  <strong>{claimedByOther.ownerDisplayName}</strong>. No one else can claim or impersonate this account.
                </div>
              </div>
            )}

            {!claimedByOther && chessUsername.trim().length > 0 && (
              <div
                data-testid="ownership-challenge-box"
                className="rounded-lg bg-[#302e2b] border border-amber-400/40 p-3 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-amber-200 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                    {platform === 'lichess' ? 'Option 2: ' : ''}One-Time Ownership Code (Unique to Your Account)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <code
                      data-testid="verification-code-badge"
                      className="px-2.5 py-1.5 rounded bg-[#21201d] border border-amber-400/50 font-mono font-black text-amber-300 tracking-wider"
                    >
                      {challengeCode}
                    </code>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextSafely(challengeCode)
                        if (ok) {
                          soundEffects.playUiClick()
                          setCopiedCode(true)
                          if (copyCodeTimerRef.current !== null) window.clearTimeout(copyCodeTimerRef.current)
                          copyCodeTimerRef.current = window.setTimeout(() => setCopiedCode(false), 1800)
                        } else {
                          setSyncMsg({ type: 'err', text: `Copy manually: ${challengeCode}` })
                        }
                      }}
                      className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 rounded bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-[11px] font-bold text-stone-200 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> {copiedCode ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>
                </div>

                {platform === 'chess.com' ? (
                  <ol className="list-decimal list-inside space-y-1 text-[11px] text-stone-300 leading-relaxed">
                    <li>
                      Open <strong>Chess.com → Settings → Profile → Location</strong> (or Name) and paste{' '}
                      <strong className="font-mono text-amber-200">{challengeCode}</strong>, then click <strong>Save</strong>.
                    </li>
                    <li>
                      Click <strong>Verify Ownership &amp; Lock Account</strong> below to prove <strong>@{chessUsername.trim().toLowerCase()}</strong> belongs to you.
                    </li>
                    <li>You can erase the code from your Chess.com profile immediately after verification succeeds.</li>
                  </ol>
                ) : (
                  <ol className="list-decimal list-inside space-y-1 text-[11px] text-stone-300 leading-relaxed">
                    <li>
                      Open <strong>Lichess → Preferences → Profile → Bio</strong> and paste{' '}
                      <strong className="font-mono text-amber-200">{challengeCode}</strong>, then click <strong>Submit</strong>.
                    </li>
                    <li>
                      Click <strong>Verify Ownership &amp; Lock Account</strong> below (or use OAuth 2.0 above).
                    </li>
                  </ol>
                )}

                <button
                  type="button"
                  data-testid="verify-ownership-btn"
                  disabled={syncBusy || Boolean(claimedByOther)}
                  onClick={() => void handleVerifyOwnership()}
                  className="chess-btn-primary w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs cursor-pointer"
                >
                  <ShieldCheck className={`w-4 h-4 ${syncBusy ? 'animate-pulse' : ''}`} />
                  {syncBusy ? 'Checking Live Profile...' : 'Verify Ownership & Lock Account'}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setCalibratingIdx(0)
                setCalibResults([])
              }}
              className="flex-1 min-w-[180px] min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-white cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#81b64c]" />
              Start 3-Board Placement Test
            </button>
            <button
              type="button"
              onClick={() => {
                const today = getLocalDateKey()
                const todayKey = `rechess_warmup_${today}`
                const stored = readDailyWarmupCount(todayKey)
                const fallback =
                  warmupFallbackRef.current.date === today ? warmupFallbackRef.current.count : 0
                const used = stored ?? fallback
                if (used >= 4) {
                  soundEffects.playBlocked()
                  setSyncMsg({
                    type: 'err',
                    text: 'Daily Mentor Warmup limit reached (4/4 today). Play 2P Co-op or Academy for more Karma!',
                  })
                  return
                }
                const next = used + 1
                warmupFallbackRef.current = { date: today, count: next }
                writeDailyWarmupCount(todayKey, next)
                soundEffects.playSnapMatch()
                onAwardMentorKarma(35, 25)
                setSyncMsg({
                  type: 'ok',
                  text: `Mentor Warmup complete (${next}/4 today)! +35 Mentor Karma & +25 Coins earned.`,
                })
              }}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-bold text-emerald-200 cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              Mentor Warmup (+35 Karma)
            </button>
          </div>

          {syncMsg && (
            <div
              className={`rounded-lg px-3 py-2 text-xs border ${
                syncMsg.type === 'ok'
                  ? 'bg-[#81b64c]/20 border-[#81b64c]/50 text-[#a3d160]'
                  : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              }`}
            >
              {syncMsg.text}
            </div>
          )}
        </div>
      </div>

      {/* Lifetime Career Summary Card */}
      <div className="rc-card p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-extrabold text-white">
          <Trophy className="w-4 h-4 text-amber-400" />
          Lifetime Career Achievements
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {[
            { label: 'Boards Solved', value: profile.puzzlesSolved },
            {
              label: 'Story Stars',
              value: `${Object.values(profile.storyStars).reduce((a, b) => a + b, 0)} ★`,
            },
            { label: 'Sabotage Wins', value: profile.sabotageWins },
            { label: 'Co-op Clears', value: profile.coopGamesCompleted },
            { label: 'Royale Crowns', value: profile.tournamentsWon },
            {
              label: 'Daily Streak',
              value: `${profile.dailyStreak} ${profile.dailyStreak === 1 ? 'day' : 'days'}`,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl p-3 bg-[#21201d] border border-[#3d3b38]"
            >
              <div className="text-[11px] text-stone-400">{stat.label}</div>
              <div className="text-base font-black text-white font-mono mt-0.5">
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Collapsible Advanced Firebase Cloud Setup */}
      <details className="rc-card p-5 group">
        <summary className="flex flex-wrap items-center justify-between gap-2 cursor-pointer list-none min-h-[40px]">
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Database className="w-4 h-4 text-[#81b64c]" />
            Advanced: Connect Custom Firebase Cloud Database (Optional)
          </div>
          <div className="flex items-center gap-2">
            {isFirebaseCloud && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="w-4 h-4" /> Connected: {activeProjectId}
              </span>
            )}
            <span className="text-xs font-semibold text-[#a3d160]">
              Click to expand / hide ▾
            </span>
          </div>
        </summary>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs mt-4 pt-4 border-t border-[#3d3b38]">
          <div className="space-y-2 rounded-lg bg-[#21201d] border border-[#3d3b38] p-3.5 text-stone-300 leading-relaxed min-w-0">
            <div className="font-bold text-white">Step-by-Step Free Setup (Spark Plan — $0/mo)</div>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Open <strong>console.firebase.google.com</strong> → Click <strong>Create a project</strong> (e.g. <code>re-chess</code>).
              </li>
              <li>
                Go to <strong>Authentication → Sign-in method</strong> and enable <strong>Email/Password</strong>, <strong>Google</strong>, and <strong>Anonymous</strong>.
              </li>
              <li>
                Go to <strong>Firestore Database → Create database</strong> (Start in test mode or paste the Rules on the right).
              </li>
              <li>
                Go to <strong>Project Settings → Your apps → Add Web App (&lt;/&gt;)</strong> and copy the <code>firebaseConfig</code> snippet.
              </li>
              <li>Paste it in the box on the right and click <strong>Connect Live Firebase</strong>!</li>
            </ol>

            <div className="pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="font-bold text-stone-200">Recommended Firestore Rules:</span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextSafely(FIRESTORE_RULES_SNIPPET)
                    if (ok) {
                      soundEffects.playUiClick()
                      setCopiedRules(true)
                      if (copyRulesTimerRef.current !== null) window.clearTimeout(copyRulesTimerRef.current)
                      copyRulesTimerRef.current = window.setTimeout(() => setCopiedRules(false), 2000)
                    } else {
                      setFbMsg({ type: 'err', text: 'Clipboard unavailable — select and copy the rules text below.' })
                    }
                  }}
                  className="inline-flex items-center gap-1 min-h-[36px] px-2 text-[11px] text-[#a3d160] hover:underline cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> {copiedRules ? 'Copied!' : 'Copy Rules'}
                </button>
              </div>
              <pre className="p-2 rounded bg-black/40 border border-[#3d3b38] text-[10px] font-mono text-stone-300 overflow-x-auto">
                {FIRESTORE_RULES_SNIPPET}
              </pre>
            </div>
          </div>

          <div className="space-y-2.5 flex flex-col min-w-0">
            <label className="font-bold text-stone-200">
              Paste Your Firebase Web Config (JS object or JSON):
            </label>
            <textarea
              rows={7}
              value={configText}
              onChange={(e) => setConfigText(e.target.value)}
              placeholder={`const firebaseConfig = {\n  apiKey: "AIza...",\n  authDomain: "your-app.firebaseapp.com",\n  projectId: "your-app",\n  ...\n};`}
              className="flex-1 w-full p-3 rounded-lg bg-[#21201d] border border-[#4a4742] text-xs font-mono text-white focus:outline-none focus:border-[#81b64c]"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleConnectFirebase()}
                className="chess-btn-primary min-h-[40px] px-4 py-2 rounded-lg text-xs cursor-pointer"
              >
                Connect Live Firebase
              </button>
              {isFirebaseCloud && (
                <button
                  type="button"
                  onClick={handleDisconnectFirebase}
                  className="min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-300 cursor-pointer"
                >
                  Disconnect / Use Device Save
                </button>
              )}
            </div>

            {fbMsg && (
              <div
                className={`rounded-lg px-3 py-2 text-xs border ${
                  fbMsg.type === 'ok'
                    ? 'bg-[#81b64c]/20 border-[#81b64c]/50 text-[#a3d160]'
                    : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                }`}
              >
                {fbMsg.text}
              </div>
            )}
          </div>
        </div>
      </details>
    </div>
  )
}
