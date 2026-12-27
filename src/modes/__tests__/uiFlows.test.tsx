import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { clearConfetti } from '../../utils/celebration'

vi.mock('canvas-confetti', () => ({ default: vi.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function clickButtonByText(container: HTMLElement, textMatch: string | RegExp) {
  const buttons = Array.from(container.querySelectorAll('button'))
  const btn = buttons.find((b) => {
    const t = b.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    return typeof textMatch === 'string' ? t.includes(textMatch) : textMatch.test(t)
  })
  if (!btn) {
    throw new Error(`Button matching ${String(textMatch)} not found`)
  }
  act(() => {
    btn.click()
  })
  return btn
}

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )?.set
  act(() => {
    nativeSetter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Re:Chess Phase 2 UI Integration Flows', () => {
  let container: HTMLDivElement
  let root: Root

  beforeAll(async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    await Promise.all([
      import('../AcademyView'),
      import('../AccountAndRankingView'),
      import('../CoopArenaView'),
      import('../CreatorStudioView'),
      import('../DailyBoardView'),
      import('../DetectiveModeView'),
      import('../LeaderboardsView'),
      import('../ParallelRaceView'),
      import('../QuickPlayView'),
      import('../SabotageArenaView'),
      import('../SenseiCoachView'),
      import('../StoreView'),
      import('../StoryModeView'),
      import('../TournamentRoyaleView'),
      import('../../components/board3d/ChessBoard3D'),
    ])
    const warmContainer = document.createElement('div')
    document.body.appendChild(warmContainer)
    const warmRoot = createRoot(warmContainer)
    await act(async () => {
      warmRoot.render(<App />)
    })
    const waitUntilLoaded = async () => {
      for (let i = 0; i < 40; i++) {
        if (!warmContainer.textContent?.includes('Preparing studio board')) return
        await new Promise((r) => setTimeout(r, 15))
      }
    }
    const tabs = [
      'Story Mode',
      'Quick Play',
      'Daily Board',
      'Academy',
      'Sensei Coach',
      'Detective',
      '1v1 Sabotage',
      '1v1 Race',
      '2P Co-op',
      'Royale Cup',
      'Leaderboards',
      'Creator Shelf',
      'Profile & Cloud',
      'Store',
    ]
    for (const label of tabs) {
      await act(async () => {
        clickButtonByText(warmContainer, label)
        await waitUntilLoaded()
      })
    }
    await act(async () => {
      clickButtonByText(warmContainer, 'Quick Play')
      await waitUntilLoaded()
    })
    await act(async () => {
      const btn3d = warmContainer.querySelector('[data-testid="perspective-cycle"]') as HTMLButtonElement | null
      btn3d?.click()
      await new Promise((r) => setTimeout(r, 60))
    })
    act(() => {
      warmRoot.unmount()
    })
    warmContainer.remove()
    localStorage.clear()
  }, 30000)

  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root.render(<App />)
    })
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    vi.unstubAllGlobals()
  })

  it('verifies Quick Play real-chess blueprint and 2D <-> 3D board toggle', async () => {
    clickButtonByText(container, 'Quick Play')

    expect(container.textContent).toContain('Strategy:')
    const boards2d = container.querySelectorAll('[data-board-view="2d"]')
    expect(boards2d.length).toBeGreaterThanOrEqual(2)

    const btn3d = container.querySelector('[data-testid="view-mode-3d"]') as HTMLButtonElement
    expect(btn3d).not.toBeNull()
    act(() => {
      btn3d.click()
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(container.querySelectorAll('[data-board-view="3d"]').length).toBeGreaterThanOrEqual(1)
    expect(container.querySelectorAll('[data-board-view="2d"]').length).toBeGreaterThanOrEqual(1)

    const btn2d = container.querySelector('[data-testid="view-mode-2d"]') as HTMLButtonElement
    expect(btn2d).not.toBeNull()
    act(() => {
      btn2d.click()
    })
    expect(container.querySelectorAll('[data-board-view="3d"]').length).toBe(0)
    expect(container.querySelectorAll('[data-board-view="2d"]').length).toBeGreaterThanOrEqual(2)
  })

  it('migrates legacy saved 2.5d boardViewMode to 3d cleanly', () => {
    act(() => {
      root.unmount()
    })
    localStorage.setItem('rechess_profile_v1', JSON.stringify({ boardViewMode: '2.5d' }))
    root = createRoot(container)
    act(() => {
      root.render(<App />)
    })

    const cycleBtn = container.querySelector('[data-testid="perspective-cycle"]')
    expect(cycleBtn?.textContent?.toLowerCase()).toContain('3d')
  })

  it('verifies 240-stage Story Mode, Open All Worlds toggle, and Morphy Opera Game in World 8', () => {
    clickButtonByText(container, 'Story Mode')
    expect(container.textContent).toContain('Story Mode · Zero to Grandmaster (240 Unique Stages)')

    clickButtonByText(container, 'Open All Worlds')
    clickButtonByText(container, 'World 8')
    clickButtonByText(container, '#211')

    expect(container.textContent).toContain("Morphy's Opera Game (1858)")
    expect(container.querySelector('[data-testid="story-side-picker"]')).not.toBeNull()

    clickButtonByText(container, 'Start Stage as White')
    expect(container.textContent).toContain('Moves Played')
    expect(container.querySelector('[data-testid="story-mission-briefing"]')).not.toBeNull()
  })

  it('verifies Single-Side Story Mode (Black Flipped Board, AI Opponent), Stage 30->31 non-reset progression, and confetti cleanup', async () => {
    clickButtonByText(container, 'Story Mode')
    clickButtonByText(container, '#1')

    expect(container.querySelector('[data-testid="story-side-picker"]')).not.toBeNull()
    clickButtonByText(container, 'Start Stage as Black')

    // Board flips to Black perspective (180 degrees)
    const flippedBoards = container.querySelectorAll('[data-board-orientation="b"]')
    expect(flippedBoards.length).toBeGreaterThanOrEqual(2)
    expect(container.querySelector('[data-testid="story-mission-briefing"]')).not.toBeNull()

    // Wait briefly so Opponent AI (White) can execute opening move, then finish Stage 1 with Play 1 Move
    await act(async () => {
      await new Promise((r) => setTimeout(r, 280))
    })

    for (let i = 0; i < 6; i++) {
      const playBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Play 1 Move')
      )
      if (!playBtn || playBtn.disabled) break
      act(() => {
        playBtn.click()
      })
    }

    // Verify clearConfetti removes fixed pointer-events-none confetti canvases cleanly
    const stuckCanvas = document.createElement('canvas')
    stuckCanvas.style.position = 'fixed'
    stuckCanvas.style.pointerEvents = 'none'
    document.body.appendChild(stuckCanvas)
    expect(document.body.contains(stuckCanvas)).toBe(true)

    clearConfetti()
    expect(document.body.contains(stuckCanvas)).toBe(false)

    // Return to World 1 Map, unlock all worlds, complete Stage 30 and verify Stage 31 escalates
    clickButtonByText(container, 'World 1 Map')
    clickButtonByText(container, 'Open All Worlds')
    clickButtonByText(container, '#30')
    if (container.querySelector('[data-testid="story-side-picker"]')) {
      clickButtonByText(container, 'Start Stage as White')
    }

    for (let i = 0; i < 12; i++) {
      const playBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Play 1 Move')
      )
      if (!playBtn || playBtn.disabled) break
      act(() => {
        playBtn.click()
      })
    }

    clickButtonByText(container, 'Next Stage')
    if (container.querySelector('[data-testid="story-side-picker"]')) {
      clickButtonByText(container, 'Start Stage as White')
    }

    expect(container.textContent).toContain('Stage 31 / 240')
    const briefingText =
      container.querySelector('[data-testid="story-mission-briefing"]')?.textContent ?? ''
    expect(briefingText).toContain('Why Your Moves Matter')
    expect(briefingText).toContain('Step 5')
  })

  it('verifies Sensei Coach Mode has zero hand-holding buttons and detects flawed position', () => {
    clickButtonByText(container, 'Sensei Coach')

    const buttonTexts = Array.from(container.querySelectorAll('button')).map((b) =>
      b.textContent?.trim()
    )
    expect(buttonTexts.some((t) => t?.includes('Show Hint'))).toBe(false)
    expect(buttonTexts.some((t) => t?.includes('Play 1 Move'))).toBe(false)

    clickButtonByText(container, 'Try a Tricky Position')
    const diag = container.querySelector('[data-testid="sensei-diagnostics-list"]')
    expect(diag?.textContent).toContain('Knight (Horse) In Danger')
    expect(diag?.textContent).toContain('King Shield Weakened')
  })

  it('verifies Detective Mode Case #1 and Creator Studio publishing flow', () => {
    clickButtonByText(container, 'Detective')
    expect(container.textContent).toContain('Case #1 · The Scandinavian Queen Raid')
    expect(container.textContent).toContain('Forensic Evidence Checklist')

    clickButtonByText(container, 'Creator Shelf')
    clickButtonByText(container, 'Italian')
    clickButtonByText(container, 'Publish to Shelf (+25 Coins)')
    expect(container.textContent).toContain('Italian Game')
    expect(container.textContent).toContain('Play This Blueprint')
  })

  it('verifies Phase 3 Profile, Anti-Impersonation Ownership Sync, Karma Store unlock & Global Leaderboards', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    clickButtonByText(container, 'Profile & Cloud')
    expect(container.textContent).toContain('Device Save · Studio League')
    expect(container.textContent).not.toContain('Playtest: Sync Hikaru')

    // Complete Mentor Warmup (+35 Karma -> 120)
    clickButtonByText(container, 'Mentor Warmup (+35 Karma)')
    clickButtonByText(container, 'Mentor Warmup (+35 Karma)')
    expect(container.querySelector('[data-testid="mentor-karma-value"]')?.textContent).toBe('120')

    // Enter Chess.com username -> unique RECHESS-XXXXXX code is shown
    const usernameInput = container.querySelector(
      'input[aria-label="Chess username"]'
    ) as HTMLInputElement
    expect(usernameInput).not.toBeNull()
    setInputValue(usernameInput, 'my_grandmaster')

    const codeBadge = container.querySelector('[data-testid="verification-code-badge"]')
    const code = codeBadge?.textContent?.trim() ?? ''
    expect(code).toMatch(/^RECHESS-[A-Z2-9]{6}$/)

    // 1. Impersonation / missing code attempt is rejected and Elo stays 800
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ username: 'my_grandmaster', location: 'Florida' }),
    })
    clickButtonByText(container, 'Verify Ownership & Lock Account')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(container.textContent).toContain(code)
    expect(container.querySelector('[data-testid="competitive-elo-value"]')?.textContent).toBe('800')

    // 2. Ownership verified with code present -> rating 2780 locked to account
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ username: 'my_grandmaster', location: `Studio ${code}` }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ chess_rapid: { last: { rating: 2780 } } }),
      })

    clickButtonByText(container, 'Verify Ownership & Lock Account')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(container.querySelector('[data-testid="verified-chess-account-card"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="competitive-elo-value"]')?.textContent).toBe(
      '2780'
    )

    // Register email account so claim migrates and Sign Out creates a distinct second UID
    const emailInput = container.querySelector('input[type="email"]') as HTMLInputElement
    const passwordInput = container.querySelector('input[type="password"]') as HTMLInputElement
    setInputValue(emailInput, 'alice@rechess.gg')
    setInputValue(passwordInput, 'password123')
    const submitBtn = Array.from(container.querySelectorAll('button[type="submit"]')).find(
      (b) => b.textContent?.includes('Create Account')
    ) as HTMLButtonElement
    act(() => {
      submitBtn.click()
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })

    // Unlock Sensei Jade & Ivory in Store (free at 100 Karma)
    clickButtonByText(container, 'Store')
    expect(container.textContent).toContain('Sensei Jade & Ivory')
    clickButtonByText(container, 'Unlock Free with Karma!')
    expect(container.textContent).toContain('Equipped')

    // Verify Global Leaderboards tabs show 2780
    clickButtonByText(container, 'Leaderboards')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(container.textContent).toContain('Global Leaderboards')
    expect(container.querySelector('[data-testid="leaderboard-rows"]')?.textContent).toContain(
      '2780'
    )
    clickButtonByText(container, 'Mentor Karma Hall of Fame')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(container.textContent).toContain('Board Guide')

    // Sign out into a second player session and verify my_grandmaster is locked & blocked
    clickButtonByText(container, 'Profile & Cloud')
    clickButtonByText(container, 'Sign Out')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    const secondInput = container.querySelector(
      'input[aria-label="Chess username"]'
    ) as HTMLInputElement
    setInputValue(secondInput, 'my_grandmaster')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(
      container.querySelector('[data-testid="account-already-claimed-banner"]')?.textContent
    ).toContain('Account Already Taken')
  })

  it('verifies Phase 4 1v1 Parallel Race, 2P Co-op (Easy & Silent Telepathy) and 30-Player Royale', async () => {
    // 1. 1v1 Parallel Race (anti-cheat: hints & Play 1 Move are disabled)
    clickButtonByText(container, '1v1 Race')
    expect(container.textContent).toContain('1v1 Parallel Race · Pure Skill')
    expect(container.textContent).toContain('Bolt')
    const raceButtons = Array.from(container.querySelectorAll('button')).map((b) =>
      b.textContent?.trim()
    )
    expect(raceButtons.some((t) => t?.includes('Play 1 Move'))).toBe(false)
    expect(raceButtons.some((t) => t?.includes('Show Hint'))).toBe(false)

    // 2. 2P Co-op: Easy solo practice helper works, Hard Silent Telepathy locks out helpers
    clickButtonByText(container, '2P Co-op')
    expect(container.querySelector('[data-testid="mentor-comms-panel"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="coop-partner-card"]')?.textContent).toContain(
      'GM Mark'
    )

    const karmaBefore = Number(
      container.querySelector('[title="Mentor Karma"]')?.textContent?.trim() ?? 0
    )
    for (let step = 0; step < 6; step++) {
      const stepBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Ask Partner for a Move')
      )
      if (stepBtn && !stepBtn.disabled) {
        act(() => {
          stepBtn.click()
        })
      }
    }
    expect(container.querySelector('[data-testid="coop-solved-banner"]')).not.toBeNull()
    const karmaAfter = Number(
      container.querySelector('[title="Mentor Karma"]')?.textContent?.trim() ?? 0
    )
    expect(karmaAfter).toBeGreaterThan(karmaBefore)

    clickButtonByText(container, 'Hard · Silent Telepathy')
    expect(container.querySelector('[data-testid="silent-telepathy-lock"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="mentor-comms-panel"]')).toBeNull()
    expect(container.querySelector('[data-testid="coop-authentic-badge"]')?.textContent).toContain(
      'Silent Telepathy · Pure Play'
    )
    const hardCoopButtons = Array.from(container.querySelectorAll('button')).map((b) =>
      b.textContent?.trim()
    )
    expect(hardCoopButtons.some((t) => t?.includes('Ask Partner for a Move'))).toBe(false)

    // 3. Royale Elimination Cup (30 Players · 5 Rounds · anti-cheat + live timer & ticker)
    clickButtonByText(container, 'Royale Cup')
    clickButtonByText(container, 'Launch 30-Player Royale Tournament')
    expect(container.textContent).toContain('30 Alive → Top 22 Advance')
    expect(container.querySelector('[data-testid="royale-round-timer"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="royale-contenders-finished"]')).not.toBeNull()

    const royaleButtons = Array.from(container.querySelectorAll('button')).map((b) =>
      b.textContent?.trim()
    )
    expect(royaleButtons.some((t) => t?.includes('Play 1 Move'))).toBe(false)
    expect(royaleButtons.some((t) => t?.includes('Show Hint'))).toBe(false)

    clickButtonByText(container, 'Lock In Score Early')
    expect(container.querySelector('[data-testid="royale-cutoff-banner"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="royale-standings-list"]')?.textContent).toContain(
      'ELIMINATED'
    )
  }, 15000)

  it('verifies redesigned Cosmetics Store tabs, iconic styles, Test Lock-In FX, 3D Environments unlock & Toast', () => {
    clickButtonByText(container, 'Store')

    // Iconic new piece skins appear in Pieces tab
    expect(container.textContent).toContain('Dubrovnik 1950')
    expect(container.textContent).toContain('Bauhaus 1923')

    // Test Lock-In FX button works cleanly on Live Preview
    clickButtonByText(container, 'Test Lock-In FX')
    expect(container.querySelector('[data-testid="store-preview"]')?.textContent).toContain(
      'Lock-In!'
    )

    const envTab = container.querySelector('[data-testid="store-tab-environments"]') as HTMLButtonElement
    expect(envTab).not.toBeNull()
    act(() => {
      envTab.click()
    })
    expect(container.textContent).toContain('Golden Hour')

    clickButtonByText(container, 'Unlock for 140 Coins')
    expect(container.textContent).toContain('Equipped')
    expect(container.querySelector('[data-testid="store-toast"]')?.textContent).toContain(
      'Unlocked Golden Hour'
    )

    const boardsTab = container.querySelector('[data-testid="store-tab-boards"]') as HTMLButtonElement
    expect(boardsTab).not.toBeNull()
    act(() => {
      boardsTab.click()
    })
    expect(container.textContent).toContain('Lichess Classic')
    expect(container.textContent).toContain('Glass Arena')
  })

  it('verifies changeable 6-palette UI theme switcher (Light <-> Dark) and persistence', () => {
    expect(container.querySelector('[data-testid="theme-showcase-grid"]')).not.toBeNull()
    expect(document.documentElement.dataset.uiTheme).toBe('classic-club')
    expect(document.documentElement.dataset.themeMode).toBe('dark')

    // Switch to Sunlit Café (warm light) from Home Hub showcase
    const sunlitBtn = container.querySelector(
      '[data-testid="ui-theme-sunlit-cafe"]'
    ) as HTMLButtonElement
    expect(sunlitBtn).not.toBeNull()
    act(() => {
      sunlitBtn.click()
    })
    expect(document.documentElement.dataset.uiTheme).toBe('sunlit-cafe')
    expect(document.documentElement.dataset.themeMode).toBe('light')

    // Switch via top-bar ThemePicker popover on Quick Play
    clickButtonByText(container, 'Quick Play')
    const trigger = container.querySelector(
      '[data-testid="theme-picker-trigger"]'
    ) as HTMLButtonElement
    expect(trigger).not.toBeNull()
    act(() => {
      trigger.click()
    })
    const walnutBtn = document.body.querySelector(
      '[data-testid="popover-theme-walnut-hearth"]'
    ) as HTMLButtonElement
    expect(walnutBtn).not.toBeNull()
    act(() => {
      walnutBtn.click()
    })
    expect(document.documentElement.dataset.uiTheme).toBe('walnut-hearth')
    expect(document.documentElement.dataset.themeMode).toBe('dark')
  })

  it('renders opponent piece skin vs personal piece skin while keeping personal board style', () => {
    // 1. Story Mode Stage #1: opponent has distinct piece skin while player keeps own skin & board
    clickButtonByText(container, 'Story Mode')
    clickButtonByText(container, '#1')
    clickButtonByText(container, 'Start Stage as White')

    const storyBoard = container.querySelector('[data-board-view]') as HTMLElement
    expect(storyBoard).not.toBeNull()
    expect(storyBoard.dataset.whiteSkin).toBe('staunton')
    expect(storyBoard.dataset.blackSkin).not.toBe('staunton')
    expect(storyBoard.dataset.boardTheme).toBe('emerald-club')

    // 2. 1v1 Sabotage -> 2P Hotseat: changing P2 piece style updates Black pieces live while keeping personal board
    clickButtonByText(container, '1v1 Sabotage')
    clickButtonByText(container, '2P Hotseat')

    const p2Select = container.querySelector(
      'select[aria-label="Player 2 piece style"]'
    ) as HTMLSelectElement
    expect(p2Select).not.toBeNull()

    act(() => {
      p2Select.value = 'sakura'
      p2Select.dispatchEvent(new Event('change', { bubbles: true }))
    })

    const sabotageBoard = container.querySelector('[data-board-view]') as HTMLElement
    expect(sabotageBoard.dataset.whiteSkin).toBe('staunton')
    expect(sabotageBoard.dataset.blackSkin).toBe('sakura')
    expect(sabotageBoard.dataset.boardTheme).toBe('emerald-club')

    // 3. Selecting a pawn renders high-contrast dual-ring legal move indicators on both light & dark squares
    const e2Btn = sabotageBoard.querySelector('[data-square="e2"]') as HTMLButtonElement
    expect(e2Btn).not.toBeNull()
    act(() => {
      e2Btn.click()
    })
    const moveDots = sabotageBoard.querySelectorAll('[data-legal-move="move"]')
    expect(moveDots.length).toBe(2)
  })

  it('shows Story Mode Rival badge, move budget, lose condition card, and finishes immediately on player formation completion', () => {
    clickButtonByText(container, 'Story Mode')
    clickButtonByText(container, '#1')
    clickButtonByText(container, 'Start Stage as White')

    expect(container.querySelector('[data-testid="move-budget-chip"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="rival-level-badge"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="story-lose-condition"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="stage-failed-banner"]')).toBeNull()

    for (let i = 0; i < 8; i++) {
      const playBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Play 1 Move')
      )
      if (!playBtn || playBtn.disabled) break
      act(() => {
        playBtn.click()
      })
    }

    expect(container.textContent).toContain('Blueprint Recreated!')
    expect(container.querySelector('[data-testid="stage-failed-banner"]')).toBeNull()
  })

  it('defaults Quick Play to Club · 5m with Rival stakes and gates Ghost + Hints across 5 tiers including GM · 12m', () => {
    clickButtonByText(container, 'Quick Play')

    // Default Club · 5m tier with vs AI · White
    expect(container.querySelector('[data-testid="rival-level-badge"]')?.textContent).toContain(
      'Club Rival'
    )
    expect(container.querySelector('[data-testid="move-budget-chip"]')?.textContent).toContain(
      '9 moves left'
    )
    expect(container.textContent).toContain('Par 5')
    const ghostSwitchInitial = container.querySelector('[role="switch"]')
    expect(ghostSwitchInitial?.getAttribute('aria-checked')).toBe('true')
    expect(container.textContent).toContain('Show Hint')

    // Switch to GM · 12m: Ghost turns OFF automatically, hints vanish, Grandmaster Rival + 14 budget
    const gmBtn = container.querySelector('[data-testid="quickplay-tier-grandmaster"]') as HTMLButtonElement
    expect(gmBtn).not.toBeNull()
    act(() => {
      gmBtn.click()
    })

    const ghostSwitchGm = container.querySelector('[role="switch"]')
    expect(ghostSwitchGm?.getAttribute('aria-checked')).toBe('false')
    expect(container.querySelector('[data-testid="rival-level-badge"]')?.textContent).toContain(
      'Grandmaster Rival'
    )
    expect(container.querySelector('[data-testid="move-budget-chip"]')?.textContent).toContain(
      '14 moves left'
    )
    expect(container.textContent).toContain('Par 12')
    expect(container.textContent).not.toContain('Show Hint')
    expect(container.textContent).not.toContain('Play 1 Move')

    // Switch side to vs AI · Black (12 moves, player at bottom as Black)
    const blackBtn = container.querySelector('[data-testid="quickplay-side-b"]') as HTMLButtonElement
    act(() => {
      blackBtn.click()
    })
    expect(container.textContent).toContain('You (Black)')
    expect(container.textContent).toContain('Grandmaster Rival')
    expect(container.textContent).toContain('(White)')
    expect(container.textContent).toContain('12 moves · 14-move budget')

    // Switch to Solo 2-Sides (strict solo stakes + 26 move budget)
    const soloBtn = container.querySelector('[data-testid="quickplay-side-solo"]') as HTMLButtonElement
    act(() => {
      soloBtn.click()
    })
    expect(container.querySelector('[data-testid="quickplay-stakes-bar"]')?.textContent).toContain(
      'Strict Solo Stakes'
    )
    expect(container.querySelector('[data-testid="move-budget-chip"]')?.textContent).toContain(
      '26 moves left'
    )
    expect(container.textContent).toContain('Par 24')
  })

  it('verifies AudioMoodDrawer controls (Rainy Window, Open Meadow, volume sliders, Auto-Match)', () => {
    const trigger = container.querySelector('[data-testid="audio-mood-trigger"]') as HTMLButtonElement
    expect(trigger).not.toBeNull()
    act(() => {
      trigger.click()
    })

    const drawer = document.body.querySelector('[data-testid="audio-mood-drawer"]')
    expect(drawer).not.toBeNull()

    const rainyBtn = document.body.querySelector(
      '[data-testid="ambient-mood-rainy-window"]'
    ) as HTMLButtonElement
    expect(rainyBtn).not.toBeNull()
    act(() => {
      rainyBtn.click()
    })
    expect(rainyBtn.getAttribute('aria-pressed')).toBe('true')

    const meadowBtn = document.body.querySelector(
      '[data-testid="ambient-mood-open-meadow"]'
    ) as HTMLButtonElement
    expect(meadowBtn).not.toBeNull()
    act(() => {
      meadowBtn.click()
    })
    expect(meadowBtn.getAttribute('aria-pressed')).toBe('true')
    expect(rainyBtn.getAttribute('aria-pressed')).toBe('false')

    const sfxSlider = document.body.querySelector(
      '[data-testid="sfx-volume-slider"]'
    ) as HTMLInputElement
    const ambientSlider = document.body.querySelector(
      '[data-testid="ambient-volume-slider"]'
    ) as HTMLInputElement
    expect(sfxSlider).not.toBeNull()
    expect(ambientSlider).not.toBeNull()

    setInputValue(sfxSlider, '55')
    setInputValue(ambientSlider, '70')
    expect(sfxSlider.value).toBe('55')
    expect(ambientSlider.value).toBe('70')

    const autoMatchToggle = document.body.querySelector(
      '[data-testid="audio-toggle-automatch"]'
    ) as HTMLButtonElement
    expect(autoMatchToggle).not.toBeNull()
    const beforeChecked = autoMatchToggle.getAttribute('aria-checked')
    act(() => {
      autoMatchToggle.click()
    })
    expect(autoMatchToggle.getAttribute('aria-checked')).toBe(
      beforeChecked === 'true' ? 'false' : 'true'
    )
  })

  it('verifies Home Hub MiniOnboardingBoard 1-move tutorial awards +50 Welcome Coins once', () => {
    const coinsBadge = () =>
      Number(
        container
          .querySelector('[title="Blueprint Coins — Open Workshop"]')
          ?.textContent?.replace(/[^\d]/g, '') ?? 0
      )

    const initialCoins = coinsBadge()
    expect(initialCoins).toBeGreaterThan(0)
    expect(container.textContent).toContain('Sculpt your very first Re:Chess move')
    expect(container.textContent).toContain('Coach Daniel')

    const g1Btn = container.querySelector('button[aria-label*="g1"]') as HTMLButtonElement
    const f3Btn = container.querySelector('button[aria-label*="f3"]') as HTMLButtonElement
    expect(g1Btn).not.toBeNull()
    expect(f3Btn).not.toBeNull()

    act(() => {
      g1Btn.click()
    })
    act(() => {
      f3Btn.click()
    })

    expect(container.textContent).toContain("You just played the King's Knight Opening! (+50 Welcome Coins)")
    expect(coinsBadge()).toBe(initialCoins + 50)

    // Replaying the 1-move hook must NOT double-award welcome coins
    clickButtonByText(container, 'Replay')
    const g1Replay = container.querySelector('button[aria-label*="g1"]') as HTMLButtonElement
    const f3Replay = container.querySelector('button[aria-label*="f3"]') as HTMLButtonElement
    act(() => {
      g1Replay.click()
    })
    act(() => {
      f3Replay.click()
    })
    expect(coinsBadge()).toBe(initialCoins + 50)
  })

  it('verifies Story Mode Boss Milestones (#10 Mini-Boss, #30 World Boss) and World 4-8 SAN spoiler toggle', () => {
    clickButtonByText(container, 'Story Mode')
    clickButtonByText(container, 'Open All Worlds')

    // Stage #10 Mini-Boss
    clickButtonByText(container, '#10')
    expect(container.querySelector('[data-testid="story-boss-banner"]')?.textContent).toContain(
      'Mini-Boss'
    )
    clickButtonByText(container, 'Start Stage as White')
    expect(container.querySelector('[data-testid="story-active-boss-badge"]')?.textContent).toContain(
      'Mini-Boss'
    )

    // Stage #30 World Boss
    clickButtonByText(container, 'World 1 Map')
    clickButtonByText(container, '#30')
    expect(container.querySelector('[data-testid="story-boss-banner"]')?.textContent).toContain(
      'World Boss'
    )

    // Return to World Map and check World 4 SAN spoiler toggle
    clickButtonByText(container, 'Back to World 1 Map')
    clickButtonByText(container, 'World 4')
    clickButtonByText(container, '#91')
    clickButtonByText(container, 'Start Stage as White')

    expect(container.querySelector('[data-testid="story-masked-steps-notice"]')).not.toBeNull()
    const revealBtn = container.querySelector(
      '[data-testid="story-reveal-steps-btn"]'
    ) as HTMLButtonElement
    expect(revealBtn).not.toBeNull()
    expect(revealBtn.textContent).toContain('Reveal Step Hints')

    act(() => {
      revealBtn.click()
    })
    expect(container.querySelector('[data-testid="story-masked-steps-notice"]')).toBeNull()
    expect(revealBtn.textContent).toContain('Hide Step Hints')
  })

  it('verifies Detective Mode Blindfold locks Ghost Overlay OFF (lockGhostOverlay)', () => {
    clickButtonByText(container, 'Detective')

    const blindfoldBtn = container.querySelector(
      '[data-testid="detective-blindfold-toggle"]'
    ) as HTMLButtonElement
    expect(blindfoldBtn).not.toBeNull()

    act(() => {
      blindfoldBtn.click()
    })

    const ghostSwitch = container.querySelector('[role="switch"]') as HTMLButtonElement
    expect(ghostSwitch).not.toBeNull()
    expect(ghostSwitch.getAttribute('aria-checked')).toBe('false')
    expect(ghostSwitch.disabled).toBe(true)

    // Attempting to click the locked switch keeps Ghost Overlay OFF
    act(() => {
      ghostSwitch.click()
    })
    expect(ghostSwitch.getAttribute('aria-checked')).toBe('false')
  })

  it('verifies DualBoardArena Mobile Target Peek bar toggle and Share Card button', async () => {
    const writeTextMock = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    clickButtonByText(container, 'Story Mode')
    clickButtonByText(container, '#1')
    clickButtonByText(container, 'Start Stage as White')

    // Toggle Mobile Target Peek bar open & closed
    const peekToggle = container.querySelector(
      '[data-testid="mobile-target-peek-toggle"]'
    ) as HTMLButtonElement
    expect(peekToggle).not.toBeNull()
    expect(container.querySelector('[data-testid="mobile-target-peek-panel"]')).toBeNull()

    act(() => {
      peekToggle.click()
    })
    expect(container.querySelector('[data-testid="mobile-target-peek-panel"]')).not.toBeNull()

    act(() => {
      peekToggle.click()
    })
    expect(container.querySelector('[data-testid="mobile-target-peek-panel"]')).toBeNull()

    // Solve Stage #1 and verify Share Card & Save PNG buttons
    for (let i = 0; i < 8; i++) {
      const playBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Play 1 Move')
      )
      if (!playBtn || playBtn.disabled) break
      act(() => {
        playBtn.click()
      })
    }

    expect(container.querySelector('[data-testid="stage-solved-banner"]')).not.toBeNull()
    const shareBtn = container.querySelector(
      '[data-testid="share-card-button"]'
    ) as HTMLButtonElement
    const savePngBtn = container.querySelector(
      '[data-testid="save-png-button"]'
    ) as HTMLButtonElement
    expect(shareBtn).not.toBeNull()
    expect(savePngBtn).not.toBeNull()

    await act(async () => {
      shareBtn.click()
      await new Promise((r) => setTimeout(r, 20))
    })

    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('Re:Chess'))
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('Moves'))
  })

  it('verifies Cozy Home Hub time-of-day greeting, DailyQuestsCard, and 3-section Studio Shelf', () => {
    const greetingPill = container.querySelector('[data-testid="home-greeting-pill"]')
    expect(greetingPill).not.toBeNull()
    expect(greetingPill?.textContent).toMatch(/Good morning|Good afternoon|Good evening|Quiet night/i)

    const questsCard = container.querySelector('[data-testid="daily-quests-card"]')
    expect(questsCard).not.toBeNull()
    expect(questsCard?.textContent).toContain("Today's Gentle Quests")

    expect(container.textContent).toContain('Solo Craft')
    expect(container.textContent).toContain('Learn & Mystery')
    expect(container.textContent).toContain('Compete & Create')
  })

  it('verifies AudioMoodDrawer 1-Tap Cozy Presets, Living atmosphere visuals, and Touch haptics toggles', () => {
    const trigger = container.querySelector('[data-testid="audio-mood-trigger"]') as HTMLButtonElement
    expect(trigger).not.toBeNull()
    act(() => {
      trigger.click()
    })

    const rainyPreset = document.body.querySelector(
      '[data-testid="cozy-preset-rainy-study"]'
    ) as HTMLButtonElement
    expect(rainyPreset).not.toBeNull()
    expect(rainyPreset.textContent).toContain('Rainy Study')

    act(() => {
      rainyPreset.click()
    })
    const rainyMoodBtn = document.body.querySelector(
      '[data-testid="ambient-mood-rainy-window"]'
    ) as HTMLButtonElement
    expect(rainyMoodBtn?.getAttribute('aria-pressed')).toBe('true')
    expect(document.documentElement.dataset.uiTheme).toBe('walnut-hearth')

    const visualsToggle = document.body.querySelector(
      '[data-testid="audio-toggle-ambient-visuals"]'
    ) as HTMLButtonElement
    expect(visualsToggle).not.toBeNull()
    expect(visualsToggle.getAttribute('aria-checked')).toBe('true')
    act(() => {
      visualsToggle.click()
    })
    expect(visualsToggle.getAttribute('aria-checked')).toBe('false')

    const hapticsToggle = document.body.querySelector(
      '[data-testid="audio-toggle-haptics"]'
    ) as HTMLButtonElement
    expect(hapticsToggle).not.toBeNull()
    expect(hapticsToggle.getAttribute('aria-checked')).toBe('true')
    act(() => {
      hapticsToggle.click()
    })
    expect(hapticsToggle.getAttribute('aria-checked')).toBe('false')
  })

  it('verifies Profile ArchitectPassport title equip and Store 1-Tap Curated Style Sets', () => {
    // Solve Story Stage #1 to unlock the First Blueprint stamp
    clickButtonByText(container, 'Story Mode')
    clickButtonByText(container, '#1')
    clickButtonByText(container, 'Start Stage as White')
    for (let i = 0; i < 8; i++) {
      const playBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Play 1 Move')
      )
      if (!playBtn || playBtn.disabled) break
      act(() => {
        playBtn.click()
      })
    }

    // Open Profile & Cloud -> ArchitectPassport -> Equip First Blueprint title
    clickButtonByText(container, 'Profile & Cloud')
    const passport = container.querySelector('[data-testid="architect-passport"]')
    expect(passport).not.toBeNull()
    const firstStampBtn = container.querySelector(
      '[data-testid="stamp-card-first-blueprint"]'
    ) as HTMLButtonElement
    expect(firstStampBtn).not.toBeNull()
    expect(firstStampBtn.disabled).toBe(false)
    act(() => {
      firstStampBtn.click()
    })
    expect(passport?.textContent).toContain('Equipped Title: First Blueprint')

    // Return to Home Hub and confirm equipped title appears
    clickButtonByText(container, 'Home Hub')
    expect(container.querySelector('[data-testid="home-equipped-title"]')?.textContent).toContain(
      'First Blueprint'
    )

    // Store 1-Tap Curated Style Sets (Cozy Cabin)
    clickButtonByText(container, 'Store')
    const curatedStrip = container.querySelector('[data-testid="store-curated-sets"]')
    expect(curatedStrip).not.toBeNull()
    const cozyCabinBtn = container.querySelector(
      '[data-testid="curated-set-cozy-cabin"]'
    ) as HTMLButtonElement
    expect(cozyCabinBtn).not.toBeNull()
    act(() => {
      cozyCabinBtn.click()
    })
    expect(container.querySelector('[data-testid="store-toast"]')?.textContent).toContain(
      'Cozy Cabin'
    )
  })

  it('verifies Mode Soul & Spark surfaces across Story, Sensei, Detective, Sabotage, Royale, and Leaderboards', async () => {
    // 1. Story Mode Rival Clara portrait & banter
    clickButtonByText(container, 'Story Mode')
    expect(container.textContent).toContain('Clara')
    clickButtonByText(container, '#1')
    expect(container.querySelector('[data-testid="story-rival-prestage-card"]')?.textContent).toContain(
      'Clara'
    )
    clickButtonByText(container, 'Start Stage as White')
    expect(container.querySelector('[data-testid="story-rival-banter"]')?.textContent).toContain(
      'Clara'
    )

    // 2. Sensei Coach Position Harmony Meter
    clickButtonByText(container, 'Sensei Coach')
    const harmonyMeter = container.querySelector('[data-testid="sensei-harmony-meter"]')
    expect(harmonyMeter).not.toBeNull()
    expect(harmonyMeter?.textContent).toContain('Position Harmony')

    // 3. Detective Mode Noir Dossier
    clickButtonByText(container, 'Detective')
    const dossier = container.querySelector('[data-testid="detective-case-dossier"]')
    expect(dossier).not.toBeNull()
    expect(dossier?.textContent).toContain('Inspector Noir')
    expect(dossier?.textContent).toContain('Witness Note')

    // 4. 1v1 Sabotage Momentum Bar
    clickButtonByText(container, '1v1 Sabotage')
    expect(container.querySelector('[data-testid="sabotage-momentum-bar"]')).not.toBeNull()

    // 5. Royale Cup live SAFE / DANGER cutoff zone
    clickButtonByText(container, 'Royale Cup')
    clickButtonByText(container, 'Launch 30-Player Royale Tournament')
    expect(container.querySelector('[data-testid="royale-cutoff-zone"]')).not.toBeNull()

    // 6. Academy Coach Daniel strip
    clickButtonByText(container, 'Academy')
    const coachStrip = container.querySelector('[data-testid="academy-coach-daniel"]')
    expect(coachStrip).not.toBeNull()
    expect(coachStrip?.textContent).toContain('Coach Daniel')

    // 7. Leaderboards Top-3 Medal Podium (awaits async standings fetch)
    clickButtonByText(container, 'Leaderboards')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    const podium = container.querySelector('[data-testid="leaderboard-podium"]')
    expect(podium).not.toBeNull()
    expect(podium?.textContent).toContain('GM_Mark')
  })
})
