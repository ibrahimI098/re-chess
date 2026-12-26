import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import {
  REAL_CHESS_BLUEPRINTS,
  type RealChessLine,
} from '../data/realChessLibrary'
import type {
  BlueprintPuzzle,
  DifficultyTier,
  TargetCellSpec,
  TargetMode,
} from '../types/game'
import { createSeededRng } from './seededRandom'
import {
  checkTargetFeasibility,
  evaluateTargetMatch,
  mirrorSquareVertically,
} from './scoringAndFeasibility'

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}

function listOccupiedCells(
  chess: Chess
): Array<{ square: Square; piece: PieceSymbol; color: Color }> {
  const res: Array<{ square: Square; piece: PieceSymbol; color: Color }> = []
  const board = chess.board()
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c]
      if (!cell) continue
      res.push({
        square: `${FILES[c]}${8 - r}` as Square,
        piece: cell.type,
        color: cell.color,
      })
    }
  }
  return res
}

function buildCoachingNotes(
  line: RealChessLine,
  moved: Array<{ square: Square; piece: PieceSymbol; color: Color }>
): string[] {
  const notes: string[] = [line.strategySummary]
  if (moved.length > 0) {
    const sample = moved[0]
    notes.push(
      `Key landmark: place ${sample.color === 'w' ? 'White' : 'Black'}'s ${PIECE_NAMES[sample.piece]} on ${sample.square}.`
    )
  }
  notes.push(
    line.forgiving
      ? 'This classical setup is forgiving — extra minor-piece maneuvers stay recoverable.'
      : 'Sharp tactical blueprint — watch pawn advances and captures carefully!'
  )
  return notes
}

/**
 * Builds a verified BlueprintPuzzle directly from a real chess SAN move sequence.
 */
export function buildBlueprintFromMoves(options: {
  id: string
  seed: string
  movesSan: string[]
  targetMode: TargetMode
  title: string
  subtitle?: string
  eco?: string
  openingName?: string
  eraOrPlayers?: string
  strategySummary?: string
  forgiving?: boolean
  difficulty?: DifficultyTier
}): BlueprintPuzzle {
  const {
    id,
    seed,
    movesSan,
    targetMode,
    title,
    subtitle,
    eco,
    openingName,
    eraOrPlayers,
    strategySummary,
    forgiving = true,
    difficulty,
  } = options

  const initial = new Chess()
  const chess = new Chess()
  const playedSan: string[] = []
  const pieceActivity = new Map<
    string,
    { hops: number; lastPly: number; capturedOrCastled: boolean }
  >()

  for (const san of movesSan) {
    try {
      const move = chess.move(san)
      if (!move) break
      const plyIndex = playedSan.length
      playedSan.push(move.san)

      const prior = pieceActivity.get(move.from) ?? {
        hops: 0,
        lastPly: -1,
        capturedOrCastled: false,
      }
      pieceActivity.delete(move.from)
      pieceActivity.set(move.to, {
        hops: prior.hops + 1,
        lastPly: plyIndex,
        capturedOrCastled:
          prior.capturedOrCastled ||
          Boolean(move.captured) ||
          move.flags.includes('k') ||
          move.flags.includes('q'),
      })

      if (move.flags.includes('k')) {
        const rookFrom = move.color === 'w' ? 'h1' : 'h8'
        const rookTo = move.color === 'w' ? 'f1' : 'f8'
        const rookPrior = pieceActivity.get(rookFrom) ?? {
          hops: 0,
          lastPly: -1,
          capturedOrCastled: false,
        }
        pieceActivity.delete(rookFrom)
        pieceActivity.set(rookTo, {
          hops: rookPrior.hops + 1,
          lastPly: plyIndex,
          capturedOrCastled: true,
        })
      } else if (move.flags.includes('q')) {
        const rookFrom = move.color === 'w' ? 'a1' : 'a8'
        const rookTo = move.color === 'w' ? 'd1' : 'd8'
        const rookPrior = pieceActivity.get(rookFrom) ?? {
          hops: 0,
          lastPly: -1,
          capturedOrCastled: false,
        }
        pieceActivity.delete(rookFrom)
        pieceActivity.set(rookTo, {
          hops: rookPrior.hops + 1,
          lastPly: plyIndex,
          capturedOrCastled: true,
        })
      }
    } catch {
      break
    }
  }

  const occupied = listOccupiedCells(chess)
  const movedCells = occupied.filter((cell) => {
    const startCell = initial.get(cell.square)
    return !startCell || startCell.type !== cell.piece || startCell.color !== cell.color
  })

  let targetSpecs: TargetCellSpec[]
  if (targetMode === 'full-board') {
    targetSpecs = occupied.map((c) => ({
      square: c.square,
      piece: c.piece,
      color: c.color,
    }))
  } else {
    const pool = movedCells.length >= 2 ? movedCells : occupied
    const rankCells = (cells: typeof occupied) =>
      cells
        .map((cell) => {
          const act = pieceActivity.get(cell.square)
          return {
            cell,
            capturedOrCastled: act?.capturedOrCastled ? 1 : 0,
            hops: act?.hops ?? 0,
            lastPly: act?.lastPly ?? -1,
          }
        })
        .sort(
          (a, b) =>
            b.capturedOrCastled - a.capturedOrCastled ||
            b.hops - a.hops ||
            b.lastPly - a.lastPly
        )
        .map((entry) => entry.cell)

    const whitePool = rankCells(pool.filter((c) => c.color === 'w'))
    const blackPool = rankCells(pool.filter((c) => c.color === 'b'))
    const interleaved: typeof occupied = []
    const maxSide = Math.max(whitePool.length, blackPool.length)
    for (let i = 0; i < maxSide; i++) {
      if (i < whitePool.length) interleaved.push(whitePool[i])
      if (i < blackPool.length) interleaved.push(blackPool[i])
    }

    const desired =
      playedSan.length <= 6
        ? Math.min(interleaved.length, Math.max(2, Math.min(6, Math.ceil(playedSan.length * 0.7))))
        : Math.min(interleaved.length, Math.max(6, Math.min(14, Math.ceil(playedSan.length * 0.65))))

    targetSpecs = interleaved.slice(0, desired).map((c) =>
      targetMode === 'lit-cells'
        ? { square: c.square, color: c.color }
        : { square: c.square, piece: c.piece, color: c.color }
    )
  }

  return {
    id,
    title,
    subtitle,
    seed,
    targetFen: chess.fen(),
    targetMode,
    targetSpecs,
    parMoves: playedSan.length,
    solutionSan: playedSan,
    forgiving,
    difficulty,
    eco,
    openingName,
    eraOrPlayers,
    strategySummary,
  }
}

export function buildBlueprintFromRealLine(
  line: RealChessLine,
  plyCount: number,
  targetMode: TargetMode,
  options?: {
    id?: string
    seed?: string
    title?: string
    subtitle?: string
    difficulty?: DifficultyTier
    forgiving?: boolean
  }
): BlueprintPuzzle {
  const safePlies = Math.max(2, Math.min(line.movesSan.length, plyCount))
  const sliced = line.movesSan.slice(0, safePlies)
  const initial = new Chess()
  const finalBoard = new Chess()
  for (const san of sliced) {
    finalBoard.move(san)
  }
  const movedCells = listOccupiedCells(finalBoard).filter((cell) => {
    const s = initial.get(cell.square)
    return !s || s.type !== cell.piece || s.color !== cell.color
  })

  const puzzle = buildBlueprintFromMoves({
    id: options?.id ?? `${line.id}-${targetMode}-${safePlies}`,
    seed: options?.seed ?? line.id,
    movesSan: sliced,
    targetMode,
    title: options?.title ?? line.name,
    subtitle: options?.subtitle ?? `${line.eco} · ${line.eraOrPlayers}`,
    eco: line.eco,
    openingName: line.name,
    eraOrPlayers: line.eraOrPlayers,
    strategySummary: line.strategySummary,
    forgiving: options?.forgiving ?? (safePlies <= 6 ? true : line.forgiving),
    difficulty: options?.difficulty,
  })

  return {
    ...puzzle,
    coachingNotes: buildCoachingNotes(line, movedCells),
  }
}

export interface GenerateBlueprintOptions {
  seed: string
  plyCount: number
  targetMode: TargetMode
  forgiving?: boolean
  title?: string
  subtitle?: string
  difficulty?: DifficultyTier
  preferredLineId?: string
}

/**
 * Selects a real, verified chess opening or historical master game deterministically from `seed`
 * so players NEVER play random useless boards.
 */
export function generateBlueprint(options: GenerateBlueprintOptions): BlueprintPuzzle {
  const {
    seed,
    plyCount,
    targetMode,
    forgiving,
    title,
    subtitle,
    difficulty,
    preferredLineId,
  } = options

  if (preferredLineId) {
    const exact = REAL_CHESS_BLUEPRINTS.find((l) => l.id === preferredLineId)
    if (exact) {
      return buildBlueprintFromRealLine(exact, plyCount, targetMode, {
        seed,
        title,
        subtitle,
        difficulty,
        forgiving,
      })
    }
  }

  const rng = createSeededRng(`${seed}-${plyCount}-${targetMode}`)

  // Filter real lines suitable for requested tier, depth & forgiving preference
  const filterEligible = (minLen: number) =>
    REAL_CHESS_BLUEPRINTS.filter((line) => {
      if (line.movesSan.length < minLen) return false
      if (difficulty === 'starter') return line.worldIndex <= 2
      if (difficulty === 'casual') return line.worldIndex >= 2 && line.worldIndex <= 4
      if (difficulty === 'tactical') return line.worldIndex >= 4 && line.worldIndex <= 6
      if (difficulty === 'architect') return line.worldIndex >= 6 && line.worldIndex <= 8
      if (difficulty === 'grandmaster') return line.worldIndex >= 7
      if (forgiving === true && plyCount <= 6) return line.worldIndex <= 5
      if (forgiving === false && plyCount >= 10) return line.worldIndex >= 4
      return true
    })

  const exactEligible = filterEligible(plyCount)
  const eligible =
    exactEligible.length > 0 ? exactEligible : filterEligible(Math.min(plyCount, 8))

  const pool = eligible.length > 0 ? eligible : REAL_CHESS_BLUEPRINTS

  // Try deterministic selection and verify it is non-trivial at move 0 with balanced landmarks per side
  const minPerSide = plyCount >= 9 ? 3 : plyCount >= 5 ? 2 : 1
  let firstValidFallback: BlueprintPuzzle | null = null
  const startIdx = Math.floor(rng() * pool.length)
  for (let offset = 0; offset < pool.length; offset++) {
    const candidate = pool[(startIdx + offset) % pool.length]
    const built = buildBlueprintFromRealLine(candidate, plyCount, targetMode, {
      id: `${seed}-${targetMode}-${plyCount}`,
      seed,
      title,
      subtitle,
      difficulty,
      forgiving,
    })
    const evalStart = evaluateTargetMatch(
      new Chess(),
      built.targetFen,
      built.targetMode,
      built.targetSpecs
    )
    if (!evalStart.isComplete && built.solutionSan.length > 0) {
      if (!firstValidFallback) firstValidFallback = built
      const wCount = built.targetSpecs.filter((s) => s.color === 'w').length
      const bCount = built.targetSpecs.filter((s) => s.color === 'b').length
      if (wCount >= minPerSide && bCount >= minPerSide) {
        return built
      }
    }
  }

  if (firstValidFallback) return firstValidFallback

  return buildBlueprintFromRealLine(REAL_CHESS_BLUEPRINTS[0], plyCount, targetMode, {
    id: `${seed}-${targetMode}-${plyCount}`,
    seed,
    title,
    subtitle,
    difficulty,
    forgiving,
  })
}

/**
 * Generates 100%-symmetric targets for 1v1 Sabotage (0% luck) from real classical formations:
 * White gets 3-4 reachable targets; Black gets the exact vertical mirror.
 */
export function generateSymmetricSabotageTargets(
  seed: string,
  targetMode: TargetMode
): {
  whiteSpecs: TargetCellSpec[]
  blackSpecs: TargetCellSpec[]
  formationName: string
  formationIdea: string
} {
  const rng = createSeededRng(`sabotage-sym-${seed}-${targetMode}`)

  const templates: Array<{
    name: string
    idea: string
    specs: Array<{ square: Square; piece: PieceSymbol }>
  }> = [
    {
      name: 'Italian Classical Outpost',
      idea: 'Develop the Light-Squared Bishop to c4, Kingside Knight to f3, and stake out d4.',
      specs: [
        { square: 'c4', piece: 'b' },
        { square: 'f3', piece: 'n' },
        { square: 'd4', piece: 'p' },
      ],
    },
    {
      name: 'Four Knights Central Clamp',
      idea: 'Activate both Knights to c3 & f3 alongside a central e4 pawn and active Bishop.',
      specs: [
        { square: 'c3', piece: 'n' },
        { square: 'f3', piece: 'n' },
        { square: 'e4', piece: 'p' },
        { square: 'b5', piece: 'b' },
      ],
    },
    {
      name: 'London System Wedge',
      idea: 'Deploy the dark-squared Bishop outside the pawn chain to f4 with d4 & e3.',
      specs: [
        { square: 'f4', piece: 'b' },
        { square: 'd4', piece: 'p' },
        { square: 'e3', piece: 'p' },
        { square: 'f3', piece: 'n' },
      ],
    },
    {
      name: "Queen's Gambit Structure",
      idea: 'Control the dark central squares with c4+d4 pawns backed by the c3 Knight.',
      specs: [
        { square: 'd4', piece: 'p' },
        { square: 'c4', piece: 'p' },
        { square: 'c3', piece: 'n' },
        { square: 'f3', piece: 'n' },
      ],
    },
    {
      name: 'Catalan Long Diagonal',
      idea: 'Fianchetto the Bishop to g2 while building c4 pressure and f3 Knight support.',
      specs: [
        { square: 'g2', piece: 'b' },
        { square: 'f3', piece: 'n' },
        { square: 'c4', piece: 'p' },
        { square: 'c3', piece: 'n' },
      ],
    },
  ]

  const chosen = templates[Math.floor(rng() * templates.length)]
  const whiteSpecs: TargetCellSpec[] = chosen.specs.map((item) =>
    targetMode === 'lit-cells'
      ? { square: item.square, color: 'w' }
      : { square: item.square, piece: item.piece, color: 'w' }
  )

  const blackSpecs: TargetCellSpec[] = chosen.specs.map((item) =>
    targetMode === 'lit-cells'
      ? { square: mirrorSquareVertically(item.square), color: 'b' }
      : {
          square: mirrorSquareVertically(item.square),
          piece: item.piece,
          color: 'b',
        }
  )

  const start = new Chess()
  if (
    checkTargetFeasibility(start, targetMode, whiteSpecs, undefined, 'w').feasible &&
    checkTargetFeasibility(start, targetMode, blackSpecs, undefined, 'b').feasible
  ) {
    return {
      whiteSpecs,
      blackSpecs,
      formationName: chosen.name,
      formationIdea: chosen.idea,
    }
  }

  return {
    whiteSpecs: [
      { square: 'c4', piece: targetMode === 'lit-cells' ? undefined : 'b', color: 'w' },
      { square: 'f3', piece: targetMode === 'lit-cells' ? undefined : 'n', color: 'w' },
      { square: 'd4', piece: targetMode === 'lit-cells' ? undefined : 'p', color: 'w' },
    ],
    blackSpecs: [
      { square: 'c5', piece: targetMode === 'lit-cells' ? undefined : 'b', color: 'b' },
      { square: 'f6', piece: targetMode === 'lit-cells' ? undefined : 'n', color: 'b' },
      { square: 'd5', piece: targetMode === 'lit-cells' ? undefined : 'p', color: 'b' },
    ],
    formationName: 'Italian Classical Outpost',
    formationIdea: chosen.idea,
  }
}
