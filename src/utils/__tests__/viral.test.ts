import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CustomBlueprintItem, GhostChallengePayload, TargetCellSpec } from '../../types/game'
import { blendHex } from '../boardContrast'
import {
  clearChallengeFromUrl,
  decodeChallengeFromUrl,
  decodeCustomBlueprintFromUrl,
  encodeChallengeUrl,
  encodeCustomBlueprintUrl,
  getCleanBaseUrl,
} from '../challengeUrl'
import {
  buildWordleShareText,
  computeShareStars,
  renderShareCardPng,
  shareResultNatively,
  type ShareCardParams,
} from '../shareCardGenerator'

const SAMPLE_GHOST_PAYLOAD: GhostChallengePayload = {
  seed: 'italian-game-c50',
  plyCount: 6,
  targetMode: 'spotlight',
  creatorName: 'Grandmaster Ada',
  ghostMoves: [
    { san: 'e4', ms: 1200 },
    { san: 'e5', ms: 2400 },
    { san: 'Nf3', ms: 3900 },
  ],
  parMoves: 6,
  title: 'Italian Game',
}

const SAMPLE_CUSTOM_BLUEPRINT: CustomBlueprintItem = {
  id: 'bp-custom-1',
  title: 'Café Gambit ♞',
  creator: 'Ibrahim',
  strategyNote: 'Develop knights before bishops.',
  targetMode: 'lit-cells',
  movesSan: ['e4', 'e5', 'Nf3', 'Nc6'],
  likes: 12,
  createdAt: '2026-12-26T00:00:00.000Z',
}

const SAMPLE_TARGET_SPECS: TargetCellSpec[] = [
  { square: 'e4', piece: 'p', color: 'w' },
  { square: 'e5', piece: 'p', color: 'b' },
  { square: 'f3', piece: 'n', color: 'w' },
  { square: 'c6', piece: 'n', color: 'b' },
]

const SAMPLE_SHARE_PARAMS: ShareCardParams = {
  title: 'Italian Game',
  openingName: 'Italian Game',
  eco: 'C50',
  modeLabel: 'Daily Tactical',
  targetMode: 'spotlight',
  moves: 6,
  parMoves: 6,
  elapsedMs: 14200,
  streak: 7,
  targetSpecs: SAMPLE_TARGET_SPECS,
  matchedSquares: ['e4', 'e5', 'f3', 'c6'],
  targetFen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  badgeText: '2026-12-26',
}

function createMockCanvasContext() {
  const gradientStub = { addColorStop: vi.fn() }
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    createLinearGradient: vi.fn(() => gradientStub),
    createRadialGradient: vi.fn(() => gradientStub),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
  }
}

describe('challengeUrl (subpath-safe encoding & decoding)', () => {
  const originalHref = window.location.href

  afterEach(() => {
    window.history.replaceState({}, '', originalHref)
    vi.restoreAllMocks()
  })

  it('strips trailing query and hash cleanly on localhost root', () => {
    window.history.replaceState({}, '', '/?utm_source=x&blueprint=old#section-2')

    const encoded = encodeChallengeUrl(SAMPLE_GHOST_PAYLOAD)
    const parsed = new URL(encoded)

    expect(parsed.origin).toBe(window.location.origin)
    expect(parsed.pathname).toBe('/')
    expect(parsed.hash).toBe('')
    expect(parsed.searchParams.has('utm_source')).toBe(false)
    expect(parsed.searchParams.has('blueprint')).toBe(false)
    expect(parsed.searchParams.has('challenge')).toBe(true)

    const decoded = decodeChallengeFromUrl(encoded)
    expect(decoded).toEqual(SAMPLE_GHOST_PAYLOAD)
  })

  it('preserves GitHub Pages /re-chess/ subpath for challenge URLs and strips stale params/hash', () => {
    window.history.replaceState({}, '', '/re-chess/?foo=bar&blueprint=stale#leaderboard')

    expect(getCleanBaseUrl()).toBe(`${window.location.origin}/re-chess/`)

    const encoded = encodeChallengeUrl(SAMPLE_GHOST_PAYLOAD)
    const parsed = new URL(encoded)

    expect(parsed.pathname).toBe('/re-chess/')
    expect(parsed.hash).toBe('')
    expect(parsed.searchParams.get('foo')).toBeNull()
    expect(parsed.searchParams.get('blueprint')).toBeNull()
    expect(parsed.searchParams.get('challenge')).toBeTruthy()

    // Simulate navigating directly to the shared subpath URL
    window.history.replaceState({}, '', `${parsed.pathname}${parsed.search}`)
    expect(decodeChallengeFromUrl()).toEqual(SAMPLE_GHOST_PAYLOAD)

    // clearChallengeFromUrl should keep /re-chess/ intact
    clearChallengeFromUrl()
    expect(window.location.pathname).toBe('/re-chess/')
    expect(window.location.search).toBe('')
  })

  it('preserves explicit GitHub Pages origin + /re-chess/ subpath for custom blueprints (with Unicode)', () => {
    const ghPagesBase = 'https://ibrahimi098.github.io/re-chess/?challenge=old#top'
    const encoded = encodeCustomBlueprintUrl(SAMPLE_CUSTOM_BLUEPRINT, ghPagesBase)
    const parsed = new URL(encoded)

    expect(parsed.origin).toBe('https://ibrahimi098.github.io')
    expect(parsed.pathname).toBe('/re-chess/')
    expect(parsed.hash).toBe('')
    expect(parsed.searchParams.has('challenge')).toBe(false)
    expect(parsed.searchParams.has('blueprint')).toBe(true)

    const decoded = decodeCustomBlueprintFromUrl(encoded)
    expect(decoded).toEqual(SAMPLE_CUSTOM_BLUEPRINT)
  })

  it('returns null gracefully for invalid, malformed, or type-corrupted tokens', () => {
    expect(decodeChallengeFromUrl('?challenge=not_valid_base64!!!')).toBeNull()
    expect(decodeCustomBlueprintFromUrl('?blueprint=%%%')).toBeNull()
    expect(decodeChallengeFromUrl('?other=123')).toBeNull()

    const encodeRaw = (obj: unknown) => {
      const bytes = new TextEncoder().encode(JSON.stringify(obj))
      let bin = ''
      bytes.forEach((b) => {
        bin += String.fromCharCode(b)
      })
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    }

    // Malformed ?challenge= payloads: null ghostMoves entry, invalid plyCount, invalid targetMode
    expect(
      decodeChallengeFromUrl(
        `?challenge=${encodeRaw({
          ...SAMPLE_GHOST_PAYLOAD,
          ghostMoves: [null],
        })}`
      )
    ).toBeNull()
    expect(
      decodeChallengeFromUrl(
        `?challenge=${encodeRaw({
          ...SAMPLE_GHOST_PAYLOAD,
          plyCount: -3,
        })}`
      )
    ).toBeNull()
    expect(
      decodeChallengeFromUrl(
        `?challenge=${encodeRaw({
          ...SAMPLE_GHOST_PAYLOAD,
          targetMode: 'invalid-mode',
        })}`
      )
    ).toBeNull()

    // Malformed ?blueprint= payloads: non-string title, illegal chess SAN move
    expect(
      decodeCustomBlueprintFromUrl(
        `?blueprint=${encodeRaw({
          ...SAMPLE_CUSTOM_BLUEPRINT,
          title: { nested: 'boom' },
        })}`
      )
    ).toBeNull()
    expect(
      decodeCustomBlueprintFromUrl(
        `?blueprint=${encodeRaw({
          ...SAMPLE_CUSTOM_BLUEPRINT,
          movesSan: ['INVALID_MOVE'],
        })}`
      )
    ).toBeNull()
  })

  it('expands 3-char hex shorthand and clamps alpha cleanly in blendHex', () => {
    expect(blendHex('#fff', '#000', 0.5)).toBe('#808080')
    expect(blendHex('#fff', '#000', 1.5)).toBe('#000000')
    expect(blendHex('#fff', '#000', -0.5)).toBe('#ffffff')
  })
})

describe('shareCardGenerator (Wordle text cards, PNG rendering & native share)', () => {
  const originalShare = navigator.share
  const originalCanShare = navigator.canShare
  const originalClipboard = navigator.clipboard

  beforeEach(() => {
    window.history.replaceState({}, '', '/re-chess/?debug=1#card')
  })

  afterEach(() => {
    Object.defineProperty(navigator, 'share', {
      value: originalShare,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(navigator, 'canShare', {
      value: originalCanShare,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: originalClipboard,
      configurable: true,
      writable: true,
    })
    vi.restoreAllMocks()
  })

  it('builds a crisp spoiler-free Wordle-style emoji card with subpath-safe URL', () => {
    const card = buildWordleShareText(SAMPLE_SHARE_PARAMS)

    expect(card).toContain('♟️ Re:Chess · Daily Tactical · 2026-12-26')
    expect(card).toContain('Italian Game (C50)')
    expect(card).toContain('Moves 6 / Par 6 · ★★★ · 14.2s · 🔥 7d streak')
    expect(card).toContain(`${window.location.origin}/re-chess/`)
    expect(card).not.toContain('debug=1')
    expect(card).not.toContain('#card')

    // Spoiler-free 4x4 grid present (4 lines of 4 emoji squares)
    const gridRows = card
      .split('\n')
      .filter((line) => /^[⬛🟩🟨⬜]{4}$/u.test(line))
    expect(gridRows).toHaveLength(4)
    expect(gridRows.join('')).toContain('🟩')

    // Must not leak chess move notation or exact target square coordinates
    expect(card).not.toContain('Nf3')
    expect(card).not.toContain('Nc6')
  })

  it('computes accurate star ratings and partial-match grid tiles', () => {
    expect(computeShareStars(5, 6)).toBe(3)
    expect(computeShareStars(6, 6)).toBe(3)
    expect(computeShareStars(8, 6)).toBe(2)
    expect(computeShareStars(11, 6)).toBe(1)

    const partialCard = buildWordleShareText({
      ...SAMPLE_SHARE_PARAMS,
      moves: 10,
      parMoves: 6,
      streak: 0,
      // e4 & e5 are in different 2x2 quadrants; f3 & e4 are in same 2x2 quadrant (files e-f, ranks 4-3)
      // Matching e4 but not f3 creates a partial yellow quadrant (🟨); matching neither c6 creates ⬜
      matchedSquares: ['e4', 'e5'],
    })

    expect(partialCard).toContain('Moves 10 / Par 6 · ★☆☆')
    expect(partialCard).not.toContain('streak')
    expect(partialCard).toContain('🟨')
    expect(partialCard).toContain('⬜')
  })

  it('gracefully returns null from renderShareCardPng in unmocked jsdom without Canvas 2D', async () => {
    const blob = await renderShareCardPng(SAMPLE_SHARE_PARAMS)
    expect(blob).toBeNull()
  })

  it('renders a 720x900 PNG Blob when Canvas 2D is available', async () => {
    const mockCtx = createMockCanvasContext()
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' })

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(fakeBlob)
    })

    const blob = await renderShareCardPng(SAMPLE_SHARE_PARAMS)
    expect(blob).toBe(fakeBlob)
    expect(mockCtx.fillRect).toHaveBeenCalledWith(0, 0, 720, 900)
    expect(mockCtx.fillText).toHaveBeenCalledWith('Re:Chess', expect.any(Number), expect.any(Number))
    expect(mockCtx.fillText).toHaveBeenCalledWith('Italian Game', 360, expect.any(Number))
  })

  it('shares natively with PNG File attachment when supported', async () => {
    const mockCtx = createMockCanvasContext()
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(fakeBlob)
    })

    const canShareMock = vi.fn(() => true)
    const shareMock = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'canShare', { value: canShareMock, configurable: true })
    Object.defineProperty(navigator, 'share', { value: shareMock, configurable: true })

    const res = await shareResultNatively(SAMPLE_SHARE_PARAMS)

    expect(res.method).toBe('native-share')
    expect(res.includedImage).toBe(true)
    expect(canShareMock).toHaveBeenCalledTimes(1)
    expect(shareMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Re:Chess · Italian Game',
        files: expect.arrayContaining([expect.any(File)]),
      })
    )
  })

  it('falls back to text-only native share when file sharing is unsupported', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const shareMock = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'share', { value: shareMock, configurable: true })

    const res = await shareResultNatively(SAMPLE_SHARE_PARAMS)

    expect(res.method).toBe('native-share')
    expect(res.includedImage).toBe(false)
    expect(shareMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Re:Chess · Italian Game',
        text: expect.stringContaining('Moves 6 / Par 6'),
      })
    )
  })

  it('returns failed cleanly on native share AbortError without triggering clipboard fallback', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const abortErr = Object.assign(new Error('User cancelled'), { name: 'AbortError' })
    const shareMock = vi.fn(async () => {
      throw abortErr
    })
    const writeTextMock = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'share', { value: shareMock, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    const res = await shareResultNatively(SAMPLE_SHARE_PARAMS)

    expect(res.method).toBe('failed')
    expect(res.message).toMatch(/cancelled/i)
    expect(writeTextMock).not.toHaveBeenCalled()
  })

  it('falls back to clipboard copy when navigator.share is unavailable', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const writeTextMock = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    const res = await shareResultNatively(SAMPLE_SHARE_PARAMS)

    expect(res.method).toBe('clipboard')
    expect(res.includedImage).toBe(false)
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('Italian Game (C50)'))
  })

  it('copies to clipboard and triggers optional PNG download when downloadPngFallback is true', async () => {
    const mockCtx = createMockCanvasContext()
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(fakeBlob)
    })

    const writeTextMock = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-card')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const res = await shareResultNatively({
      ...SAMPLE_SHARE_PARAMS,
      downloadPngFallback: true,
    })

    expect(res.method).toBe('clipboard')
    expect(res.includedImage).toBe(true)
    expect(writeTextMock).toHaveBeenCalledTimes(1)
    expect(createObjectURLSpy).toHaveBeenCalledWith(fakeBlob)
    expect(clickSpy).toHaveBeenCalledTimes(1)
  })

  it('falls back to PNG download when native share and clipboard are both unavailable', async () => {
    const mockCtx = createMockCanvasContext()
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(fakeBlob)
    })

    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })

    const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-card')
    const revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const res = await shareResultNatively(SAMPLE_SHARE_PARAMS)

    expect(res.method).toBe('download')
    expect(res.includedImage).toBe(true)
    expect(createObjectURLSpy).toHaveBeenCalledWith(fakeBlob)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURLSpy).toBeDefined()
  })

  it('returns failed gracefully when every share channel is unavailable', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })

    const res = await shareResultNatively(SAMPLE_SHARE_PARAMS)

    expect(res.method).toBe('failed')
    expect(res.text).toContain('Re:Chess')
  })

  it('includes GothamChess-style Accuracy and !! Brilliant badge in buildWordleShareText when provided', () => {
    const withBoth = buildWordleShareText({
      ...SAMPLE_SHARE_PARAMS,
      accuracyPct: 96.4,
      brilliantCount: 2,
    })
    expect(withBoth).toContain('💎 96% Accuracy · 2!!')

    const accuracyOnly = buildWordleShareText({
      ...SAMPLE_SHARE_PARAMS,
      accuracyPct: 105,
      brilliantCount: 0,
    })
    expect(accuracyOnly).toContain('🎯 100% Accuracy')
    expect(accuracyOnly).not.toContain('!!')

    const brilliantOnly = buildWordleShareText({
      ...SAMPLE_SHARE_PARAMS,
      brilliantCount: 1,
    })
    expect(brilliantOnly).toContain('💎 1!! Brilliant')

    const withoutEither = buildWordleShareText(SAMPLE_SHARE_PARAMS)
    expect(withoutEither).not.toContain('Accuracy')
    expect(withoutEither).not.toContain('!!')
  })

  it('renders the Accuracy + !! Brilliant badge pill onto the 720x900 Canvas PNG card', async () => {
    const mockCtx = createMockCanvasContext()
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' })

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(fakeBlob)
    })

    const blob = await renderShareCardPng({
      ...SAMPLE_SHARE_PARAMS,
      accuracyPct: 96,
      brilliantCount: 2,
    })

    expect(blob).toBe(fakeBlob)
    expect(mockCtx.fillText).toHaveBeenCalledWith(
      '💎 96% Accuracy · 2!!',
      360,
      expect.any(Number)
    )
  })
})
