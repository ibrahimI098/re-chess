import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BlueprintPuzzle } from '../../types/game'
import { ChessBoardView, type PremoveEntry } from '../ChessBoardView'
import { DualBoardArena } from '../DualBoardArena'

vi.mock('canvas-confetti', () => ({ default: vi.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeTestPuzzle(): BlueprintPuzzle {
  const target = new Chess()
  target.move('e4')
  target.move('e5')
  target.move('Nf3')
  target.move('Nc6')
  return {
    id: 'test-gotham-board-craft',
    title: 'King’s Knight Opening',
    openingName: 'King’s Knight',
    eco: 'C40',
    targetFen: target.fen(),
    targetMode: 'spotlight',
    targetSpecs: [
      { square: 'e4', piece: 'p', color: 'w' },
      { square: 'f3', piece: 'n', color: 'w' },
      { square: 'e5', piece: 'p', color: 'b' },
      { square: 'c6', piece: 'n', color: 'b' },
    ],
    solutionSan: ['e4', 'e5', 'Nf3', 'Nc6'],
    parMoves: 4,
    difficulty: 'starter',
    forgiving: true,
    seed: 'gotham-test-1',
    strategySummary: 'Control the center with e4 and develop the knight to f3.',
  }
}

function clickSquare(container: HTMLElement, sq: Square) {
  const btn = container.querySelector(
    `button[data-square="${sq}"]`
  ) as HTMLButtonElement | null
  if (!btn) throw new Error(`Square ${sq} not found`)
  act(() => {
    btn.click()
  })
  return btn
}

describe('GothamChess Board Features (Premoves, Mark Mode, Quality Badges, Move Replay)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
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
    vi.unstubAllGlobals()
  })

  it('queues chained premoves during opponent turn, renders badges/arrows, and clears via button or Escape', () => {
    const chess = new Chess()
    chess.move('e4') // Now Black's turn ('b'); White can queue premoves!

    function PremoveHarness() {
      const [premoves, setPremoves] = useState<PremoveEntry[]>([])
      return (
        <ChessBoardView
          chess={chess}
          interactive={true}
          orientation="w"
          premoves={premoves}
          premoveColor="w"
          onQueuePremove={(from: Square, to: Square, promotion?: PieceSymbol) =>
            setPremoves((prev) => [...prev, { from, to, promotion }])
          }
          onClearPremoves={() => setPremoves([])}
        />
      )
    }

    act(() => {
      root.render(<PremoveHarness />)
    })

    // Queue premove 1: g1 -> f3
    clickSquare(container, 'g1')
    expect(container.querySelector('[data-premove-selected="g1"]')).not.toBeNull()
    expect(container.querySelector('[data-premove-target="f3"]')).not.toBeNull()
    clickSquare(container, 'f3')

    // Queue chained premove 2 from virtual position f3 -> e5
    clickSquare(container, 'f3')
    clickSquare(container, 'e5')

    expect(container.querySelector('[data-premove-from="g1"]')).not.toBeNull()
    expect(container.querySelector('[data-premove-to="f3"]')).not.toBeNull()
    expect(container.querySelector('[data-premove-badge="1"]')?.textContent).toBe('1')
    expect(container.querySelector('[data-premove-badge="2"]')?.textContent).toBe('2')
    expect(container.querySelector('[data-testid="premove-arrows-svg"]')).not.toBeNull()

    const cancelBtn = container.querySelector(
      '[data-testid="cancel-premove-button"]'
    ) as HTMLButtonElement | null
    expect(cancelBtn?.textContent).toContain('Cancel Premove (2)')

    // Clear via Cancel Premove pill button
    act(() => {
      cancelBtn?.click()
    })
    expect(container.querySelector('[data-premove-badge="1"]')).toBeNull()
    expect(container.querySelector('[data-testid="cancel-premove-button"]')).toBeNull()

    // Queue another premove and clear via Escape key
    clickSquare(container, 'd2')
    clickSquare(container, 'd4')
    expect(container.querySelector('[data-premove-badge="1"]')).not.toBeNull()

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(container.querySelector('[data-premove-badge="1"]')).toBeNull()
  })

  it('toggles mobile Mark Mode, highlights squares in chosen color, and clears marks', () => {
    const chess = new Chess()
    act(() => {
      root.render(<ChessBoardView chess={chess} interactive={true} orientation="w" />)
    })

    const markToggle = container.querySelector(
      '[data-testid="mark-mode-toggle"]'
    ) as HTMLButtonElement | null
    expect(markToggle).not.toBeNull()
    expect(markToggle?.getAttribute('aria-pressed')).toBe('false')

    // Enable Mark Mode and select Red swatch
    act(() => {
      markToggle?.click()
    })
    expect(markToggle?.getAttribute('aria-pressed')).toBe('true')

    const redSwatch = container.querySelector(
      'button[data-mark-color="red"]'
    ) as HTMLButtonElement | null
    act(() => {
      redSwatch?.click()
    })

    // Tap e4 in Mark Mode -> highlights e4 in red without selecting/moving a piece
    clickSquare(container, 'e4')
    const highlight = container.querySelector('[data-tactical-highlight="e4"]')
    expect(highlight).not.toBeNull()
    expect(highlight?.getAttribute('data-tactical-color')).toBe('#ef4444')

    // Clear marks via Clear button
    const clearBtn = container.querySelector(
      '[data-testid="clear-marks-button"]'
    ) as HTMLButtonElement | null
    expect(clearBtn).not.toBeNull()
    expect(clearBtn?.disabled).toBe(false)
    act(() => {
      clearBtn?.click()
    })
    expect(container.querySelector('[data-tactical-highlight="e4"]')).toBeNull()
  })

  it('shows move quality corner badges and steps through Move Replay Bar (<, >, Live) without mutating history', () => {
    const puzzle = makeTestPuzzle()
    act(() => {
      root.render(
        <DualBoardArena
          puzzle={puzzle}
          skinId="staunton"
          boardThemeId="emerald-club"
          vfxId="emerald-snap"
          viewMode="2d"
          onChangeViewMode={() => {}}
          ghostOverlayDefault={true}
          coinReward={25}
          hideTargetBoard={true}
        />
      )
    })

    // Play 1. e4 e5 (White locks e4 target -> !! badge, Black locks e5 target -> !! badge)
    clickSquare(container, 'e2')
    clickSquare(container, 'e4')

    const badgeAfterE4 = container.querySelector('[data-move-quality-badge]')
    expect(badgeAfterE4).not.toBeNull()
    expect(badgeAfterE4?.getAttribute('data-move-quality-square')).toBe('e4')
    expect(badgeAfterE4?.getAttribute('data-move-quality-badge')).toBe('!!')

    clickSquare(container, 'e7')
    clickSquare(container, 'e5')

    const replayBar = container.querySelector('[data-testid="move-replay-bar"]')
    expect(replayBar).not.toBeNull()
    expect(container.querySelector('[data-testid="replay-counter"]')?.textContent).toBe(
      'Move 2 / 2'
    )
    expect(container.querySelector('[data-testid="replay-live"]')).toBeNull()

    // Step backward (<) to Move 1 / 2
    const prevBtn = container.querySelector(
      '[data-testid="replay-prev"]'
    ) as HTMLButtonElement
    act(() => {
      prevBtn.click()
    })
    expect(container.querySelector('[data-testid="replay-counter"]')?.textContent).toBe(
      'Move 1 / 2'
    )
    expect(container.querySelector('[data-testid="replay-live"]')).not.toBeNull()
    // Live move list still has 2 moves (non-mutating!)
    expect(container.textContent).toContain('Moves Played (2)')
    // On Move 1 / 2, e5 should be empty (Black hasn't moved yet in the reviewed snapshot)
    expect(
      container.querySelector('button[data-square="e5"]')?.getAttribute('aria-label')
    ).toBe('Square e5')

    // Step backward again to Move 0 / 2
    act(() => {
      prevBtn.click()
    })
    expect(container.querySelector('[data-testid="replay-counter"]')?.textContent).toBe(
      'Move 0 / 2'
    )
    expect(
      container.querySelector('button[data-square="e4"]')?.getAttribute('aria-label')
    ).toBe('Square e4')

    // Step forward (>) to Move 1 / 2
    const nextBtn = container.querySelector(
      '[data-testid="replay-next"]'
    ) as HTMLButtonElement
    act(() => {
      nextBtn.click()
    })
    expect(container.querySelector('[data-testid="replay-counter"]')?.textContent).toBe(
      'Move 1 / 2'
    )

    // Click Live to return to Move 2 / 2
    const liveBtn = container.querySelector(
      '[data-testid="replay-live"]'
    ) as HTMLButtonElement
    act(() => {
      liveBtn.click()
    })
    expect(container.querySelector('[data-testid="replay-counter"]')?.textContent).toBe(
      'Move 2 / 2'
    )
    expect(container.querySelector('[data-testid="replay-live"]')).toBeNull()
    expect(
      container.querySelector('button[data-square="e5"]')?.getAttribute('aria-label')
    ).toContain('Black p')
  })

  it('auto-executes a queued premove in DualBoardArena single-side mode after opponent replies', async () => {
    const puzzle = makeTestPuzzle()
    act(() => {
      root.render(
        <DualBoardArena
          puzzle={puzzle}
          skinId="staunton"
          boardThemeId="emerald-club"
          vfxId="emerald-snap"
          viewMode="2d"
          onChangeViewMode={() => {}}
          ghostOverlayDefault={true}
          coinReward={25}
          singleSideColor="w"
          hideTargetBoard={true}
        />
      )
    })

    // White plays e4 -> now it is Black's (AI) turn (AI takes ~220ms)
    clickSquare(container, 'e2')
    clickSquare(container, 'e4')
    expect(container.textContent).toContain('Moves Played (1)')

    // Immediately queue White premove g1 -> f3 while AI is thinking
    clickSquare(container, 'g1')
    clickSquare(container, 'f3')
    expect(container.querySelector('[data-premove-badge="1"]')).not.toBeNull()

    // Wait for AI reply (220ms) to commit, then flush the 35ms premove auto-execution
    await act(async () => {
      await new Promise((r) => setTimeout(r, 270))
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 90))
    })

    // Both AI's reply and White's premove Nf3 should have executed!
    expect(container.textContent).toContain('Moves Played (3)')
    expect(container.querySelector('[data-premove-badge="1"]')).toBeNull()
    expect(
      container.querySelector('button[data-square="f3"]')?.getAttribute('aria-label')
    ).toContain('White n')
  })

  it('auto-exits Mark Mode when board locks and ignores defaultPrevented ArrowLeft from 3D pad', () => {
    const chess = new Chess()
    act(() => {
      root.render(<ChessBoardView chess={chess} interactive={true} />)
    })
    const markToggle = container.querySelector(
      '[data-testid="mark-mode-toggle"]'
    ) as HTMLButtonElement
    act(() => {
      markToggle.click()
    })
    expect(markToggle.getAttribute('aria-pressed')).toBe('true')

    // Board locks (puzzle solved / timeline review) -> Mark Mode exits automatically
    act(() => {
      root.render(<ChessBoardView chess={chess} interactive={false} />)
    })
    act(() => {
      root.render(<ChessBoardView chess={chess} interactive={true} />)
    })
    const freshToggle = container.querySelector(
      '[data-testid="mark-mode-toggle"]'
    ) as HTMLButtonElement
    expect(freshToggle.getAttribute('aria-pressed')).toBe('false')

    // Verify DualBoardArena ArrowLeft shortcut skips events already handled by 3D camera pad
    const puzzle = makeTestPuzzle()
    act(() => {
      root.render(
        <DualBoardArena
          puzzle={puzzle}
          skinId="staunton"
          boardThemeId="emerald-club"
          vfxId="emerald-snap"
          viewMode="2d"
          onChangeViewMode={() => {}}
          ghostOverlayDefault={true}
          coinReward={25}
          hideTargetBoard={true}
        />
      )
    })
    clickSquare(container, 'e2')
    clickSquare(container, 'e4')
    expect(container.querySelector('[data-testid="replay-counter"]')?.textContent).toBe(
      'Move 1 / 1'
    )

    // Simulated 3D orbit pad keydown where preventDefault() was called
    act(() => {
      const guardedEvt = new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true })
      guardedEvt.preventDefault()
      window.dispatchEvent(guardedEvt)
    })
    expect(container.querySelector('[data-testid="replay-counter"]')?.textContent).toBe(
      'Move 1 / 1'
    )

    // Normal ArrowLeft steps back to Move 0 / 1
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }))
    })
    expect(container.querySelector('[data-testid="replay-counter"]')?.textContent).toBe(
      'Move 0 / 1'
    )
  })
})
