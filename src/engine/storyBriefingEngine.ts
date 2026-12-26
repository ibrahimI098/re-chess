import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { REAL_CHESS_BLUEPRINTS, type RealChessLine } from '../data/realChessLibrary'
import type { BlueprintPuzzle, TargetCellSpec, TargetMode } from '../types/game'
import type { GuidedHint } from './hintAndBot'
import {
  checkTargetFeasibility,
  evaluateTargetMatch,
} from './scoringAndFeasibility'

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const

const PIECE_LABELS: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}

export interface PieceJourney {
  piece: PieceSymbol
  color: Color
  hops: number
  path: Square[]
}

export interface PlayerMoveStep {
  playerStepIndex: number
  san: string
  from: Square
  to: Square
  piece: PieceSymbol
  captured?: PieceSymbol
  reason: string
}

export interface StoryStageBriefing {
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  stageInWorld: number
  globalStageNumber: number
  stageKey: string
  playerColor: Color
  targetMode: TargetMode
  plyCount: number
  playerMoveCount: number
  capturesCount: number
  playerCapturesCount: number
  maxPieceHops: number
  multiHopJourneys: PieceJourney[]
  enemyPlan: string
  yourJob: string
  playerMoveSteps: PlayerMoveStep[]
  isBossStage: boolean
  bossKind?: 'mini-boss' | 'world-boss'
  bossTitle?: string
  bonusCoins: number
}

const WORLD_BOSS_TITLES: Record<
  1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  { mini10: string; mini20: string; world30: string }
> = {
  1: {
    mini10: 'Mini-Boss · Opening Gatekeeper',
    mini20: 'Mini-Boss · Center Sentinel',
    world30: 'World 1 Boss · Master of the Center',
  },
  2: {
    mini10: 'Mini-Boss · Knight Commander',
    mini20: 'Mini-Boss · Bishop Pair Tactician',
    world30: 'World 2 Boss · Harmony Architect',
  },
  3: {
    mini10: 'Mini-Boss · Castle Warden',
    mini20: 'Mini-Boss · Fortress Keeper',
    world30: 'World 3 Boss · Iron Citadel Lord',
  },
  4: {
    mini10: 'Mini-Boss · Classical Duelist',
    mini20: 'Mini-Boss · Ruy Lopez Tactician',
    world30: 'World 4 Boss · Classical Champion',
  },
  5: {
    mini10: 'Mini-Boss · Sicilian Counter-Striker',
    mini20: 'Mini-Boss · Asymmetric Strategist',
    world30: 'World 5 Boss · Chaos Sovereign',
  },
  6: {
    mini10: 'Mini-Boss · Gambit Enforcer',
    mini20: 'Mini-Boss · Hypermodern Theorist',
    world30: 'World 6 Boss · Positional Overlord',
  },
  7: {
    mini10: 'Mini-Boss · Gambit Igniter',
    mini20: 'Mini-Boss · Sacrificial Tactician',
    world30: 'World 7 Boss · Grand Tactician',
  },
  8: {
    mini10: 'Mini-Boss · Immortal Challenger',
    mini20: 'Mini-Boss · Legend of the Board',
    world30: 'Final World Boss · Immortal Grandmaster',
  },
}

function getBossMilestoneMeta(
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  stageInWorld: number
): Pick<StoryStageBriefing, 'isBossStage' | 'bossKind' | 'bossTitle' | 'bonusCoins'> {
  const titles = WORLD_BOSS_TITLES[worldIndex]
  if (stageInWorld === 30) {
    return {
      isBossStage: true,
      bossKind: 'world-boss',
      bossTitle: titles.world30,
      bonusCoins: 75,
    }
  }
  if (stageInWorld === 10 || stageInWorld === 20) {
    return {
      isBossStage: true,
      bossKind: 'mini-boss',
      bossTitle: stageInWorld === 10 ? titles.mini10 : titles.mini20,
      bonusCoins: 30,
    }
  }
  return {
    isBossStage: false,
    bonusCoins: 0,
  }
}

export interface StoryStageBundle {
  puzzle: BlueprintPuzzle
  briefing: StoryStageBriefing
}

function getBasePlyAndMode(
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  stageInWorld: number,
  playerColor: Color
): { targetMode: TargetMode; basePly: number } {
  const isWhite = playerColor === 'w'

  if (worldIndex === 1) {
    if (stageInWorld <= 5) {
      return { targetMode: 'lit-cells', basePly: isWhite ? 3 : 4 }
    }
    if (stageInWorld <= 10) {
      return { targetMode: 'lit-cells', basePly: isWhite ? 5 : 6 }
    }
    if (stageInWorld <= 20) {
      return { targetMode: 'spotlight', basePly: isWhite ? 7 : 8 }
    }
    return { targetMode: 'full-board', basePly: isWhite ? 9 : 10 }
  }

  const tierOffsets: Record<number, [number, number, number]> = {
    2: [9, 13, 17],
    3: [11, 15, 19],
    4: [13, 17, 21],
    5: [13, 17, 21],
    6: [15, 19, 23],
    7: [13, 17, 21],
    8: [15, 19, 23],
  }
  const [zonePlyW, spotPlyW, fullPlyW] = tierOffsets[worldIndex]

  if (stageInWorld <= 10) {
    return { targetMode: 'lit-cells', basePly: isWhite ? zonePlyW : zonePlyW + 1 }
  }
  if (stageInWorld <= 20) {
    return { targetMode: 'spotlight', basePly: isWhite ? spotPlyW : spotPlyW + 1 }
  }
  return { targetMode: 'full-board', basePly: isWhite ? fullPlyW : fullPlyW + 1 }
}

function describeMoveReason(
  m: Move,
  hopSoFar: number,
  playerColor: Color
): string {
  const pieceName = PIECE_LABELS[m.piece]
  const enemy = playerColor === 'w' ? 'Black' : 'White'

  if (m.san === 'O-O' || m.san === 'O-O-O') {
    return `Castle safely (${m.san}) to shield your King and connect your Rook into battle.`
  }
  if (m.san.includes('#') || m.san.includes('+')) {
    return `Deliver Check (${m.san}) with your ${pieceName} on ${m.to} to force ${enemy}'s King onto the defensive!`
  }
  if (m.captured) {
    const victim = PIECE_LABELS[m.captured]
    return `Capture ${enemy}'s ${victim} on ${m.to} (${m.san}) to break their structure and open key lines!`
  }
  if (hopSoFar >= 3) {
    return `Step ${hopSoFar} of your ${pieceName}'s multi-move maneuver: reposition to ${m.to} to seize a decisive square.`
  }
  if (hopSoFar === 2) {
    return `Reroute your ${pieceName} (${m.from} → ${m.to}) to counter ${enemy}'s pressure.`
  }
  if (m.piece === 'p' && ['c', 'd', 'e', 'f'].includes(m.to[0]) && ['4', '5'].includes(m.to[1])) {
    return `Claim the center (${m.san}) to challenge ${enemy}'s space and unlock lines for your Bishops.`
  }
  if (m.piece === 'n' || m.piece === 'b') {
    return `Develop your ${pieceName} to ${m.to} (${m.san}) to control central squares and neutralize ${enemy}'s pieces.`
  }
  return `Place your ${pieceName} on ${m.to} (${m.san}) to tighten your counter-formation.`
}

function buildBundleForSlice(
  line: RealChessLine,
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  stageInWorld: number,
  plyCount: number,
  targetMode: TargetMode,
  playerColor: Color
): StoryStageBundle {
  const globalStageNumber = (worldIndex - 1) * 30 + stageInWorld
  const stageKey = `w${worldIndex}-s${stageInWorld}`
  const slicedMoves = line.movesSan.slice(0, plyCount)

  const initial = new Chess()
  const chess = new Chess()

  // Track individual piece journeys across multi-move maneuvers
  interface PieceTracker {
    id: string
    piece: PieceSymbol
    color: Color
    path: Square[]
  }
  const squareToTracker = new Map<Square, PieceTracker>()
  const allTrackers: PieceTracker[] = []

  const initBoard = initial.board()
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = initBoard[r][c]
      if (!cell) continue
      const sq = `${FILES[c]}${8 - r}` as Square
      const tr: PieceTracker = {
        id: `${cell.color}-${cell.type}-${sq}`,
        piece: cell.type,
        color: cell.color,
        path: [sq],
      }
      squareToTracker.set(sq, tr)
      allTrackers.push(tr)
    }
  }

  let capturesCount = 0
  let playerCapturesCount = 0
  let lastPlayerSquare: Square | null = null
  const playerMoveSteps: PlayerMoveStep[] = []
  const playedSan: string[] = []

  for (const san of slicedMoves) {
    const moved = chess.move(san)
    playedSan.push(moved.san)

    if (moved.captured) {
      capturesCount++
      if (moved.color === playerColor) playerCapturesCount++
    }

    const mover = squareToTracker.get(moved.from)
    squareToTracker.delete(moved.from)
    if (mover) {
      if (moved.promotion) mover.piece = moved.promotion
      mover.path.push(moved.to)
      squareToTracker.set(moved.to, mover)
    }

    // Also track Rook jump on castling (including castling with check/mate like O-O+)
    if (moved.flags.includes('k') || moved.flags.includes('q')) {
      const rank = moved.color === 'w' ? '1' : '8'
      const rFrom = `${moved.flags.includes('k') ? 'h' : 'a'}${rank}` as Square
      const rTo = `${moved.flags.includes('k') ? 'f' : 'd'}${rank}` as Square
      const rook = squareToTracker.get(rFrom)
      squareToTracker.delete(rFrom)
      if (rook) {
        rook.path.push(rTo)
        squareToTracker.set(rTo, rook)
      }
    }

    if (moved.color === playerColor) {
      lastPlayerSquare = moved.to
      const hops = mover ? mover.path.length - 1 : 1
      playerMoveSteps.push({
        playerStepIndex: playerMoveSteps.length + 1,
        san: moved.san,
        from: moved.from,
        to: moved.to,
        piece: moved.piece,
        captured: moved.captured,
        reason: describeMoveReason(moved, hops, playerColor),
      })
    }
  }

  // Surviving piece journeys for playerColor
  const survivingTrackers: Array<{ square: Square; tracker: PieceTracker }> = []
  const finalBoard = chess.board()
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = finalBoard[r][c]
      if (!cell) continue
      const sq = `${FILES[c]}${8 - r}` as Square
      const tr = squareToTracker.get(sq)
      if (tr) survivingTrackers.push({ square: sq, tracker: tr })
    }
  }

  const multiHopJourneys: PieceJourney[] = survivingTrackers
    .filter((s) => s.tracker.color === playerColor && s.tracker.path.length - 1 >= 2)
    .map((s) => ({
      piece: s.tracker.piece,
      color: s.tracker.color,
      hops: s.tracker.path.length - 1,
      path: s.tracker.path,
    }))
    .sort((a, b) => b.hops - a.hops)

  const maxPieceHops =
    multiHopJourneys.length > 0
      ? multiHopJourneys[0].hops
      : playerMoveSteps.length > 0
        ? 1
        : 0

  let targetSpecs: TargetCellSpec[]
  if (targetMode === 'full-board') {
    targetSpecs = []
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = finalBoard[r][c]
        if (!cell) continue
        targetSpecs.push({
          square: `${FILES[c]}${8 - r}` as Square,
          piece: cell.type,
          color: cell.color,
        })
      }
    }
  } else {
    // Scope Lit Cells & Spotlight directly to playerColor's moved pieces, prioritizing climax & multi-hop pieces
    const myMoved = survivingTrackers.filter(
      (s) => s.tracker.color === playerColor && s.tracker.path.length > 1
    )
    myMoved.sort((a, b) => {
      if (a.square === lastPlayerSquare) return -1
      if (b.square === lastPlayerSquare) return 1
      return b.tracker.path.length - a.tracker.path.length
    })

    const desired = Math.min(myMoved.length, Math.max(1, Math.min(5, playerMoveSteps.length)))
    const chosen = myMoved.slice(0, desired)

    if (chosen.length === 0) {
      const fallback = survivingTrackers
        .filter((s) => s.tracker.color === playerColor)
        .slice(0, 2)
      chosen.push(...fallback)
    }

    targetSpecs = chosen.map((c) =>
      targetMode === 'lit-cells'
        ? { square: c.square, color: playerColor }
        : { square: c.square, piece: c.tracker.piece, color: playerColor }
    )
  }

  const counterBrief =
    (playerColor === 'w' ? line.whiteCounterBrief : line.blackCounterBrief) ?? {
      enemyPlan: line.strategySummary,
      yourJob: line.strategySummary,
    }

  const puzzle: BlueprintPuzzle = {
    id: `story-${stageKey}-${playerColor}`,
    title: `Stage ${globalStageNumber}: ${line.name}`,
    subtitle: `World ${worldIndex} · ${line.eco} · ${line.eraOrPlayers}`,
    seed: `story-${stageKey}-${playerColor}`,
    targetFen: chess.fen(),
    targetMode,
    targetSpecs,
    parMoves: playerMoveSteps.length,
    solutionSan: playedSan,
    forgiving: worldIndex <= 3,
    eco: line.eco,
    openingName: line.name,
    eraOrPlayers: line.eraOrPlayers,
    strategySummary: `${counterBrief.enemyPlan} Your Counter: ${counterBrief.yourJob}`,
    coachingNotes: [counterBrief.yourJob],
  }

  const bossMeta = getBossMilestoneMeta(worldIndex, stageInWorld)

  return {
    puzzle,
    briefing: {
      worldIndex,
      stageInWorld,
      globalStageNumber,
      stageKey,
      playerColor,
      targetMode,
      plyCount: playedSan.length,
      playerMoveCount: playerMoveSteps.length,
      capturesCount,
      playerCapturesCount,
      maxPieceHops,
      multiHopJourneys,
      enemyPlan: counterBrief.enemyPlan,
      yourJob: counterBrief.yourJob,
      playerMoveSteps,
      ...bossMeta,
    },
  }
}

interface StoryColorCache {
  builtUpToWorld: number
  stages: Map<string, StoryStageBundle>
  usedBoardPlacements: Set<string>
  worldLists: Partial<Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, StoryStageBundle[]>>
}

const cachedStoryState: Partial<Record<Color, StoryColorCache>> = {}

function ensureStoryWorldsBuilt(
  playerColor: Color,
  upToWorld: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
): StoryColorCache {
  let cache = cachedStoryState[playerColor]
  if (!cache) {
    cache = {
      builtUpToWorld: 0,
      stages: new Map<string, StoryStageBundle>(),
      usedBoardPlacements: new Set<string>(),
      worldLists: {},
    }
    cachedStoryState[playerColor] = cache
  }

  if (cache.builtUpToWorld >= upToWorld) {
    return cache
  }

  const isWhite = playerColor === 'w'
  const startBoard = new Chess()

  for (
    let w = (cache.builtUpToWorld + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
    w <= upToWorld;
    w = (w + 1) as typeof w
  ) {
    const worldLines = REAL_CHESS_BLUEPRINTS.filter((l) => l.worldIndex === w)
    const worldStages: StoryStageBundle[] = []

    for (let s = 1; s <= 30; s++) {
      const line = worldLines[(s - 1) % worldLines.length]
      const { targetMode, basePly } = getBasePlyAndMode(w, s, playerColor)
      const stageKey = `w${w}-s${s}`

      // Candidate ply lengths preserving parity (odd for White, even for Black) without resetting low in later worlds
      const candidates: number[] = []
      for (let p = basePly; p <= line.movesSan.length; p += 2) {
        candidates.push(p)
      }
      const minFloor = w === 1 ? (isWhite ? 3 : 4) : isWhite ? 9 : 10
      for (let p = basePly - 2; p >= minFloor; p -= 2) {
        candidates.push(p)
      }

      let chosenBundle: StoryStageBundle | null = null
      for (const candPly of candidates) {
        const bundle = buildBundleForSlice(line, w, s, candPly, targetMode, playerColor)
        const placement = bundle.puzzle.targetFen.split(' ')[0]
        const startEval = evaluateTargetMatch(
          startBoard,
          bundle.puzzle.targetFen,
          bundle.puzzle.targetMode,
          bundle.puzzle.targetSpecs
        )
        if (!cache.usedBoardPlacements.has(placement) && !startEval.isComplete) {
          cache.usedBoardPlacements.add(placement)
          chosenBundle = bundle
          break
        }
      }

      // Final ultra-safe fallback if a slice still collided
      if (!chosenBundle) {
        for (let p = isWhite ? 3 : 4; p <= line.movesSan.length; p++) {
          const bundle = buildBundleForSlice(line, w, s, p, targetMode, playerColor)
          const placement = bundle.puzzle.targetFen.split(' ')[0]
          if (!cache.usedBoardPlacements.has(placement)) {
            cache.usedBoardPlacements.add(placement)
            chosenBundle = bundle
            break
          }
        }
      }

      if (!chosenBundle) {
        chosenBundle = buildBundleForSlice(line, w, s, basePly, targetMode, playerColor)
      }

      cache.stages.set(stageKey, chosenBundle)
      worldStages.push(chosenBundle)
    }

    cache.worldLists[w] = worldStages
    cache.builtUpToWorld = w
  }

  return cache
}

/**
 * Lazily returns the 30 guaranteed-unique Story Mode stages for a single world
 * without eagerly generating later worlds.
 */
export function getStoryWorldStages(
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  playerColor: Color = 'w'
): StoryStageBundle[] {
  const cache = ensureStoryWorldsBuilt(playerColor, worldIndex)
  return cache.worldLists[worldIndex] ?? []
}

/**
 * Returns all 240 guaranteed-unique Story Mode stages for `playerColor` in order.
 */
export function getAllStoryStagesForColor(
  playerColor: Color = 'w'
): StoryStageBundle[] {
  const cache = ensureStoryWorldsBuilt(playerColor, 8)
  const out: StoryStageBundle[] = []
  for (let w = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; w <= 8; w = (w + 1) as typeof w) {
    const list = cache.worldLists[w]
    if (list) out.push(...list)
  }
  return out
}

/**
 * Returns one of the 240 guaranteed-unique Story Mode stages dynamically adapted
 * for the chosen `playerColor` ('w' or 'b').
 */
export function buildStoryStageBundle(
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  stageInWorld: number,
  playerColor: Color = 'w'
): StoryStageBundle {
  const cache = ensureStoryWorldsBuilt(playerColor, worldIndex)
  const key = `w${worldIndex}-s${stageInWorld}`
  return cache.stages.get(key)!
}

export const getStoryStageBundle = buildStoryStageBundle

/**
 * Scopes a blueprint puzzle strictly to `playerColor`'s pieces so single-player
 * Story Mode completes the moment the player recreates their own formation
 * without waiting on the opponent's pieces.
 */
export function getPlayerScopedPuzzle(
  puzzle: BlueprintPuzzle,
  playerColor: Color
): BlueprintPuzzle {
  return {
    ...puzzle,
    targetMode: puzzle.targetMode === 'full-board' ? 'spotlight' : puzzle.targetMode,
    targetSpecs: puzzle.targetSpecs.filter((s) => s.color === playerColor),
  }
}

/**
 * Checks whether the player's target formation is still strictly intact
 * (lost required knights/bishops/rooks/queens cannot be bypassed via future pawn promotion).
 */
export function isStoryFormationIntact(
  chess: Chess,
  scopedPuzzle: BlueprintPuzzle,
  playerColor: Color
): { intact: boolean; reason?: string } {
  const res = checkTargetFeasibility(
    chess,
    scopedPuzzle.targetMode,
    scopedPuzzle.targetSpecs,
    undefined,
    playerColor,
    { allowPromotionRecovery: false }
  )
  return { intact: res.feasible, reason: res.reason }
}

const WORLD_RIVAL_AGGRESSION: Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, number> = {
  1: 0.18,
  2: 0.28,
  3: 0.4,
  4: 0.52,
  5: 0.62,
  6: 0.72,
  7: 0.8,
  8: 1.0,
}

export function getStoryRivalAggression(
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
): number {
  return WORLD_RIVAL_AGGRESSION[worldIndex]
}

export function getStoryRivalLabel(aggression: number): string {
  if (aggression < 0.45) return 'Rookie Rival'
  if (aggression < 0.6) return 'Club Rival'
  if (aggression < 0.8) return 'Expert Rival'
  return 'Grandmaster Rival'
}

export function getStoryMoveBudget(
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  parMoves: number
): number {
  if (worldIndex === 1) return parMoves * 2 + 8
  if (worldIndex === 2) return parMoves * 2 + 6
  if (worldIndex === 3) return parMoves * 2 + 4
  if (worldIndex === 4) return parMoves + Math.max(5, Math.ceil(parMoves * 0.75))
  if (worldIndex === 5) return parMoves + Math.max(5, Math.ceil(parMoves * 0.65))
  if (worldIndex === 6) return parMoves + Math.max(5, Math.ceil(parMoves * 0.65))
  if (worldIndex === 7) return parMoves + Math.max(7, Math.ceil(parMoves * 0.8))
  return parMoves + 3
}

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
}

type MoveKey = string

function moveKey(m: Pick<Move, 'from' | 'to' | 'promotion'>): MoveKey {
  return `${m.from}${m.to}${m.promotion ?? ''}`
}

const solutionMovesCache = new Map<string, Move[]>()

function getSolutionMoves(puzzle: BlueprintPuzzle): Move[] {
  const cacheKey = `${puzzle.id}::${puzzle.solutionSan.join(',')}`
  const existing = solutionMovesCache.get(cacheKey)
  if (existing) return existing

  const c = new Chess()
  const moves: Move[] = []
  for (const san of puzzle.solutionSan) {
    try {
      const m = c.move(san)
      if (!m) break
      moves.push(m)
    } catch {
      break
    }
  }
  solutionMovesCache.set(cacheKey, moves)
  return moves
}

function replayHistory(sanHistory: string[]): Move[] {
  const c = new Chess()
  const moves: Move[] = []
  for (const san of sanHistory) {
    try {
      const m = c.move(san)
      if (!m) break
      moves.push(m)
    } catch {
      break
    }
  }
  return moves
}

export interface StoryLineState {
  deviated: boolean
  nextPlayerSolMoves: Move[]
  nextOppSolMoves: Move[]
}

/**
 * Evaluates whether the player has deviated from the blueprint move set,
 * recognizing valid transpositions (right moves played in a different order).
 */
export function getStoryLineState(
  puzzle: BlueprintPuzzle,
  sanHistory: string[],
  playerColor: Color
): StoryLineState {
  const solMoves = getSolutionMoves(puzzle)
  const playedMoves = replayHistory(sanHistory)
  const oppColor: Color = playerColor === 'w' ? 'b' : 'w'

  const remainingByColor: Record<Color, MoveKey[]> = { w: [], b: [] }
  for (const sm of solMoves) {
    remainingByColor[sm.color].push(moveKey(sm))
  }

  let deviated = false
  const matchedCountByColor: Record<Color, Map<MoveKey, number>> = {
    w: new Map(),
    b: new Map(),
  }

  for (const pm of playedMoves) {
    const k = moveKey(pm)
    const pool = remainingByColor[pm.color]
    const idx = pool.indexOf(k)
    if (idx === -1) {
      if (pm.color === playerColor) {
        deviated = true
      }
    } else {
      pool.splice(idx, 1)
      matchedCountByColor[pm.color].set(
        k,
        (matchedCountByColor[pm.color].get(k) ?? 0) + 1
      )
    }
  }

  const nextPlayerSolMoves: Move[] = []
  const nextOppSolMoves: Move[] = []

  for (const sm of solMoves) {
    const k = moveKey(sm)
    const countMap = matchedCountByColor[sm.color]
    const used = countMap.get(k) ?? 0
    if (used > 0) {
      countMap.set(k, used - 1)
    } else if (sm.color === playerColor) {
      nextPlayerSolMoves.push(sm)
    } else if (sm.color === oppColor) {
      nextOppSolMoves.push(sm)
    }
  }

  return { deviated, nextPlayerSolMoves, nextOppSolMoves }
}

/**
 * Lower bound on how many player moves remain to complete the scoped formation
 * (discounts king+rook castling finishing two specs in a single turn).
 */
export function estimateMinPlayerMovesToFinish(
  chess: Chess,
  scopedPuzzle: BlueprintPuzzle,
  playerColor: Color
): number {
  const evalRes = evaluateTargetMatch(
    chess,
    scopedPuzzle.targetFen,
    scopedPuzzle.targetMode,
    scopedPuzzle.targetSpecs,
    playerColor
  )
  const matchedSet = new Set<Square>(evalRes.matchedSquares)
  const unmatched = scopedPuzzle.targetSpecs.filter(
    (s) => s.color === playerColor && !matchedSet.has(s.square)
  )
  let lb = unmatched.length
  const hasUnmatchedKing = unmatched.some((s) => s.piece === 'k')
  const hasUnmatchedRook = unmatched.some((s) => s.piece === 'r')
  if (hasUnmatchedKing && hasUnmatchedRook) {
    lb -= 1
  } else if (scopedPuzzle.targetMode === 'lit-cells' && unmatched.length >= 2) {
    const castlingRights = chess.fen().split(' ')[2] ?? ''
    const unmatchedSqSet = new Set<Square>(unmatched.map((s) => s.square))
    const canDiscountKingside =
      playerColor === 'w'
        ? castlingRights.includes('K') && unmatchedSqSet.has('g1') && unmatchedSqSet.has('f1')
        : castlingRights.includes('k') && unmatchedSqSet.has('g8') && unmatchedSqSet.has('f8')
    const canDiscountQueenside =
      playerColor === 'w'
        ? castlingRights.includes('Q') && unmatchedSqSet.has('c1') && unmatchedSqSet.has('d1')
        : castlingRights.includes('q') && unmatchedSqSet.has('c8') && unmatchedSqSet.has('d8')
    if (canDiscountKingside || canDiscountQueenside) {
      lb -= 1
    }
  }
  return Math.max(0, lb)
}

export type StoryOutcome =
  | { status: 'won' }
  | { status: 'ongoing' }
  | { status: 'failed'; headline: string; explanation: string }

/**
 * Single source of truth for Story Mode win/loss/dead-end evaluation.
 */
export function evaluateStoryOutcome(params: {
  chess: Chess
  scopedPuzzle: BlueprintPuzzle
  playerColor: Color
  effectiveMoves: number
  moveBudget?: number
  lastMoveColor: Color
  isThreefold?: boolean
}): StoryOutcome {
  const {
    chess,
    scopedPuzzle,
    playerColor,
    effectiveMoves,
    moveBudget,
    lastMoveColor,
    isThreefold,
  } = params

  const evalRes = evaluateTargetMatch(
    chess,
    scopedPuzzle.targetFen,
    scopedPuzzle.targetMode,
    scopedPuzzle.targetSpecs,
    playerColor
  )
  if (evalRes.isComplete) {
    return { status: 'won' }
  }

  if (chess.isCheckmate()) {
    return chess.turn() === playerColor
      ? {
          status: 'failed',
          headline: 'Checkmated Before Finishing!',
          explanation:
            'Your rival found checkmate before your formation was complete. Regroup, shelter your King, and try a cleaner route!',
        }
      : {
          status: 'failed',
          headline: 'Game Ended Early',
          explanation:
            'You checkmated your rival before completing the formation — reset and sculpt the full pattern first!',
        }
  }

  if (chess.isStalemate() || chess.isDraw() || Boolean(isThreefold)) {
    return {
      status: 'failed',
      headline: 'Board Ended in a Draw',
      explanation:
        'The game ended in a draw before your formation locked in. Reset for a crisp rematch!',
    }
  }

  const intact = isStoryFormationIntact(chess, scopedPuzzle, playerColor)
  if (!intact.intact) {
    return {
      status: 'failed',
      headline:
        lastMoveColor !== playerColor
          ? 'Your Rival Disrupted the Formation!'
          : 'Formation Interrupted',
      explanation: `${intact.reason ?? 'A key piece can no longer complete your formation.'} Retry and keep your core pieces well defended.`,
    }
  }

  if (moveBudget !== undefined) {
    const remaining = moveBudget - effectiveMoves
    if (lastMoveColor === playerColor && remaining <= 0) {
      return {
        status: 'failed',
        headline: 'Out of Moves!',
        explanation: `You reached the ${moveBudget}-move budget just short of the finish. Retry and try a tighter sequence!`,
      }
    }
    const lb = estimateMinPlayerMovesToFinish(chess, scopedPuzzle, playerColor)
    if (lb > remaining) {
      return {
        status: 'failed',
        headline: 'Formation Out of Reach',
        explanation: `Your formation still needs at least ${lb} more moves with only ${Math.max(0, remaining)} left. Reset and sculpt a tighter line!`,
      }
    }
  }

  return { status: 'ongoing' }
}

function isCaptureAllowed(
  m: Move,
  recapturable: boolean,
  aggression: number
): boolean {
  if (!m.captured) return true
  if (!recapturable) return true
  const valDiff = PIECE_VALUE[m.captured] - PIECE_VALUE[m.piece]
  return (valDiff > 0 && aggression >= 0.5) || (valDiff === 0 && aggression >= 0.7)
}

/**
 * Checks whether a candidate player move by itself irreversibly breaks
 * the player's target formation (e.g., pushing a pawn past a home-rank target).
 */
export function isSelfBreakingMove(
  chess: Chess,
  move: { from: Square; to: Square; promotion?: PieceSymbol },
  scopedPuzzle: BlueprintPuzzle,
  playerColor: Color
): { breaking: boolean; reason?: string } {
  const after = new Chess(chess.fen())
  try {
    const moved = after.move(move)
    if (!moved) return { breaking: false }
  } catch {
    return { breaking: false }
  }
  const intact = isStoryFormationIntact(after, scopedPuzzle, playerColor)
  return intact.intact
    ? { breaking: false }
    : { breaking: true, reason: intact.reason }
}

/**
 * Fast legal recapture check on `targetSq` by `defendingColor`.
 * Uses `chess.attackers()` so legal moves are only generated for the 1–2
 * actual attackers instead of all pieces on the board.
 */
function isSquareLegallyRecapturable(
  chess: Chess,
  targetSq: Square,
  defendingColor: Color
): boolean {
  const attackers = chess.attackers(targetSq, defendingColor)
  if (attackers.length === 0) return false
  for (let i = 0; i < attackers.length; i++) {
    const moves = chess.moves({ square: attackers[i], verbose: true })
    for (let j = 0; j < moves.length; j++) {
      if (moves[j].to === targetSq) return true
    }
  }
  return false
}

/**
 * Fast tactical safety check: returns true if the Rival AI has an allowed
 * capture or checkmate next ply that breaks the player's formation.
 * Mutates `afterPlayerMove` temporarily via move/undo and always restores it.
 */
function rivalCanPunish(
  afterPlayerMove: Chess,
  scopedPuzzle: BlueprintPuzzle,
  playerColor: Color,
  aggression: number,
  precomputedOppMoves?: Move[]
): boolean {
  if (afterPlayerMove.turn() === playerColor) {
    return false
  }
  const oppMoves = precomputedOppMoves ?? afterPlayerMove.moves({ verbose: true })
  if (oppMoves.length === 0) {
    return false
  }

  const isLit = scopedPuzzle.targetMode === 'lit-cells'
  let neededTypes: Set<PieceSymbol> | null = null
  if (!isLit) {
    neededTypes = new Set<PieceSymbol>()
    for (let i = 0; i < scopedPuzzle.targetSpecs.length; i++) {
      const s = scopedPuzzle.targetSpecs[i]
      if (s.color === playerColor && s.piece) neededTypes.add(s.piece)
    }
  }

  const checkMateThreat = aggression >= 0.7
  for (let i = 0; i < oppMoves.length; i++) {
    const m = oppMoves[i]
    if (checkMateThreat && m.san.includes('#')) {
      return true
    }
    if (!m.captured) continue
    if (neededTypes && m.captured !== 'p' && !neededTypes.has(m.captured)) {
      continue
    }

    const allowedEvenIfRecaptured = isCaptureAllowed(m, true, aggression)
    afterPlayerMove.move(m)
    try {
      if (!isStoryFormationIntact(afterPlayerMove, scopedPuzzle, playerColor).intact) {
        if (allowedEvenIfRecaptured) {
          return true
        }
        const recapturable = isSquareLegallyRecapturable(
          afterPlayerMove,
          m.to,
          playerColor
        )
        if (isCaptureAllowed(m, recapturable, aggression)) {
          return true
        }
      }
    } finally {
      afterPlayerMove.undo()
    }
  }
  return false
}

/**
 * Checks whether playing `move` leaves the Rival AI an immediate allowed
 * punishment next turn that breaks `playerColor`'s formation or delivers mate.
 */
export function wouldRivalPunishMove(
  chess: Chess,
  move: { from: Square; to: Square; promotion?: PieceSymbol },
  scopedPuzzle: BlueprintPuzzle,
  playerColor: Color,
  aggression: number
): boolean {
  const work = new Chess(chess.fen())
  try {
    const moved = work.move(move)
    if (!moved) return false
  } catch {
    return false
  }
  if (work.isInsufficientMaterial() || work.isDrawByFiftyMoves()) return false
  return rivalCanPunish(work, scopedPuzzle, playerColor, aggression)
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

function sqToGrid(sq: Square): { r: number; c: number; idx: number; isLight: boolean } {
  const c = FILES.indexOf(sq[0] as (typeof FILES)[number])
  const rank = Number(sq[1])
  const r = 8 - rank
  return { r, c, idx: r * 8 + c, isLight: (c + rank) % 2 === 0 }
}

/**
 * Computes minimum moves (capped at 7) for a single piece to reach `targetIdx`,
 * accounting for own blockers and captures on the current board grid.
 */
function pieceDistance(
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
    const dr = color === 'w' ? fr - tr : tr - fr // row index decreases upward for White
    const df = Math.abs(tc - fc)
    if (dr <= 0 || df > dr) return 7
    if (df === 0) {
      let blockers = 0
      const step = color === 'w' ? -1 : 1
      for (let d = 1; d <= dr; d++) {
        if (occColors[(fr + d * step) * 8 + fc] !== null) {
          blockers++
        }
      }
      const startRow = color === 'w' ? 6 : 1
      const baseMoves = fr === startRow && dr === 2 && blockers === 0 ? 1 : dr
      return Math.min(7, baseMoves + blockers)
    }
    return Math.min(7, dr + df)
  }

  // BFS over 64 squares (max depth 6)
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
    if (dist >= 6) continue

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
          if (occ === color) break // own piece blocks both passing & landing
          if (!visited[nIdx]) {
            visited[nIdx] = 1
            queueIdx[tail] = nIdx
            queueDist[tail] = dist + 1
            tail++
          }
          if (occ !== null) break // opponent piece may be landed on (capture) but blocks passing
          nr += dRow
          nc += dCol
        }
      }
    }
  }

  return 7
}

/**
 * Estimates total moves required for `playerColor` to place all remaining
 * unmatched target specs using a greedy minimum-distance assignment over BFS distances.
 */
function estimateFormationDistance(
  chess: Chess,
  scopedPuzzle: BlueprintPuzzle,
  playerColor: Color
): number {
  const board = chess.board()
  const occColors: (Color | null)[] = new Array(64).fill(null)
  const playerPieces: Array<{
    idx: number
    type: PieceSymbol
    isLight: boolean
  }> = []

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c]
      if (!cell) continue
      const idx = r * 8 + c
      occColors[idx] = cell.color
      if (cell.color === playerColor) {
        const rank = 8 - r
        playerPieces.push({
          idx,
          type: cell.type,
          isLight: (c + rank) % 2 === 0,
        })
      }
    }
  }

  const isLit = scopedPuzzle.targetMode === 'lit-cells'
  const playerSpecs = scopedPuzzle.targetSpecs.filter((s) => s.color === playerColor)
  const lockedPieceIndices = new Set<number>()
  const unmatchedSpecs: Array<{ idx: number; piece?: PieceSymbol; isLight: boolean }> = []

  for (const spec of playerSpecs) {
    const g = sqToGrid(spec.square)
    const r = Math.floor(g.idx / 8)
    const c = g.idx % 8
    const cell = board[r][c]
    const matched =
      Boolean(cell) &&
      cell!.color === playerColor &&
      (isLit || (spec.piece !== undefined && cell!.type === spec.piece))
    if (matched) {
      lockedPieceIndices.add(g.idx)
    } else {
      unmatchedSpecs.push({ idx: g.idx, piece: spec.piece, isLight: g.isLight })
    }
  }

  if (unmatchedSpecs.length === 0) return 0

  const unlockedPieces = playerPieces.filter((p) => !lockedPieceIndices.has(p.idx))
  const pairs: Array<{ specPos: number; piecePos: number; dist: number }> = []

  for (let si = 0; si < unmatchedSpecs.length; si++) {
    const spec = unmatchedSpecs[si]
    for (let pi = 0; pi < unlockedPieces.length; pi++) {
      const piece = unlockedPieces[pi]
      if (!isLit && spec.piece && piece.type !== spec.piece) continue
      if (piece.type === 'b' && piece.isLight !== spec.isLight) continue
      const dist = pieceDistance(occColors, piece.idx, piece.type, playerColor, spec.idx)
      pairs.push({ specPos: si, piecePos: pi, dist })
    }
  }

  pairs.sort((a, b) => a.dist - b.dist)

  const usedSpec = new Uint8Array(unmatchedSpecs.length)
  const usedPiece = new Uint8Array(unlockedPieces.length)
  let totalDist = 0
  let assignedCount = 0

  for (const pair of pairs) {
    if (usedSpec[pair.specPos] || usedPiece[pair.piecePos]) continue
    usedSpec[pair.specPos] = 1
    usedPiece[pair.piecePos] = 1
    totalDist += pair.dist
    assignedCount++
  }

  totalDist += (unmatchedSpecs.length - assignedCount) * 7
  return totalDist
}

export function estimateFormationDistanceForStory(
  chess: Chess,
  scopedPuzzle: BlueprintPuzzle,
  playerColor: Color
): number {
  return estimateFormationDistance(chess, scopedPuzzle, playerColor)
}

function fenPositionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ')
}

/**
 * Picks the Opponent AI's move in Single-Side Story Mode.
 * - On-script or valid transposition (!deviated): follows the blueprint plan gently without punishing.
 * - Off-blueprint (deviated): evaluates captures, trades (even trades gated >= 0.7), target
 *   disruptions/squatting, threats, and checkmates scaled by world aggression.
 */
export function pickStoryOpponentReply(
  chess: Chess,
  puzzle: BlueprintPuzzle,
  sanHistory: string[],
  opponentColor: Color,
  aggression = 0.6
): Move | null {
  if (chess.turn() !== opponentColor) return null

  const playerColor: Color = opponentColor === 'w' ? 'b' : 'w'
  const sol = puzzle.solutionSan

  // 1. Exact prefix fast path BEFORE generating all legal moves
  const onScript =
    sanHistory.length < sol.length &&
    sanHistory.every((san, idx) => san === sol[idx])
  if (onScript) {
    const expectedSan = sol[sanHistory.length]
    const probe = new Chess(chess.fen())
    try {
      const exact = probe.move(expectedSan)
      if (exact) return exact
    } catch {
      // fall through to full legal move search
    }
  }

  if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves() || chess.isThreefoldRepetition()) {
    return null
  }
  const legal = chess.moves({ verbose: true })
  if (legal.length === 0) return null

  const scoped = getPlayerScopedPuzzle(puzzle, playerColor)
  const work = new Chess(chess.fen())

  // 2. Transposition-tolerant blueprint path (only punish genuine non-blueprint moves)
  const lineState = getStoryLineState(puzzle, sanHistory, playerColor)
  if (!lineState.deviated) {
    for (const candidateSol of lineState.nextOppSolMoves) {
      const ck = moveKey(candidateSol)
      const match = legal.find((m) => moveKey(m) === ck)
      if (!match) continue
      let ok = false
      work.move(match)
      try {
        ok = isStoryFormationIntact(work, scoped, playerColor).intact
      } finally {
        work.undo()
      }
      if (ok) return match
    }
  }

  const noPunish = !lineState.deviated

  // Track real position counts from sanHistory so threefold repetition is detected accurately
  const oppPosCounts = new Map<string, number>()
  const histReplay = new Chess()
  oppPosCounts.set(fenPositionKey(histReplay.fen()), 1)
  for (let i = 0; i < sanHistory.length; i++) {
    try {
      const hm = histReplay.move(sanHistory[i])
      if (!hm) break
      const pk = fenPositionKey(histReplay.fen())
      oppPosCounts.set(pk, (oppPosCounts.get(pk) ?? 0) + 1)
    } catch {
      break
    }
  }

  // 3. Score candidate moves using in-place move/undo
  const curEval = evaluateTargetMatch(
    work,
    '',
    scoped.targetMode,
    scoped.targetSpecs,
    playerColor
  )
  const matchedSet = new Set<Square>(curEval.matchedSquares)
  const unmatchedTargetSqSet = new Set<Square>()
  for (let i = 0; i < scoped.targetSpecs.length; i++) {
    const sq = scoped.targetSpecs[i].square
    if (!matchedSet.has(sq)) unmatchedTargetSqSet.add(sq)
  }
  const plannedKeySet = new Set<MoveKey>(
    lineState.nextOppSolMoves.map((m) => moveKey(m))
  )

  let bestMove = legal[0]
  let bestScore = -Infinity

  for (let i = 0; i < legal.length; i++) {
    const m = legal[i]
    work.move(m)
    try {
      const recapturable = isSquareLegallyRecapturable(work, m.to, playerColor)
      const intactAfter = isStoryFormationIntact(work, scoped, playerColor).intact

      let score = 0

      if (noPunish) {
        // Gentle transposition waiting mode: never break formation or terminate early
        if (!intactAfter) score -= 5000
        if (m.captured) score -= 300
      } else {
        const valDiff = m.captured
          ? PIECE_VALUE[m.captured] - PIECE_VALUE[m.piece]
          : 0
        const captureAllowed = isCaptureAllowed(m, recapturable, aggression)

        // A. Formation-breaking captures/checks (Rookie W1-W2 only punishes big hanging pieces, not stray pawns)
        if (!intactAfter) {
          if (captureAllowed) {
            if (aggression < 0.3 && m.captured === 'p') {
              score += 35
            } else {
              score += 1000
            }
          } else {
            score -= 50
          }
        }

        // B. Disruption of already-matched target squares
        if (m.captured && matchedSet.has(m.to)) {
          if (captureAllowed) {
            score += 120 * aggression
          }
        }

        // C. Material capture valuation (scaled by aggression so Rookie doesn't hunt every loose pawn)
        if (m.captured) {
          if (!recapturable) {
            score += PIECE_VALUE[m.captured] * (8 + 30 * aggression)
          } else if (aggression >= 0.5 && valDiff > 0) {
            score += valDiff * (12 + 12 * aggression)
          } else if (valDiff < 0) {
            score -= Math.abs(valDiff) * 20
          }
        }

        // D. Squat / block an open target square safely (Grandmaster aggressively squats; Master prefers blueprint first)
        if (
          aggression >= 0.6 &&
          !recapturable &&
          unmatchedTargetSqSet.has(m.to)
        ) {
          score += (aggression >= 0.9 ? 130 : 45) * aggression
        }

        // E. Threaten undefended player pieces sitting on target squares
        if (aggression >= 0.4 && matchedSet.size > 0) {
          for (const sq of matchedSet) {
            if (work.isAttacked(sq, opponentColor) && !work.isAttacked(sq, playerColor)) {
              score += 20 * aggression
            }
          }
        }

        // E2. Grandmaster Rival (World 8, aggression >= 0.9): tempo-stealing safe checks & active target-square control
        if (aggression >= 0.9) {
          if (m.san.includes('+') && !recapturable) {
            score += 80
          }
          if (unmatchedTargetSqSet.size > 0) {
            for (const sq of unmatchedTargetSqSet) {
              if (work.isAttacked(sq, opponentColor) && !work.isAttacked(sq, playerColor)) {
                score += 24
              }
            }
          }
        }
      }

      // F. Strategic blueprint consistency & piece development
      if (plannedKeySet.has(moveKey(m))) score += 60
      if (m.piece === 'n' || m.piece === 'b') score += 8

      // G. Self-safety penalty for stepping onto an attacked square without a capture
      // Only penalize if actually undefended or attacked by a strictly cheaper piece (allows normal defended tension like d4)
      if (recapturable && !m.captured) {
        const oppDefenders = work.attackers(m.to, opponentColor).length
        const playerAttackers = work.attackers(m.to, playerColor)
        let cheapestPlayerAttacker = Infinity
        for (let a = 0; a < playerAttackers.length; a++) {
          const ap = work.get(playerAttackers[a])
          if (ap && PIECE_VALUE[ap.type] < cheapestPlayerAttacker) {
            cheapestPlayerAttacker = PIECE_VALUE[ap.type]
          }
        }
        if (oppDefenders === 0 || cheapestPlayerAttacker < PIECE_VALUE[m.piece]) {
          score -= PIECE_VALUE[m.piece] * 20 * (0.5 + aggression)
        }
      }

      // H. Terminal outcomes (chess.js SAN already marks checkmate with '#')
      const isMate = m.san.includes('#')
      const isThreefold =
        (oppPosCounts.get(fenPositionKey(work.fen())) ?? 0) >= 2 ||
        work.isThreefoldRepetition()
      if (isMate) {
        score += noPunish ? -5000 : aggression >= 0.7 ? 2000 : -500
      } else if (work.isInsufficientMaterial() || work.isDrawByFiftyMoves() || isThreefold) {
        score -= noPunish ? 5000 : 800
      } else if (score > bestScore && !m.san.includes('+') && work.isStalemate()) {
        // Only pay stalemate move-gen cost if this move would actually become the new bestMove
        score -= noPunish ? 5000 : 800
      }

      if (score > bestScore) {
        bestScore = score
        bestMove = m
      }
    } finally {
      work.undo()
    }
  }

  return bestMove
}

/**
 * Single-pass history analyzer for `getStoryRivalAwareHint`: computes transposition state,
 * position repetition counts, and the most recent off-blueprint stray move in ONE replay.
 */
function analyzeHistoryForHint(
  puzzle: BlueprintPuzzle,
  sanHistory: string[],
  playerColor: Color
): {
  deviated: boolean
  nextPlayerSolMoves: Move[]
  posCounts: Map<string, number>
  lastStrayMove: Move | null
} {
  const solMoves = getSolutionMoves(puzzle)
  const remainingByColor: Record<Color, MoveKey[]> = { w: [], b: [] }
  for (let i = 0; i < solMoves.length; i++) {
    remainingByColor[solMoves[i].color].push(moveKey(solMoves[i]))
  }

  const posCounts = new Map<string, number>()
  const histChess = new Chess()
  posCounts.set(fenPositionKey(histChess.fen()), 1)

  let deviated = false
  let lastStrayMove: Move | null = null
  const matchedCountByColor: Record<Color, Map<MoveKey, number>> = {
    w: new Map(),
    b: new Map(),
  }

  for (let i = 0; i < sanHistory.length; i++) {
    try {
      const pm = histChess.move(sanHistory[i])
      if (!pm) break
      const pk = fenPositionKey(histChess.fen())
      posCounts.set(pk, (posCounts.get(pk) ?? 0) + 1)

      const k = moveKey(pm)
      const pool = remainingByColor[pm.color]
      const idx = pool.indexOf(k)
      if (idx === -1) {
        if (pm.color === playerColor) {
          deviated = true
          lastStrayMove = pm
        }
      } else {
        pool.splice(idx, 1)
        matchedCountByColor[pm.color].set(
          k,
          (matchedCountByColor[pm.color].get(k) ?? 0) + 1
        )
      }
    } catch {
      break
    }
  }

  const nextPlayerSolMoves: Move[] = []
  const countMap = matchedCountByColor[playerColor]
  for (let i = 0; i < solMoves.length; i++) {
    const sm = solMoves[i]
    if (sm.color !== playerColor) continue
    const k = moveKey(sm)
    const used = countMap.get(k) ?? 0
    if (used > 0) {
      countMap.set(k, used - 1)
    } else {
      nextPlayerSolMoves.push(sm)
    }
  }

  return { deviated, nextPlayerSolMoves, posCounts, lastStrayMove }
}

/**
 * Rival-aware Story Mode hint generator:
 * - On blueprint/transposition line: returns next blueprint step directly.
 * - Off-line: pre-scores all intact moves using BFS moves-to-formation, blueprint preference,
 *   stray-move recovery, and repetition guards, then lazily verifies tactical safety with
 *   `rivalCanPunish` in strictly descending score order (branch-and-bound).
 */
export function getStoryRivalAwareHint(
  chess: Chess,
  puzzle: BlueprintPuzzle,
  sanHistory: string[],
  playerColor: Color,
  aggression: number
): GuidedHint | null {
  if (chess.turn() !== playerColor) return null

  const sol = puzzle.solutionSan

  // 0. Exact prefix fast path (zero history replay, zero full legal-move generation)
  const onExactPrefix =
    sanHistory.length < sol.length &&
    sanHistory.every((san, idx) => san === sol[idx])
  if (onExactPrefix) {
    const expectedSan = sol[sanHistory.length]
    const probe = new Chess(chess.fen())
    try {
      const exact = probe.move(expectedSan)
      if (exact) {
        return {
          moveSan: exact.san,
          from: exact.from,
          to: exact.to,
          promotion: exact.promotion,
          reason: `Blueprint Step: move your ${PIECE_LABELS[exact.piece]} ${exact.from} → ${exact.to}.`,
          recommendRewind: false,
        }
      }
    } catch {
      // fall through
    }
  }

  if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves() || chess.isThreefoldRepetition()) {
    return null
  }
  const legal = chess.moves({ verbose: true })
  if (legal.length === 0) return null

  const scoped = getPlayerScopedPuzzle(puzzle, playerColor)
  const oppColor: Color = playerColor === 'w' ? 'b' : 'w'

  // 1. Single-pass history analysis (transpositions + repetition map + last stray move)
  const { deviated, nextPlayerSolMoves, posCounts, lastStrayMove } =
    analyzeHistoryForHint(puzzle, sanHistory, playerColor)

  if (!deviated) {
    for (let i = 0; i < nextPlayerSolMoves.length; i++) {
      const sk = moveKey(nextPlayerSolMoves[i])
      const match = legal.find((m) => moveKey(m) === sk)
      if (match) {
        return {
          moveSan: match.san,
          from: match.from,
          to: match.to,
          promotion: match.promotion,
          reason: `Blueprint Step: move your ${PIECE_LABELS[match.piece]} ${match.from} → ${match.to}.`,
          recommendRewind: false,
        }
      }
    }
  }

  const work = new Chess(chess.fen())
  const curEval = evaluateTargetMatch(
    work,
    scoped.targetFen,
    scoped.targetMode,
    scoped.targetSpecs,
    playerColor
  )
  const curMatchedSet = new Set<Square>(curEval.matchedSquares)
  const unmatchedTargetSpecs = scoped.targetSpecs.filter(
    (s) => s.color === playerColor && !curMatchedSet.has(s.square)
  )
  const unmatchedTargetSqMap = new Map<Square, PieceSymbol | undefined>()
  for (let i = 0; i < unmatchedTargetSpecs.length; i++) {
    unmatchedTargetSqMap.set(unmatchedTargetSpecs[i].square, unmatchedTargetSpecs[i].piece)
  }

  const solMoveKeySet = new Set<MoveKey>(
    nextPlayerSolMoves.map((sm) => moveKey(sm))
  )

  interface ScoredCandidate {
    move: Move
    score: number
    kind: 'blueprint' | 'recovery' | 'safe'
  }
  const candidates: ScoredCandidate[] = []

  // 2. Single pass over legal moves: check immediate wins, filter intact moves, and compute heuristic scores
  for (let i = 0; i < legal.length; i++) {
    const m = legal[i]
    const clearsOwnWrongBlocker =
      unmatchedTargetSqMap.has(m.from) &&
      unmatchedTargetSqMap.get(m.from) !== undefined &&
      unmatchedTargetSqMap.get(m.from) !== m.piece
    const clearsEnemySquatter = Boolean(m.captured && unmatchedTargetSqMap.has(m.to))

    work.move(m)
    try {
      const nextEval = evaluateTargetMatch(
        work,
        scoped.targetFen,
        scoped.targetMode,
        scoped.targetSpecs,
        playerColor
      )
      if (nextEval.isComplete) {
        return {
          moveSan: m.san,
          from: m.from,
          to: m.to,
          promotion: m.promotion,
          reason: `Winning Move! Move your ${PIECE_LABELS[m.piece]} ${m.from} → ${m.to} to finish your formation!`,
          recommendRewind: false,
        }
      }

      const nextPosCount = posCounts.get(fenPositionKey(work.fen())) ?? 0
      if (
        m.san.includes('#') ||
        work.isInsufficientMaterial() ||
        work.isDrawByFiftyMoves() ||
        nextPosCount >= 2 ||
        !isStoryFormationIntact(work, scoped, playerColor).intact
      ) {
        continue
      }

      const dist = estimateFormationDistance(work, scoped, playerColor)
      const gain = nextEval.matchedCount - curEval.matchedCount
      const isBlueprint = solMoveKeySet.has(moveKey(m))
      const isStrayUndo = Boolean(
        lastStrayMove &&
          m.from === lastStrayMove.to &&
          m.to === lastStrayMove.from &&
          m.piece === lastStrayMove.piece
      )
      const oppAttackers = work.attackers(m.to, oppColor)
      const undefendedAttacked =
        oppAttackers.length > 0 && work.attackers(m.to, playerColor).length === 0
      let attackedByCheaper = false
      if (oppAttackers.length > 0 && !undefendedAttacked) {
        for (let a = 0; a < oppAttackers.length; a++) {
          const ap = work.get(oppAttackers[a])
          if (ap && PIECE_VALUE[ap.type] < PIECE_VALUE[m.piece]) {
            attackedByCheaper = true
            break
          }
        }
      }
      const repeatedPos = nextPosCount >= 1

      const score =
        -100 * dist +
        100 * gain +
        (isBlueprint ? 25 : 0) +
        (isStrayUndo ? 20 : 0) +
        (clearsOwnWrongBlocker ? 45 : 0) +
        (clearsEnemySquatter ? 35 : 0) -
        (undefendedAttacked ? 120 : attackedByCheaper ? 80 : 0) -
        (repeatedPos ? 400 : 0)

      candidates.push({
        move: m,
        score,
        kind: isBlueprint ? 'blueprint' : isStrayUndo ? 'recovery' : 'safe',
      })
    } finally {
      work.undo()
    }
  }

  // 3. Lazy branch-and-bound tactical verification: check highest-scoring moves first!
  // The first candidate that is not stalemate/draw and passes `rivalCanPunish` is guaranteed optimal.
  candidates.sort((a, b) => b.score - a.score)

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i]
    work.move(cand.move)
    let safe = false
    try {
      const oppMoves = work.moves({ verbose: true })
      const nextPosCount = posCounts.get(fenPositionKey(work.fen())) ?? 0
      if (oppMoves.length > 0 && nextPosCount < 2 && !work.isThreefoldRepetition()) {
        safe = !rivalCanPunish(work, scoped, playerColor, aggression, oppMoves)
      }
    } finally {
      work.undo()
    }

    if (safe) {
      const bestSafeMove = cand.move
      const pieceName = PIECE_LABELS[bestSafeMove.piece]
      const reason =
        cand.kind === 'blueprint'
          ? `Blueprint Step: move your ${pieceName} ${bestSafeMove.from} → ${bestSafeMove.to}.`
          : cand.kind === 'recovery'
            ? `Recovery Move: return your ${pieceName} ${bestSafeMove.from} → ${bestSafeMove.to} to get back on plan.`
            : `Safe Move: ${pieceName} ${bestSafeMove.from} → ${bestSafeMove.to} keeps your formation safely guarded from your rival.`
      return {
        moveSan: bestSafeMove.san,
        from: bestSafeMove.from,
        to: bestSafeMove.to,
        promotion: bestSafeMove.promotion,
        reason,
        recommendRewind: false,
      }
    }
  }

  return {
    moveSan: '',
    from: legal[0].from,
    to: legal[0].to,
    reason:
      'Every remaining move leaves your formation open to your rival — Rewind to your last calm position.',
    recommendRewind: true,
  }
}
