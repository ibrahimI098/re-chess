import type { Color } from 'chess.js'
import type { MultiplayerRoomState, PieceSkinId } from '../types/game'
import { getActiveFirebaseConfig, loadFirebaseServices } from './firebaseClient'

const LOCAL_ROOMS_PREFIX = 'rechess_room_'
const CHANNEL_NAME = 'rechess_rooms_v1'
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const ROOM_CODE_RE = /^RC-[A-Z2-9]{4,8}$/
const MAX_LOCAL_ROOMS = 15
const MAX_ROOM_CHAT_MESSAGES = 30
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const TAB_SENDER_ID = `tab-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`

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

export function isValidRoomCode(rawCode: string): boolean {
  if (typeof rawCode !== 'string') return false
  return ROOM_CODE_RE.test(rawCode.trim().toUpperCase())
}

export function generateRoomCode(): string {
  const len = 6
  const bytes = new Uint8Array(len)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < len; i++) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  let out = 'RC-'
  for (let i = 0; i < len; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length]
  }
  return out
}

function sanitizeRoomForRules(room: MultiplayerRoomState): MultiplayerRoomState {
  // Hard Mode ("Silent Telepathy") strictly strips all pings and chat comms at the state layer
  if (room.mode === 'coop' && room.coopDifficulty === 'hard') {
    return {
      ...room,
      mentorPing: null,
      chatMessages: [],
    }
  }
  if (Array.isArray(room.chatMessages) && room.chatMessages.length > MAX_ROOM_CHAT_MESSAGES) {
    return {
      ...room,
      chatMessages: room.chatMessages.slice(-MAX_ROOM_CHAT_MESSAGES),
    }
  }
  return room
}

function pruneLocalRooms(keepKey?: string): void {
  try {
    if (typeof localStorage === 'undefined') return
    const entries: Array<{ key: string; updatedAt: number }> = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith(LOCAL_ROOMS_PREFIX)) continue
      let updatedAt = 0
      try {
        const raw = localStorage.getItem(key)
        if (raw) {
          const parsed = safeJsonParse(raw)
          if (isPlainObject(parsed) && typeof parsed.updatedAt === 'number') {
            updatedAt = parsed.updatedAt
          }
        }
      } catch {
        // Treat corrupt rooms as oldest for eviction
      }
      entries.push({ key, updatedAt })
    }
    if (entries.length <= MAX_LOCAL_ROOMS) return
    entries.sort((a, b) => b.updatedAt - a.updatedAt)
    const toRemove = entries.slice(MAX_LOCAL_ROOMS)
    for (const item of toRemove) {
      if (item.key !== keepKey) {
        localStorage.removeItem(item.key)
      }
    }
  } catch {
    // Ignore storage enumeration limits
  }
}

function readLocalRoom(roomCode: string): MultiplayerRoomState | null {
  const normalized = roomCode.trim().toUpperCase()
  if (!ROOM_CODE_RE.test(normalized)) return null
  try {
    const raw = localStorage.getItem(`${LOCAL_ROOMS_PREFIX}${normalized}`)
    if (!raw) return null
    const parsed = safeJsonParse(raw)
    if (!isPlainObject(parsed)) return null
    return parsed as unknown as MultiplayerRoomState
  } catch {
    return null
  }
}

function writeLocalRoom(room: MultiplayerRoomState) {
  const normalized = room.roomCode.trim().toUpperCase()
  if (!ROOM_CODE_RE.test(normalized)) return
  const storageKey = `${LOCAL_ROOMS_PREFIX}${normalized}`
  try {
    localStorage.setItem(storageKey, JSON.stringify(stripUndefinedDeep(room)))
    pruneLocalRooms(storageKey)
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME)
      ch.postMessage({ type: 'room-update', senderId: TAB_SENDER_ID, room })
      ch.close()
    }
  } catch {
    // Ignore storage/channel limits in tests
  }
}

function buildJoinedRoomState(
  existing: MultiplayerRoomState,
  player: {
    uid: string
    name: string
    elo: number
    side?: Color
    equippedSkin?: PieceSkinId
  }
): MultiplayerRoomState | null {
  if (FORBIDDEN_KEYS.has(player.uid) || !player.uid.trim()) return null

  const alreadyInRoom = Object.prototype.hasOwnProperty.call(existing.players, player.uid)
  const playerCount = Object.keys(existing.players).length
  if (!alreadyInRoom && existing.mode !== 'royale' && playerCount >= 2) {
    return null
  }

  const hostTotalCount =
    Object.values(existing.players).find(
      (p) => typeof p.totalCount === 'number' && p.totalCount > 0
    )?.totalCount ?? 4

  const prior = alreadyInRoom ? existing.players[player.uid] : undefined
  const resolvedHostUid =
    existing.hostUid ?? Object.keys(existing.players)[0] ?? player.uid
  const resolvedGuestUid =
    existing.mode === 'royale'
      ? (existing.guestUid ?? null)
      : player.uid !== resolvedHostUid
        ? (existing.guestUid ?? player.uid)
        : (existing.guestUid ?? null)

  return stripUndefinedDeep(
    sanitizeRoomForRules({
      ...existing,
      hostUid: resolvedHostUid,
      guestUid: resolvedGuestUid,
      players: {
        ...existing.players,
        [player.uid]: {
          uid: player.uid,
          name: player.name,
          elo: player.elo,
          side: player.side ?? prior?.side ?? 'b',
          equippedSkin: player.equippedSkin ?? prior?.equippedSkin ?? 'staunton',
          matchedCount: prior?.matchedCount ?? 0,
          totalCount: prior?.totalCount ?? hostTotalCount,
          proximityPoints: prior?.proximityPoints ?? 0,
          moves: prior?.moves ?? 0,
          ...(prior?.finishedMs !== undefined ? { finishedMs: prior.finishedMs } : {}),
        },
      },
      updatedAt: Date.now(),
    })
  )
}

export async function createMultiplayerRoom(
  initial: Omit<MultiplayerRoomState, 'roomCode' | 'updatedAt'> & { roomCode?: string }
): Promise<MultiplayerRoomState> {
  const requested = initial.roomCode?.trim().toUpperCase()
  let roomCode = requested && ROOM_CODE_RE.test(requested) ? requested : generateRoomCode()
  const inferredHostUid =
    initial.hostUid ?? Object.keys(initial.players ?? {})[0]

  let room = stripUndefinedDeep(
    sanitizeRoomForRules({
      ...initial,
      ...(inferredHostUid ? { hostUid: inferredHostUid } : {}),
      guestUid: initial.guestUid ?? null,
      roomCode,
      updatedAt: Date.now(),
    })
  )

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    const db = services.db
    const { doc, runTransaction } = services.sdk.firestore
    const maxAttempts = requested ? 1 : 4
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const candidateCode = attempt === 0 ? roomCode : generateRoomCode()
        const candidateRoom = stripUndefinedDeep(
          sanitizeRoomForRules({
            ...initial,
            ...(inferredHostUid ? { hostUid: inferredHostUid } : {}),
            guestUid: initial.guestUid ?? null,
            roomCode: candidateCode,
            updatedAt: Date.now(),
          })
        )
        const roomRef = doc(db, 'rooms', candidateCode)
        const created = await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef)
          if (snap.exists()) {
            return false
          }
          tx.set(roomRef, candidateRoom)
          return true
        })
        if (created) {
          roomCode = candidateCode
          room = candidateRoom
          break
        }
      } catch {
        // Fallback gracefully to local broadcast
        break
      }
    }
  }

  writeLocalRoom(room)
  return room
}

export async function joinMultiplayerRoom(
  rawRoomCode: string,
  player: {
    uid: string
    name: string
    elo: number
    side?: Color
    equippedSkin?: PieceSkinId
  }
): Promise<MultiplayerRoomState | null> {
  const roomCode = rawRoomCode.trim().toUpperCase()
  if (!ROOM_CODE_RE.test(roomCode)) return null
  if (FORBIDDEN_KEYS.has(player.uid) || !player.uid.trim()) return null

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    const db = services.db
    const { doc, runTransaction } = services.sdk.firestore
    try {
      const roomRef = doc(db, 'rooms', roomCode)
      const txResult = await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef)
        if (!snap.exists()) return null
        const existing = snap.data() as MultiplayerRoomState
        const updated = buildJoinedRoomState(existing, player)
        if (!updated) return null
        tx.set(roomRef, updated, { merge: true })
        return updated
      })
      if (txResult) {
        writeLocalRoom(txResult)
        return txResult
      }
    } catch {
      // Fall back to local cache
    }
  }

  const localExisting = readLocalRoom(roomCode)
  if (!localExisting) return null

  const updated = buildJoinedRoomState(localExisting, player)
  if (!updated) return null

  writeLocalRoom(updated)
  return updated
}

export async function updateMultiplayerRoom(
  rawRoomCode: string,
  updater: (prev: MultiplayerRoomState) => MultiplayerRoomState
): Promise<MultiplayerRoomState | null> {
  const roomCode = rawRoomCode.trim().toUpperCase()
  if (!ROOM_CODE_RE.test(roomCode)) return null

  const services = await loadFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db && services.sdk) {
    const db = services.db
    const { doc, runTransaction } = services.sdk.firestore
    try {
      const roomRef = doc(db, 'rooms', roomCode)
      const txResult = await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef)
        if (!snap.exists()) return null
        const current = snap.data() as MultiplayerRoomState
        const next = stripUndefinedDeep(
          sanitizeRoomForRules({
            ...updater(current),
            roomCode,
            updatedAt: Date.now(),
          })
        )
        tx.set(roomRef, next, { merge: true })
        return next
      })
      if (txResult) {
        writeLocalRoom(txResult)
        return txResult
      }
    } catch {
      // Fall back to local cache if remote transaction fails
    }
  }

  const current = readLocalRoom(roomCode)
  if (!current) return null

  const next = stripUndefinedDeep(
    sanitizeRoomForRules({
      ...updater(current),
      roomCode,
      updatedAt: Date.now(),
    })
  )

  writeLocalRoom(next)
  return next
}

export function subscribeToMultiplayerRoom(
  rawRoomCode: string,
  onChange: (state: MultiplayerRoomState) => void
): () => void {
  const roomCode = rawRoomCode.trim().toUpperCase()
  if (!ROOM_CODE_RE.test(roomCode)) {
    return () => {}
  }

  const unsubs: Array<() => void> = []
  let disposed = false

  if (getActiveFirebaseConfig()) {
    void (async () => {
      const services = await loadFirebaseServices()
      if (disposed || services.mode !== 'firebase-cloud' || !services.db || !services.sdk) {
        return
      }
      try {
        const { doc, onSnapshot } = services.sdk.firestore
        const unsubFb = onSnapshot(
          doc(services.db, 'rooms', roomCode),
          (snap) => {
            if (!disposed && snap.exists()) {
              onChange(sanitizeRoomForRules(snap.data() as MultiplayerRoomState))
            }
          },
          () => {
            // Gracefully tolerate Firestore permission or network snapshot errors
          }
        )
        if (disposed) {
          unsubFb()
        } else {
          unsubs.push(unsubFb)
        }
      } catch {
        // Ignore listener setup error
      }
    })()
  }

  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(CHANNEL_NAME)
    ch.onmessage = (
      ev: MessageEvent<{ type?: string; senderId?: string; room?: MultiplayerRoomState }>
    ) => {
      if (ev.data?.senderId === TAB_SENDER_ID) return
      if (ev.data?.type === 'room-update' && ev.data.room?.roomCode === roomCode) {
        onChange(sanitizeRoomForRules(ev.data.room))
      }
    }
    unsubs.push(() => ch.close())
  }

  if (typeof window !== 'undefined') {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === `${LOCAL_ROOMS_PREFIX}${roomCode}` && ev.newValue) {
        try {
          const parsed = safeJsonParse(ev.newValue)
          if (isPlainObject(parsed)) {
            onChange(sanitizeRoomForRules(parsed as unknown as MultiplayerRoomState))
          }
        } catch {
          // Ignore malformed storage
        }
      }
    }
    window.addEventListener('storage', onStorage)
    unsubs.push(() => window.removeEventListener('storage', onStorage))
  }

  return () => {
    disposed = true
    for (const fn of unsubs) fn()
  }
}

/**
 * Computes survivor counts after each round in an Elimination Royale Tournament.
 * Example: (30, 5, 3) -> [22, 15, 8, 3, 1].
 */
export function computeRoyaleRoundCutoffs(
  totalPlayers: number,
  totalRounds: number,
  finalistsCount: number
): number[] {
  const safeRounds = Math.max(2, totalRounds)
  const safeFinalists = Math.max(2, Math.min(totalPlayers - 1, finalistsCount))
  const cutoffs: number[] = []
  const denom = Math.max(1, safeRounds - 1)
  const bonus = Math.max(0, safeRounds - 3)
  const span = totalPlayers - safeFinalists + bonus

  let prev = totalPlayers
  for (let r = 1; r <= safeRounds; r++) {
    if (r === safeRounds) {
      cutoffs.push(1)
    } else if (r === safeRounds - 1) {
      cutoffs.push(Math.min(prev - 1, safeFinalists))
      prev = cutoffs[cutoffs.length - 1]
    } else {
      const minAllowed = safeFinalists + (safeRounds - 1 - r)
      const raw = Math.floor(totalPlayers - (span * r) / denom)
      const next = Math.max(minAllowed, Math.min(prev - 1, raw))
      cutoffs.push(next)
      prev = next
    }
  }

  return cutoffs
}
