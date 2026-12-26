import { describe, expect, it } from 'vitest'
import { createSkinMaterials } from '../../components/board3d/materials'
import type { AmbientMoodId, BoardSurface, EnvironmentId } from '../../types/game'
import {
  MOVE_INDICATOR_PALETTE,
  blendHex,
  contrastRatio,
  getReadableCoordStyle,
  relativeLuminance,
} from '../../utils/boardContrast'
import {
  BOARD_THEMES,
  ENVIRONMENTS,
  PIECE_SKINS,
  VFX_EFFECTS,
  getBoardTheme,
  getEnvironment,
  getPieceSkin,
} from '../cosmetics'
import { getSurfaceOverlayStyle } from '../surfaces'

const HEX_RE = /^#[0-9a-f]{6}$/i
const VALID_RARITIES = new Set(['common', 'rare', 'epic', 'legendary'])
const VALID_MOODS = new Set<AmbientMoodId>([
  'off',
  'rainy-window',
  'soft-thunderstorm',
  'open-meadow',
  'cozy-fireplace',
  'quiet-cafe',
  'ocean-shore',
  'night-forest',
  'zen-fountain',
  'library-study',
  'mountain-wind',
  'cozy-train',
])

describe('Cosmetics Catalogue Integrity', () => {
  it('provides complete catalogues across all 4 categories (21 skins, 22 boards, 8 VFX, 10 environments)', () => {
    expect(PIECE_SKINS.length).toBe(21)
    expect(BOARD_THEMES.length).toBe(22)
    expect(VFX_EFFECTS.length).toBe(8)
    expect(ENVIRONMENTS.length).toBe(10)

    expect(new Set(PIECE_SKINS.map((s) => s.id)).size).toBe(PIECE_SKINS.length)
    expect(new Set(BOARD_THEMES.map((b) => b.id)).size).toBe(BOARD_THEMES.length)
    expect(new Set(VFX_EFFECTS.map((v) => v.id)).size).toBe(VFX_EFFECTS.length)
    expect(new Set(ENVIRONMENTS.map((e) => e.id)).size).toBe(ENVIRONMENTS.length)

    for (const skinId of [
      'dubrovnik',
      'bauhaus',
      'ebony-boxwood',
      'carved-ivory',
      'newspaper-ink',
    ] as const) {
      expect(getPieceSkin(skinId).id).toBe(skinId)
    }

    for (const boardId of [
      'lichess-classic',
      'tournament-blue',
      'dubrovnik-maple',
      'newspaper-print',
      'broadcast-slate',
      'marble-tournament',
    ] as const) {
      expect(getBoardTheme(boardId).id).toBe(boardId)
    }

    for (const envId of [
      'rainy-cafe',
      'open-meadow',
      'cozy-library',
      'ocean-pavilion',
    ] as const) {
      expect(getEnvironment(envId).id).toBe(envId)
    }

    for (const s of PIECE_SKINS) {
      expect(VALID_RARITIES.has(s.rarity)).toBe(true)
      expect(s.pbrWhite).toBeDefined()
      expect(s.pbrBlack).toBeDefined()
      for (const hex of [
        s.whiteFill,
        s.whiteStroke,
        s.whiteDetail,
        s.blackFill,
        s.blackStroke,
        s.blackDetail,
      ]) {
        expect(hex, `Invalid hex in skin ${s.id}: ${hex}`).toMatch(HEX_RE)
      }
    }

    for (const b of BOARD_THEMES) {
      expect(VALID_RARITIES.has(b.rarity)).toBe(true)
      expect(b.lightSquare).toMatch(HEX_RE)
      expect(b.darkSquare).toMatch(HEX_RE)
      expect(b.frameHex).toMatch(HEX_RE)
      if (b.inlayHex) expect(b.inlayHex).toMatch(HEX_RE)
    }

    for (const v of VFX_EFFECTS) {
      expect(VALID_RARITIES.has(v.rarity)).toBe(true)
      expect(v.hex).toMatch(HEX_RE)
    }

    for (const e of ENVIRONMENTS) {
      expect(VALID_RARITIES.has(e.rarity)).toBe(true)
      expect(
        VALID_MOODS.has(e.defaultMood),
        `Environment ${e.id} must declare a valid defaultMood`
      ).toBe(true)
      for (const hex of [e.bgTop, e.bgBottom, e.skyHex, e.groundHex, e.keyHex, e.fillHex]) {
        expect(hex, `Invalid hex in environment ${e.id}: ${hex}`).toMatch(HEX_RE)
      }
    }
  })

  it('keeps starter & common/rare pricing accessible while epic/legendary remain aspirational', () => {
    expect(getBoardTheme('lichess-classic').price).toBe(0)

    const allPaid = [...PIECE_SKINS, ...BOARD_THEMES, ...VFX_EFFECTS, ...ENVIRONMENTS].filter(
      (item) => item.price > 0
    )

    for (const item of allPaid) {
      if (item.rarity === 'common' || item.rarity === 'rare') {
        expect(item.price, `${item.id} (${item.rarity}) starter-friendly price`).toBeGreaterThanOrEqual(80)
        expect(item.price, `${item.id} (${item.rarity}) starter-friendly price`).toBeLessThanOrEqual(180)
      } else {
        expect(item.price, `${item.id} (${item.rarity}) aspirational price`).toBeGreaterThanOrEqual(220)
        expect(item.price, `${item.id} (${item.rarity}) aspirational price`).toBeLessThanOrEqual(450)
      }
    }
  })

  it('falls back cleanly to studio environment for unknown ids', () => {
    expect(getEnvironment('nope' as EnvironmentId).id).toBe('studio')
  })

  it('guarantees strong Black vs White luminance contrast across all 21 skins and low 3D glare', () => {
    for (const skin of PIECE_SKINS) {
      const whiteLum = relativeLuminance(skin.whiteFill)
      const blackLum = relativeLuminance(skin.blackFill)
      const ratio = contrastRatio(skin.whiteFill, skin.blackFill)

      expect(
        whiteLum,
        `Skin ${skin.id} whiteFill (${skin.whiteFill}) must be unmistakably light`
      ).toBeGreaterThanOrEqual(0.6)
      expect(
        blackLum,
        `Skin ${skin.id} blackFill (${skin.blackFill}) must be unmistakably dark`
      ).toBeLessThanOrEqual(0.08)
      expect(
        ratio,
        `Skin ${skin.id} contrast ratio between White and Black must be >= 6:1`
      ).toBeGreaterThanOrEqual(6)

      const mats = createSkinMaterials(skin.id)
      try {
        expect(mats.white.roughness, `3D glare clamp white (${skin.id})`).toBeGreaterThanOrEqual(0.36)
        expect(mats.black.roughness, `3D glare clamp black (${skin.id})`).toBeGreaterThanOrEqual(0.38)
        expect(mats.white.clearcoat, `3D clearcoat clamp white (${skin.id})`).toBeLessThanOrEqual(0.18)
        expect(mats.black.clearcoat, `3D clearcoat clamp black (${skin.id})`).toBeLessThanOrEqual(0.18)
        expect(
          contrastRatio(
            `#${mats.whitePlinth.color.getHexString()}`,
            `#${mats.blackPlinth.color.getHexString()}`
          ),
          `3D plinth contrast (${skin.id})`
        ).toBeGreaterThanOrEqual(10)
      } finally {
        mats.dispose()
      }
    }

    for (const env of ENVIRONMENTS) {
      expect(
        env.envIntensity,
        `Environment ${env.id} envIntensity should stay low to avoid 3D glare`
      ).toBeLessThanOrEqual(0.3)
    }
  })

  it('guarantees legal move dots, capture reticles, checkerboard squares, and coordinates have high contrast across all 22 boards', () => {
    for (const board of BOARD_THEMES) {
      const sqContrast = contrastRatio(board.lightSquare, board.darkSquare)
      expect(
        sqContrast,
        `Board ${board.id} (${board.lightSquare} vs ${board.darkSquare}) checkerboard contrast`
      ).toBeGreaterThanOrEqual(2.8)

      for (const sqHex of [board.lightSquare, board.darkSquare]) {
        const bestMoveContrast = Math.max(
          contrastRatio(sqHex, MOVE_INDICATOR_PALETTE.moveOuterHex),
          contrastRatio(sqHex, MOVE_INDICATOR_PALETTE.moveRingHex),
          contrastRatio(sqHex, MOVE_INDICATOR_PALETTE.moveCoreHex)
        )
        expect(
          bestMoveContrast,
          `Legal move dot visibility on ${board.id} (${sqHex})`
        ).toBeGreaterThanOrEqual(4.5)

        const bestCaptureContrast = Math.max(
          contrastRatio(sqHex, MOVE_INDICATOR_PALETTE.captureOuterHex),
          contrastRatio(sqHex, MOVE_INDICATOR_PALETTE.captureRingHex),
          contrastRatio(sqHex, MOVE_INDICATOR_PALETTE.captureCoreHex)
        )
        expect(
          bestCaptureContrast,
          `Legal capture ring visibility on ${board.id} (${sqHex})`
        ).toBeGreaterThanOrEqual(4.5)

        // Coordinate readability both idle and when square is selected / highlighted
        const oppHex = sqHex === board.lightSquare ? board.darkSquare : board.lightSquare
        const idleCoord = getReadableCoordStyle(sqHex, oppHex, null)
        expect(
          contrastRatio(sqHex, idleCoord.color),
          `Idle coordinate contrast on ${board.id} (${sqHex})`
        ).toBeGreaterThanOrEqual(4.5)

        const selectedBg = blendHex(sqHex, '#facc15', 0.56)
        const selectedCoord = getReadableCoordStyle(sqHex, oppHex, 'selected')
        expect(
          contrastRatio(selectedBg, selectedCoord.color),
          `Selected-square coordinate contrast on ${board.id} (${sqHex})`
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('provides 2D surface overlays for textured boards and clean null for solid boards', () => {
    const textured: BoardSurface[] = ['wood', 'marble', 'stone', 'metal', 'glass']
    for (const surface of textured) {
      expect(getSurfaceOverlayStyle(surface)?.backgroundImage).toBeTruthy()
    }
    expect(getSurfaceOverlayStyle('solid')).toBeNull()
  })
})
