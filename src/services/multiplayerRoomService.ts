import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore'
import type { Color } from 'chess.js'
import type { MultiplayerRoomState, PieceSkinId } from '../types/game'
import { getFirebaseServices } from './firebaseClient'

const LOCAL_ROOMS_PREFIX = 'rechess_room_'
const CHANNEL_NAME = 'rechess_rooms_v1'
const TAB_SENDER_ID = `tab-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v)
      }
    }
    return out as T
  }
  return value
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = 'RC-'
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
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
  return room
}

function readLocalRoom(roomCode: string): MultiplayerRoomState | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_ROOMS_PREFIX}${roomCode.toUpperCase()}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as MultiplayerRoomState
  } catch {
    return null
  }
}

function writeLocalRoom(room: MultiplayerRoomState) {
  try {
    localStorage.setItem(
      `${LOCAL_ROOMS_PREFIX}${room.roomCode.toUpperCase()}`,
      JSON.stringify(room)
    )
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME)
      ch.postMessage({ type: 'room-update', senderId: TAB_SENDER_ID, room })
      ch.close()
    }
  } catch {
    // Ignore storage/channel limits in tests
  }
}

export async function createMultiplayerRoom(
  initial: Omit<MultiplayerRoomState, 'roomCode' | 'updatedAt'> & { roomCode?: string }
): Promise<MultiplayerRoomState> {
  const roomCode = (initial.roomCode ?? generateRoomCode()).toUpperCase()
  const room = stripUndefinedDeep(
    sanitizeRoomForRules({
      ...initial,
      roomCode,
      updatedAt: Date.now(),
    })
  )

  writeLocalRoom(room)

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      await setDoc(doc(services.db, 'rooms', roomCode), room)
    } catch {
      // Fallback gracefully to local broadcast
    }
  }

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
  if (!roomCode) return null

  const services = getFirebaseServices()
  let existing: MultiplayerRoomState | null = null

  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const snap = await getDoc(doc(services.db, 'rooms', roomCode))
      if (snap.exists()) {
        existing = snap.data() as MultiplayerRoomState
      }
    } catch {
      // Fall back to local cache
    }
  }

  if (!existing) {
    existing = readLocalRoom(roomCode)
  }
  if (!existing) return null

  const hostTotalCount =
    Object.values(existing.players).find(
      (p) => typeof p.totalCount === 'number' && p.totalCount > 0
    )?.totalCount ?? 4

  const updated = stripUndefinedDeep(
    sanitizeRoomForRules({
      ...existing,
      players: {
        ...existing.players,
        [player.uid]: {
          uid: player.uid,
          name: player.name,
          elo: player.elo,
          side: player.side ?? 'b',
          equippedSkin: player.equippedSkin ?? 'staunton',
          matchedCount: 0,
          totalCount: existing.players[player.uid]?.totalCount ?? hostTotalCount,
          proximityPoints: 0,
          moves: 0,
        },
      },
      updatedAt: Date.now(),
    })
  )

  writeLocalRoom(updated)

  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      await setDoc(doc(services.db, 'rooms', roomCode), updated, { merge: true })
    } catch {
      // Ignore network limits
    }
  }

  return updated
}

export async function updateMultiplayerRoom(
  rawRoomCode: string,
  updater: (prev: MultiplayerRoomState) => MultiplayerRoomState
): Promise<MultiplayerRoomState | null> {
  const roomCode = rawRoomCode.trim().toUpperCase()
  const services = getFirebaseServices()
  let current: MultiplayerRoomState | null = null

  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const snap = await getDoc(doc(services.db, 'rooms', roomCode))
      if (snap.exists()) current = snap.data() as MultiplayerRoomState
    } catch {
      // Fall back to local cache if remote fetch fails
    }
  }

  if (!current) {
    current = readLocalRoom(roomCode)
  }
  if (!current) return null

  const next = stripUndefinedDeep(
    sanitizeRoomForRules({
      ...updater(current),
      roomCode,
      updatedAt: Date.now(),
    })
  )

  writeLocalRoom(next)

  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      await setDoc(doc(services.db, 'rooms', roomCode), next, { merge: true })
    } catch {
      // Ignore
    }
  }

  return next
}

export function subscribeToMultiplayerRoom(
  rawRoomCode: string,
  onChange: (state: MultiplayerRoomState) => void
): () => void {
  const roomCode = rawRoomCode.trim().toUpperCase()
  const unsubs: Array<() => void> = []

  const services = getFirebaseServices()
  if (services.mode === 'firebase-cloud' && services.db) {
    try {
      const unsubFb = onSnapshot(
        doc(services.db, 'rooms', roomCode),
        (snap) => {
          if (snap.exists()) {
            onChange(sanitizeRoomForRules(snap.data() as MultiplayerRoomState))
          }
        },
        () => {
          // Gracefully tolerate Firestore permission or network snapshot errors
        }
      )
      unsubs.push(unsubFb)
    } catch {
      // Ignore listener setup error
    }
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
          const parsed = JSON.parse(ev.newValue) as unknown
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            onChange(sanitizeRoomForRules(parsed as MultiplayerRoomState))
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
