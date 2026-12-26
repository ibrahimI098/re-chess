import { beforeEach, describe, expect, it } from 'vitest'
import {
  computeRoyaleRoundCutoffs,
  createMultiplayerRoom,
  joinMultiplayerRoom,
  updateMultiplayerRoom,
} from '../multiplayerRoomService'

describe('Phase 4 Multiplayer Room & Royale Bracket Logic', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('computes monotonically decreasing Royale cutoffs ending with finalists and champion', () => {
    expect(computeRoyaleRoundCutoffs(30, 5, 3)).toEqual([22, 15, 8, 3, 1])

    const c32 = computeRoyaleRoundCutoffs(32, 5, 3)
    expect(c32[3]).toBe(3)
    expect(c32[4]).toBe(1)
    for (let i = 1; i < c32.length; i++) {
      expect(c32[i]).toBeLessThan(c32[i - 1])
    }

    const c16 = computeRoyaleRoundCutoffs(16, 3, 2)
    expect(c16).toEqual([9, 2, 1])
  })

  it('creates, joins, and enforces Hard Silent Telepathy lock on Co-op rooms', async () => {
    const easyRoom = await createMultiplayerRoom({
      mode: 'coop',
      seed: 'coop-test',
      plyCount: 4,
      targetMode: 'spotlight',
      coopDifficulty: 'easy',
      players: {
        u1: {
          uid: 'u1',
          name: 'MentorOne',
          elo: 1950,
          side: 'w',
          matchedCount: 0,
          totalCount: 3,
          proximityPoints: 0,
          moves: 0,
        },
      },
    })
    expect(easyRoom.roomCode.startsWith('RC-')).toBe(true)

    const joined = await joinMultiplayerRoom(easyRoom.roomCode, {
      uid: 'u2',
      name: 'BeginnerTwo',
      elo: 650,
      side: 'b',
    })
    expect(joined?.players.u2.name).toBe('BeginnerTwo')
    expect(joined?.players.u2.totalCount).toBe(3)

    const updatedEasy = await updateMultiplayerRoom(easyRoom.roomCode, (prev) => ({
      ...prev,
      mentorPing: { from: 'e2', to: 'e4', message: 'Push center pawn!', timestamp: 123 },
      chatMessages: [{ sender: 'MentorOne', text: 'Open the center!', ts: 123 }],
    }))
    expect(updatedEasy?.mentorPing?.to).toBe('e4')
    expect(updatedEasy?.chatMessages?.length).toBe(1)

    // Switch to Hard Silent Telepathy -> pings and chat MUST be stripped cleanly!
    const updatedHard = await updateMultiplayerRoom(easyRoom.roomCode, (prev) => ({
      ...prev,
      coopDifficulty: 'hard',
      mentorPing: { from: 'g1', to: 'f3', message: 'Attempted leak', timestamp: 456 },
      chatMessages: [{ sender: 'MentorOne', text: 'Attempted leak', ts: 456 }],
    }))
    expect(updatedHard?.mentorPing).toBeNull()
    expect(updatedHard?.chatMessages).toEqual([])
  })

  it('syncs per-player equippedSkin across multiplayer rooms without overriding personal board themes', async () => {
    const room = await createMultiplayerRoom({
      mode: 'race',
      seed: 'skin-sync-test',
      plyCount: 4,
      targetMode: 'spotlight',
      players: {
        u1: {
          uid: 'u1',
          name: 'HostPlayer',
          elo: 1400,
          equippedSkin: 'obsidian-gold',
          matchedCount: 0,
          totalCount: 4,
          proximityPoints: 0,
          moves: 0,
        },
      },
    })
    expect(room.players.u1.equippedSkin).toBe('obsidian-gold')

    const joined = await joinMultiplayerRoom(room.roomCode, {
      uid: 'u2',
      name: 'RivalPlayer',
      elo: 1450,
      equippedSkin: 'sakura',
    })
    expect(joined?.players.u1.equippedSkin).toBe('obsidian-gold')
    expect(joined?.players.u2.equippedSkin).toBe('sakura')
    expect('equippedBoard' in (joined?.players.u2 ?? {})).toBe(false)
  })

  it('copies the host player totalCount to joining players instead of hardcoding 4', async () => {
    const room = await createMultiplayerRoom({
      mode: 'race',
      seed: 'full-board-race',
      plyCount: 8,
      targetMode: 'full-board',
      players: {
        host1: {
          uid: 'host1',
          name: 'HostArchitect',
          elo: 1600,
          side: 'w',
          matchedCount: 0,
          totalCount: 12,
          proximityPoints: 0,
          moves: 0,
        },
      },
    })

    const joined = await joinMultiplayerRoom(room.roomCode, {
      uid: 'guest2',
      name: 'Challenger',
      elo: 1550,
      side: 'b',
    })
    expect(joined?.players.guest2.totalCount).toBe(12)
  })
})
