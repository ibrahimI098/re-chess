import type { PieceSymbol, Square } from 'chess.js'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  BOARD_FILES,
  BOARD_RANKS,
  squareToWorld,
  worldToSquare,
} from '../coords'
import { buildPieceGroup } from '../geometry'
import { createDualSkinMaterials, createSkinMaterials } from '../materials'
import { createSurfaceTexture } from '../surfaces'

describe('3D Board Engine Primitives', () => {
  it('round-trips squareToWorld and worldToSquare across all 64 squares', () => {
    expect(squareToWorld('a1')).toEqual({ x: -3.5, z: 3.5 })
    expect(squareToWorld('h8')).toEqual({ x: 3.5, z: -3.5 })
    expect(worldToSquare(5, 0)).toBeNull()
    expect(worldToSquare(0, -5)).toBeNull()

    for (const rank of BOARD_RANKS) {
      for (const file of BOARD_FILES) {
        const sq = `${file}${rank}` as Square
        const world = squareToWorld(sq)
        expect(worldToSquare(world.x, world.z)).toBe(sq)
      }
    }
  })

  it('builds high-detail Championship Staunton 3D pieces with FIDE cell breathing room', () => {
    const mats = createSkinMaterials('staunton')
    try {
      const expectedMinMeshes: Record<PieceSymbol, number> = {
        p: 4,
        b: 5,
        r: 9,
        n: 14,
        k: 15,
        q: 22,
      }
      const maxFootprintDiameter: Record<PieceSymbol, number> = {
        p: 0.58,
        n: 0.66,
        b: 0.66,
        r: 0.66,
        q: 0.72,
        k: 0.75,
      }
      const types: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q', 'k']
      for (const pieceType of types) {
        for (const color of ['w', 'b'] as const) {
          const group = buildPieceGroup(pieceType, color, mats)
          let meshCount = 0
          group.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) meshCount++
          })
          expect(meshCount, `${color}${pieceType} detailed mesh count`).toBeGreaterThanOrEqual(
            expectedMinMeshes[pieceType]
          )

          const box = new THREE.Box3().setFromObject(group)
          const widthX = box.max.x - box.min.x
          const depthZ = box.max.z - box.min.z
          expect(
            Math.max(widthX, depthZ),
            `${color}${pieceType} footprint must leave generous breathing room inside 1.0 cell`
          ).toBeLessThanOrEqual(maxFootprintDiameter[pieceType])
        }
      }
    } finally {
      mats.dispose()
    }
  })

  it('creates distinct PBR skin materials across Store piece skins', () => {
    const staunton = createSkinMaterials('staunton')
    const obsidianGold = createSkinMaterials('obsidian-gold')
    try {
      expect(staunton.white.color.getHexString()).not.toBe(
        obsidianGold.white.color.getHexString()
      )
      expect(obsidianGold.white.metalness).toBeGreaterThan(0.5)
      expect(staunton.white.metalness).toBeLessThan(0.1)
    } finally {
      staunton.dispose()
      obsidianGold.dispose()
    }
  })

  it('wires crystal transmission, holographic iridescence, and safe null canvas textures in jsdom', () => {
    const crystal = createSkinMaterials('crystal-glass')
    const holo = createSkinMaterials('holographic')
    try {
      expect(crystal.white.transmission).toBeGreaterThan(0.5)
      expect(holo.white.iridescence).toBe(1)
    } finally {
      crystal.dispose()
      holo.dispose()
    }

    for (const surface of ['wood', 'marble', 'stone', 'metal', 'glass', 'solid'] as const) {
      expect(createSurfaceTexture(surface, '#f0d9b5', 0)).toBeNull()
    }
  })

  it('clamps 3D piece glare and attaches high-contrast plinth rings for White vs Black', () => {
    const mats = createSkinMaterials('obsidian-gold')
    try {
      expect(mats.white.roughness).toBeGreaterThanOrEqual(0.35)
      expect(mats.black.roughness).toBeGreaterThanOrEqual(0.35)
      expect(mats.white.clearcoat).toBeLessThanOrEqual(0.2)
      expect(mats.whitePlinth.color.getHexString()).not.toBe(
        mats.blackPlinth.color.getHexString()
      )
    } finally {
      mats.dispose()
    }
  })

  it('creates independent per-side PBR materials with createDualSkinMaterials (own White vs opponent Black)', () => {
    const dual = createDualSkinMaterials('obsidian-gold', 'neon')
    const pureObsidian = createSkinMaterials('obsidian-gold')
    const pureNeon = createSkinMaterials('neon')
    try {
      expect(dual.white.metalness).toBeGreaterThan(0.5)
      expect(dual.white.color.getHexString()).toBe(pureObsidian.white.color.getHexString())
      expect(dual.blackDetail.color.getHexString()).toBe(pureNeon.blackDetail.color.getHexString())
      expect(dual.blackDetail.color.getHexString()).not.toBe(
        pureObsidian.blackDetail.color.getHexString()
      )
    } finally {
      dual.dispose()
      pureObsidian.dispose()
      pureNeon.dispose()
    }
  })
})
