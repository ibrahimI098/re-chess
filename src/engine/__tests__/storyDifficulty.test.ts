import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { createSeededRng } from '../seededRandom'
import {
  buildStoryStageBundle,
  evaluateStoryOutcome,
  getPlayerScopedPuzzle,
  getStoryMoveBudget,
  getStoryRivalAggression,
  getStoryRivalAwareHint,
  getStoryRivalLabel,
  isSelfBreakingMove,
  pickStoryOpponentReply,
  wouldRivalPunishMove,
} from '../storyBriefingEngine'

const SAMPLE_STAGES = [1, 6, 11, 16, 21, 26] as const

type ScenarioMode = 'small-mistake' | 'blunder'

interface GameDiag {
  world: number
  stage: number
  color: 'w' | 'b'
  scenario: ScenarioMode
  mistakeSan: string
  result: string
}

function runScenarioSimulation(
  scenario: ScenarioMode,
  hintDurations: number[]
): {
  worldWinRates: Record<number, number>
  tableRows: Array<{
    world: number
    rival: string
    aggression: number
    wins: number
    total: number
    winRate: string
  }>
  earlyFailures: GameDiag[]
} {
  const worldWinRates: Record<number, number> = {}
  const tableRows: Array<{
    world: number
    rival: string
    aggression: number
    wins: number
    total: number
    winRate: string
  }> = []
  const earlyFailures: GameDiag[] = []

  for (let w = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; w <= 8; w = (w + 1) as typeof w) {
    const aggr = getStoryRivalAggression(w)
    let wins = 0
    const total = SAMPLE_STAGES.length * 2

    for (const s of SAMPLE_STAGES) {
      for (const color of ['w', 'b'] as const) {
        const bundle = buildStoryStageBundle(w, s, color)
        const scoped = getPlayerScopedPuzzle(bundle.puzzle, color)
        const budget = getStoryMoveBudget(w, scoped.parMoves)
        const rng = createSeededRng(`sim-${w}-${s}-${color}`)
        const deviateAt = Math.floor(rng() * Math.max(1, scoped.parMoves))

        const solKeyChess = new Chess()
        const playerSolKeys = new Set<string>()
        for (const san of scoped.solutionSan) {
          const m = solKeyChess.move(san)
          if (m.color === color) {
            playerSolKeys.add(`${m.from}${m.to}${m.promotion ?? ''}`)
          }
        }

        const chess = new Chess()
        const opp = color === 'w' ? 'b' : 'w'
        const sanHistory: string[] = []
        let playerMoves = 0
        let deviatedOnce = false
        let wonGame = false
        let mistakeSan = '(none)'
        let failReason = 'ply-cap'

        for (let ply = 0; ply < 80; ply++) {
          if (chess.isGameOver()) {
            failReason = 'game-over'
            break
          }

          let movedColor = chess.turn()
          if (chess.turn() === color) {
            let chosenSan: string | null = null

            if (!deviatedOnce && playerMoves === deviateAt) {
              deviatedOnce = true
              const baseOffPlan = chess
                .moves({ verbose: true })
                .filter((m) => {
                  if (m.captured) return false
                  if (playerSolKeys.has(`${m.from}${m.to}${m.promotion ?? ''}`)) {
                    return false
                  }
                  if (
                    bundle.puzzle.forgiving &&
                    isSelfBreakingMove(
                      chess,
                      { from: m.from, to: m.to, promotion: m.promotion },
                      scoped,
                      color
                    ).breaking
                  ) {
                    return false
                  }
                  return true
                })

              let pool = baseOffPlan
              if (scenario === 'small-mistake') {
                const safePool = baseOffPlan.filter(
                  (m) =>
                    !wouldRivalPunishMove(
                      chess,
                      { from: m.from, to: m.to, promotion: m.promotion },
                      scoped,
                      color,
                      aggr
                    )
                )
                if (safePool.length > 0) {
                  pool = safePool
                }
              }

              if (pool.length > 0) {
                chosenSan = pool[Math.floor(rng() * pool.length)].san
                mistakeSan = chosenSan
              }
            }

            if (!chosenSan) {
              const t0 = performance.now()
              const hint = getStoryRivalAwareHint(
                chess,
                scoped,
                sanHistory,
                color,
                aggr
              )
              hintDurations.push(performance.now() - t0)

              if (!hint || hint.recommendRewind) {
                failReason = 'hint-rewind'
                break
              }
              chosenSan = hint.moveSan
            }

            const applied = chess.move(chosenSan)
            sanHistory.push(applied.san)
            playerMoves++
            movedColor = applied.color
          } else {
            const reply = pickStoryOpponentReply(
              chess,
              scoped,
              sanHistory,
              opp,
              aggr
            )
            if (!reply) {
              failReason = 'no-ai-reply'
              break
            }
            const applied = chess.move(reply)
            sanHistory.push(applied.san)
            movedColor = applied.color
          }

          const outcome = evaluateStoryOutcome({
            chess,
            scopedPuzzle: scoped,
            playerColor: color,
            effectiveMoves: playerMoves,
            moveBudget: budget,
            lastMoveColor: movedColor,
          })
          if (outcome.status === 'won') {
            wonGame = true
            failReason = 'won'
            break
          }
          if (outcome.status === 'failed') {
            failReason = outcome.headline
            break
          }
        }

        if (wonGame) {
          wins++
        } else if (scenario === 'small-mistake' && w <= 3) {
          earlyFailures.push({
            world: w,
            stage: s,
            color,
            scenario,
            mistakeSan,
            result: failReason,
          })
        }
      }
    }

    const rate = wins / total
    worldWinRates[w] = rate
    tableRows.push({
      world: w,
      rival: getStoryRivalLabel(aggr),
      aggression: aggr,
      wins,
      total,
      winRate: `${Math.round(rate * 100)}%`,
    })
  }

  return { worldWinRates, tableRows, earlyFailures }
}

describe('Story Mode Difficulty & Win-Rate Curve Benchmark', () => {
  it('measures win rates across Small Mistake vs Blunder and bounds hint p95 latency', () => {
    const hintDurations: number[] = []

    const smallMistake = runScenarioSimulation('small-mistake', hintDurations)
    const blunder = runScenarioSimulation('blunder', hintDurations)

    console.log('\n[Scenario 1: Small Mistake (non-punishable, non-self-breaking)]')
    console.table(smallMistake.tableRows)
    if (smallMistake.earlyFailures.length > 0) {
      console.log('Worlds 1-3 Small Mistake failures:')
      console.table(smallMistake.earlyFailures)
    }

    console.log('\n[Scenario 2: Blunder (any non-capture off-blueprint move — informational)]')
    console.table(blunder.tableRows)

    const sorted = [...hintDurations].sort((a, b) => a - b)
    const medianMs = sorted[Math.floor(sorted.length * 0.5)] ?? 0
    const p95Ms = sorted[Math.floor(sorted.length * 0.95)] ?? 0
    const maxMs = sorted[sorted.length - 1] ?? 0
    console.log(
      `Hint latency over ${sorted.length} calls — median: ${medianMs.toFixed(2)} ms | p95: ${p95Ms.toFixed(2)} ms | max: ${maxMs.toFixed(2)} ms`
    )

    expect(p95Ms).toBeLessThan(200)

    // Worlds 1-3 (Forgiving): welcoming recovery for non-chess players (>= 80% each, >= 85% mean)
    expect(smallMistake.worldWinRates[1]).toBeGreaterThanOrEqual(0.8)
    expect(smallMistake.worldWinRates[2]).toBeGreaterThanOrEqual(0.8)
    expect(smallMistake.worldWinRates[3]).toBeGreaterThanOrEqual(0.8)

    const forgivingMean =
      (smallMistake.worldWinRates[1] +
        smallMistake.worldWinRates[2] +
        smallMistake.worldWinRates[3]) /
      3
    const clubMean =
      (smallMistake.worldWinRates[4] + smallMistake.worldWinRates[5]) / 2
    const masterMean =
      (smallMistake.worldWinRates[6] + smallMistake.worldWinRates[7]) / 2
    const gmRate = smallMistake.worldWinRates[8]

    expect(forgivingMean).toBeGreaterThanOrEqual(0.85)
    expect(clubMean).toBeGreaterThanOrEqual(0.65)
    expect(clubMean).toBeLessThanOrEqual(0.85)
    expect(masterMean).toBeGreaterThanOrEqual(0.45)
    expect(masterMean).toBeLessThanOrEqual(0.68)
    expect(gmRate).toBeGreaterThanOrEqual(0.35)
    expect(gmRate).toBeLessThanOrEqual(0.55)

    // Strictly monotonic escalation across tiers, and World 8 is never easier than Worlds 6-7
    expect(forgivingMean).toBeGreaterThan(clubMean)
    expect(clubMean).toBeGreaterThan(masterMean)
    expect(masterMean).toBeGreaterThan(gmRate)
    expect(gmRate).toBeLessThanOrEqual(smallMistake.worldWinRates[6])
    expect(gmRate).toBeLessThanOrEqual(smallMistake.worldWinRates[7])
  }, 180000)
})
