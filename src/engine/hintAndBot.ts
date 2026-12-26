import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import type {
  BlueprintPuzzle,
  SideSabotageState,
  TargetCellSpec,
  TargetMode,
} from '../types/game'
import {
  checkTargetFeasibility,
  evaluateTargetMatch,
  parseSquare,
} from './scoringAndFeasibility'

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
}

const PIECE_GUIDES: Record<PieceSymbol, string> = {
  p: 'Pawn: Moves 1 square forward (2 on its very first move) and captures 1 square diagonally forward. Cannot move backward.',
  n: 'Knight: Jumps in an L-shape (2 squares + 1 square sideways) and is the ONLY piece that can leap over other pieces.',
  b: 'Bishop: Slides diagonally any number of clear squares (always stays on its starting square color).',
  r: 'Rook: Slides straight horizontally or vertically across any number of clear squares.',
  q: 'Queen: The most powerful piece — slides straight OR diagonally across clear squares.',
  k: 'King: Moves 1 square in any direction (plus Castling 2 squares toward a Rook when path is clear). Cannot step into danger.',
}

export function getPieceMovementGuide(piece: PieceSymbol): string {
  return PIECE_GUIDES[piece]
}

export interface GuidedHint {
  moveSan: string
  from: Square
  to: Square
  promotion?: PieceSymbol
  reason: string
  recommendRewind: boolean
}

const KNIGHT_DELTAS = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
] as const

const KING_DELTAS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
] as const

const BISHOP_DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const

const ROOK_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const

const QUEEN_DIRS = [...BISHOP_DIRS, ...ROOK_DIRS] as const

function sqToIdx(sq: Square): { idx: number; isLight: boolean } {
  const { file, rank, isLight } = parseSquare(sq)
  return { idx: (8 - rank) * 8 + file, isLight }
}

function pieceStepDistance(
  occColors: (Color | null)[],
  fromIdx: number,
  pieceType: PieceSymbol,
  color: Color,
  targetIdx: number
): number {
  if (fromIdx === targetIdx) return 0
  const tr = Math.floor(targetIdx / 8)
  const tc = targetIdx % 8

  if (pieceType === 'p') {
    const fr = Math.floor(fromIdx / 8)
    const fc = fromIdx % 8
    const dr = color === 'w' ? fr - tr : tr - fr
    const df = Math.abs(tc - fc)
    if (dr <= 0 || df > dr) return 7
    if (df === 0) {
      let blockers = 0
      const step = color === 'w' ? -1 : 1
      for (let d = 1; d <= dr; d++) {
        if (occColors[(fr + d * step) * 8 + fc] !== null) blockers++
      }
      // Double-step pawn push from starting rank saves 1 tempo when path is clear
      const startRow = color === 'w' ? 6 : 1
      const baseMoves = fr === startRow && dr === 2 && blockers === 0 ? 1 : dr
      return Math.min(7, baseMoves + blockers)
    }
    return Math.min(7, dr + df)
  }

  const visited = new Uint8Array(64)
  visited[fromIdx] = 1
  const queueIdx = new Int8Array(64)
  const queueDist = new Int8Array(64)
  let head = 0
  let tail = 0
  queueIdx[tail] = fromIdx
  queueDist[tail] = 0
  tail++

  while (head < tail) {
    const cur = queueIdx[head]
    const dist = queueDist[head]
    head++
    if (dist >= 5) continue

    const cr = Math.floor(cur / 8)
    const cc = cur % 8

    if (pieceType === 'n' || pieceType === 'k') {
      const deltas = pieceType === 'n' ? KNIGHT_DELTAS : KING_DELTAS
      for (let i = 0; i < deltas.length; i++) {
        const nr = cr + deltas[i][0]
        const nc = cc + deltas[i][1]
        if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue
        const nIdx = nr * 8 + nc
        const occ = occColors[nIdx]
        if (nIdx === targetIdx) {
          return dist + 1 + (occ === color ? 1 : 0)
        }
        if (occ === color || visited[nIdx]) continue
        visited[nIdx] = 1
        queueIdx[tail] = nIdx
        queueDist[tail] = dist + 1
        tail++
      }
    } else {
      const dirs =
        pieceType === 'b'
          ? BISHOP_DIRS
          : pieceType === 'r'
            ? ROOK_DIRS
            : QUEEN_DIRS
      for (let i = 0; i < dirs.length; i++) {
        const dRow = dirs[i][0]
        const dCol = dirs[i][1]
        let nr = cr + dRow
        let nc = cc + dCol
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const nIdx = nr * 8 + nc
          const occ = occColors[nIdx]
          if (nIdx === targetIdx) {
            return dist + 1 + (occ === color ? 1 : 0)
          }
          if (occ === color) break
          if (!visited[nIdx]) {
            visited[nIdx] = 1
            queueIdx[tail] = nIdx
            queueDist[tail] = dist + 1
            tail++
          }
          if (occ !== null) break
          nr += dRow
          nc += dCol
        }
      }
    }
  }

  return 7
}

/**
 * Estimates total moves needed for `forColor` (or both sides if omitted) to place
 * remaining unmatched target specs via greedy minimum BFS distance assignment.
 */
function estimateTargetDistance(
  chess: Chess,
  targetMode: TargetMode,
  targetSpecs: TargetCellSpec[],
  forColor?: Color
): number {
  const board = chess.board()
  const occColors: (Color | null)[] = new Array(64).fill(null)
  const piecesByColor: Record<Color, Array<{ idx: number; type: PieceSymbol; isLight: boolean }>> = {
    w: [],
    b: [],
  }

  for (let r = 0; r < 8; r++) {
    const rank = 8 - r
    const row = board[r]
    for (let c = 0; c < 8; c++) {
      const cell = row[c]
      if (!cell) continue
      const idx = r * 8 + c
      occColors[idx] = cell.color
      piecesByColor[cell.color].push({
        idx,
        type: cell.type,
        isLight: (c + rank) % 2 === 0,
      })
    }
  }

  const isLit = targetMode === 'lit-cells'
  const colors: Color[] = forColor ? [forColor] : ['w', 'b']
  let grandTotal = 0

  for (const color of colors) {
    const specs = targetSpecs.filter((s) => s.color === color)
    if (specs.length === 0) continue

    const locked = new Set<number>()
    const unmatched: Array<{ idx: number; piece?: PieceSymbol; isLight: boolean }> = []

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i]
      const { idx, isLight } = sqToIdx(spec.square)
      const cell = board[Math.floor(idx / 8)][idx % 8]
      const matched =
        Boolean(cell) &&
        cell!.color === color &&
        (isLit || (spec.piece !== undefined && cell!.type === spec.piece))
      if (matched) locked.add(idx)
      else unmatched.push({ idx, piece: spec.piece, isLight })
    }

    if (unmatched.length === 0) continue
    const unlocked = piecesByColor[color].filter((p) => !locked.has(p.idx))
    const pairs: Array<{ si: number; pi: number; dist: number }> = []

    for (let si = 0; si < unmatched.length; si++) {
      const u = unmatched[si]
      for (let pi = 0; pi < unlocked.length; pi++) {
        const p = unlocked[pi]
        if (!isLit && u.piece && p.type !== u.piece) continue
        if (p.type === 'b' && p.isLight !== u.isLight) continue
        const dist = pieceStepDistance(occColors, p.idx, p.type, color, u.idx)
        pairs.push({ si, pi, dist })
      }
    }

    pairs.sort((a, b) => a.dist - b.dist)
    const usedS = new Uint8Array(unmatched.length)
    const usedP = new Uint8Array(unlocked.length)
    let assigned = 0
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i]
      if (usedS[pair.si] || usedP[pair.pi]) continue
      usedS[pair.si] = 1
      usedP[pair.pi] = 1
      grandTotal += pair.dist
      assigned++
    }
    grandTotal += (unmatched.length - assigned) * 7
  }

  return grandTotal
}

function getCheapestLegalAttackerValue(
  chess: Chess,
  targetSq: Square,
  attackingColor: Color
): { attacked: boolean; cheapestValue: number; attackerCount: number } {
  const attackers = chess.attackers(targetSq, attackingColor)
  if (attackers.length === 0) {
    return { attacked: false, cheapestValue: Infinity, attackerCount: 0 }
  }
  // If attackingColor is the side to move, verify legality (pins/check) using targeted per-piece move gen
  const checkLegality = chess.turn() === attackingColor
  let cheapest = Infinity
  let count = 0
  for (let i = 0; i < attackers.length; i++) {
    const aSq = attackers[i]
    if (checkLegality) {
      const moves = chess.moves({ square: aSq, verbose: true })
      if (!moves.some((m) => m.to === targetSq)) continue
    }
    const piece = chess.get(aSq)
    if (!piece) continue
    count++
    const val = PIECE_VALUE[piece.type]
    if (val < cheapest) cheapest = val
  }
  return {
    attacked: count > 0,
    cheapestValue: cheapest,
    attackerCount: count,
  }
}

function moveKey(m: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`
}

function fenPositionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ')
}

/**
 * Guided hint & Cooperative AI move selector (used in Quick Play, Daily, Academy,
 * Creator Studio, and 2P Co-op Mentor/Partner AI).
 * - Follows exact blueprint prefix or valid transpositions when available.
 * - Off-script: uses in-place move/undo with BFS formation distance, feasibility
 *   preservation, premature-mate guards, and repetition avoidance.
 */
export function getNextGuidedHint(
  chess: Chess,
  puzzle: BlueprintPuzzle,
  moveHistorySan: string[]
): GuidedHint | null {
  if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves() || chess.isThreefoldRepetition()) {
    return null
  }
  const legal = chess.moves({ verbose: true })
  if (legal.length === 0) return null

  const turn = chess.turn()
  const opp: Color = turn === 'w' ? 'b' : 'w'

  // 1. Exact par-prefix fast path
  const isOnParPrefix =
    moveHistorySan.length < puzzle.solutionSan.length &&
    moveHistorySan.every((san, idx) => san === puzzle.solutionSan[idx])
  if (isOnParPrefix) {
    const targetSan = puzzle.solutionSan[moveHistorySan.length]
    const match = legal.find((m) => m.san === targetSan)
    if (match) {
      return {
        moveSan: match.san,
        from: match.from,
        to: match.to,
        promotion: match.promotion,
        reason: `Blueprint Step ${moveHistorySan.length + 1} of ${puzzle.solutionSan.length}: Move ${match.color === 'w' ? 'White' : 'Black'}'s ${describePiece(match.piece)} from ${match.from} to ${match.to}.`,
        recommendRewind: false,
      }
    }
  }

  // 2. Check whether target is still feasible from current board
  const feasibility = checkTargetFeasibility(
    chess,
    puzzle.targetMode,
    puzzle.targetSpecs,
    puzzle.targetFen
  )
  if (!feasibility.feasible) {
    return {
      moveSan: '',
      from: legal[0].from,
      to: legal[0].to,
      reason: `Recovery Hint: ${feasibility.reason ?? 'A piece changed irreversibly.'} Click "Step-Back Rewind" to undo cleanly!`,
      recommendRewind: true,
    }
  }

  // 3. Build transposition-aware remaining solution move pool + repetition counts in a single replay
  const solMovesByColor: Record<Color, string[]> = { w: [], b: [] }
  const solChess = new Chess()
  for (let i = 0; i < puzzle.solutionSan.length; i++) {
    try {
      const m = solChess.move(puzzle.solutionSan[i])
      if (!m) break
      solMovesByColor[m.color].push(moveKey(m))
    } catch {
      break
    }
  }

  const posCounts = new Map<string, number>()
  const histChess = new Chess()
  posCounts.set(fenPositionKey(histChess.fen()), 1)
  let deviated = false
  for (let i = 0; i < moveHistorySan.length; i++) {
    try {
      const pm = histChess.move(moveHistorySan[i])
      if (!pm) break
      const pk = fenPositionKey(histChess.fen())
      posCounts.set(pk, (posCounts.get(pk) ?? 0) + 1)
      const k = moveKey(pm)
      const idx = solMovesByColor[pm.color].indexOf(k)
      if (idx === -1) deviated = true
      else solMovesByColor[pm.color].splice(idx, 1)
    } catch {
      break
    }
  }

  const remainingForTurn = new Set(solMovesByColor[turn])
  const work = new Chess(chess.fen())

  // If still on a valid transposition (!deviated), take the first legal remaining blueprint move that keeps feasibility
  if (!deviated && remainingForTurn.size > 0) {
    for (let i = 0; i < legal.length; i++) {
      const m = legal[i]
      if (!remainingForTurn.has(moveKey(m))) continue
      work.move(m)
      let ok = false
      let winsNow = false
      try {
        winsNow = evaluateTargetMatch(
          work,
          puzzle.targetFen,
          puzzle.targetMode,
          puzzle.targetSpecs
        ).isComplete
        ok =
          winsNow ||
          (!m.san.includes('#') &&
            checkTargetFeasibility(
              work,
              puzzle.targetMode,
              puzzle.targetSpecs,
              puzzle.targetFen
            ).feasible)
      } finally {
        work.undo()
      }
      if (ok) {
        return {
          moveSan: m.san,
          from: m.from,
          to: m.to,
          promotion: m.promotion,
          reason: winsNow
            ? `Winning Move! Moving ${describePiece(m.piece)} to ${m.to} completes the target board!`
            : `Blueprint Step: Move ${m.color === 'w' ? 'White' : 'Black'}'s ${describePiece(m.piece)} from ${m.from} to ${m.to}.`,
          recommendRewind: false,
        }
      }
    }
  }

  // 4. In-place heuristic search combining matched targets, BFS distance, blueprint alignment & safety
  const currentEval = evaluateTargetMatch(
    work,
    puzzle.targetFen,
    puzzle.targetMode,
    puzzle.targetSpecs
  )
  const curDist = estimateTargetDistance(work, puzzle.targetMode, puzzle.targetSpecs)

  let bestMove: Move | null = null
  let bestScore = -Infinity

  for (let i = 0; i < legal.length; i++) {
    const m = legal[i]
    work.move(m)
    try {
      const nextEval = evaluateTargetMatch(
        work,
        puzzle.targetFen,
        puzzle.targetMode,
        puzzle.targetSpecs
      )
      if (nextEval.isComplete) {
        return {
          moveSan: m.san,
          from: m.from,
          to: m.to,
          promotion: m.promotion,
          reason: `Winning Move! Moving ${describePiece(m.piece)} to ${m.to} completes the target board!`,
          recommendRewind: false,
        }
      }

      const nextPosCount = posCounts.get(fenPositionKey(work.fen())) ?? 0
      if (
        m.san.includes('#') ||
        work.isInsufficientMaterial() ||
        work.isDrawByFiftyMoves() ||
        nextPosCount >= 2
      ) {
        continue
      }

      const stillFeasible = checkTargetFeasibility(
        work,
        puzzle.targetMode,
        puzzle.targetSpecs,
        puzzle.targetFen
      ).feasible
      if (!stillFeasible) continue

      const nextDist = estimateTargetDistance(work, puzzle.targetMode, puzzle.targetSpecs)
      const distGain = curDist - nextDist
      const proxGain = nextEval.proximityPoints - currentEval.proximityPoints

      let score = proxGain * 2.2 + distGain * 140
      if (remainingForTurn.has(moveKey(m))) score += 80
      if (m.captured) score -= 25

      // Avoid hanging own piece unnecessarily or repeating prior positions
      const oppThreat = getCheapestLegalAttackerValue(work, m.to, opp)
      if (oppThreat.attacked) {
        const defenders = work.attackers(m.to, turn).length
        if (defenders === 0 || oppThreat.cheapestValue < PIECE_VALUE[m.piece]) {
          score -= 45
        }
      }
      if (nextPosCount >= 1) {
        score -= 350
      }
      if (score > bestScore && !m.san.includes('+') && work.isStalemate()) {
        continue
      }

      if (score > bestScore) {
        bestScore = score
        bestMove = m
      }
    } finally {
      work.undo()
    }
  }

  if (!bestMove) {
    return {
      moveSan: '',
      from: legal[0].from,
      to: legal[0].to,
      reason:
        'No safe move keeps the blueprint reachable — click "Step-Back Rewind" to try a cleaner line.',
      recommendRewind: true,
    }
  }

  return {
    moveSan: bestMove.san,
    from: bestMove.from,
    to: bestMove.to,
    promotion: bestMove.promotion,
    reason: `Suggested Move: ${bestMove.color === 'w' ? 'White' : 'Black'}'s ${describePiece(bestMove.piece)} ${bestMove.from} → ${bestMove.to} keeps your board recoverable and moves closer to the blueprint.`,
    recommendRewind: false,
  }
}

/**
 * Smart 1v1 Sabotage AI:
 * - Balances advancing its own target cells (via BFS distance + target lock-in)
 *   AND actively obstructing the opponent's blueprint (forcing penalties & re-rolls)
 * - Understands the universal Checkmate-by-Points rule (never delivers mate while losing on points)
 * - Avoids senseless hanging blunders and protects pieces needed for its own blueprint
 */
export function chooseSabotageBotMove(
  chess: Chess,
  botState: SideSabotageState,
  humanState: SideSabotageState,
  targetMode: TargetMode,
  positionCounts?: Map<string, number>
): Move | null {
  const legal = chess.moves({ verbose: true })
  if (legal.length === 0) return null

  const botColor: Color = botState.color
  const humanColor: Color = humanState.color
  const work = new Chess(chess.fen())

  // Preserve real threefold-repetition history even when cloning via FEN
  let priorCounts = positionCounts
  if (!priorCounts) {
    const hist = chess.history()
    if (hist.length > 0) {
      priorCounts = new Map<string, number>()
      const replay = new Chess()
      priorCounts.set(fenPositionKey(replay.fen()), 1)
      for (let i = 0; i < hist.length; i++) {
        try {
          const mv = replay.move(hist[i])
          if (!mv) break
          const pk = fenPositionKey(replay.fen())
          priorCounts.set(pk, (priorCounts.get(pk) ?? 0) + 1)
        } catch {
          break
        }
      }
    }
  }

  const curBotEval = evaluateTargetMatch(work, '', targetMode, botState.targetSpecs, botColor)
  const curHumanEval = evaluateTargetMatch(
    work,
    '',
    targetMode,
    humanState.targetSpecs,
    humanColor
  )
  const curBotDist = estimateTargetDistance(work, targetMode, botState.targetSpecs, botColor)
  const curHumanDist = estimateTargetDistance(work, targetMode, humanState.targetSpecs, humanColor)

  const botTargetSqSet = new Set<Square>(botState.targetSpecs.map((s) => s.square))
  const botMatchedSet = new Set<Square>(curBotEval.matchedSquares)
  const humanTargetSqSet = new Set<Square>(humanState.targetSpecs.map((s) => s.square))
  const humanMatchedSet = new Set<Square>(curHumanEval.matchedSquares)

  // Map required non-pawn counts so we know which bot pieces are irreplaceable for its own targets
  const botReqPieceTypes = new Set<PieceSymbol>()
  for (let i = 0; i < botState.targetSpecs.length; i++) {
    const p = botState.targetSpecs[i].piece
    if (p) botReqPieceTypes.add(p)
  }

  let bestMove = legal[0]
  let bestUtility = -Infinity

  for (let i = 0; i < legal.length; i++) {
    const m = legal[i]
    work.move(m)
    try {
      const nextBotEval = evaluateTargetMatch(work, '', targetMode, botState.targetSpecs, botColor)
      const nextHumanEval = evaluateTargetMatch(
        work,
        '',
        targetMode,
        humanState.targetSpecs,
        humanColor
      )

      const botProjectedFinal =
        nextBotEval.proximityPoints +
        (nextBotEval.isComplete ? 500 : 0) -
        botState.penaltyPoints
      const humanProjectedFinal =
        nextHumanEval.proximityPoints - humanState.penaltyPoints

      // 1. Instant winning completion when ahead on Net Points
      if (nextBotEval.isComplete && botProjectedFinal > humanProjectedFinal) {
        return m
      }

      // 2. Checkmate-by-Points awareness: ONLY checkmate if Bot is winning on Net Points!
      if (m.san.includes('#')) {
        const mateUtility = botProjectedFinal > humanProjectedFinal ? 50000 : -50000
        if (mateUtility > bestUtility) {
          bestUtility = mateUtility
          bestMove = m
        }
        continue
      }

      // 3. Draw/Stalemate awareness based on current Net Points lead
      const isThreefold =
        (priorCounts ? (priorCounts.get(fenPositionKey(work.fen())) ?? 0) >= 2 : false) ||
        work.isThreefoldRepetition()
      const isDrawish =
        work.isInsufficientMaterial() ||
        work.isDrawByFiftyMoves() ||
        isThreefold
      if (isDrawish) {
        const drawUtility = botProjectedFinal > humanProjectedFinal ? 400 : -600
        if (drawUtility > bestUtility) {
          bestUtility = drawUtility
          bestMove = m
        }
        continue
      }

      // 4. Feasibility checks for both sides
      const botFeasible = checkTargetFeasibility(
        work,
        targetMode,
        botState.targetSpecs,
        undefined,
        botColor,
        { allowPromotionRecovery: false }
      ).feasible
      const humanFeasible = checkTargetFeasibility(
        work,
        targetMode,
        humanState.targetSpecs,
        undefined,
        humanColor
      ).feasible

      // 5. Distance progress for own formation + disruption of opponent's formation
      const nextBotDist = estimateTargetDistance(work, targetMode, botState.targetSpecs, botColor)
      const nextHumanDist = estimateTargetDistance(work, targetMode, humanState.targetSpecs, humanColor)
      const botDistGain = curBotDist - nextBotDist
      const humanDistDelay = nextHumanDist - curHumanDist

      let utility = 0
      utility += (nextBotEval.proximityPoints - curBotEval.proximityPoints) * 1.6
      utility += (curHumanEval.proximityPoints - nextHumanEval.proximityPoints) * 1.1
      utility += botDistGain * 85
      utility += humanDistDelay * 35

      // Huge bonus for breaking human's blueprint (forces -150/-300/... penalty + re-roll!)
      if (!humanFeasible) utility += 380

      // Avoid self-sabotage unless strictly forced
      if (!botFeasible) utility -= 520

      // Tactical safety: evaluate if moved piece can be legally captured by human on `m.to`
      const threat = getCheapestLegalAttackerValue(work, m.to, humanColor)
      const defenders = work.attackers(m.to, botColor).length
      const movedVal = PIECE_VALUE[m.piece]
      const capturedVal = m.captured ? PIECE_VALUE[m.captured] : 0
      const isHanging = threat.attacked && defenders === 0
      const isBadTrade = threat.attacked && threat.cheapestValue < movedVal

      // Extra check: if human captures our piece on `m.to`, would it break OUR blueprint?
      let hangsCriticalBlueprintPiece = false
      if (threat.attacked && botFeasible) {
        const neededPiece = targetMode === 'lit-cells' || botReqPieceTypes.has(m.piece)
        if (neededPiece && (isHanging || isBadTrade)) {
          hangsCriticalBlueprintPiece = true
        }
      }

      if (m.captured) {
        if (!threat.attacked) {
          // Clean free capture!
          utility += capturedVal * 42
        } else {
          // Trade evaluation
          const netTrade = capturedVal - movedVal
          if (netTrade >= 0) {
            utility += 25 + netTrade * 30
          } else if (!humanFeasible) {
            // Sacrificing minor material to force a -150+ opponent obstruction penalty can still be worth it
            utility += netTrade * 18
          } else {
            utility += netTrade * 45
          }
        }
      } else {
        // Non-capturing move safety penalty (prevents senseless hanging blunders!)
        if (isHanging) {
          utility -= movedVal * 65 + (hangsCriticalBlueprintPiece ? 140 : 0)
        } else if (isBadTrade) {
          utility -= (movedVal - threat.cheapestValue) * 55 + (hangsCriticalBlueprintPiece ? 110 : 0)
        }
      }

      // Bonus for safely locking onto an unmatched own target square
      if (botTargetSqSet.has(m.to) && !botMatchedSet.has(m.to) && !isHanging && !isBadTrade) {
        utility += 95
      }
      // Avoid vacating an already-matched own target square unless it wins/obstructs decisively
      if (botMatchedSet.has(m.from) && !botTargetSqSet.has(m.to) && humanFeasible) {
        utility -= 80
      }

      // Smart active obstruction: safely squat on human's open target square
      if (humanTargetSqSet.has(m.to) && !humanMatchedSet.has(m.to) && !isHanging && !isBadTrade) {
        utility += 70
      }

      // Threaten human's already-matched target pieces (forces them to defend or lose targets)
      for (const hSq of humanMatchedSet) {
        if (work.isAttacked(hSq, botColor) && !work.isAttacked(hSq, humanColor)) {
          utility += 35
        }
      }

      // Mild positional tiebreakers: develop minor pieces & control center
      if ((m.piece === 'n' || m.piece === 'b') && !isHanging && !isBadTrade) {
        utility += 12
      }
      if (m.san.includes('+') && !isHanging && !isBadTrade) {
        utility += 14
      }

      // Guard against walking into a 1-ply opponent checkmate when trailing on points
      if (utility > bestUtility && botProjectedFinal <= humanProjectedFinal) {
        const humanMoves = work.moves({ verbose: true })
        if (humanMoves.length === 0) {
          // Stalemate when behind/tied on points
          utility = botProjectedFinal > humanProjectedFinal ? 400 : -600
        } else if (humanMoves.some((hm) => hm.san.includes('#'))) {
          utility -= 900
        }
      }

      if (utility > bestUtility) {
        bestUtility = utility
        bestMove = m
      }
    } finally {
      work.undo()
    }
  }

  return bestMove
}

/** Alias for `chooseSabotageBotMove` */
export const pickSabotageBotMove = chooseSabotageBotMove

function describePiece(p: PieceSymbol): string {
  switch (p) {
    case 'p':
      return 'Pawn'
    case 'n':
      return 'Knight'
    case 'b':
      return 'Bishop'
    case 'r':
      return 'Rook'
    case 'q':
      return 'Queen'
    case 'k':
      return 'King'
  }
}
