import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { REAL_CHESS_BLUEPRINTS } from '../../data/realChessLibrary'
import { ACADEMY_LESSONS, buildAcademyPuzzle } from '../../modes/AcademyView'
import { DETECTIVE_CASES, buildDetectivePuzzle } from '../../modes/DetectiveModeView'
import { buildStoryStagePuzzle } from '../../modes/StoryModeView'
import {
  buildStoryStageBundle,
  estimateFormationDistanceForStory,
  estimateMinPlayerMovesToFinish,
  evaluateStoryOutcome,
  getPlayerScopedPuzzle,
  getStoryLineState,
  getStoryMoveBudget,
  getStoryRivalAggression,
  getStoryRivalAwareHint,
  isSelfBreakingMove,
  isStoryFormationIntact,
  pickStoryOpponentReply,
} from '../storyBriefingEngine'
import {
  generateBlueprint,
  generateSymmetricSabotageTargets,
} from '../blueprintGenerator'
import {
  chooseSabotageBotMove,
  getNextGuidedHint,
  pickSabotageBotMove,
} from '../hintAndBot'
import { analyzePositionForSensei, computePositionHarmony } from '../senseiAnalyzer'
import {
  calculateRerollPenalty,
  checkTargetFeasibility,
  createInitialSideState,
  evaluateTargetMatch,
  parseSquare,
  recalculateSidePoints,
  rerollDynamicTarget,
  resolveMatchOutcome,
} from '../scoringAndFeasibility'

describe('Re:Chess Core Engine', () => {
  it('generates deterministic blueprints reachable via solutionSan across all target modes', () => {
    for (const targetMode of ['lit-cells', 'spotlight', 'full-board'] as const) {
      const a = generateBlueprint({
        seed: 'test-seed-2026',
        plyCount: 6,
        targetMode,
        forgiving: true,
      })
      const b = generateBlueprint({
        seed: 'test-seed-2026',
        plyCount: 6,
        targetMode,
        forgiving: true,
      })

      expect(a.targetFen).toBe(b.targetFen)
      expect(a.solutionSan).toEqual(b.solutionSan)
      expect(a.targetSpecs.length).toBeGreaterThan(0)

      const play = new Chess()
      const initialEval = evaluateTargetMatch(play, a.targetFen, targetMode, a.targetSpecs)
      expect(initialEval.isComplete).toBe(false)

      for (const san of a.solutionSan) {
        play.move(san)
      }
      expect(play.fen()).toBe(a.targetFen)

      const finalEval = evaluateTargetMatch(play, a.targetFen, targetMode, a.targetSpecs)
      expect(finalEval.isComplete).toBe(true)
      expect(finalEval.proximityPoints).toBe(1000)
    }
  })

  it('generates symmetric 0%-luck targets for 1v1 Sabotage', () => {
    const { whiteSpecs, blackSpecs } = generateSymmetricSabotageTargets(
      'sabotage-alpha',
      'spotlight'
    )
    expect(whiteSpecs.length).toBeGreaterThanOrEqual(3)
    expect(whiteSpecs.length).toBe(blackSpecs.length)

    for (let i = 0; i < whiteSpecs.length; i++) {
      expect(whiteSpecs[i].color).toBe('w')
      expect(blackSpecs[i].color).toBe('b')
      expect(whiteSpecs[i].piece).toBe(blackSpecs[i].piece)
      expect(whiteSpecs[i].square[0]).toBe(blackSpecs[i].square[0])
      expect(Number(whiteSpecs[i].square[1]) + Number(blackSpecs[i].square[1])).toBe(9)
    }
  })

  it('detects infeasibility when a required pawn moves past its target or a piece is captured', () => {
    const chess = new Chess()
    // Target requires a White pawn on e3
    const pawnTarget = [{ square: 'e3' as const, piece: 'p' as const, color: 'w' as const }]
    expect(checkTargetFeasibility(chess, 'spotlight', pawnTarget, undefined, 'w').feasible).toBe(true)

    // Push e2 -> e4: e-pawn is now past e3, and d2/f2 pawns cannot capture onto e3 if enemy has no pieces on e3 — wait!
    // Actually d2/f2 COULD theoretically capture onto e3 if Black enters e3!
    // What if ALL 8 White pawns are pushed to rank 4? Or if pawn target is e3 and d/f pawns already moved to d4/f4:
    chess.move('e4')
    chess.move('a6')
    chess.move('d4')
    chess.move('a5')
    chess.move('f4')
    const pastResult = checkTargetFeasibility(chess, 'spotlight', pawnTarget, undefined, 'w')
    expect(pastResult.feasible).toBe(false)

    // Capture check: remove White's only Queen when Queen is required on d4
    const noQueenBoard = new Chess('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1')
    // Even with pawns remaining, if there are also 8 pawns required as pawns, spare pawns = 0!
    const allPawnsPlusQueen = [
      { square: 'd4' as const, piece: 'q' as const, color: 'w' as const },
      ...(['a2', 'b2', 'c2', 'd2', 'e2', 'f2', 'g2', 'h2'] as const).map((sq) => ({
        square: sq,
        piece: 'p' as const,
        color: 'w' as const,
      })),
    ]
    const capResult = checkTargetFeasibility(
      noQueenBoard,
      'spotlight',
      allPawnsPlusQueen,
      undefined,
      'w'
    )
    expect(capResult.feasible).toBe(false)
  })

  it('rerolls feasible dynamic targets and drives Net Points negative under repeated obstructions', () => {
    const chess = new Chess()
    chess.move('e4')
    chess.move('e5')
    chess.move('Qh5')
    chess.move('Nc6')

    const initialTargets = [
      { square: 'c4' as const, piece: 'b' as const, color: 'w' as const },
      { square: 'f3' as const, piece: 'n' as const, color: 'w' as const },
      { square: 'd4' as const, piece: 'p' as const, color: 'w' as const },
    ]
    let side = createInitialSideState('w', initialTargets)

    // Simulate 3 obstructions -> penalties 150 + 300 + 450 = 900; with 0 or 333 proximity => negative netPoints
    for (let i = 1; i <= 3; i++) {
      const penalty = calculateRerollPenalty(i)
      const nextSpecs = rerollDynamicTarget(chess, 'w', 'spotlight', i * 17)
      expect(nextSpecs.length).toBeGreaterThan(0)
      expect(
        checkTargetFeasibility(chess, 'spotlight', nextSpecs, undefined, 'w').feasible
      ).toBe(true)
      expect(
        evaluateTargetMatch(chess, '', 'spotlight', nextSpecs, 'w').isComplete
      ).toBe(false)

      side = {
        ...side,
        targetSpecs: nextSpecs,
        variationIndex: side.variationIndex + 1,
        rerollCount: i,
        penaltyPoints: side.penaltyPoints + penalty,
      }
      side = recalculateSidePoints(chess, side, 'spotlight')
    }

    expect(side.penaltyPoints).toBe(900)
    expect(side.netPoints).toBeLessThan(0)
  })

  it('awards Checkmate victory strictly by Net Points, NOT to the side that gave Checkmate', () => {
    // Fool's Mate: Black delivers Checkmate (Qh4#), but White matched targets and Black took obstruction penalties!
    const chess = new Chess()
    chess.move('f3')
    chess.move('e5')
    chess.move('g4')
    chess.move('Qh4#')

    expect(chess.isCheckmate()).toBe(true)

    const whiteSpecs = [
      { square: 'f3' as const, piece: 'p' as const, color: 'w' as const },
      { square: 'g4' as const, piece: 'p' as const, color: 'w' as const },
      { square: 'c4' as const, piece: 'b' as const, color: 'w' as const },
    ]
    const blackSpecs = [
      { square: 'c5' as const, piece: 'b' as const, color: 'b' as const },
      { square: 'f6' as const, piece: 'n' as const, color: 'b' as const },
    ]

    const whiteState = recalculateSidePoints(
      chess,
      createInitialSideState('w', whiteSpecs),
      'spotlight'
    )
    const blackRaw = createInitialSideState('b', blackSpecs)
    const blackState = recalculateSidePoints(
      chess,
      { ...blackRaw, rerollCount: 1, penaltyPoints: 150 },
      'spotlight'
    )

    expect(whiteState.netPoints).toBe(667)
    expect(blackState.netPoints).toBe(-150)

    const outcome = resolveMatchOutcome({
      chess,
      whiteState,
      blackState,
      targetMode: 'spotlight',
      turnCount: 4,
    })

    expect(outcome.ended).toBe(true)
    expect(outcome.endReason).toBe('checkmate')
    expect(outcome.winner).toBe('w')
    expect(outcome.whiteFinalPoints).toBe(667)
    expect(outcome.blackFinalPoints).toBe(-150)
  })

  it('validates all 8 Guided Academy lessons play legally to completion', () => {
    for (const lesson of ACADEMY_LESSONS) {
      const puzzle = buildAcademyPuzzle(lesson)
      const chess = new Chess()
      for (const san of puzzle.solutionSan) {
        const move = chess.move(san)
        expect(move).not.toBeNull()
      }
      const res = evaluateTargetMatch(
        chess,
        puzzle.targetFen,
        puzzle.targetMode,
        puzzle.targetSpecs
      )
      expect(res.isComplete).toBe(true)
    }
  })

  it('validates Playtest Lab obstruction FEN triggers feasibility break on Qxc4', () => {
    const demoChess = new Chess('4k3/2q5/8/8/2B5/8/8/4K1N1 b - - 0 1')
    const wSpecs = [
      { square: 'c4' as const, piece: 'b' as const, color: 'w' as const },
      { square: 'f3' as const, piece: 'n' as const, color: 'w' as const },
      { square: 'e2' as const, piece: 'k' as const, color: 'w' as const },
    ]
    expect(checkTargetFeasibility(demoChess, 'spotlight', wSpecs, undefined, 'w').feasible).toBe(true)
    demoChess.move({ from: 'c7', to: 'c4' })
    expect(checkTargetFeasibility(demoChess, 'spotlight', wSpecs, undefined, 'w').feasible).toBe(false)
    expect(checkTargetFeasibility(demoChess, 'lit-cells', wSpecs, undefined, 'w').feasible).toBe(false)
  })

  it('verifies all 80 REAL_CHESS_BLUEPRINTS lines have valid metadata and 100% legal moves', () => {
    expect(REAL_CHESS_BLUEPRINTS.length).toBe(80)
    for (const line of REAL_CHESS_BLUEPRINTS) {
      expect(line.eco.length).toBeGreaterThanOrEqual(3)
      expect(line.strategySummary.length).toBeGreaterThan(10)
      expect(line.whiteCounterBrief.enemyPlan.length).toBeGreaterThan(10)
      expect(line.whiteCounterBrief.yourJob.length).toBeGreaterThan(10)
      expect(line.blackCounterBrief.enemyPlan.length).toBeGreaterThan(10)
      expect(line.blackCounterBrief.yourJob.length).toBeGreaterThan(10)
      expect(line.movesSan.length).toBeGreaterThanOrEqual(22)

      const chess = new Chess()
      for (const san of line.movesSan) {
        const moved = chess.move(san)
        expect(moved, `Invalid move ${san} in ${line.id}`).not.toBeNull()
      }
    }
  })

  it('verifies generateBlueprint always pulls authentic openings with strategySummary', () => {
    const bp = generateBlueprint({
      seed: 'real-check-1',
      plyCount: 6,
      targetMode: 'spotlight',
    })
    expect(bp.openingName).toBeTruthy()
    expect(bp.strategySummary).toBeTruthy()
    expect(bp.eco).toBeTruthy()
  })

  it('verifies all 240 Story Mode stages build valid real-chess solvable puzzles', () => {
    let count = 0
    for (let w = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; w <= 8; w = (w + 1) as typeof w) {
      for (let s = 1; s <= 30; s++) {
        const { puzzle, meta } = buildStoryStagePuzzle(w, s)
        expect(meta.globalStageNumber).toBe((w - 1) * 30 + s)
        const c = new Chess()
        for (const san of puzzle.solutionSan) {
          c.move(san)
        }
        const evalRes = evaluateTargetMatch(
          c,
          puzzle.targetFen,
          puzzle.targetMode,
          puzzle.targetSpecs
        )
        expect(evalRes.isComplete).toBe(true)
        count++
      }
    }
    expect(count).toBe(240)
  })

  it('verifies 240 unique Story stages per side, escalating Stage 31 depth, captures/multi-hops, and single-side AI replies', () => {
    const whitePlacements = new Set<string>()
    const blackPlacements = new Set<string>()
    let stagesWithCaptures = 0
    let stagesWithMultiHop = 0

    for (let w = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; w <= 8; w = (w + 1) as typeof w) {
      for (let s = 1; s <= 30; s++) {
        const whiteBundle = buildStoryStageBundle(w, s, 'w')
        const blackBundle = buildStoryStageBundle(w, s, 'b')

        whitePlacements.add(whiteBundle.puzzle.targetFen.split(' ')[0])
        blackPlacements.add(blackBundle.puzzle.targetFen.split(' ')[0])

        expect(whiteBundle.briefing.enemyPlan.length).toBeGreaterThan(15)
        expect(whiteBundle.briefing.yourJob.length).toBeGreaterThan(15)
        expect(whiteBundle.briefing.playerMoveSteps.length).toBeGreaterThan(0)
        expect(blackBundle.briefing.playerMoveSteps.length).toBeGreaterThan(0)

        if (whiteBundle.briefing.capturesCount > 0) stagesWithCaptures++
        if (whiteBundle.briefing.maxPieceHops >= 3) stagesWithMultiHop++
      }
    }

    expect(whitePlacements.size).toBe(240)
    expect(blackPlacements.size).toBe(240)
    expect(stagesWithCaptures).toBeGreaterThanOrEqual(40)
    expect(stagesWithMultiHop).toBeGreaterThanOrEqual(35)

    // Stage 31 (World 2, Stage 1) must continue escalating and never reset to simple 2-move Stage 1 boards
    const stage1White = buildStoryStageBundle(1, 1, 'w')
    const stage31White = buildStoryStageBundle(2, 1, 'w')
    const stage31Black = buildStoryStageBundle(2, 1, 'b')
    expect(stage31White.puzzle.solutionSan.length).toBeGreaterThanOrEqual(9)
    expect(stage31Black.puzzle.solutionSan.length).toBeGreaterThanOrEqual(9)
    expect(stage31White.puzzle.solutionSan.length).toBeGreaterThan(
      stage1White.puzzle.solutionSan.length
    )

    // Single-side opponent AI responds legally and keeps target feasible
    const chess = new Chess()
    const reply = pickStoryOpponentReply(chess, stage31Black.puzzle, [], 'w')
    expect(reply).not.toBeNull()
    expect(
      checkTargetFeasibility(
        chess,
        stage31Black.puzzle.targetMode,
        stage31Black.puzzle.targetSpecs,
        stage31Black.puzzle.targetFen
      ).feasible
    ).toBe(true)
  })

  it('verifies Sensei analyzer detects endangered Knight and weakened King shield without leaking moves', () => {
    const flawedChess = new Chess('r1bqkbnr/pppp1ppp/2n5/4N3/8/6P1/PPPP3P/RNBQKB1R w KQkq - 0 4')
    const targetChess = new Chess()
    targetChess.move('e4')
    targetChess.move('e5')

    const diags = analyzePositionForSensei(flawedChess, targetChess, ['e4', 'e5', 'Nf3', 'Nc6', 'Nxe5', 'g3'])
    const combined = diags.map((d) => `${d.title} ${d.message}`).join(' ')
    expect(combined).toContain('Knight (Horse)')
    expect(combined).toContain('King')
    // Must NEVER reveal exact chess notation moves like Nxe5 or Nf3 or e2-e4
    expect(combined).not.toMatch(/\b[NBRQK][a-h][1-8]\b/)
  })

  it('verifies all 10 Detective Mode forensic cases play legally to completion', () => {
    expect(DETECTIVE_CASES.length).toBe(10)
    for (const cSpec of DETECTIVE_CASES) {
      const puzzle = buildDetectivePuzzle(cSpec)
      const chess = new Chess()
      for (const san of puzzle.solutionSan) {
        const m = chess.move(san)
        expect(m).not.toBeNull()
      }
      const res = evaluateTargetMatch(
        chess,
        puzzle.targetFen,
        puzzle.targetMode,
        puzzle.targetSpecs
      )
      expect(res.isComplete).toBe(true)
    }
  })

  it('verifies all 240x2 Story stages complete on player-only scoped formations while staying intact on-script', () => {
    for (let w = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; w <= 8; w = (w + 1) as typeof w) {
      for (let s = 1; s <= 30; s++) {
        for (const color of ['w', 'b'] as const) {
          const bundle = buildStoryStageBundle(w, s, color)
          const scoped = getPlayerScopedPuzzle(bundle.puzzle, color)
          const chess = new Chess()
          expect(
            evaluateTargetMatch(
              chess,
              scoped.targetFen,
              scoped.targetMode,
              scoped.targetSpecs
            ).isComplete,
            `Initial board already complete on w${w}-s${s}-${color}`
          ).toBe(false)

          const sol = scoped.solutionSan
          const opp = color === 'w' ? 'b' : 'w'
          const budget = getStoryMoveBudget(w, scoped.parMoves)
          const san: string[] = []
          let completedEarly = false
          let playerMovesSoFar = 0

          for (let i = 0; i < sol.length; i++) {
            if (chess.turn() === color) {
              expect(
                estimateMinPlayerMovesToFinish(chess, scoped, color),
                `w${w}-s${s}-${color} LB exceeds remaining budget at player move ${playerMovesSoFar}`
              ).toBeLessThanOrEqual(budget - playerMovesSoFar)

              const moved = chess.move(sol[i])
              expect(moved, `w${w}-s${s}-${color} player ply ${i}`).not.toBeNull()
              san.push(moved!.san)
              playerMovesSoFar++
            } else {
              const reply = pickStoryOpponentReply(chess, scoped, san, opp, 1.0)
              expect(reply?.san, `w${w}-s${s}-${color} AI reply ${i}`).toBe(sol[i])
              const moved = chess.move(reply!)
              san.push(moved.san)
            }

            expect(
              isStoryFormationIntact(chess, scoped, color).intact,
              `w${w}-s${s}-${color} intact at ply ${i}`
            ).toBe(true)

            if (
              evaluateTargetMatch(
                chess,
                scoped.targetFen,
                scoped.targetMode,
                scoped.targetSpecs,
                color
              ).isComplete
            ) {
              completedEarly = true
              break
            }
          }

          expect(
            completedEarly,
            `w${w}-s${s}-${color} failed to complete player formation`
          ).toBe(true)
        }
      }
    }
  }, 30000)

  it('verifies Story Rival AI punishes off-script blunders scaled by world aggression, gates even trades >= 0.7, tolerates transpositions, and enforces budgets', () => {
    const stage31Black = buildStoryStageBundle(2, 1, 'b')
    const chess = new Chess('rnbqkbnr/pppp1ppp/8/8/4p3/2N2N2/PPPPPPPP/R1BQKB1R b KQkq - 0 1')
    const customPuzzle = {
      ...stage31Black.puzzle,
      targetMode: 'spotlight' as const,
      targetSpecs: [
        { square: 'f3' as const, piece: 'n' as const, color: 'w' as const },
        { square: 'c3' as const, piece: 'n' as const, color: 'w' as const },
      ],
      solutionSan: ['Nc3', 'd6'],
    }

    // Favorable trade (pawn for knight, value +2) gated at >= 0.5
    const gmReply = pickStoryOpponentReply(chess, customPuzzle, ['Nf3'], 'b', 1.0)
    expect(gmReply?.san).toBe('exf3')

    const world3Reply = pickStoryOpponentReply(chess, customPuzzle, ['Nf3'], 'b', 0.4)
    expect(world3Reply?.san).not.toBe('exf3')

    const onScriptReply = pickStoryOpponentReply(chess, customPuzzle, ['Nc3'], 'b', 1.0)
    expect(onScriptReply?.san).toBe('d6')

    chess.move('exf3')
    expect(isStoryFormationIntact(chess, customPuzzle, 'w').intact).toBe(false)

    // Even trade (knight for defended knight, value 0) gated at >= 0.7
    const evenChess = new Chess('r1bqkbnr/pppppppp/8/8/3n4/5N2/PPPPPPPP/RNBQKB1R b KQkq - 0 1')
    const evenTarget = evenChess
      .moves({ verbose: true })
      .find((m) => m.from === 'd4' && m.to === 'f3')
    expect(evenTarget).toBeDefined()

    const evenPuzzle = {
      ...stage31Black.puzzle,
      targetMode: 'spotlight' as const,
      targetSpecs: [
        { square: 'f3' as const, piece: 'n' as const, color: 'w' as const },
        { square: 'b1' as const, piece: 'n' as const, color: 'w' as const },
      ],
      solutionSan: ['Nf3', 'd6'],
    }
    const world5Even = pickStoryOpponentReply(evenChess, evenPuzzle, ['e3'], 'b', 0.65)
    expect(world5Even?.san).not.toBe(evenTarget!.san)
    const world6Even = pickStoryOpponentReply(evenChess, evenPuzzle, ['e3'], 'b', 0.75)
    expect(world6Even?.san).toBe(evenTarget!.san)

    // Transposition tolerance: playing White's 2nd blueprint move first stays !deviated
    let foundSwappableStage = false
    for (let s = 1; s <= 30; s++) {
      const b = buildStoryStageBundle(2, s, 'w')
      const scoped = getPlayerScopedPuzzle(b.puzzle, 'w')
      const sol = scoped.solutionSan
      if (sol.length < 4) continue
      const tChess = new Chess()
      const firstSwap = (() => {
        try {
          return tChess.move(sol[2])
        } catch {
          return null
        }
      })()
      if (!firstSwap) continue

      const lineState1 = getStoryLineState(scoped, [firstSwap.san], 'w')
      expect(lineState1.deviated).toBe(false)
      const aiReply = pickStoryOpponentReply(tChess, scoped, [firstSwap.san], 'b', 0.3)
      expect(aiReply).not.toBeNull()
      tChess.move(aiReply!)
      expect(isStoryFormationIntact(tChess, scoped, 'w').intact).toBe(true)

      const secondSwap = (() => {
        try {
          return tChess.move(sol[0])
        } catch {
          return null
        }
      })()
      if (!secondSwap) continue

      const histAfterSwap = [firstSwap.san, aiReply!.san, secondSwap.san]
      expect(getStoryLineState(scoped, histAfterSwap, 'w').deviated).toBe(false)

      const oppPlannedSans = sol.filter((_, idx) => idx % 2 === 1)
      expect(oppPlannedSans).toContain(aiReply!.san)
      foundSwappableStage = true
      break
    }
    expect(foundSwappableStage).toBe(true)

    let prevAgg = 0
    for (let w = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; w <= 8; w = (w + 1) as typeof w) {
      const aggr = getStoryRivalAggression(w)
      expect(aggr).toBeGreaterThanOrEqual(prevAgg)
      prevAgg = aggr
      for (let par = 1; par <= 15; par++) {
        expect(getStoryMoveBudget(w, par)).toBeGreaterThanOrEqual(par + 3)
      }
    }
  })

  it('detects self-breaking home-pawn pushes in Forgiving full-board stages while allowing blueprint moves', () => {
    const bundle = buildStoryStageBundle(1, 21, 'w')
    expect(bundle.puzzle.forgiving).toBe(true)
    const scoped = getPlayerScopedPuzzle(bundle.puzzle, 'w')
    const startChess = new Chess()

    const homePawnSpec = scoped.targetSpecs.find(
      (s) => s.color === 'w' && s.piece === 'p' && s.square.endsWith('2')
    )
    expect(homePawnSpec).toBeDefined()

    const pawnSq = homePawnSpec!.square
    const pushTarget = `${pawnSq[0]}3` as typeof pawnSq
    const breakingCheck = isSelfBreakingMove(
      startChess,
      { from: pawnSq, to: pushTarget },
      scoped,
      'w'
    )
    expect(breakingCheck.breaking).toBe(true)

    const legal = startChess.moves({ verbose: true })
    const firstSol = legal.find((m) => m.san === scoped.solutionSan[0])!
    expect(
      isSelfBreakingMove(
        startChess,
        { from: firstSol.from, to: firstSol.to },
        scoped,
        'w'
      ).breaking
    ).toBe(false)
  })

  it('recovers cleanly to win Stage #21 after stray 1. Nh3 without blocking bishop or oscillating', () => {
    const bundle = buildStoryStageBundle(1, 21, 'w')
    const scoped = getPlayerScopedPuzzle(bundle.puzzle, 'w')
    const aggr = getStoryRivalAggression(1)
    const budget = getStoryMoveBudget(1, scoped.parMoves)

    // Sanity check on BFS moves-to-formation distance: Nh3 increases distance vs Nf3
    const chessNh3 = new Chess()
    chessNh3.move('Nh3')
    const chessNf3 = new Chess()
    chessNf3.move('Nf3')
    expect(estimateFormationDistanceForStory(chessNh3, scoped, 'w')).toBeGreaterThan(
      estimateFormationDistanceForStory(chessNf3, scoped, 'w')
    )

    // Reproduce exact 1. Nh3 sequence & play hints + AI replies until outcome
    const chess = new Chess()
    const san: string[] = []
    chess.move('Nh3')
    san.push('Nh3')
    let playerMoves = 1
    let status: string = 'ongoing'

    for (let ply = 0; ply < 40; ply++) {
      if (chess.turn() === 'b') {
        const reply = pickStoryOpponentReply(chess, scoped, san, 'b', aggr)
        expect(reply).not.toBeNull()
        const moved = chess.move(reply!)
        san.push(moved.san)
        const out = evaluateStoryOutcome({
          chess,
          scopedPuzzle: scoped,
          playerColor: 'w',
          effectiveMoves: playerMoves,
          moveBudget: budget,
          lastMoveColor: 'b',
        })
        status = out.status
        if (status !== 'ongoing') break
      } else {
        const hint = getStoryRivalAwareHint(chess, scoped, san, 'w', aggr)
        expect(hint).not.toBeNull()
        expect(hint?.recommendRewind).toBe(false)
        const moved = chess.move(hint!.moveSan)
        san.push(moved.san)
        playerMoves++
        const out = evaluateStoryOutcome({
          chess,
          scopedPuzzle: scoped,
          playerColor: 'w',
          effectiveMoves: playerMoves,
          moveBudget: budget,
          lastMoveColor: 'w',
        })
        status = out.status
        if (status !== 'ongoing') break
      }
    }

    expect(status).toBe('won')
  })

  it('scales Quick Play blueprint depth, balances White/Black landmarks, and remains winnable at GM 0.96 aggression', () => {
    const tiers: Array<{ tier: 'starter' | 'casual' | 'tactical' | 'architect' | 'grandmaster'; ply: number }> = [
      { tier: 'starter', ply: 5 },
      { tier: 'casual', ply: 9 },
      { tier: 'tactical', ply: 15 },
      { tier: 'architect', ply: 19 },
      { tier: 'grandmaster', ply: 23 },
    ]

    const targetCounts: number[] = []
    for (const { tier, ply } of tiers) {
      const bp = generateBlueprint({
        seed: `qp-${tier}-1`,
        plyCount: ply,
        targetMode: 'spotlight',
        difficulty: tier,
        forgiving: tier === 'starter',
      })
      expect(bp.solutionSan).toHaveLength(ply)
      targetCounts.push(bp.targetSpecs.length)

      const whiteTargets = bp.targetSpecs.filter((s) => s.color === 'w').length
      const blackTargets = bp.targetSpecs.filter((s) => s.color === 'b').length
      expect(whiteTargets).toBeGreaterThanOrEqual(2)
      expect(blackTargets).toBeGreaterThanOrEqual(2)
    }

    // Grandmaster 23-ply must track significantly more landmarks than old 6-target cap
    expect(targetCounts[4]).toBeGreaterThanOrEqual(10)
    expect(targetCounts[4]).toBeGreaterThan(targetCounts[0])

    // Verify a 24-ply GM blueprint as Black stays strictly fair & solvable vs 0.96 Rival
    const gmBlackBp = generateBlueprint({
      seed: 'qp-grandmaster-1',
      plyCount: 24,
      targetMode: 'spotlight',
      difficulty: 'grandmaster',
      forgiving: false,
    })
    const scopedBlack = getPlayerScopedPuzzle(gmBlackBp, 'b')
    expect(scopedBlack.targetSpecs.length).toBeGreaterThanOrEqual(5)

    const chess = new Chess()
    const san: string[] = []
    const budget = 14
    let playerMoves = 0
    let status: 'ongoing' | 'won' | 'failed' = 'ongoing'

    for (let ply = 0; ply < budget * 2; ply++) {
      if (chess.turn() === 'w') {
        const reply = pickStoryOpponentReply(chess, scopedBlack, san, 'w', 0.96)
        expect(reply).not.toBeNull()
        const moved = chess.move(reply!)
        san.push(moved.san)
        const out = evaluateStoryOutcome({
          chess,
          scopedPuzzle: scopedBlack,
          playerColor: 'b',
          effectiveMoves: playerMoves,
          moveBudget: budget,
          lastMoveColor: 'w',
        })
        status = out.status
        if (status !== 'ongoing') break
      } else {
        const hint = getStoryRivalAwareHint(chess, scopedBlack, san, 'b', 0.96)
        expect(hint).not.toBeNull()
        expect(hint?.recommendRewind).toBe(false)
        const moved = chess.move(hint!.moveSan)
        san.push(moved.san)
        playerMoves++
        const out = evaluateStoryOutcome({
          chess,
          scopedPuzzle: scopedBlack,
          playerColor: 'b',
          effectiveMoves: playerMoves,
          moveBudget: budget,
          lastMoveColor: 'b',
        })
        status = out.status
        if (status !== 'ongoing') break
      }
    }

    expect(status).toBe('won')
  })

  it('populates Boss Milestone metadata across all 240 Story stages (Mini-Boss +30c on S10/S20, World Boss +75c on S30)', () => {
    let miniBossCount = 0
    let worldBossCount = 0
    let regularCount = 0

    for (let w = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; w <= 8; w = (w + 1) as typeof w) {
      for (let s = 1; s <= 30; s++) {
        for (const color of ['w', 'b'] as const) {
          const { briefing } = buildStoryStageBundle(w, s, color)
          if (s === 30) {
            expect(briefing.isBossStage).toBe(true)
            expect(briefing.bossKind).toBe('world-boss')
            expect(briefing.bonusCoins).toBe(75)
            expect(briefing.bossTitle).toBeTruthy()
            if (color === 'w') worldBossCount++
          } else if (s === 10 || s === 20) {
            expect(briefing.isBossStage).toBe(true)
            expect(briefing.bossKind).toBe('mini-boss')
            expect(briefing.bonusCoins).toBe(30)
            expect(briefing.bossTitle).toBeTruthy()
            if (color === 'w') miniBossCount++
          } else {
            expect(briefing.isBossStage).toBe(false)
            expect(briefing.bossKind).toBeUndefined()
            expect(briefing.bossTitle).toBeUndefined()
            expect(briefing.bonusCoins).toBe(0)
            if (color === 'w') regularCount++
          }
        }
      }
    }

    expect(worldBossCount).toBe(8)
    expect(miniBossCount).toBe(16)
    expect(regularCount).toBe(216)
  })

  it('enforces multi-pawn file-capture budgets, rank-1/8 pawn rules, and allowPromotionRecovery flag accurately', () => {
    // Two White pawns on a2 & h2 must shift 1 file each to b3 & g3 (total 2 enemy captures needed),
    // but Black only has 1 non-king piece (a7 pawn) left on the board!
    const oneEnemyPiece = new Chess('4k3/p7/8/8/8/8/P6P/4K3 w - - 0 1')
    const twoShiftTargets = [
      { square: 'b3' as const, piece: 'p' as const, color: 'w' as const },
      { square: 'g3' as const, piece: 'p' as const, color: 'w' as const },
    ]
    expect(
      checkTargetFeasibility(oneEnemyPiece, 'spotlight', twoShiftTargets, undefined, 'w').feasible
    ).toBe(false)

    // With 2 enemy pieces (a7 & h7 pawns), both pawns can legally shift files
    const twoEnemyPieces = new Chess('4k3/p6p/8/8/8/8/P6P/4K3 w - - 0 1')
    expect(
      checkTargetFeasibility(twoEnemyPieces, 'spotlight', twoShiftTargets, undefined, 'w').feasible
    ).toBe(true)

    // A pawn target on rank 8 is impossible (pawns promote on rank 8)
    expect(
      checkTargetFeasibility(
        twoEnemyPieces,
        'spotlight',
        [{ square: 'a8' as const, piece: 'p' as const, color: 'w' as const }],
        undefined,
        'w'
      ).feasible
    ).toBe(false)

    // Promotion recovery flag: missing Queen with spare pawns is feasible when allowPromotionRecovery=true,
    // and strictly infeasible when allowPromotionRecovery=false
    const missingQueen = new Chess('4k3/8/8/8/8/8/PPPP4/4K3 w - - 0 1')
    const queenSpec = [{ square: 'd4' as const, piece: 'q' as const, color: 'w' as const }]
    expect(
      checkTargetFeasibility(missingQueen, 'spotlight', queenSpec, undefined, 'w', {
        allowPromotionRecovery: true,
      }).feasible
    ).toBe(true)
    expect(
      checkTargetFeasibility(missingQueen, 'spotlight', queenSpec, undefined, 'w', {
        allowPromotionRecovery: false,
      }).feasible
    ).toBe(false)
  })

  it('Sabotage bot balances target completion, active obstruction, and blunder avoidance', () => {
    expect(pickSabotageBotMove).toBe(chooseSabotageBotMove)

    // 1. Obstruction opportunity: Black Queen on c7 can capture White's required Bishop on c4 to break White's blueprint
    const obstructChess = new Chess('4k3/2q5/8/8/2B5/8/8/4K1N1 b - - 0 1')
    const whiteState = recalculateSidePoints(
      obstructChess,
      createInitialSideState('w', [
        { square: 'c4', piece: 'b', color: 'w' },
        { square: 'f3', piece: 'n', color: 'w' },
        { square: 'e2', piece: 'k', color: 'w' },
      ]),
      'spotlight'
    )
    const blackState = recalculateSidePoints(
      obstructChess,
      createInitialSideState('b', [
        { square: 'd6', piece: 'q', color: 'b' },
        { square: 'e7', piece: 'k', color: 'b' },
      ]),
      'spotlight'
    )
    const botObstruct = chooseSabotageBotMove(obstructChess, blackState, whiteState, 'spotlight')
    expect(botObstruct?.san).toBe('Qxc4')

    // 2. Blunder avoidance: Black Queen should NOT jump onto a pawn-defended target square c5 when a safe alternative exists
    const blunderTrap = new Chess('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1')
    const safeWhite = createInitialSideState('w', [
      { square: 'c4', piece: 'b', color: 'w' },
      { square: 'f3', piece: 'n', color: 'w' },
      { square: 'e4', piece: 'p', color: 'w' },
    ])
    const safeBlack = createInitialSideState('b', [
      { square: 'f6', piece: 'n', color: 'b' },
      { square: 'c5', piece: 'q', color: 'b' }, // c5 is attacked by White's d4 pawn!
      { square: 'd5', piece: 'p', color: 'b' },
    ])
    const safeMove = chooseSabotageBotMove(blunderTrap, safeBlack, safeWhite, 'spotlight')
    expect(safeMove).not.toBeNull()
    // Should develop safely (e.g. Nf6/d5/e6) instead of hanging Queen or stepping into d4xc5
    expect(safeMove!.san).not.toBe('Qc5')
  })

  it('Sensei analyzer detects pinned pieces, trapped pieces, and exposed Kings with zero move notation leaks', () => {
    // 1. Absolute pin: White Knight on e2 pinned to White King on e1 by Black Rook on e8
    const pinChess = new Chess('4r1k1/pppp1ppp/8/8/8/8/PPPPNPPP/RNBQK2R w KQ - 0 6')
    const target = new Chess()
    target.move('e4')
    target.move('e5')
    target.move('Nf3')
    target.move('Nc6')
    const pinDiags = analyzePositionForSensei(pinChess, target, ['e4', 'e5', 'Ne2', 'Re8', 'd3', 'a6'])
    const pinText = pinDiags.map((d) => `${d.title} ${d.message}`).join(' ')
    expect(pinText.toLowerCase()).toContain('pinned')
    // Zero SAN or square coordinate leaks
    expect(pinText).not.toMatch(/\b[NBRQK][a-h][1-8]\b/)
    expect(pinText).not.toMatch(/\b[a-h][1-8]\b/)

    // 2. Trapped Bishop on a7: b6 pawn is defended by c7, and b8 is covered by Black's c8 Rook (zero safe escapes!)
    const trappedChess = new Chess('2r1k3/B1p2ppp/1pn5/8/8/8/PPPPPPPP/RN1QKBNR w KQ - 0 6')
    const trapDiags = analyzePositionForSensei(trappedChess, target, ['e4', 'e5', 'Bb5', 'a6', 'Ba4', 'b5'])
    const trapText = trapDiags.map((d) => `${d.title} ${d.message}`).join(' ')
    expect(trapText.toLowerCase()).toContain('trapped')
    expect(trapText).not.toMatch(/\b[NBRQK][a-h][1-8]\b/)
    expect(trapText).not.toMatch(/\b[a-h][1-8]\b/)

    // 3. Exposed King stepped out onto rank 4
    const exposedKing = new Chess('rnbqkbnr/pppppppp/8/8/4K3/8/PPPP1PPP/RNBQ1BNR w kq - 0 5')
    const kingDiags = analyzePositionForSensei(exposedKing, target, ['e4', 'e5', 'Ke2', 'Nc6', 'Ke3', 'Nf6'])
    const kingText = kingDiags.map((d) => `${d.title} ${d.message}`).join(' ')
    expect(kingText.toLowerCase()).toContain('king')
    expect(kingText).not.toMatch(/\b[NBRQK][a-h][1-8]\b/)
    expect(kingText).not.toMatch(/\b[a-h][1-8]\b/)
  })

  it('getNextGuidedHint handles transpositions cleanly and guides Co-op boards to completion', () => {
    const bp = generateBlueprint({
      seed: 'coop-transposition-check',
      plyCount: 6,
      targetMode: 'spotlight',
      forgiving: true,
    })
    const chess = new Chess()
    const history: string[] = []
    // Play a harmless transposition or follow hints to completion
    for (let ply = 0; ply < 16; ply++) {
      if (
        evaluateTargetMatch(chess, bp.targetFen, bp.targetMode, bp.targetSpecs).isComplete
      ) {
        break
      }
      const hint = getNextGuidedHint(chess, bp, history)
      expect(hint).not.toBeNull()
      expect(hint?.recommendRewind).toBe(false)
      const m = chess.move(hint!.moveSan)
      expect(m).not.toBeNull()
      history.push(m!.san)
    }
    expect(
      evaluateTargetMatch(chess, bp.targetFen, bp.targetMode, bp.targetSpecs).isComplete
    ).toBe(true)
  })

  it('verifies parseSquare light/dark parity, lone-King harmony scoring, and rerollDynamicTarget excludeSquares', () => {
    // 1. Standard chessboard square colors: a1 & h8 are dark, h1 & a8 are light
    expect(parseSquare('a1').isLight).toBe(false)
    expect(parseSquare('h1').isLight).toBe(true)
    expect(parseSquare('a8').isLight).toBe(true)
    expect(parseSquare('h8').isLight).toBe(false)

    // 2. A lone White King (all 4 minor pieces captured) must NOT receive Radiant Harmony
    const loneKing = new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
    const harmony = computePositionHarmony(loneKing, 'w')
    expect(harmony.label).not.toBe('Radiant Harmony')
    expect(harmony.score).toBeLessThan(82)

    // 3. rerollDynamicTarget respects excludeSquares and avoids pre-solved overlap
    const startBoard = new Chess()
    const excluded = ['c4', 'f3', 'd4', 'e4', 'c3', 'd3', 'e3'] as const
    const rerolled = rerollDynamicTarget(startBoard, 'w', 'spotlight', 1, [...excluded])
    expect(rerolled.length).toBeGreaterThan(0)
    for (const spec of rerolled) {
      expect(excluded).not.toContain(spec.square)
    }
  })
})
