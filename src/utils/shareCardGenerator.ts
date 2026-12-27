import type { Color, PieceSymbol, Square } from 'chess.js'
import { Chess } from 'chess.js'
import type { TargetCellSpec, TargetMode } from '../types/game'
import { getCleanBaseUrl } from './challengeUrl'

export interface ShareCardParams {
  /** Puzzle, stage, or daily title */
  title: string
  /** Optional opening name (shown alongside or instead of title) */
  openingName?: string
  /** Optional ECO opening code (e.g., "C50") */
  eco?: string
  /** Human-readable mode label (e.g., "Daily Blueprint", "Story Mode", "Quick Play") */
  modeLabel?: string
  /** Target rule mode used for default label if modeLabel is omitted */
  targetMode?: TargetMode
  /** Number of moves the player took */
  moves: number
  /** Par move budget for the blueprint */
  parMoves: number
  /** Optional explicit star count (1..3); auto-computed from moves vs parMoves if omitted */
  stars?: 1 | 2 | 3
  /** Optional elapsed solve time in milliseconds */
  elapsedMs?: number
  /** Optional active daily streak count */
  streak?: number
  /** Target squares/pieces defining the blueprint */
  targetSpecs?: TargetCellSpec[]
  /** Squares locked in by the player (defaults to all targetSpecs if omitted) */
  matchedSquares?: Square[]
  /** Target FEN position rendered on the 8x8 mini board of the PNG score card */
  targetFen?: string
  /** Optional explicit share URL (defaults to clean subpath-safe app URL) */
  shareUrl?: string
  /** Optional compact badge (e.g. "Stage 12/240" or "2026-12-26") */
  badgeText?: string
  /** Optional player display name */
  playerName?: string
  /** Optional equipped Architect Title stamp (e.g., "Rainy Day Thinker") */
  architectTitle?: string
  /** Whether this solve set a new Personal Best */
  isNewPersonalBest?: boolean
  /** Optional PNG download filename (defaults to "re-chess-scorecard.png") */
  fileName?: string
  /** When falling back to clipboard, also trigger a PNG download if available */
  downloadPngFallback?: boolean
  /** Club Pass perk: omit promotional URL footer and render a minimal clean edition mark */
  noWatermark?: boolean
  /** Optional GothamChess-style move accuracy percentage (0..100) */
  accuracyPct?: number
  /** Optional count of Brilliant (!!) moves played */
  brilliantCount?: number
}

export interface ShareResult {
  method: 'native-share' | 'clipboard' | 'download' | 'failed'
  message: string
  /** The generated Wordle-style text card */
  text?: string
  /** Whether a PNG score card was attached or downloaded */
  includedImage?: boolean
}

const CARD_WIDTH = 720
const CARD_HEIGHT = 900

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const

/** Solid filled chess glyphs give crisp, uniform silhouettes for both White & Black when stroked. */
const SOLID_PIECE_GLYPHS: Record<PieceSymbol, string> = {
  k: '\u265A',
  q: '\u265B',
  r: '\u265C',
  b: '\u265D',
  n: '\u265E',
  p: '\u265F',
}

export function computeShareStars(moves: number, parMoves: number): 1 | 2 | 3 {
  if (moves <= parMoves) return 3
  if (moves <= parMoves + 3) return 2
  return 1
}

function formatModeLabel(params: ShareCardParams): string {
  if (params.modeLabel && params.modeLabel.trim().length > 0) {
    return params.modeLabel.trim()
  }
  if (params.targetMode === 'lit-cells') return 'Zone Targets'
  if (params.targetMode === 'spotlight') return 'Spotlight Blueprint'
  if (params.targetMode === 'full-board') return 'Full Blueprint'
  return 'Real-Chess Blueprint'
}

function formatDisplayTitle(params: ShareCardParams): string {
  const title = params.title.trim()
  const opening = params.openingName?.trim()
  if (opening && opening.toLowerCase() !== title.toLowerCase()) {
    return `${title} · ${opening}`
  }
  return opening || title || 'Chess Blueprint'
}

function resolveShareUrl(shareUrl?: string): string {
  if (shareUrl && shareUrl.trim().length > 0) {
    return shareUrl.trim()
  }
  return getCleanBaseUrl()
}

function squareToIndices(square: Square): { fileIdx: number; rankRowIdx: number } {
  const fileIdx = FILES.indexOf(square[0] as (typeof FILES)[number])
  const rankRowIdx = RANKS.indexOf(square[1] as (typeof RANKS)[number])
  return { fileIdx, rankRowIdx }
}

/**
 * Builds a compact 4×4 quadrant emoji grid from target squares so the visual
 * silhouette of the formation is recognizable without spoiling exact pieces,
 * coordinates, or moves.
 */
function buildSpoilerFreeEmojiGrid(
  targetSpecs: TargetCellSpec[] | undefined,
  matchedSquares: Square[] | undefined,
  moves: number,
  parMoves: number
): string[] {
  if (!targetSpecs || targetSpecs.length === 0) {
    const total = Math.max(3, Math.min(8, parMoves || 4))
    const greenCount = moves <= parMoves ? total : Math.max(1, total - Math.min(total - 1, moves - parMoves))
    return ['🟩'.repeat(greenCount) + '🟨'.repeat(total - greenCount)]
  }

  const matchedSet = new Set<Square>(
    matchedSquares ?? targetSpecs.map((spec) => spec.square)
  )

  // Compress 8x8 board into 4x4 (each cell covers a 2x2 block of squares)
  const totals: number[][] = Array.from({ length: 4 }, () => [0, 0, 0, 0])
  const matched: number[][] = Array.from({ length: 4 }, () => [0, 0, 0, 0])

  for (const spec of targetSpecs) {
    const { fileIdx, rankRowIdx } = squareToIndices(spec.square)
    if (fileIdx < 0 || rankRowIdx < 0) continue
    const qCol = Math.floor(fileIdx / 2)
    const qRow = Math.floor(rankRowIdx / 2)
    totals[qRow][qCol] += 1
    if (matchedSet.has(spec.square)) {
      matched[qRow][qCol] += 1
    }
  }

  return totals.map((rowTotals, r) =>
    rowTotals
      .map((cellTotal, c) => {
        if (cellTotal === 0) return '⬛'
        const cellMatched = matched[r][c]
        if (cellMatched >= cellTotal) return '🟩'
        if (cellMatched > 0) return '🟨'
        return '⬜'
      })
      .join('')
  )
}

function formatAccuracyBrilliantBadge(
  accuracyPct?: number,
  brilliantCount?: number
): { label: string; hasBrilliant: boolean } | null {
  const hasAccuracy = typeof accuracyPct === 'number' && Number.isFinite(accuracyPct)
  const clampedAcc = hasAccuracy ? Math.max(0, Math.min(100, Math.round(accuracyPct))) : null
  const cleanBrilliant =
    typeof brilliantCount === 'number' && Number.isFinite(brilliantCount)
      ? Math.max(0, Math.floor(brilliantCount))
      : 0
  const hasBrilliant = cleanBrilliant > 0

  if (clampedAcc !== null && hasBrilliant) {
    return { label: `${clampedAcc}% Accuracy · ${cleanBrilliant}!!`, hasBrilliant: true }
  }
  if (clampedAcc !== null) {
    return { label: `${clampedAcc}% Accuracy`, hasBrilliant: false }
  }
  if (hasBrilliant) {
    return { label: `${cleanBrilliant}!! Brilliant`, hasBrilliant: true }
  }
  return null
}

/**
 * Generates a crisp, spoiler-free Wordle-style emoji share card containing
 * mode, opening/title (+ ECO), Moves X / Par Y, stars, optional streak,
 * optional Accuracy / Brilliant (!!) badge, 4×4 silhouette emoji grid,
 * and clean subpath-safe URL.
 */
export function buildWordleShareText(params: ShareCardParams): string {
  const modeLabel = formatModeLabel(params)
  const displayTitle = formatDisplayTitle(params)
  const rawStars = params.stars ?? computeShareStars(params.moves, params.parMoves)
  const stars = Math.max(0, Math.min(3, Number.isFinite(rawStars) ? Math.round(rawStars) : 1))
  const starGlyphs = '★'.repeat(stars) + '☆'.repeat(3 - stars)
  const ecoSuffix = params.eco ? ` (${params.eco})` : ''
  const badgeSuffix = params.badgeText ? ` · ${params.badgeText}` : ''
  const timeSuffix =
    typeof params.elapsedMs === 'number' && params.elapsedMs > 0
      ? ` · ${(params.elapsedMs / 1000).toFixed(1)}s`
      : ''
  const streakSuffix =
    typeof params.streak === 'number' && params.streak > 0
      ? ` · 🔥 ${params.streak}d streak`
      : ''
  const pbSuffix = params.isNewPersonalBest ? ' · ★ NEW PB!' : ''
  const cleanTitle = params.architectTitle?.trim()
  const accuracyBadge = formatAccuracyBrilliantBadge(params.accuracyPct, params.brilliantCount)

  const gridLines = buildSpoilerFreeEmojiGrid(
    params.targetSpecs,
    params.matchedSquares,
    params.moves,
    params.parMoves
  )
  const url = resolveShareUrl(params.shareUrl)

  const lines = [
    `♟️ Re:Chess · ${modeLabel}${badgeSuffix}`,
    `${displayTitle}${ecoSuffix}`,
    `Moves ${params.moves} / Par ${params.parMoves} · ${starGlyphs}${timeSuffix}${streakSuffix}${pbSuffix}`,
  ]
  if (accuracyBadge) {
    const prefix = accuracyBadge.hasBrilliant ? '💎' : '🎯'
    lines.push(`${prefix} ${accuracyBadge.label}`)
  }
  lines.push('', ...gridLines, '')
  if (cleanTitle) {
    lines.push(`🏅 ${cleanTitle}`)
  }
  lines.push(url)

  return lines.join('\n')
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (typeof ctx.measureText !== 'function' || maxWidth <= 0) return text
  if (ctx.measureText(text).width <= maxWidth) return text
  const chars = Array.from(text)
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) {
    chars.pop()
  }
  return `${chars.join('')}…`
}

function getBoardPiecesMap(
  targetFen?: string,
  targetSpecs?: TargetCellSpec[]
): Map<Square, { type: PieceSymbol; color: Color }> {
  const pieces = new Map<Square, { type: PieceSymbol; color: Color }>()

  if (targetFen) {
    try {
      const chess = new Chess(targetFen)
      const board = chess.board()
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const cell = board[r][f]
          if (cell) {
            pieces.set(cell.square, { type: cell.type, color: cell.color })
          }
        }
      }
      return pieces
    } catch {
      // Fallback to targetSpecs / starting board below
    }
  }

  if (targetSpecs && targetSpecs.length > 0) {
    for (const spec of targetSpecs) {
      pieces.set(spec.square, {
        type: spec.piece ?? 'p',
        color: spec.color,
      })
    }
    return pieces
  }

  const starter = new Chess()
  for (const row of starter.board()) {
    for (const cell of row) {
      if (cell) {
        pieces.set(cell.square, { type: cell.type, color: cell.color })
      }
    }
  }
  return pieces
}

function formatCompactHostUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '')
    return `${parsed.host}${cleanPath}`
  } catch {
    return 're-chess.app'
  }
}

/**
 * Renders a crisp 720×900 dark-studio Score Card PNG with emerald accents,
 * 8×8 mini target board with piece glyphs & target lock-in glow, Moves vs Par pill,
 * Star rating, Opening name + ECO, Streak badge, and `Re:Chess` watermark.
 *
 * Gracefully returns `null` in environments without Canvas 2D support (e.g., jsdom).
 */
export async function renderShareCardPng(params: ShareCardParams): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
    return null
  }

  try {
    const canvas = document.createElement('canvas')
    canvas.width = CARD_WIDTH
    canvas.height = CARD_HEIGHT

    let ctx: CanvasRenderingContext2D | null = null
    try {
      const isJsdomStub =
        typeof navigator !== 'undefined' &&
        /jsdom/i.test(navigator.userAgent) &&
        typeof canvas.getContext === 'function' &&
        !('mock' in canvas.getContext) &&
        /notImplemented/i.test(Function.prototype.toString.call(canvas.getContext))
      if (isJsdomStub) {
        return null
      }
      ctx = canvas.getContext('2d')
    } catch {
      return null
    }
    if (!ctx || typeof ctx.fillRect !== 'function') {
      return null
    }

    const stars = params.stars ?? computeShareStars(params.moves, params.parMoves)
    const modeLabel = formatModeLabel(params).toUpperCase()
    const displayTitle = formatDisplayTitle(params)
    const url = resolveShareUrl(params.shareUrl)

    // 1. Dark Studio Background
    const bgGrad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT)
    bgGrad.addColorStop(0, '#121614')
    bgGrad.addColorStop(0.5, '#191f1c')
    bgGrad.addColorStop(1, '#0f1311')
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

    // Subtle emerald studio glow top-left & bottom-right
    const glowTop = ctx.createRadialGradient(130, 110, 16, 130, 110, 320)
    glowTop.addColorStop(0, 'rgba(16, 185, 129, 0.22)')
    glowTop.addColorStop(1, 'rgba(16, 185, 129, 0)')
    ctx.fillStyle = glowTop
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

    const glowBottom = ctx.createRadialGradient(600, 790, 20, 600, 790, 340)
    glowBottom.addColorStop(0, 'rgba(129, 182, 76, 0.16)')
    glowBottom.addColorStop(1, 'rgba(129, 182, 76, 0)')
    ctx.fillStyle = glowBottom
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

    // Outer card frame
    drawRoundedRect(ctx, 24, 24, CARD_WIDTH - 48, CARD_HEIGHT - 48, 28)
    ctx.fillStyle = 'rgba(24, 29, 26, 0.72)'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.28)'
    ctx.stroke()

    // 2. Top Header Bar
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'

    // Brand badge
    drawRoundedRect(ctx, 52, 50, 46, 46, 12)
    ctx.fillStyle = '#10b981'
    ctx.fill()
    ctx.font = 'bold 28px "Segoe UI Symbol", "Apple Symbols", system-ui, sans-serif'
    ctx.fillStyle = '#07140e'
    ctx.textAlign = 'center'
    ctx.fillText('\u265E', 75, 75)

    // Right badge: Streak or badgeText (compute first so modeLabel never collides)
    let rightPillLeft = CARD_WIDTH - 52
    if (typeof params.streak === 'number' && params.streak > 0) {
      const rawStreakLabel = `🔥 ${params.streak}d Streak`
      ctx.font = '800 16px Inter, system-ui, -apple-system, sans-serif'
      const safeStreakLabel = truncateText(ctx, rawStreakLabel, 196)
      const pillW = Math.min(230, Math.max(134, (ctx.measureText?.(safeStreakLabel).width ?? 100) + 34))
      const pillX = CARD_WIDTH - 52 - pillW
      rightPillLeft = pillX
      drawRoundedRect(ctx, pillX, 54, pillW, 38, 19)
      ctx.fillStyle = 'rgba(245, 158, 11, 0.16)'
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)'
      ctx.stroke()
      ctx.fillStyle = '#fcd34d'
      ctx.textAlign = 'center'
      ctx.fillText(safeStreakLabel, pillX + pillW / 2, 74)
    } else if (params.badgeText) {
      ctx.font = '700 14px Inter, system-ui, -apple-system, sans-serif'
      const safeBadgeText = truncateText(ctx, params.badgeText, 232)
      const pillW = Math.min(262, Math.max(118, (ctx.measureText?.(safeBadgeText).width ?? 90) + 30))
      const pillX = CARD_WIDTH - 52 - pillW
      rightPillLeft = pillX
      drawRoundedRect(ctx, pillX, 55, pillW, 36, 18)
      ctx.fillStyle = 'rgba(52, 211, 153, 0.14)'
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)'
      ctx.stroke()
      ctx.fillStyle = '#a7f3d0'
      ctx.textAlign = 'center'
      ctx.fillText(safeBadgeText, pillX + pillW / 2, 74)
    }

    ctx.textAlign = 'left'
    ctx.font = '800 28px Inter, system-ui, -apple-system, sans-serif'
    ctx.fillStyle = '#f5f5f4'
    ctx.fillText('Re:Chess', 110, 66)

    ctx.font = '700 13px Inter, system-ui, -apple-system, sans-serif'
    ctx.fillStyle = '#6ee7b7'
    const modeMaxW = Math.max(140, rightPillLeft - 110 - 16)
    ctx.fillText(truncateText(ctx, modeLabel, modeMaxW), 110, 90)

    // 3. Opening Name + ECO Header
    ctx.textAlign = 'center'
    ctx.font = '800 30px Inter, system-ui, -apple-system, sans-serif'
    ctx.fillStyle = '#ffffff'
    const safeTitle = truncateText(ctx, displayTitle, CARD_WIDTH - 120)
    ctx.fillText(safeTitle, CARD_WIDTH / 2, 142)

    // ECO + Player / Architect Title / Subtitle pill row
    const subtitleParts: string[] = []
    if (params.eco) subtitleParts.push(`ECO ${params.eco}`)
    if (params.badgeText && typeof params.streak === 'number' && params.streak > 0) {
      subtitleParts.push(params.badgeText)
    }
    if (params.playerName) subtitleParts.push(params.playerName)
    if (params.architectTitle?.trim()) {
      subtitleParts.push(`🏅 ${params.architectTitle.trim()}`)
    }
    if (subtitleParts.length === 0) subtitleParts.push('100% Real-Chess Blueprint')

    const subText = subtitleParts.join('  ·  ')
    ctx.font = '600 15px "JetBrains Mono", ui-monospace, monospace'
    const subW = Math.min(CARD_WIDTH - 104, (ctx.measureText?.(subText).width ?? 220) + 34)
    drawRoundedRect(ctx, (CARD_WIDTH - subW) / 2, 166, subW, 30, 15)
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)'
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)'
    ctx.stroke()
    ctx.fillStyle = '#a7f3d0'
    ctx.fillText(truncateText(ctx, subText, subW - 20), CARD_WIDTH / 2, 182)

    // 4. 8×8 Mini Target Board
    const squareSize = 52
    const boardSize = squareSize * 8 // 416
    const boardX = (CARD_WIDTH - boardSize) / 2 // 152
    const boardY = 222

    // Board outer frame with emerald studio halo
    drawRoundedRect(ctx, boardX - 16, boardY - 16, boardSize + 32, boardSize + 32, 18)
    ctx.fillStyle = '#141a17'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)'
    ctx.stroke()

    const piecesMap = getBoardPiecesMap(params.targetFen, params.targetSpecs)
    const targetMap = new Map<Square, TargetCellSpec>()
    for (const spec of params.targetSpecs ?? []) {
      targetMap.set(spec.square, spec)
    }
    const matchedSet = new Set<Square>(
      params.matchedSquares ?? (params.targetSpecs ?? []).map((s) => s.square)
    )

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = `${FILES[f]}${RANKS[r]}` as Square
        const sx = boardX + f * squareSize
        const sy = boardY + r * squareSize
        const isLight = (r + f) % 2 === 0

        ctx.fillStyle = isLight ? '#e8e6da' : '#557a4c'
        ctx.fillRect(sx, sy, squareSize, squareSize)

        // Target square emerald lock-in glow
        const targetSpec = targetMap.get(sq)
        if (targetSpec) {
          const isLocked = matchedSet.has(sq)
          const cx = sx + squareSize / 2
          const cy = sy + squareSize / 2
          const cellGlow = ctx.createRadialGradient(cx, cy, 4, cx, cy, squareSize * 0.72)
          if (isLocked) {
            cellGlow.addColorStop(0, 'rgba(52, 211, 153, 0.52)')
            cellGlow.addColorStop(1, 'rgba(16, 185, 129, 0.14)')
          } else {
            cellGlow.addColorStop(0, 'rgba(251, 191, 36, 0.42)')
            cellGlow.addColorStop(1, 'rgba(245, 158, 11, 0.10)')
          }
          ctx.fillStyle = cellGlow
          ctx.fillRect(sx, sy, squareSize, squareSize)

          ctx.lineWidth = 3
          ctx.strokeStyle = isLocked ? '#34d399' : '#fbbf24'
          ctx.strokeRect(sx + 2, sy + 2, squareSize - 4, squareSize - 4)

          // Small lock-in corner dot
          ctx.beginPath()
          ctx.arc(sx + squareSize - 8, sy + 8, 3.6, 0, Math.PI * 2)
          ctx.fillStyle = isLocked ? '#6ee7b7' : '#fcd34d'
          ctx.fill()
        }

        // Piece glyph
        const piece = piecesMap.get(sq)
        if (piece) {
          const glyph = SOLID_PIECE_GLYPHS[piece.type]
          ctx.font = '38px "Segoe UI Symbol", "DejaVu Sans", "Apple Symbols", serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          const px = sx + squareSize / 2
          const py = sy + squareSize / 2 + 2

          ctx.lineWidth = piece.color === 'w' ? 2.6 : 1.8
          ctx.strokeStyle = piece.color === 'w' ? '#141715' : '#f4f4f5'
          ctx.strokeText(glyph, px, py)

          ctx.fillStyle = piece.color === 'w' ? '#ffffff' : '#161618'
          ctx.fillText(glyph, px, py)
        }
      }
    }

    // Subtle file & rank coordinates on the board frame
    ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace'
    ctx.fillStyle = 'rgba(167, 243, 208, 0.65)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let f = 0; f < 8; f++) {
      ctx.fillText(FILES[f], boardX + f * squareSize + squareSize / 2, boardY + boardSize + 9)
    }
    for (let r = 0; r < 8; r++) {
      ctx.fillText(RANKS[r], boardX - 9, boardY + r * squareSize + squareSize / 2)
    }

    // 5. Star Rating Row (+ Optional Golden "★ NEW PB!" Chip)
    const accuracyBadge = formatAccuracyBrilliantBadge(params.accuracyPct, params.brilliantCount)
    const starY = accuracyBadge ? 680 : 696
    const starSpacing = 54
    const starStartX = CARD_WIDTH / 2 - starSpacing
    ctx.font = accuracyBadge
      ? '40px "Segoe UI Symbol", "DejaVu Sans", system-ui, sans-serif'
      : '46px "Segoe UI Symbol", "DejaVu Sans", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < 3; i++) {
      const earned = i < stars
      const sx = starStartX + i * starSpacing
      if (earned) {
        ctx.fillStyle = '#fbbf24'
        ctx.fillText('★', sx, starY)
      } else {
        ctx.fillStyle = '#3f4441'
        ctx.fillText('☆', sx, starY)
      }
    }

    if (params.isNewPersonalBest) {
      const pbLabel = '★ NEW PB!'
      const pbW = 128
      const pbH = 30
      const pbX = CARD_WIDTH / 2 + starSpacing + 42
      const pbY = starY - pbH / 2
      drawRoundedRect(ctx, pbX, pbY, pbW, pbH, 15)
      ctx.fillStyle = 'rgba(251, 191, 36, 0.18)'
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)'
      ctx.stroke()
      ctx.font = '800 13px Inter, system-ui, sans-serif'
      ctx.fillStyle = '#fde68a'
      ctx.textAlign = 'center'
      ctx.fillText(pbLabel, pbX + pbW / 2, starY + 1)
    }

    // 5b. Optional GothamChess-style Accuracy + !! Brilliant Badge Pill
    if (accuracyBadge) {
      const badgePrefix = accuracyBadge.hasBrilliant ? '💎 ' : '🎯 '
      const pillText = `${badgePrefix}${accuracyBadge.label}`
      ctx.font = '800 15px "JetBrains Mono", ui-monospace, monospace'
      const safePillText = truncateText(ctx, pillText, CARD_WIDTH - 140)
      const accW = Math.min(
        CARD_WIDTH - 120,
        Math.max(180, (ctx.measureText?.(safePillText).width ?? 180) + 38)
      )
      const accH = 32
      const accX = (CARD_WIDTH - accW) / 2
      const accY = 708

      drawRoundedRect(ctx, accX, accY, accW, accH, 16)
      ctx.fillStyle = accuracyBadge.hasBrilliant
        ? 'rgba(34, 211, 238, 0.16)'
        : 'rgba(16, 185, 129, 0.16)'
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = accuracyBadge.hasBrilliant
        ? 'rgba(34, 211, 238, 0.65)'
        : 'rgba(52, 211, 153, 0.55)'
      ctx.stroke()

      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = accuracyBadge.hasBrilliant ? '#67e8f9' : '#6ee7b7'
      ctx.fillText(safePillText, CARD_WIDTH / 2, accY + accH / 2 + 1)
    }

    // 6. Moves vs Par Pill (+ Time chip if available)
    const pillY = accuracyBadge ? 752 : 740
    const pillH = 54
    const delta = params.moves - params.parMoves
    const deltaText =
      delta < 0 ? `${delta} UNDER PAR` : delta === 0 ? 'PAR MATCH' : `+${delta} OVER PAR`
    const timePart =
      typeof params.elapsedMs === 'number' && params.elapsedMs > 0
        ? `   ·   ${(params.elapsedMs / 1000).toFixed(1)}s`
        : ''
    const mainStatText = `MOVES ${params.moves} / PAR ${params.parMoves}${timePart}`

    const statsW = 540
    const statsX = (CARD_WIDTH - statsW) / 2
    drawRoundedRect(ctx, statsX, pillY, statsW, pillH, 27)
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)'
    ctx.fill()
    ctx.lineWidth = 1.75
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.52)'
    ctx.stroke()

    // Delta chip on right inside pill
    const badgeColor = delta <= 0 ? '#10b981' : delta <= 3 ? '#f59e0b' : '#f43f5e'
    const badgeW = 136
    const badgeX = statsX + statsW - badgeW - 10
    const mainStatMaxW = Math.max(120, badgeX - (statsX + 26) - 12)

    ctx.textAlign = 'left'
    ctx.font = '800 20px "JetBrains Mono", ui-monospace, monospace'
    ctx.fillStyle = '#f0fdf4'
    ctx.fillText(truncateText(ctx, mainStatText, mainStatMaxW), statsX + 26, pillY + pillH / 2 + 1)

    drawRoundedRect(ctx, badgeX, pillY + 10, badgeW, 34, 17)
    ctx.fillStyle = badgeColor
    ctx.fill()
    ctx.textAlign = 'center'
    ctx.font = '800 13px Inter, system-ui, sans-serif'
    ctx.fillStyle = '#07140e'
    ctx.fillText(truncateText(ctx, deltaText, badgeW - 14), badgeX + badgeW / 2, pillY + pillH / 2 + 1)

    // 7. Footer Watermark (or sleek minimal hairline mark for Club Pass Clean Edition)
    ctx.beginPath()
    ctx.moveTo(52, 822)
    ctx.lineTo(CARD_WIDTH - 52, 822)
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
    ctx.stroke()

    if (params.noWatermark) {
      ctx.textAlign = 'center'
      ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace'
      ctx.fillStyle = 'rgba(167, 243, 208, 0.58)'
      ctx.fillText('Re:Chess Club · Clean Edition', CARD_WIDTH / 2, 848)
    } else {
      ctx.textAlign = 'left'
      ctx.font = '800 16px Inter, system-ui, sans-serif'
      ctx.fillStyle = '#6ee7b7'
      ctx.fillText('Re:Chess', 52, 848)

      ctx.font = '500 13px Inter, system-ui, sans-serif'
      ctx.fillStyle = '#a8a29e'
      ctx.fillText('Sculpt Chess Openings Backwards', 132, 848)

      ctx.textAlign = 'right'
      ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace'
      ctx.fillStyle = '#78716c'
      ctx.fillText(truncateText(ctx, formatCompactHostUrl(url), 270), CARD_WIDTH - 52, 848)
    }

    // Convert canvas to PNG Blob
    return await new Promise<Blob | null>((resolve) => {
      try {
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob((blob) => resolve(blob), 'image/png')
        } else {
          resolve(null)
        }
      } catch {
        resolve(null)
      }
    })
  } catch {
    return null
  }
}

function triggerBlobDownload(blob: Blob, fileName: string): boolean {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false
  }
  try {
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = fileName
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
    if (typeof URL.revokeObjectURL === 'function') {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    }
    return true
  } catch {
    return false
  }
}

/**
 * Directly renders and downloads the 720×900 PNG score card.
 */
export async function downloadShareCardPng(params: ShareCardParams): Promise<boolean> {
  const blob = await renderShareCardPng(params)
  if (!blob) return false
  return triggerBlobDownload(blob, params.fileName || 're-chess-scorecard.png')
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  )
}

/**
 * Shares a Re:Chess score card through the best available channel:
 * 1. Mobile / OS native `navigator.share` with PNG File attachment (when supported)
 * 2. Native `navigator.share` text-only fallback
 * 3. Clipboard copy (+ optional PNG download trigger)
 * 4. Standalone PNG download trigger
 * 5. Graceful `{ method: 'failed', message }` fallback
 */
export async function shareResultNatively(params: ShareCardParams): Promise<ShareResult> {
  const text = buildWordleShareText(params)
  const fileName = params.fileName || 're-chess-scorecard.png'
  const blob = await renderShareCardPng(params)

  let file: File | null = null
  if (blob && typeof File !== 'undefined') {
    try {
      file = new File([blob], fileName, { type: 'image/png' })
    } catch {
      file = null
    }
  }

  // 1. Native Web Share API (file + text, then text-only)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    if (file && typeof navigator.canShare === 'function') {
      let canShareFile = false
      try {
        canShareFile = navigator.canShare({ files: [file] })
      } catch {
        canShareFile = false
      }

      if (canShareFile) {
        try {
          await navigator.share({
            title: `Re:Chess · ${params.title}`,
            text,
            files: [file],
          })
          return {
            method: 'native-share',
            message: 'Shared score card with image!',
            text,
            includedImage: true,
          }
        } catch (err) {
          if (isAbortError(err)) {
            return {
              method: 'failed',
              message: 'Share cancelled.',
              text,
              includedImage: false,
            }
          }
          // Fall through to text-only native share
        }
      }
    }

    try {
      await navigator.share({
        title: `Re:Chess · ${params.title}`,
        text,
      })
      return {
        method: 'native-share',
        message: 'Shared score card!',
        text,
        includedImage: false,
      }
    } catch (err) {
      if (isAbortError(err)) {
        return {
          method: 'failed',
          message: 'Share cancelled.',
          text,
          includedImage: false,
        }
      }
      // Fall through to clipboard / download
    }
  }

  // 2. Clipboard copy (+ optional PNG download)
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text)
      const downloaded =
        Boolean(params.downloadPngFallback && blob) &&
        triggerBlobDownload(blob as Blob, fileName)
      return {
        method: 'clipboard',
        message: downloaded
          ? 'Score card copied to clipboard & PNG saved!'
          : 'Score card copied to clipboard!',
        text,
        includedImage: downloaded,
      }
    } catch {
      // Fall through to download
    }
  }

  // 3. Standalone PNG download fallback
  if (blob && triggerBlobDownload(blob, fileName)) {
    return {
      method: 'download',
      message: 'Score card PNG downloaded!',
      text,
      includedImage: true,
    }
  }

  return {
    method: 'failed',
    message: 'Unable to share automatically — copy the score card text manually.',
    text,
    includedImage: false,
  }
}
