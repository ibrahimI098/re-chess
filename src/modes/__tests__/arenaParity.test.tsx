import type { Square } from 'chess.js'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { soundEffects } from '../../audio/soundEffects'
import { generateBlueprint } from '../../engine/blueprintGenerator'
import type { PlayerProfile } from '../../types/game'
import { CoopArenaView } from '../CoopArenaView'
import { SabotageArenaView } from '../SabotageArenaView'

vi.mock('canvas-confetti', () => ({ default: vi.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeTestProfile(): PlayerProfile {
  return {
    uid: 'test-user-parity',
    authProvider: 'guest',
    displayName: 'Parity Tester',
    coins: 500,
    competitiveElo: 1200,
    eloSource: 'uncalibrated',
    mentorKarma: 50,
    unlockedSkins: ['staunton'],
    unlockedBoards: ['emerald-club'],
    unlockedVfx: ['emerald-snap'],
    unlockedEnvironments: ['studio'],
    equippedSkin: 'staunton',
    equippedBoard: 'emerald-club',
    equippedVfx: 'emerald-snap',
    equippedEnvironment: 'studio',
    boardViewMode: '2d',
    uiTheme: 'classic-club',
    completedDailyKeys: [],
    dailyStreak: 1,
    completedAcademyIds: [],
    storyStars: {},
    storyUnlockAll: false,
    completedDetectiveIds: [],
    customBlueprints: [],
    upvotedBlueprintIds: [],
    puzzlesSolved: 0,
    sabotageWins: 0,
    coopGamesCompleted: 0,
    tournamentsWon: 0,
    soundMuted: true,
    ghostOverlayDefault: true,
  }
}

function getInteractiveBoard(container: HTMLElement): HTMLElement {
  const boards = Array.from(container.querySelectorAll('[data-board-view="2d"]')) as HTMLElement[]
  if (boards.length === 0) {
    throw new Error('No 2D board found')
  }
  return boards[0]
}

function clickBoardSquare(boardRoot: HTMLElement, sq: Square) {
  const btn = boardRoot.querySelector(`button[data-square="${sq}"]`) as HTMLButtonElement | null
  if (!btn) {
    throw new Error(`Square ${sq} not found on board`)
  }
  act(() => {
    btn.click()
  })
  return btn
}

describe('1v1 Sabotage & 2P Co-op Premove + Move Quality Badge Parity', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('SabotageArenaView: renders !!, ✓, and ?! move quality badges and auto-executes queued premoves after Vesper replies', () => {
    act(() => {
      root.render(
        <SabotageArenaView
          skinId="staunton"
          boardThemeId="emerald-club"
          vfxId="emerald-snap"
          viewMode="2d"
          onChangeViewMode={() => {}}
          ghostOverlayDefault={true}
          onToggleGhostDefault={() => {}}
          onMatchWon={() => {}}
        />
      )
    })

    const board = getInteractiveBoard(container)

    // 1. White plays g1 -> f3 (every Sabotage symmetric template includes f3 Knight target -> !! badge)
    clickBoardSquare(board, 'g1')
    clickBoardSquare(board, 'f3')

    const lockBadge = board.querySelector('[data-move-quality-badge]')
    expect(lockBadge).not.toBeNull()
    expect(lockBadge?.getAttribute('data-move-quality-square')).toBe('f3')
    expect(lockBadge?.getAttribute('data-move-quality-badge')).toBe('!!')
    expect(container.querySelector('[data-testid="sabotage-turn-counter"]')?.textContent).toContain(
      'Turn 1 / 80'
    )

    // 2. During Vesper's AI turn (Black), queue a premove a2 -> a3
    clickBoardSquare(board, 'a2')
    clickBoardSquare(board, 'a3')

    const premoveBadge = board.querySelector('[data-premove-badge="1"]')
    expect(premoveBadge).not.toBeNull()
    expect(premoveBadge?.getAttribute('data-premove-badge-square')).toBe('a3')

    // Advance past Vesper's 450ms AI move
    act(() => {
      vi.advanceTimersByTime(460)
    })
    expect(container.querySelector('[data-testid="sabotage-turn-counter"]')?.textContent).toContain(
      'Turn 2 / 80'
    )

    // Advance past the ~35ms premove auto-execution delay
    act(() => {
      vi.advanceTimersByTime(50)
    })
    expect(container.querySelector('[data-testid="sabotage-turn-counter"]')?.textContent).toContain(
      'Turn 3 / 80'
    )
    expect(board.querySelector('[data-premove-badge="1"]')).toBeNull()
    expect(board.querySelector('button[data-square="a3"]')?.getAttribute('aria-label')).toContain(
      'White p'
    )

    // Non-target pawn advance a2 -> a3 renders ✓ move quality badge
    const okBadge = board.querySelector('[data-move-quality-badge]')
    expect(okBadge?.getAttribute('data-move-quality-square')).toBe('a3')
    expect(okBadge?.getAttribute('data-move-quality-badge')).toBe('✓')

    // Let Vesper finish Turn 4, then move the locked f3 Knight back to g1 -> ?! badge for losing locked target
    act(() => {
      vi.advanceTimersByTime(460)
    })
    expect(container.querySelector('[data-testid="sabotage-turn-counter"]')?.textContent).toContain(
      'Turn 4 / 80'
    )

    clickBoardSquare(board, 'f3')
    clickBoardSquare(board, 'g1')
    const lostBadge = board.querySelector('[data-move-quality-badge]')
    expect(lostBadge?.getAttribute('data-move-quality-square')).toBe('g1')
    expect(lostBadge?.getAttribute('data-move-quality-badge')).toBe('?!')
  })

  it('SabotageArenaView: clears illegal queued premoves cleanly with blocked audio feedback', () => {
    const blockedSpy = vi.spyOn(soundEffects, 'playBlocked')

    act(() => {
      root.render(
        <SabotageArenaView
          skinId="staunton"
          boardThemeId="emerald-club"
          vfxId="emerald-snap"
          viewMode="2d"
          onChangeViewMode={() => {}}
          ghostOverlayDefault={true}
          onToggleGhostDefault={() => {}}
          onMatchWon={() => {}}
        />
      )
    })

    const board = getInteractiveBoard(container)

    // White plays a2 -> a3, handing turn to Vesper
    clickBoardSquare(board, 'a2')
    clickBoardSquare(board, 'a3')

    // Queue geometrically valid but blocked bishop premove f1 -> c4 (e2 pawn still blocks f1-c4)
    clickBoardSquare(board, 'f1')
    clickBoardSquare(board, 'c4')
    expect(board.querySelector('[data-premove-badge="1"]')).not.toBeNull()

    // Vesper replies (450ms) + 35ms premove check runs
    act(() => {
      vi.advanceTimersByTime(460)
    })
    act(() => {
      vi.advanceTimersByTime(50)
    })

    expect(board.querySelector('[data-premove-badge="1"]')).toBeNull()
    expect(blockedSpy).toHaveBeenCalled()
    expect(container.textContent).toContain('no longer legal')
  })

  it('CoopArenaView: renders move quality badges only on the interactive play board and auto-executes premoves after GM Mark replies', () => {
    const profile = makeTestProfile()
    const coopPuzzle = generateBlueprint({
      seed: 'coop-1',
      plyCount: 6,
      targetMode: 'spotlight',
      forgiving: true,
    })

    act(() => {
      root.render(
        <CoopArenaView
          profile={profile}
          skinId="staunton"
          boardThemeId="emerald-club"
          vfxId="emerald-snap"
          viewMode="2d"
          onChangeViewMode={() => {}}
          onToggleGhostDefault={() => {}}
          onCoopCompleted={() => {}}
        />
      )
    })

    const allBoards = Array.from(
      container.querySelectorAll('[data-board-view="2d"]')
    ) as HTMLElement[]
    expect(allBoards.length).toBe(2)
    const [playBoard, previewBoard] = allBoards

    // Choose a first White move that is not a target square (a2 -> a3 unless a3 is a target, else h2 -> h3)
    const whiteTargetSquares = new Set(
      coopPuzzle.targetSpecs.filter((s) => s.color === 'w').map((s) => s.square)
    )
    const neutralDest: Square = whiteTargetSquares.has('a3') ? 'h3' : 'a3'
    const neutralFrom: Square = neutralDest === 'a3' ? 'a2' : 'h2'

    clickBoardSquare(playBoard, neutralFrom)
    clickBoardSquare(playBoard, neutralDest)

    // Move quality badge renders on the interactive play board, NOT on the read-only target preview board
    const playQualityBadge = playBoard.querySelector('[data-move-quality-badge]')
    expect(playQualityBadge).not.toBeNull()
    expect(playQualityBadge?.getAttribute('data-move-quality-square')).toBe(neutralDest)
    expect(playQualityBadge?.getAttribute('data-move-quality-badge')).toBe('✓')
    expect(previewBoard.querySelector('[data-move-quality-badge]')).toBeNull()
    expect(container.textContent).toContain('Shared Moves: 1')

    // During GM Mark's AI partner turn (520ms), queue 2 chained premoves on the opposite flank pawn (e.g. h2 -> h3 -> h4)
    const premoveFrom: Square = neutralDest === 'a3' ? 'h2' : 'a2'
    const premoveMid: Square = neutralDest === 'a3' ? 'h3' : 'a3'
    const premoveFinal: Square = neutralDest === 'a3' ? 'h4' : 'a4'
    clickBoardSquare(playBoard, premoveFrom)
    clickBoardSquare(playBoard, premoveMid)
    clickBoardSquare(playBoard, premoveMid)
    clickBoardSquare(playBoard, premoveFinal)

    const premoveBadge1 = playBoard.querySelector('[data-premove-badge="1"]')
    const premoveBadge2 = playBoard.querySelector('[data-premove-badge="2"]')
    expect(premoveBadge1).not.toBeNull()
    expect(premoveBadge1?.getAttribute('data-premove-badge-square')).toBe(premoveMid)
    expect(premoveBadge2).not.toBeNull()
    expect(premoveBadge2?.getAttribute('data-premove-badge-square')).toBe(premoveFinal)
    expect(previewBoard.querySelector('[data-premove-badge="1"]')).toBeNull()

    // Advance past GM Mark's 1st move (520ms) + 1st premove auto-execution (~35ms)
    act(() => {
      vi.advanceTimersByTime(530)
    })
    expect(container.textContent).toContain('Shared Moves: 2')

    act(() => {
      vi.advanceTimersByTime(50)
    })
    expect(container.textContent).toContain('Shared Moves: 3')
    // Remaining chained premove shifts to badge "1" on premoveFinal!
    expect(
      playBoard.querySelector('[data-premove-badge="1"]')?.getAttribute('data-premove-badge-square')
    ).toBe(premoveFinal)

    // Advance past GM Mark's 2nd move (520ms) + 2nd premove auto-execution (~35ms)
    act(() => {
      vi.advanceTimersByTime(530)
    })
    act(() => {
      vi.advanceTimersByTime(50)
    })
    expect(container.textContent).toContain('Shared Moves: 5')
    expect(playBoard.querySelector('[data-premove-badge="1"]')).toBeNull()
    expect(
      playBoard.querySelector(`button[data-square="${premoveFinal}"]`)?.getAttribute('aria-label')
    ).toContain('White p')
  })

  it('CoopArenaView: shows !! when locking a target square, ?! when vacating it, and clears illegal premoves cleanly', () => {
    const blockedSpy = vi.spyOn(soundEffects, 'playBlocked')
    const profile = makeTestProfile()
    const coopPuzzle = generateBlueprint({
      seed: 'coop-1',
      plyCount: 6,
      targetMode: 'spotlight',
      forgiving: true,
    })
    const whiteTargets = new Set<Square>(
      coopPuzzle.targetSpecs.filter((s) => s.color === 'w').map((s) => s.square)
    )

    act(() => {
      root.render(
        <CoopArenaView
          profile={profile}
          skinId="staunton"
          boardThemeId="emerald-club"
          vfxId="emerald-snap"
          viewMode="2d"
          onChangeViewMode={() => {}}
          onToggleGhostDefault={() => {}}
          onCoopCompleted={() => {}}
        />
      )
    })

    const playBoard = getInteractiveBoard(container)

    // Use "Ask Partner for a Move" step-by-step until a White target square is locked (!! badge)
    const askBtn = container.querySelector(
      '[data-testid="coop-ask-partner-btn"]'
    ) as HTMLButtonElement
    expect(askBtn).not.toBeNull()

    let sawBrilliantLock = false
    let lockedWhiteSq: Square | null = null
    for (let step = 0; step < 5; step++) {
      act(() => {
        askBtn.click()
      })
      const badge = playBoard.querySelector('[data-move-quality-badge]')
      const badgeSq = badge?.getAttribute('data-move-quality-square') as Square | null
      if (badge?.getAttribute('data-move-quality-badge') === '!!') {
        sawBrilliantLock = true
        if (badgeSq && whiteTargets.has(badgeSq)) {
          lockedWhiteSq = badgeSq
          break
        }
      }
    }
    expect(sawBrilliantLock).toBe(true)

    // Ensure it is White's turn, then vacate the locked White target square to verify ?! badge
    if (lockedWhiteSq) {
      act(() => {
        vi.advanceTimersByTime(550)
      })
      clickBoardSquare(playBoard, lockedWhiteSq)
      const legalTargetSquareBtn = Array.from(
        playBoard.querySelectorAll('button[data-square]')
      ).find((btn) => {
        const sq = btn.getAttribute('data-square') as Square | null
        return (
          sq !== null &&
          !whiteTargets.has(sq) &&
          btn.querySelector('[data-legal-move]') !== null
        )
      }) as HTMLButtonElement | undefined
      expect(legalTargetSquareBtn).toBeDefined()
      const escapeSq = legalTargetSquareBtn!.getAttribute('data-square') as Square
      clickBoardSquare(playBoard, escapeSq)

      const vacateBadge = playBoard.querySelector('[data-move-quality-badge]')
      expect(vacateBadge?.getAttribute('data-move-quality-square')).toBe(escapeSq)
      expect(vacateBadge?.getAttribute('data-move-quality-badge')).toBe('?!')
    }

    // Reset board and test illegal premove cancellation in Co-op
    const resetBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reset'
    ) as HTMLButtonElement
    act(() => {
      resetBtn.click()
    })
    expect(playBoard.querySelector('[data-move-quality-badge]')).toBeNull()

    // Play a2 -> a3 so it becomes GM Mark's turn, then queue blocked bishop premove c1 -> f4 (blocked by d2)
    clickBoardSquare(playBoard, 'a2')
    clickBoardSquare(playBoard, 'a3')
    clickBoardSquare(playBoard, 'c1')
    clickBoardSquare(playBoard, 'f4')
    expect(playBoard.querySelector('[data-premove-badge="1"]')).not.toBeNull()

    act(() => {
      vi.advanceTimersByTime(530)
    })
    act(() => {
      vi.advanceTimersByTime(50)
    })

    expect(playBoard.querySelector('[data-premove-badge="1"]')).toBeNull()
    expect(blockedSpy).toHaveBeenCalled()
    expect(container.textContent).toContain('no longer legal')
  })
})
