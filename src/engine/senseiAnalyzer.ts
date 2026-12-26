import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const

export interface SenseiDiagnostic {
  id: string
  severity: 'danger' | 'flaw' | 'advice' | 'praise'
  title: string
  message: string
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
}

const PIECE_FRIENDLY: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight (Horse)',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}

function sqToCoords(sq: Square): { f: number; r: number } {
  return {
    f: FILES.indexOf(sq[0] as (typeof FILES)[number]),
    r: Number(sq[1]) - 1, // 0..7
  }
}

function coordsToSq(f: number, r: number): Square | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null
  return `${FILES[f]}${r + 1}` as Square
}

/**
 * Counts how many pieces of `attackerColor` directly attack (or defend, if same color) `targetSq`.
 * Works independently of whose turn it currently is.
 */
function countAttackersOnSquare(
  chess: Chess,
  targetSq: Square,
  attackerColor: Color
): Array<{ square: Square; type: PieceSymbol }> {
  const attackers: Array<{ square: Square; type: PieceSymbol }> = []
  const { f: tf, r: tr } = sqToCoords(targetSq)

  // Check Pawn attacks onto (tf, tr)
  const pawnDir = attackerColor === 'w' ? -1 : 1 // attacker stands behind target
  for (const df of [-1, 1]) {
    const pSq = coordsToSq(tf + df, tr + pawnDir)
    if (pSq) {
      const p = chess.get(pSq)
      if (p && p.color === attackerColor && p.type === 'p') {
        attackers.push({ square: pSq, type: 'p' })
      }
    }
  }

  // Check Knight attacks
  const knightOffsets = [
    [1, 2],
    [2, 1],
    [2, -1],
    [1, -2],
    [-1, -2],
    [-2, -1],
    [-2, 1],
    [-1, 2],
  ]
  for (const [df, dr] of knightOffsets) {
    const kSq = coordsToSq(tf + df, tr + dr)
    if (kSq) {
      const p = chess.get(kSq)
      if (p && p.color === attackerColor && p.type === 'n') {
        attackers.push({ square: kSq, type: 'n' })
      }
    }
  }

  // Check King adjacency
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue
      const kSq = coordsToSq(tf + df, tr + dr)
      if (kSq) {
        const p = chess.get(kSq)
        if (p && p.color === attackerColor && p.type === 'k') {
          attackers.push({ square: kSq, type: 'k' })
        }
      }
    }
  }

  // Check Sliding Rays: Orthogonal (Rook/Queen) & Diagonal (Bishop/Queen)
  const orthoDirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]
  for (const [df, dr] of orthoDirs) {
    for (let step = 1; step < 8; step++) {
      const s = coordsToSq(tf + df * step, tr + dr * step)
      if (!s) break
      const p = chess.get(s)
      if (!p) continue
      if (p.color === attackerColor && (p.type === 'r' || p.type === 'q')) {
        attackers.push({ square: s, type: p.type })
      }
      break
    }
  }

  const diagDirs = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]
  for (const [df, dr] of diagDirs) {
    for (let step = 1; step < 8; step++) {
      const s = coordsToSq(tf + df * step, tr + dr * step)
      if (!s) break
      const p = chess.get(s)
      if (!p) continue
      if (p.color === attackerColor && (p.type === 'b' || p.type === 'q')) {
        attackers.push({ square: s, type: p.type })
      }
      break
    }
  }

  return attackers
}

/**
 * Detects own non-king pieces that are absolutely pinned to `color`'s King
 * along an orthogonal or diagonal ray by an enemy sliding piece.
 */
function findPinnedPieceTypes(
  chess: Chess,
  kingSq: Square,
  color: Color
): Set<PieceSymbol> {
  const pinned = new Set<PieceSymbol>()
  const opp: Color = color === 'w' ? 'b' : 'w'
  const { f: kf, r: kr } = sqToCoords(kingSq)

  const rays: Array<{ df: number; dr: number; sliders: readonly PieceSymbol[] }> = [
    { df: 1, dr: 0, sliders: ['r', 'q'] },
    { df: -1, dr: 0, sliders: ['r', 'q'] },
    { df: 0, dr: 1, sliders: ['r', 'q'] },
    { df: 0, dr: -1, sliders: ['r', 'q'] },
    { df: 1, dr: 1, sliders: ['b', 'q'] },
    { df: 1, dr: -1, sliders: ['b', 'q'] },
    { df: -1, dr: 1, sliders: ['b', 'q'] },
    { df: -1, dr: -1, sliders: ['b', 'q'] },
  ]

  for (const { df, dr, sliders } of rays) {
    let shieldedPiece: PieceSymbol | null = null
    for (let step = 1; step < 8; step++) {
      const sq = coordsToSq(kf + df * step, kr + dr * step)
      if (!sq) break
      const cell = chess.get(sq)
      if (!cell) continue
      if (!shieldedPiece) {
        if (cell.color === color && cell.type !== 'k') {
          shieldedPiece = cell.type
        } else {
          break
        }
      } else {
        if (cell.color === opp && sliders.includes(cell.type)) {
          pinned.add(shieldedPiece)
        }
        break
      }
    }
  }

  return pinned
}

/**
 * Detects active non-pawn, non-king pieces belonging to `turn` that have left the
 * back rank (or after ply 6) and have ZERO safe legal moves (trapped or suffocated).
 */
function findTrappedPieceTypes(
  chess: Chess,
  turn: Color,
  sanHistoryLength: number
): Set<PieceSymbol> {
  const trapped = new Set<PieceSymbol>()
  if (sanHistoryLength < 4 || chess.inCheck()) return trapped

  const opp: Color = turn === 'w' ? 'b' : 'w'
  const backRank = turn === 'w' ? 7 : 0 // board row index
  const board = chess.board()
  const legal = chess.moves({ verbose: true })

  const movesByFrom = new Map<Square, typeof legal>()
  for (let i = 0; i < legal.length; i++) {
    const m = legal[i]
    const list = movesByFrom.get(m.from)
    if (list) list.push(m)
    else movesByFrom.set(m.from, [m])
  }

  const work = new Chess(chess.fen())

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c]
      if (!cell || cell.color !== turn || cell.type === 'p' || cell.type === 'k') {
        continue
      }
      // Only flag back-rank pieces after opening development has started (avoid flagging normal starting Rooks/Bishops)
      if (r === backRank && (cell.type === 'r' || cell.type === 'b' || sanHistoryLength < 10)) {
        continue
      }
      const sq = `${FILES[c]}${8 - r}` as Square
      const pieceMoves = movesByFrom.get(sq) ?? []
      if (pieceMoves.length === 0) {
        trapped.add(cell.type)
        continue
      }
      // If currently threatened or advanced off back rank, check if every destination is unsafe
      const isThreatened = countAttackersOnSquare(chess, sq, opp).length > 0
      if (!isThreatened && r === backRank) continue

      let hasSafeEscape = false
      for (let i = 0; i < pieceMoves.length; i++) {
        const m = pieceMoves[i]
        if (m.captured && PIECE_VALUES[m.captured] >= PIECE_VALUES[cell.type]) {
          hasSafeEscape = true
          break
        }
        work.move(m)
        try {
          const destAttackers = countAttackersOnSquare(work, m.to, opp)
          if (destAttackers.length === 0) {
            hasSafeEscape = true
            break
          }
          const cheapestDestAttacker = Math.min(
            ...destAttackers.map((a) => PIECE_VALUES[a.type])
          )
          const destDefenders = countAttackersOnSquare(work, m.to, turn)
          if (
            cheapestDestAttacker >= PIECE_VALUES[cell.type] &&
            destDefenders.length >= destAttackers.length
          ) {
            hasSafeEscape = true
            break
          }
        } finally {
          work.undo()
        }
      }
      if (!hasSafeEscape && (isThreatened || r !== backRank)) {
        trapped.add(cell.type)
      }
    }
  }

  return trapped
}

/**
 * Sensei Strategic Analyzer (ZERO hand-holding):
 * Evaluates live chess structure, hanging/endangered pieces, pins, trapped pieces,
 * King safety, development, and center control WITHOUT ever printing specific move
 * notations or board square coordinates.
 */
export function analyzePositionForSensei(
  chess: Chess,
  targetChess: Chess,
  sanHistory: string[]
): SenseiDiagnostic[] {
  const diagnostics: SenseiDiagnostic[] = []
  const turn: Color = chess.turn()
  const opp: Color = turn === 'w' ? 'b' : 'w'
  const sideName = turn === 'w' ? 'White' : 'Black'

  // 1. Check Alert (no move giveaway)
  if (chess.inCheck()) {
    diagnostics.push({
      id: 'sensei-check',
      severity: 'danger',
      title: `${sideName}'s King Needs Immediate Shelter`,
      message: `Pause and breathe — your ${sideName} King is in Check. Look along the attacking line and decide whether stepping aside, blocking, or capturing best serves your formation.`,
    })
  }

  // 2. Endangered / Hanging Pieces (Knights, Bishops, Pawns, Rooks, Queen)
  const board = chess.board()
  const endangeredByType = new Set<PieceSymbol>()

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c]
      if (!cell || cell.color !== turn || cell.type === 'k') continue
      const sq = `${FILES[c]}${8 - r}` as Square
      const attackers = countAttackersOnSquare(chess, sq, opp)
      if (attackers.length === 0) continue

      const defenders = countAttackersOnSquare(chess, sq, turn)
      const cheapestAttacker = Math.min(...attackers.map((a) => PIECE_VALUES[a.type]))

      const isHanging = defenders.length === 0
      const isBadTrade = cheapestAttacker < PIECE_VALUES[cell.type]
      const outnumbered = attackers.length > defenders.length

      if (isHanging || isBadTrade || outnumbered) {
        endangeredByType.add(cell.type)
      }
    }
  }

  if (endangeredByType.has('q')) {
    diagnostics.push({
      id: 'danger-Queen',
      severity: 'danger',
      title: `${sideName}'s Queen Is Exposed`,
      message:
        'A gentle warning: your Queen is standing in harm’s way without a fair trade behind her. Give her a calmer square before pushing onward.',
    })
  }
  if (endangeredByType.has('r')) {
    diagnostics.push({
      id: 'danger-Rook',
      severity: 'danger',
      title: `${sideName}'s Rook Needs Backup`,
      message:
        'One of your Rooks is feeling enemy pressure without enough friends watching over it. Reinforce its post or guide it to quieter ground.',
    })
  }
  if (endangeredByType.has('n')) {
    diagnostics.push({
      id: 'danger-knight',
      severity: 'danger',
      title: 'Knight (Horse) In Danger',
      message:
        'Notice your Knight (Horse) standing out on a limb without sturdy backup. See whether a friendly defender or a calmer outpost keeps it safe.',
    })
  }
  if (endangeredByType.has('b')) {
    diagnostics.push({
      id: 'danger-bishop',
      severity: 'danger',
      title: 'Bishop Under Pressure',
      message:
        'One of your Bishops sits along a live enemy line without steady protection. Check who can watch its diagonal.',
    })
  }
  if (endangeredByType.has('p')) {
    diagnostics.push({
      id: 'danger-pawn',
      severity: 'danger',
      title: 'Unguarded Pawn Ahead',
      message:
        'A forward Pawn is standing alone right now — remember pawns can only march forward, so check if a neighbor can steady it.',
    })
  }

  // Locate current side's King
  const kingSq = (() => {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c]
        if (cell && cell.color === turn && cell.type === 'k') {
          return `${FILES[c]}${8 - r}` as Square
        }
      }
    }
    return turn === 'w' ? ('e1' as Square) : ('e8' as Square)
  })()

  // 3. Absolute Pin Detection
  const pinnedTypes = findPinnedPieceTypes(chess, kingSq, turn)
  if (pinnedTypes.size > 0) {
    const pinnedNames = Array.from(pinnedTypes).map((t) => PIECE_FRIENDLY[t])
    diagnostics.push({
      id: 'flaw-pinned-piece',
      severity: 'flaw',
      title: `Pinned ${pinnedNames[0]} Shielding Your King`,
      message: `Your ${pinnedNames.join(' / ')} is pinned along a ray in front of your King and cannot freely step away. Look for a calm way to break the alignment or lend it support.`,
    })
  }

  // 4. Trapped / Zero-Mobility Piece Detection
  const trappedTypes = findTrappedPieceTypes(chess, turn, sanHistory.length)
  if (trappedTypes.size > 0) {
    const trappedNames = Array.from(trappedTypes).map((t) => PIECE_FRIENDLY[t])
    diagnostics.push({
      id: 'flaw-trapped-piece',
      severity: 'flaw',
      title: `Trapped ${trappedNames[0]} Short on Breathing Room`,
      message: `Your ${trappedNames.join(' / ')} is hemmed in with no safe escape square right now. Clear a quiet retreat lane before the net closes.`,
    })
  }

  // 5. King Safety & Pawn Shield Weakness
  const fPawnMissingOrPushed =
    turn === 'w' ? chess.get('f2')?.type !== 'p' : chess.get('f7')?.type !== 'p'
  const gPawnPushedFar =
    turn === 'w'
      ? chess.get('g2')?.type !== 'p' && chess.get('g3')?.type !== 'p'
      : chess.get('g7')?.type !== 'p' && chess.get('g6')?.type !== 'p'

  const kingRank = Number(kingSq[1])
  const kingFile = FILES.indexOf(kingSq[0] as (typeof FILES)[number])
  const kingExposedInOpen =
    (turn === 'w' && kingRank >= 3) || (turn === 'b' && kingRank <= 6)
  const kingUnprotectedInCenter =
    (kingSq === 'e1' || kingSq === 'e8' || kingSq[1] === '2' || kingSq[1] === '7') &&
    fPawnMissingOrPushed

  // Check castled King's own pawn shield (at least 2 shield pawns missing/pushed far)
  let castledShieldBroken = false
  if ((turn === 'w' && kingRank === 1) || (turn === 'b' && kingRank === 8)) {
    const shieldRankA = turn === 'w' ? 2 : 7
    const shieldRankB = turn === 'w' ? 3 : 6
    if (kingFile >= 6) {
      let intactShield = 0
      for (const f of ['f', 'g', 'h'] as const) {
        const pA = chess.get(`${f}${shieldRankA}` as Square)
        const pB = chess.get(`${f}${shieldRankB}` as Square)
        if ((pA?.color === turn && pA.type === 'p') || (pB?.color === turn && pB.type === 'p')) {
          intactShield++
        }
      }
      if (intactShield <= 1) castledShieldBroken = true
    } else if (kingFile <= 2) {
      let intactShield = 0
      for (const f of ['a', 'b', 'c'] as const) {
        const pA = chess.get(`${f}${shieldRankA}` as Square)
        const pB = chess.get(`${f}${shieldRankB}` as Square)
        if ((pA?.color === turn && pA.type === 'p') || (pB?.color === turn && pB.type === 'p')) {
          intactShield++
        }
      }
      if (intactShield <= 1) castledShieldBroken = true
    }
  }

  if (
    kingExposedInOpen ||
    kingUnprotectedInCenter ||
    castledShieldBroken ||
    (fPawnMissingOrPushed && gPawnPushedFar)
  ) {
    diagnostics.push({
      id: 'flaw-king-shield',
      severity: 'flaw',
      title: 'King Shield Weakened',
      message: kingExposedInOpen
        ? 'Your King has wandered into open ground without pawn shelter. Guide him back toward safer cover.'
        : 'Open drafts have appeared around your King’s pawn shelter — watch the diagonals leading toward home.',
    })
  }

  // 6. Repetitive / Undeveloped Strategy Flaw Detection
  let backRankMinorLeft = 0
  const homeSquares: Square[] =
    turn === 'w' ? ['b1', 'c1', 'f1', 'g1'] : ['b8', 'c8', 'f8', 'g8']
  for (const sq of homeSquares) {
    const p = chess.get(sq)
    if (p && p.color === turn && (p.type === 'n' || p.type === 'b')) {
      backRankMinorLeft++
    }
  }
  const queenHomeSq: Square = turn === 'w' ? 'd1' : 'd8'
  const queenLeftEarly =
    sanHistory.length >= 2 &&
    sanHistory.length <= 10 &&
    backRankMinorLeft >= 3 &&
    !(chess.get(queenHomeSq)?.color === turn && chess.get(queenHomeSq)?.type === 'q')

  if (sanHistory.length >= 6 && backRankMinorLeft >= 3) {
    diagnostics.push({
      id: 'flaw-development',
      severity: 'flaw',
      title: 'Quiet Pieces Waiting at Home',
      message:
        'Notice how several Knights and Bishops are still resting on the back rank. Inviting new pieces into the flow keeps your whole formation alive.',
    })
  } else if (queenLeftEarly) {
    diagnostics.push({
      id: 'flaw-early-queen',
      severity: 'flaw',
      title: 'Early Queen Adventure',
      message:
        'Your Queen stepped out ahead of her companions — inviting Knights and Bishops into play first gives her a far steadier stage.',
    })
  }

  // 7. Conceptual Comparison against Target Blueprint (strictly zero square coordinates leaked!)
  const targetBoard = targetChess.board()
  let targetCenterControl = 0
  let curCenterControl = 0
  for (const r of [3, 4]) {
    for (const c of [2, 3, 4, 5]) {
      const tCell = targetBoard[r][c]
      const cCell = board[r][c]
      if (tCell && tCell.color === turn) targetCenterControl += c === 3 || c === 4 ? 2 : 1
      if (cCell && cCell.color === turn) curCenterControl += c === 3 || c === 4 ? 2 : 1
    }
  }
  // Also count active central influence from current side's pieces on the 4 core center squares
  const coreCenterSqs: Square[] = ['d4', 'e4', 'd5', 'e5']
  let curCenterInfluence = 0
  let targetCenterInfluence = 0
  for (const cSq of coreCenterSqs) {
    if (countAttackersOnSquare(chess, cSq, turn).length > 0) curCenterInfluence++
    if (countAttackersOnSquare(targetChess, cSq, turn).length > 0) targetCenterInfluence++
  }

  if (
    targetCenterControl > curCenterControl + 1 ||
    (targetCenterInfluence >= 3 && curCenterInfluence <= 1 && sanHistory.length >= 2)
  ) {
    diagnostics.push({
      id: 'advice-center',
      severity: 'advice',
      title: 'Room to Claim the Center',
      message:
        'Look at how the target formation gathers gently around the middle of the board. Think about inviting a central Pawn or minor piece inward.',
    })
  }

  // Check if target castled (kingside or queenside, White or Black) while current position hasn't
  const rankStr = turn === 'w' ? '1' : '8'
  const targetCastledKingside =
    targetChess.get(`g${rankStr}` as Square)?.type === 'k' &&
    targetChess.get(`f${rankStr}` as Square)?.type === 'r'
  const curCastledKingside =
    chess.get(`g${rankStr}` as Square)?.type === 'k' &&
    chess.get(`f${rankStr}` as Square)?.type === 'r'
  const targetCastledQueenside =
    targetChess.get(`c${rankStr}` as Square)?.type === 'k' &&
    targetChess.get(`d${rankStr}` as Square)?.type === 'r'
  const curCastledQueenside =
    chess.get(`c${rankStr}` as Square)?.type === 'k' &&
    chess.get(`d${rankStr}` as Square)?.type === 'r'

  if (
    sanHistory.length >= 4 &&
    ((targetCastledKingside && !curCastledKingside) ||
      (targetCastledQueenside && !curCastledQueenside))
  ) {
    const flank = targetCastledKingside ? 'Kingside' : 'Queenside'
    diagnostics.push({
      id: 'advice-castle',
      severity: 'advice',
      title: 'Peaceful King Shelter Awaits',
      message: `Clearing the path on your ${flank} lets your King and Rook tuck neatly into a castled sanctuary in one calm turn.`,
    })
  }

  if (diagnostics.length === 0) {
    diagnostics.push({
      id: 'praise-solid',
      severity: 'praise',
      title: 'Calm, Balanced Formation',
      message:
        sanHistory.length === 0
          ? 'A quiet starting board. Notice which Pawns open friendly lanes for Bishops and where the Knights want to settle.'
          : `Lovely composure — every ${PIECE_FRIENDLY.n}, Bishop, and Pawn is safely watched. Keep scanning one peaceful step ahead.`,
    })
  }

  return diagnostics
}

export interface PositionHarmony {
  score: number
  label: string
  summary: string
}

/**
 * Computes a 0–100 Position Harmony / Serenity meter for Master Kenji's coaching view,
 * rewarding safe pieces, sheltered Kings, active development, and central balance
 * without ever revealing move coordinates.
 */
export function computePositionHarmony(
  chess: Chess,
  color: Color = chess.turn()
): PositionHarmony {
  const opp: Color = color === 'w' ? 'b' : 'w'
  const board = chess.board()
  let score = 76

  // 1. Check pressure
  if (chess.turn() === color && chess.inCheck()) {
    score -= 22
  }

  // 2. Hanging / endangered piece penalties
  const dangerPenalty: Record<PieceSymbol, number> = {
    p: 7,
    n: 13,
    b: 13,
    r: 18,
    q: 24,
    k: 0,
  }
  let endangeredCount = 0
  let kingSq: Square = color === 'w' ? 'e1' : 'e8'

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c]
      if (!cell || cell.color !== color) continue
      const sq = `${FILES[c]}${8 - r}` as Square
      if (cell.type === 'k') {
        kingSq = sq
        continue
      }
      const attackers = countAttackersOnSquare(chess, sq, opp)
      if (attackers.length === 0) continue
      const defenders = countAttackersOnSquare(chess, sq, color)
      const cheapest = Math.min(...attackers.map((a) => PIECE_VALUES[a.type]))
      if (
        defenders.length === 0 ||
        cheapest < PIECE_VALUES[cell.type] ||
        attackers.length > defenders.length
      ) {
        score -= dangerPenalty[cell.type]
        endangeredCount++
      }
    }
  }

  // 3. Pin penalty
  const pinnedCount = findPinnedPieceTypes(chess, kingSq, color).size
  score -= pinnedCount * 9

  // 4. King safety vs shelter bonus
  const kingRank = Number(kingSq[1])
  const kingFile = FILES.indexOf(kingSq[0] as (typeof FILES)[number])
  const kingExposed =
    (color === 'w' && kingRank >= 3) || (color === 'b' && kingRank <= 6)
  const fPawnMissing =
    color === 'w' ? chess.get('f2')?.type !== 'p' : chess.get('f7')?.type !== 'p'
  const castled =
    ((color === 'w' && kingRank === 1) || (color === 'b' && kingRank === 8)) &&
    (kingFile >= 6 || kingFile <= 2)

  if (kingExposed) {
    score -= 20
  } else if (castled) {
    score += 10
  } else if (fPawnMissing && (kingSq === 'e1' || kingSq === 'e8')) {
    score -= 12
  }

  // 5. Minor piece development bonus (count surviving Knights/Bishops actively developed off home squares)
  const homeSquareSet = new Set<Square>(
    color === 'w' ? ['b1', 'c1', 'f1', 'g1'] : ['b8', 'c8', 'f8', 'g8']
  )
  let developedMinors = 0
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c]
      if (!cell || cell.color !== color || (cell.type !== 'n' && cell.type !== 'b')) {
        continue
      }
      const sq = `${FILES[c]}${8 - r}` as Square
      if (!homeSquareSet.has(sq)) {
        developedMinors++
      }
    }
  }
  score += Math.min(12, developedMinors * 3)

  // 6. Central influence bonus
  const coreCenter: Square[] = ['d4', 'e4', 'd5', 'e5']
  let centerInfluence = 0
  for (const sq of coreCenter) {
    if (countAttackersOnSquare(chess, sq, color).length > 0) centerInfluence++
  }
  score += Math.min(8, centerInfluence * 2)

  const clamped = Math.max(8, Math.min(100, Math.round(score)))

  if (clamped >= 88) {
    return {
      score: clamped,
      label: 'Radiant Harmony',
      summary: 'Every piece supports its neighbor — a truly poised, serene position.',
    }
  }
  if (clamped >= 70) {
    return {
      score: clamped,
      label: 'Calm Balance',
      summary: 'Steady footing across the board. Invite sleeping pieces gently toward the center.',
    }
  }
  if (clamped >= 48) {
    return {
      score: clamped,
      label: 'Gentle Tension',
      summary:
        endangeredCount > 0
          ? 'A piece or two feels exposed — check who can lend calm protection.'
          : 'A few drafts have opened around your position; steady your structure first.',
    }
  }
  return {
    score: clamped,
    label: 'Needs Shelter',
    summary: 'Heavy pressure right now — pause, safeguard your King and loose pieces first.',
  }
}

