import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { act, createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  ChessBoardView,
  computeVirtualPremoveBoard,
  getPremoveTargets,
  type PremoveEntry,
} from '../../ChessBoardView'
import {
  BOARD_FILES,
  BOARD_RANKS,
  squareToWorld,
  worldToSquare,
} from '../coords'
import { buildPieceGroup } from '../geometry'
import { createDualSkinMaterials, createSkinMaterials } from '../materials'
import { createSurfaceTexture } from '../surfaces'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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

  it('chains computeVirtualPremoveBoard and getPremoveTargets across Knight hops and multi-move relocations', () => {
    const chess = new Chess()
    chess.move('e4') // Black to move; White queues chained premoves

    // Hop 1: Knight on g1 -> f3
    const g1Targets = getPremoveTargets('g1', 'n', 'w')
    expect(g1Targets.has('f3')).toBe(true)
    expect(g1Targets.has('h3')).toBe(true)
    expect(g1Targets.has('e2')).toBe(true)
    expect(g1Targets.has('g1')).toBe(false)

    const chain1: PremoveEntry[] = [{ from: 'g1', to: 'f3' }]
    const vBoard1 = computeVirtualPremoveBoard(chess, chain1)
    expect(vBoard1.has('g1')).toBe(false)
    expect(vBoard1.get('f3')).toEqual({ type: 'n', color: 'w' })

    // Hop 2 & Hop 3 from relocated virtual Knight: f3 -> e5 -> c6
    const f3Piece = vBoard1.get('f3')!
    const f3Targets = getPremoveTargets('f3', f3Piece.type, f3Piece.color)
    expect(f3Targets.has('e5')).toBe(true)
    expect(f3Targets.has('g5')).toBe(true)
    expect(f3Targets.has('d4')).toBe(true)

    const chain3: PremoveEntry[] = [
      { from: 'g1', to: 'f3' },
      { from: 'f3', to: 'e5' },
      { from: 'e5', to: 'c6' },
    ]
    const vBoard3 = computeVirtualPremoveBoard(chess, chain3)
    expect(vBoard3.has('f3')).toBe(false)
    expect(vBoard3.has('e5')).toBe(false)
    expect(vBoard3.get('c6')).toEqual({ type: 'n', color: 'w' })

    // King castling premove targets on starting squares
    expect(getPremoveTargets('e1', 'k', 'w').has('g1')).toBe(true)
    expect(getPremoveTargets('e1', 'k', 'w').has('c1')).toBe(true)
    expect(getPremoveTargets('e8', 'k', 'b').has('g8')).toBe(true)
    expect(getPremoveTargets('e8', 'k', 'b').has('c8')).toBe(true)
  })

  it('detects pawn promotion ranks (8 and 1) in getPremoveTargets and upgrades piece type across chained premoves', () => {
    // White pawn on a7 & Black pawn on h2
    const chess = new Chess('4k3/P7/8/8/8/8/7p/4K3 b - - 0 1')

    const whitePawnTargets = getPremoveTargets('a7', 'p', 'w')
    expect(whitePawnTargets.has('a8')).toBe(true)
    expect(whitePawnTargets.has('b8')).toBe(true)
    for (const targetSq of whitePawnTargets) {
      expect(targetSq[1]).toBe('8')
    }

    const blackPawnTargets = getPremoveTargets('h2', 'p', 'b')
    expect(blackPawnTargets.has('h1')).toBe(true)
    expect(blackPawnTargets.has('g1')).toBe(true)
    for (const targetSq of blackPawnTargets) {
      expect(targetSq[1]).toBe('1')
    }

    // Queue White auto-queen promotion a7 -> a8=q, then chain Queen premove a8 -> h8
    const promotedBoard = computeVirtualPremoveBoard(chess, [
      { from: 'a7', to: 'a8', promotion: 'q' },
    ])
    expect(promotedBoard.has('a7')).toBe(false)
    expect(promotedBoard.get('a8')).toEqual({ type: 'q', color: 'w' })

    const promotedQueenTargets = getPremoveTargets('a8', 'q', 'w')
    expect(promotedQueenTargets.has('h8')).toBe(true)
    expect(promotedQueenTargets.has('h1')).toBe(true)

    const chainedAfterPromo = computeVirtualPremoveBoard(chess, [
      { from: 'a7', to: 'a8', promotion: 'q' },
      { from: 'a8', to: 'h8' },
    ])
    expect(chainedAfterPromo.has('a8')).toBe(false)
    expect(chainedAfterPromo.get('h8')).toEqual({ type: 'q', color: 'w' })
  })

  it('toggling premove-toggle-button OFF clears active premoves and blocks further premove queueing', () => {
    const chess = new Chess()
    chess.move('e4') // Black's turn; White can queue premoves when enabled

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    function PremoveToggleHarness() {
      const [premoves, setPremoves] = useState<PremoveEntry[]>([])
      return createElement(ChessBoardView, {
        chess,
        interactive: true,
        orientation: 'w',
        premoves,
        premoveColor: 'w',
        onQueuePremove: (from: Square, to: Square, promotion?: PieceSymbol) =>
          setPremoves((prev) => [...prev, { from, to, promotion }]),
        onClearPremoves: () => setPremoves([]),
      })
    }

    try {
      act(() => {
        root.render(createElement(PremoveToggleHarness))
      })

      const toggleBtn = container.querySelector(
        '[data-testid="premove-toggle-button"]'
      ) as HTMLButtonElement | null
      expect(toggleBtn).not.toBeNull()
      expect(toggleBtn?.getAttribute('aria-pressed')).toBe('true')
      expect(toggleBtn?.textContent).toContain('Premove: ON')

      const clickSq = (sq: Square) => {
        const btn = container.querySelector(
          `button[data-square="${sq}"]`
        ) as HTMLButtonElement | null
        expect(btn).not.toBeNull()
        act(() => {
          btn!.click()
        })
      }

      // Queue premove g1 -> f3 while Premove: ON
      clickSq('g1')
      clickSq('f3')
      expect(container.querySelector('[data-premove-badge="1"]')).not.toBeNull()

      // Toggle Premoves OFF -> clears active premoves and blocks new premove queueing
      act(() => {
        toggleBtn!.click()
      })
      expect(toggleBtn?.getAttribute('aria-pressed')).toBe('false')
      expect(toggleBtn?.textContent).toContain('Premove: OFF')
      expect(container.querySelector('[data-premove-badge="1"]')).toBeNull()

      // Attempt to queue d2 -> d4 while Premove: OFF -> blocked
      clickSq('d2')
      expect(container.querySelector('[data-premove-selected="d2"]')).toBeNull()
      clickSq('d4')
      expect(container.querySelector('[data-premove-badge="1"]')).toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
