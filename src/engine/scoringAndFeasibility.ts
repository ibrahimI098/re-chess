import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import type {
  SabotageMatchOutcome,
  SideSabotageState,
  TargetCellSpec,
  TargetMode,
} from '../types/game'
import { createSeededRng } from './seededRandom'

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const

export function parseSquare(sq: Square): { file: number; rank: number; isLight: boolean } {
  const file = FILES.indexOf(sq[0] as (typeof FILES)[number])
  const rank = Number(sq[1]) // 1..8
  const isLight = (file + rank) % 2 === 0
  return { file, rank, isLight }
}

export function mirrorSquareVertically(sq: Square): Square {
  const fileChar = sq[0]
  const rank = Number(sq[1])
  const mirroredRank = 9 - rank
  return `${fileChar}${mirroredRank}` as Square
}

export interface TargetMatchEvaluation {
  isComplete: boolean
  matchedSquares: Square[]
  matchedCount: number
  totalCount: number
  proximityRatio: number
  proximityPoints: number
}

const INITIAL_BOARD_MATRIX = new Chess().board()
const TARGET_BOARD_CACHE = new Map<string, ReturnType<Chess['board']>>()

function getCachedTargetBoard(targetFen: string): ReturnType<Chess['board']> {
  const existing = TARGET_BOARD_CACHE.get(targetFen)
  if (existing) return existing
  const board = new Chess(targetFen).board()
  if (TARGET_BOARD_CACHE.size >= 512) {
    TARGET_BOARD_CACHE.clear()
  }
  TARGET_BOARD_CACHE.set(targetFen, board)
  return board
}

/**
 * Evaluates how closely `chess` matches the target blueprint.
 * Works for 'lit-cells', 'spotlight', and 'full-board', optionally scoped to `forColor`.
 */
export function evaluateTargetMatch(
  chess: Chess,
  targetFen: string,
  targetMode: TargetMode,
  targetSpecs: TargetCellSpec[],
  forColor?: Color
): TargetMatchEvaluation {
  if (targetMode === 'full-board' && !forColor) {
    const curBoard = chess.board()
    const tgtBoard = getCachedTargetBoard(targetFen)

    let changedTotal = 0
    let changedMatched = 0
    let preservedTotal = 0
    let preservedMatched = 0
    let exactMatches = 0
    const matchedSquares: Square[] = []

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const curCell = curBoard[r][c]
        const tgtCell = tgtBoard[r][c]
        const initCell = INITIAL_BOARD_MATRIX[r][c]

        const curMatchesTgt =
          (curCell === null && tgtCell === null) ||
          (curCell !== null &&
            tgtCell !== null &&
            curCell.color === tgtCell.color &&
            curCell.type === tgtCell.type)

        const initMatchesTgt =
          (initCell === null && tgtCell === null) ||
          (initCell !== null &&
            tgtCell !== null &&
            initCell.color === tgtCell.color &&
            initCell.type === tgtCell.type)

        if (curMatchesTgt) exactMatches++

        if (!initMatchesTgt) {
          changedTotal++
          if (curMatchesTgt) {
            changedMatched++
            const sq = `${FILES[c]}${8 - r}` as Square
            matchedSquares.push(sq)
          }
        } else {
          preservedTotal++
          if (curMatchesTgt) preservedMatched++
        }
      }
    }

    const isComplete = exactMatches === 64
    if (isComplete) {
      return {
        isComplete: true,
        matchedSquares,
        matchedCount: Math.max(changedTotal, 1),
        totalCount: Math.max(changedTotal, 1),
        proximityRatio: 1,
        proximityPoints: 1000,
      }
    }

    const changedRatio = changedTotal > 0 ? changedMatched / changedTotal : 1
    const disturbedPenalty =
      preservedTotal > 0 ? ((preservedTotal - preservedMatched) / preservedTotal) * 0.45 : 0
    const rawRatio = Math.max(0, Math.min(0.96, changedRatio * 0.92 - disturbedPenalty))

    return {
      isComplete: false,
      matchedSquares,
      matchedCount: changedMatched,
      totalCount: Math.max(changedTotal, 1),
      proximityRatio: rawRatio,
      proximityPoints: Math.round(rawRatio * 1000),
    }
  }

  const scopedSpecs = forColor
    ? targetSpecs.filter((s) => s.color === forColor)
    : targetSpecs

  const matchedSquares: Square[] = []
  for (let i = 0; i < scopedSpecs.length; i++) {
    const spec = scopedSpecs[i]
    const piece = chess.get(spec.square)
    if (!piece || piece.color !== spec.color) continue
    if (targetMode === 'lit-cells') {
      matchedSquares.push(spec.square)
    } else if (spec.piece && piece.type === spec.piece) {
      matchedSquares.push(spec.square)
    }
  }

  const totalCount = Math.max(scopedSpecs.length, 1)
  const matchedCount = matchedSquares.length
  const isComplete = scopedSpecs.length > 0 && matchedCount === scopedSpecs.length
  const proximityRatio = isComplete ? 1 : matchedCount / totalCount

  return {
    isComplete,
    matchedSquares,
    matchedCount,
    totalCount: scopedSpecs.length,
    proximityRatio,
    proximityPoints: Math.round(proximityRatio * 1000),
  }
}

interface BoardPieceInfo {
  square: Square
  type: PieceSymbol
  color: Color
  file: number
  rank: number
  isLight: boolean
}

function listPiecesOnBoard(chess: Chess, color: Color): BoardPieceInfo[] {
  const result: BoardPieceInfo[] = []
  const board = chess.board()
  for (let r = 0; r < 8; r++) {
    const rank = 8 - r
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c]
      if (!cell || cell.color !== color) continue
      const sq = `${FILES[c]}${rank}` as Square
      result.push({
        square: sq,
        type: cell.type,
        color,
        file: c,
        rank,
        isLight: (c + rank) % 2 === 0,
      })
    }
  }
  return result
}

interface CompactPiece {
  type: PieceSymbol
  file: number
  rank: number
  isLight: boolean
}

function canPawnReachCoords(
  pawn: CompactPiece,
  targetFile: number,
  targetRank: number,
  color: Color,
  capturesLeft: number,
  mustRemainPawn: boolean
): number {
  if (mustRemainPawn && (targetRank === 1 || targetRank === 8)) return -1
  const df = Math.abs(targetFile - pawn.file)
  const dr = color === 'w' ? targetRank - pawn.rank : pawn.rank - targetRank
  if (dr < 0 || df > dr || df > capturesLeft) return -1
  return df
}

function checkColorSpecsFeasibility(
  chess: Chess,
  color: Color,
  specs: TargetCellSpec[],
  targetMode: TargetMode,
  allowPromotionRecovery = true
): { feasible: boolean; reason?: string } {
  if (specs.length === 0) return { feasible: true }

  // Single-pass board scan for both own pieces and opponent capturable pieces
  const board = chess.board()
  const myPieces: CompactPiece[] = []
  let oppCapturableCount = 0

  for (let r = 0; r < 8; r++) {
    const rank = 8 - r
    const row = board[r]
    for (let c = 0; c < 8; c++) {
      const cell = row[c]
      if (!cell) continue
      if (cell.color === color) {
        myPieces.push({
          type: cell.type,
          file: c,
          rank,
          isLight: (c + rank) % 2 === 0,
        })
      } else if (cell.type !== 'k') {
        oppCapturableCount++
      }
    }
  }

  if (myPieces.length < specs.length) {
    return {
      feasible: false,
      reason: `${color === 'w' ? 'White' : 'Black'} lost too many pieces (${myPieces.length} left for ${specs.length} targets).`,
    }
  }

  if (targetMode === 'lit-cells') {
    const parsedTargets = specs.map((s) => parseSquare(s.square))
    const used = new Uint8Array(myPieces.length)
    const dfs = (specIdx: number, capturesLeft: number): boolean => {
      if (specIdx >= parsedTargets.length) return true
      const target = parsedTargets[specIdx]
      for (let i = 0; i < myPieces.length; i++) {
        if (used[i]) continue
        const p = myPieces[i]
        let nextCapturesLeft = capturesLeft
        if (p.type === 'b' && p.isLight !== target.isLight) continue
        if (p.type === 'p') {
          const df = canPawnReachCoords(
            p,
            target.file,
            target.rank,
            color,
            capturesLeft,
            false
          )
          if (df < 0) continue
          nextCapturesLeft -= df
        }
        used[i] = 1
        if (dfs(specIdx + 1, nextCapturesLeft)) return true
        used[i] = 0
      }
      return false
    }

    if (!dfs(0, oppCapturableCount)) {
      return {
        feasible: false,
        reason: `${color === 'w' ? 'White' : 'Black'}'s surviving pieces can no longer physically reach all target squares.`,
      }
    }
    return { feasible: true }
  }

  // 'spotlight' or 'full-board' scoped to color
  const reqPawnTargets: Array<{ file: number; rank: number }> = []
  let reqN = 0
  let reqR = 0
  let reqQ = 0
  let reqK = 0
  let reqBLight = 0
  let reqBDark = 0

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i]
    switch (s.piece) {
      case 'p': {
        const parsed = parseSquare(s.square)
        reqPawnTargets.push({ file: parsed.file, rank: parsed.rank })
        break
      }
      case 'n':
        reqN++
        break
      case 'r':
        reqR++
        break
      case 'q':
        reqQ++
        break
      case 'k':
        reqK++
        break
      case 'b': {
        const parsed = parseSquare(s.square)
        if (parsed.isLight) reqBLight++
        else reqBDark++
        break
      }
    }
  }

  const curPawns: CompactPiece[] = []
  let curN = 0
  let curR = 0
  let curQ = 0
  let curK = 0
  let curBLight = 0
  let curBDark = 0

  for (let i = 0; i < myPieces.length; i++) {
    const p = myPieces[i]
    switch (p.type) {
      case 'p':
        curPawns.push(p)
        break
      case 'n':
        curN++
        break
      case 'r':
        curR++
        break
      case 'q':
        curQ++
        break
      case 'k':
        curK++
        break
      case 'b':
        if (p.isLight) curBLight++
        else curBDark++
        break
    }
  }

  if (curPawns.length < reqPawnTargets.length) {
    return {
      feasible: false,
      reason: `${color === 'w' ? 'White' : 'Black'} lost a required pawn.`,
    }
  }

  if (reqK > curK) {
    return { feasible: false, reason: 'Missing King.' }
  }

  const sparePromotablePawns = allowPromotionRecovery
    ? curPawns.length - reqPawnTargets.length
    : 0

  const deficit =
    Math.max(0, reqN - curN) +
    Math.max(0, reqR - curR) +
    Math.max(0, reqQ - curQ) +
    Math.max(0, reqBLight - curBLight) +
    Math.max(0, reqBDark - curBDark)

  if (deficit > sparePromotablePawns) {
    return {
      feasible: false,
      reason: `A required ${color === 'w' ? 'White' : 'Black'} piece was captured${allowPromotionRecovery ? ' and cannot be replaced by promotion' : ''}.`,
    }
  }

  if (reqPawnTargets.length > 0) {
    // Order hardest-to-reach required pawns first (those with fewer matching pawns) for fast DFS pruning
    const usedPawns = new Uint8Array(curPawns.length)
    const matchPawns = (idx: number, capturesLeft: number): boolean => {
      if (idx >= reqPawnTargets.length) return true
      const tgt = reqPawnTargets[idx]
      // Try exact-file (0 capture) pawns before file-switching pawns so we preserve capture budget
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < curPawns.length; i++) {
          if (usedPawns[i]) continue
          const df = canPawnReachCoords(
            curPawns[i],
            tgt.file,
            tgt.rank,
            color,
            capturesLeft,
            true
          )
          if (df < 0) continue
          if ((pass === 0 && df !== 0) || (pass === 1 && df === 0)) continue
          usedPawns[i] = 1
          if (matchPawns(idx + 1, capturesLeft - df)) return true
          usedPawns[i] = 0
        }
      }
      return false
    }

    if (!matchPawns(0, oppCapturableCount)) {
      return {
        feasible: false,
        reason: `A required ${color === 'w' ? 'White' : 'Black'} pawn moved past or away from its target square.`,
      }
    }
  }

  return { feasible: true }
}

/**
 * Checks whether a target blueprint/pattern is still mathematically reachable
 * from the current chess position.
 */
export function checkTargetFeasibility(
  chess: Chess,
  targetMode: TargetMode,
  targetSpecs: TargetCellSpec[],
  targetFen?: string,
  forColor?: Color,
  options?: { allowPromotionRecovery?: boolean }
): { feasible: boolean; reason?: string } {
  const allowPromotionRecovery = options?.allowPromotionRecovery ?? true

  if (targetMode === 'full-board' && targetFen && !forColor) {
    const fullSpecs: TargetCellSpec[] = []
    const board = getCachedTargetBoard(targetFen)
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c]
        if (!cell) continue
        fullSpecs.push({
          square: `${FILES[c]}${8 - r}` as Square,
          piece: cell.type,
          color: cell.color,
        })
      }
    }
    const wCheck = checkColorSpecsFeasibility(
      chess,
      'w',
      fullSpecs.filter((s) => s.color === 'w'),
      'full-board',
      allowPromotionRecovery
    )
    if (!wCheck.feasible) return wCheck
    const bCheck = checkColorSpecsFeasibility(
      chess,
      'b',
      fullSpecs.filter((s) => s.color === 'b'),
      'full-board',
      allowPromotionRecovery
    )
    if (!bCheck.feasible) return bCheck
    return { feasible: true }
  }

  if (forColor) {
    return checkColorSpecsFeasibility(
      chess,
      forColor,
      targetSpecs.filter((s) => s.color === forColor),
      targetMode,
      allowPromotionRecovery
    )
  }

  const wCheck = checkColorSpecsFeasibility(
    chess,
    'w',
    targetSpecs.filter((s) => s.color === 'w'),
    targetMode,
    allowPromotionRecovery
  )
  if (!wCheck.feasible) return wCheck

  return checkColorSpecsFeasibility(
    chess,
    'b',
    targetSpecs.filter((s) => s.color === 'b'),
    targetMode,
    allowPromotionRecovery
  )
}

/**
 * Escalating penalty per obstruction re-roll so repeated obstructions push Net Points into minus territory.
 * 1st break: 150, 2nd break: 300, 3rd break: 450, ...
 */
export function calculateRerollPenalty(newRerollCount: number): number {
  return 150 * Math.max(1, newRerollCount)
}

/**
 * Generates a fresh 100%-achievable target variation for `color` using ONLY the pieces
 * currently alive on `chess`. Ensures the new pattern is not already solved at move 0.
 */
export function rerollDynamicTarget(
  chess: Chess,
  color: Color,
  targetMode: TargetMode,
  seedSalt: number,
  excludeSquares?: Square[]
): TargetCellSpec[] {
  const rng = createSeededRng(`reroll-${chess.fen()}-${color}-${targetMode}-${seedSalt}`)
  const myPieces = listPiecesOnBoard(chess, color)
  const desiredCount = Math.min(myPieces.length, Math.max(1, Math.min(4, myPieces.length)))
  const excludedSet = new Set<Square>(excludeSquares ?? [])

  const pickNonExcludedFirst = (pool: BoardPieceInfo[], count: number): BoardPieceInfo[] => {
    const preferred = pool.filter((p) => !excludedSet.has(p.square))
    const fallback = pool.filter((p) => excludedSet.has(p.square))
    const chosen: BoardPieceInfo[] = []
    const takeFrom = (src: BoardPieceInfo[]) => {
      const copy = [...src]
      while (chosen.length < count && copy.length > 0) {
        const idx = Math.floor(rng() * copy.length)
        chosen.push(copy.splice(idx, 1)[0])
      }
    }
    takeFrom(preferred)
    if (chosen.length < count) takeFrom(fallback)
    return chosen
  }

  // Try simulating 4-8 legal moves from current position so the new pattern is 100% legally reachable
  for (let attempt = 0; attempt < 12; attempt++) {
    const sim = new Chess(chess.fen())
    const initialMySq = new Map<Square, PieceSymbol>(
      myPieces.map((p) => [p.square, p.type])
    )
    const plies = 4 + Math.floor(rng() * 4)

    for (let step = 0; step < plies; step++) {
      if (sim.isGameOver()) break
      const moves = sim.moves({ verbose: true })
      if (moves.length === 0) break

      // Prefer non-capturing moves (especially moving `color`'s pieces cleanly)
      const quiet = moves.filter((m) => !m.captured && !m.san.includes('#'))
      const pool = quiet.length > 0 ? quiet : moves.filter((m) => !m.san.includes('#'))
      const finalPool = pool.length > 0 ? pool : moves

      const weighted =
        sim.turn() === color
          ? finalPool.filter((m) => m.piece !== 'k' && m.piece !== 'p')
          : finalPool
      const pickFrom = weighted.length > 0 ? weighted : finalPool
      const picked = pickFrom[Math.floor(rng() * pickFrom.length)]
      sim.move(picked)
    }

    const simPieces = listPiecesOnBoard(sim, color)
    const movedPieces = simPieces.filter((p) => {
      const orig = initialMySq.get(p.square)
      return orig !== p.type
    })

    const candidates = movedPieces.length >= 1 ? movedPieces : simPieces
    const chosen = pickNonExcludedFirst(candidates, desiredCount)

    const specs: TargetCellSpec[] = chosen.map((p) =>
      targetMode === 'lit-cells'
        ? { square: p.square, color }
        : { square: p.square, piece: p.type, color }
    )

    if (
      specs.length > 0 &&
      checkTargetFeasibility(chess, targetMode, specs, undefined, color).feasible &&
      !evaluateTargetMatch(chess, '', targetMode, specs, color).isComplete
    ) {
      return specs
    }
  }

  // Deterministic safe fallback: shift 1-2 movable pieces using their immediate legal moves
  const legalForColor =
    chess.turn() === color
      ? chess.moves({ verbose: true })
      : (() => {
          const tokens = chess.fen().split(' ')
          tokens[1] = color
          tokens[3] = '-'
          try {
            const alt = new Chess(tokens.join(' '))
            return alt.moves({ verbose: true })
          } catch {
            return []
          }
        })()

  if (legalForColor.length > 0) {
    const cleanMoves = legalForColor.filter((m) => !excludedSet.has(m.to))
    const movePool = cleanMoves.length > 0 ? cleanMoves : legalForColor
    const move = movePool[Math.floor(rng() * movePool.length)]
    const specs: TargetCellSpec[] = [
      targetMode === 'lit-cells'
        ? { square: move.to, color }
        : { square: move.to, piece: move.promotion ?? move.piece, color },
    ]
    const remainingPool = myPieces.filter(
      (p) => p.square !== move.from && p.square !== move.to
    )
    const extra = [
      ...remainingPool.filter((p) => !excludedSet.has(p.square)),
      ...remainingPool.filter((p) => excludedSet.has(p.square)),
    ].slice(0, Math.max(0, desiredCount - 1))
    for (const p of extra) {
      specs.push(
        targetMode === 'lit-cells'
          ? { square: p.square, color }
          : { square: p.square, piece: p.type, color }
      )
    }
    if (
      checkTargetFeasibility(chess, targetMode, specs, undefined, color).feasible &&
      !evaluateTargetMatch(chess, '', targetMode, specs, color).isComplete
    ) {
      return specs
    }
  }

  // Final guaranteed-unsolved fallback: pick a reachable non-occupied square for a surviving piece
  const mySqSet = new Set<Square>(myPieces.map((p) => p.square))
  const candidateOffsets: Array<[number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
    [2, 1], [2, -1], [-2, 1], [-2, -1],
  ]
  for (const preferNonExcluded of [true, false]) {
    for (const p of myPieces) {
      for (const [df, dr] of candidateOffsets) {
        const nf = p.file + df
        const nr = p.rank + dr
        if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue
        const targetSq = `${FILES[nf]}${nr}` as Square
        if (mySqSet.has(targetSq)) continue
        if (preferNonExcluded && excludedSet.has(targetSq)) continue
        const probe: TargetCellSpec =
          targetMode === 'lit-cells'
            ? { square: targetSq, color }
            : { square: targetSq, piece: p.type, color }
        const specs = [probe]
        if (
          checkTargetFeasibility(chess, targetMode, specs, undefined, color).feasible &&
          !evaluateTargetMatch(chess, '', targetMode, specs, color).isComplete
        ) {
          return specs
        }
      }
    }
  }

  return myPieces.slice(0, desiredCount).map((p) =>
    targetMode === 'lit-cells'
      ? { square: p.square, color }
      : { square: p.square, piece: p.type, color }
  )
}

export function createInitialSideState(
  color: Color,
  targetSpecs: TargetCellSpec[]
): SideSabotageState {
  return {
    color,
    targetSpecs,
    variationIndex: 1,
    rerollCount: 0,
    penaltyPoints: 0,
    proximityPoints: 0,
    matchedCount: 0,
    totalTargets: targetSpecs.length,
    netPoints: 0,
    rerollHistory: [],
  }
}

export function recalculateSidePoints(
  chess: Chess,
  side: SideSabotageState,
  targetMode: TargetMode
): SideSabotageState {
  const evalRes = evaluateTargetMatch(chess, '', targetMode, side.targetSpecs, side.color)
  const netPoints = evalRes.proximityPoints - side.penaltyPoints
  return {
    ...side,
    proximityPoints: evalRes.proximityPoints,
    matchedCount: evalRes.matchedCount,
    totalTargets: evalRes.totalCount,
    netPoints,
  }
}

/**
 * Resolves the match winner across ALL modes under the universal rule:
 * Checkmate / Stalemate NEVER grants an automatic win to whoever gave checkmate;
 * winner is decided strictly by Net Blueprint Points (Proximity + Completion Bonus - Penalties).
 */
export function resolveMatchOutcome(params: {
  chess: Chess
  whiteState: SideSabotageState
  blackState: SideSabotageState
  targetMode: TargetMode
  turnCount: number
  maxTurns?: number
  isThreefold?: boolean
}): SabotageMatchOutcome {
  const {
    chess,
    whiteState,
    blackState,
    targetMode,
    turnCount,
    maxTurns = 80,
    isThreefold,
  } = params

  const wEval = evaluateTargetMatch(chess, '', targetMode, whiteState.targetSpecs, 'w')
  const bEval = evaluateTargetMatch(chess, '', targetMode, blackState.targetSpecs, 'b')

  if (wEval.isComplete || bEval.isComplete) {
    const wFinal =
      wEval.proximityPoints + (wEval.isComplete ? 500 : 0) - whiteState.penaltyPoints
    const bFinal =
      bEval.proximityPoints + (bEval.isComplete ? 500 : 0) - blackState.penaltyPoints

    const winner: Color | 'draw' =
      wFinal > bFinal ? 'w' : bFinal > wFinal ? 'b' : 'draw'
    const completer = wEval.isComplete && !bEval.isComplete ? 'White' : !wEval.isComplete && bEval.isComplete ? 'Black' : 'Both sides'

    return {
      ended: true,
      endReason: 'pattern-complete',
      winner,
      whiteFinalPoints: wFinal,
      blackFinalPoints: bFinal,
      headline:
        winner === 'draw'
          ? 'Blueprint Tie!'
          : `${winner === 'w' ? 'White' : 'Black'} Wins on Points!`,
      explanation: `${completer} completed their active target blueprint (+500 bonus). Final Net Score: White ${wFinal} pts vs Black ${bFinal} pts.`,
    }
  }

  const isMate = chess.isCheckmate()
  const isStale = chess.isStalemate()
  const isDraw = !isMate && !isStale && (Boolean(isThreefold) || chess.isDraw())
  const isTurnLimit = turnCount >= maxTurns

  if (!isMate && !isStale && !isDraw && !isTurnLimit) {
    return {
      ended: false,
      endReason: 'pattern-complete',
      winner: 'draw',
      whiteFinalPoints: whiteState.netPoints,
      blackFinalPoints: blackState.netPoints,
      headline: '',
      explanation: '',
    }
  }

  const wFinal = wEval.proximityPoints - whiteState.penaltyPoints
  const bFinal = bEval.proximityPoints - blackState.penaltyPoints
  const winner: Color | 'draw' =
    wFinal > bFinal ? 'w' : bFinal > wFinal ? 'b' : 'draw'

  const endReason = isMate
    ? 'checkmate'
    : isStale
      ? 'stalemate'
      : isDraw
        ? 'draw'
        : 'turn-limit'

  let headline =
    winner === 'draw'
      ? 'Match Drawn on Equal Points!'
      : `${winner === 'w' ? 'White' : 'Black'} Wins Purely on Points!`

  let explanation = ''
  if (isMate) {
    const deliveredBy = chess.turn() === 'w' ? 'Black' : 'White'
    headline =
      winner === 'draw'
        ? 'Checkmate! Drawn on Points!'
        : `Checkmate! ${winner === 'w' ? 'White' : 'Black'} Wins on Points!`
    explanation = `${deliveredBy} delivered Checkmate to end the board, so the winner is decided purely by Blueprint Net Points (never by who delivered checkmate): White ${wFinal} pts vs Black ${bFinal} pts.`
  } else if (isStale || isDraw) {
    explanation = `Board ended in ${isStale ? 'Stalemate' : 'a Draw'}. Winner decided by Blueprint Net Points: White ${wFinal} pts vs Black ${bFinal} pts.`
  } else {
    explanation = `Turn limit reached (${maxTurns} moves). Winner decided by Blueprint Net Points: White ${wFinal} pts vs Black ${bFinal} pts.`
  }

  return {
    ended: true,
    endReason,
    winner,
    whiteFinalPoints: wFinal,
    blackFinalPoints: bFinal,
    headline,
    explanation,
  }
}
