import { useMemo, useState } from 'react'
import type { Color } from 'chess.js'
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  EyeOff,
  Lock,
  ShieldAlert,
  Shuffle,
  Swords,
  Zap,
} from 'lucide-react'
import { DualBoardArena } from '../components/DualBoardArena'
import { generateBlueprint } from '../engine/blueprintGenerator'
import type {
  BoardThemeId,
  BoardViewMode,
  DifficultyTier,
  GhostChallengePayload,
  PieceSkinId,
  TargetMode,
  VfxId,
} from '../types/game'

export type QuickPlaySideMode = 'ai-w' | 'ai-b' | 'solo'

export interface QuickPlayTierConfig {
  id: DifficultyTier
  label: string
  shortLabel: string
  plyWhite: number
  plyBlack: number
  plySolo: number
  budgetWhite: number
  budgetBlack: number
  budgetSolo: number
  opponentAggression: number
  rivalLabel: string
  primarySkin: PieceSkinId
  fallbackSkin: PieceSkinId
  ghostDefault: boolean
  hideHints: boolean
  forgiving: boolean
  coinReward: number
  badgeText: string
  desc: string
}

export const QUICK_PLAY_TIERS: QuickPlayTierConfig[] = [
  {
    id: 'starter',
    label: 'Warmup · 3 moves',
    shortLabel: 'Warmup',
    plyWhite: 5,
    plyBlack: 6,
    plySolo: 6,
    budgetWhite: 7,
    budgetBlack: 7,
    budgetSolo: 10,
    opponentAggression: 0.25,
    rivalLabel: 'Warmup Sparring',
    primarySkin: 'blueprint',
    fallbackSkin: 'rosewood',
    ghostDefault: true,
    hideHints: false,
    forgiving: true,
    coinReward: 15,
    badgeText: '5–6 ply · Forgiving',
    desc: 'Light sparring · Ghost On · Forgiving checks',
  },
  {
    id: 'casual',
    label: 'Club · 5 moves',
    shortLabel: 'Club',
    plyWhite: 9,
    plyBlack: 10,
    plySolo: 10,
    budgetWhite: 9,
    budgetBlack: 9,
    budgetSolo: 14,
    opponentAggression: 0.55,
    rivalLabel: 'Club Rival',
    primarySkin: 'rosewood',
    fallbackSkin: 'copper-patina',
    ghostDefault: true,
    hideHints: false,
    forgiving: false,
    coinReward: 30,
    badgeText: '9–10 ply · Balanced',
    desc: 'Real club skirmish · Club Rival · 0.55 aggression',
  },
  {
    id: 'tactical',
    label: 'Tactical · 8 moves',
    shortLabel: 'Tactical',
    plyWhite: 15,
    plyBlack: 16,
    plySolo: 16,
    budgetWhite: 12,
    budgetBlack: 12,
    budgetSolo: 20,
    opponentAggression: 0.72,
    rivalLabel: 'Tactical Shark',
    primarySkin: 'copper-patina',
    fallbackSkin: 'obsidian-gold',
    ghostDefault: false,
    hideHints: false,
    forgiving: false,
    coinReward: 50,
    badgeText: '15–16 ply · Ghost Off',
    desc: 'Ghost Off · Tactical Shark punishes loose moves',
  },
  {
    id: 'architect',
    label: 'Master · 10 moves',
    shortLabel: 'Master',
    plyWhite: 19,
    plyBlack: 20,
    plySolo: 20,
    budgetWhite: 13,
    budgetBlack: 13,
    budgetSolo: 23,
    opponentAggression: 0.85,
    rivalLabel: 'Master Defender',
    primarySkin: 'obsidian-gold',
    fallbackSkin: 'chrome',
    ghostDefault: false,
    hideHints: false,
    forgiving: false,
    coinReward: 75,
    badgeText: '19–20 ply · Tight Budget',
    desc: 'Ghost Off · Deep positional plans · 0.85 aggression',
  },
  {
    id: 'grandmaster',
    label: 'GM · 12 moves',
    shortLabel: 'GM',
    plyWhite: 23,
    plyBlack: 24,
    plySolo: 24,
    budgetWhite: 14,
    budgetBlack: 14,
    budgetSolo: 26,
    opponentAggression: 0.96,
    rivalLabel: 'Grandmaster Rival',
    primarySkin: 'molten-lava',
    fallbackSkin: 'marble-onyx',
    ghostDefault: false,
    hideHints: true,
    forgiving: false,
    coinReward: 110,
    badgeText: '24 ply · No Hints',
    desc: 'Full master depth · Pure calculation · 0.96 GM Rival',
  },
]

const TARGET_MODES: { id: TargetMode; label: string }[] = [
  { id: 'spotlight', label: 'Exact Pieces' },
  { id: 'lit-cells', label: 'Zone Cells' },
  { id: 'full-board', label: 'Full Position' },
]

const SIDE_MODES: { id: QuickPlaySideMode; testId: string; label: string }[] = [
  { id: 'ai-w', testId: 'quickplay-side-w', label: 'vs AI · White' },
  { id: 'ai-b', testId: 'quickplay-side-b', label: 'vs AI · Black' },
  { id: 'solo', testId: 'quickplay-side-solo', label: 'Solo 2-Sides' },
]

function resolveRivalSkin(
  primary: PieceSkinId,
  fallback: PieceSkinId,
  playerSkin: PieceSkinId
): PieceSkinId {
  if (primary !== playerSkin) return primary
  if (fallback !== playerSkin) return fallback
  return playerSkin === 'staunton' ? 'rosewood' : 'staunton'
}

interface QuickPlayViewProps {
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  onToggleGhostDefault: (val: boolean) => void
  onPuzzleSolved: (coins: number) => void
  incomingGhost: GhostChallengePayload | null
  onClearIncomingGhost: () => void
  onStartSelfGhostRace: (payload: GhostChallengePayload) => void
  playerDisplayName?: string
}

export function QuickPlayView({
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  onToggleGhostDefault,
  onPuzzleSolved,
  incomingGhost,
  onClearIncomingGhost,
  onStartSelfGhostRace,
  playerDisplayName,
}: QuickPlayViewProps) {
  const [difficulty, setDifficulty] = useState<DifficultyTier>('casual')
  const [targetMode, setTargetMode] = useState<TargetMode>('spotlight')
  const [sideMode, setSideMode] = useState<QuickPlaySideMode>('ai-w')
  const [seedIndex, setSeedIndex] = useState(1)
  const [lastSolveReward, setLastSolveReward] = useState<{
    puzzleId: string
    totalCoins: number
    bonusCoins: number
  } | null>(null)

  const tier = useMemo(
    () => QUICK_PLAY_TIERS.find((t) => t.id === difficulty) ?? QUICK_PLAY_TIERS[1],
    [difficulty]
  )

  const effectiveSideMode: QuickPlaySideMode = incomingGhost ? 'solo' : sideMode
  const singleSideColor: Color | undefined =
    effectiveSideMode === 'ai-w' ? 'w' : effectiveSideMode === 'ai-b' ? 'b' : undefined

  const activePlyCount = incomingGhost
    ? incomingGhost.plyCount
    : effectiveSideMode === 'ai-w'
      ? tier.plyWhite
      : effectiveSideMode === 'ai-b'
        ? tier.plyBlack
        : tier.plySolo

  const activeMoveBudget = incomingGhost
    ? undefined
    : effectiveSideMode === 'ai-w'
      ? tier.budgetWhite
      : effectiveSideMode === 'ai-b'
        ? tier.budgetBlack
        : tier.budgetSolo

  const rivalSkinId = useMemo(
    () => resolveRivalSkin(tier.primarySkin, tier.fallbackSkin, skinId),
    [tier.primarySkin, tier.fallbackSkin, skinId]
  )

  const puzzle = useMemo(() => {
    if (incomingGhost) {
      return generateBlueprint({
        seed: incomingGhost.seed,
        plyCount: incomingGhost.plyCount,
        targetMode: incomingGhost.targetMode,
        title: incomingGhost.title,
      })
    }

    const built = generateBlueprint({
      seed: `qp-${difficulty}-${seedIndex}`,
      plyCount: activePlyCount,
      targetMode,
      difficulty,
      forgiving: tier.forgiving,
    })

    if (singleSideColor) {
      const scopedPar = built.solutionSan.filter(
        (_, idx) => (idx % 2 === 0 ? 'w' : 'b') === singleSideColor
      ).length
      return {
        ...built,
        id: `${built.id}-${effectiveSideMode}`,
        parMoves: Math.max(1, scopedPar),
      }
    }

    return {
      ...built,
      id: `${built.id}-solo`,
    }
  }, [
    incomingGhost,
    difficulty,
    seedIndex,
    activePlyCount,
    targetMode,
    tier.forgiving,
    singleSideColor,
    effectiveSideMode,
  ])

  const playerTargetCount = useMemo(() => {
    if (!singleSideColor) return puzzle.targetSpecs.length
    return puzzle.targetSpecs.filter((spec) => spec.color === singleSideColor).length
  }, [puzzle.targetSpecs, singleSideColor])

  const handleNextSeed = () => {
    if (incomingGhost) onClearIncomingGhost()
    setSeedIndex((s) => s + 1)
  }

  const handlePrevSeed = () => {
    if (incomingGhost) onClearIncomingGhost()
    setSeedIndex((s) => Math.max(1, s - 1))
  }

  const handleRandomSeed = () => {
    if (incomingGhost) onClearIncomingGhost()
    setSeedIndex(Math.floor(Math.random() * 900) + 100)
  }

  const initialCoachingBanner = useMemo(() => {
    if (incomingGhost) return undefined
    if (effectiveSideMode === 'solo') {
      return `Solo 2-Sides (${tier.shortLabel}): Sculpt both sides in ${activeMoveBudget} moves without breaking any required square.`
    }
    const sideText = singleSideColor === 'w' ? 'White' : 'Black'
    if (tier.id === 'grandmaster') {
      return `Grandmaster Challenge (${sideText}): Hints locked, Ghost Overlay off, ${activeMoveBudget}-move budget vs ${tier.rivalLabel}.`
    }
    return `${tier.label} (${sideText} vs ${tier.rivalLabel}): Complete your ${playerTargetCount} ${sideText} formation landmarks within ${activeMoveBudget} moves.`
  }, [
    incomingGhost,
    effectiveSideMode,
    tier,
    activeMoveBudget,
    singleSideColor,
    playerTargetCount,
  ])

  const baseReward = incomingGhost ? 40 : tier.coinReward
  const activeSolveReward =
    lastSolveReward && lastSolveReward.puzzleId === puzzle.id ? lastSolveReward : null

  return (
    <div className="space-y-4">
      <section className="rounded-xl bg-[#272522] border border-[#3d3b38] p-3.5 sm:p-4 shadow-lg space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#81b64c]/15 border border-[#81b64c]/40 flex items-center justify-center text-[#81b64c] shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold text-white">Quick Play</h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[11px] font-bold text-amber-200">
                  <Coins className="w-3 h-3" />+{tier.coinReward}c base (+up to 15c bonus)
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Real master positions with calibrated Rival AI pressure, tight move budgets, and
                graduated visual aids.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {incomingGhost && (
              <button
                type="button"
                onClick={onClearIncomingGhost}
                className="px-3 min-h-[38px] rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-semibold hover:bg-rose-500/30 transition cursor-pointer"
              >
                Exit Ghost Race
              </button>
            )}
            <div className="inline-flex items-center rounded-lg bg-[#21201d] border border-[#3d3b38] p-0.5">
              <button
                type="button"
                aria-label="Previous board"
                onClick={handlePrevSeed}
                disabled={seedIndex <= 1 && !incomingGhost}
                className="p-2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded text-stone-300 hover:text-white disabled:opacity-35 transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span
                data-testid="quickplay-board-number"
                className="px-2 text-xs font-mono font-bold text-stone-200"
              >
                Board #{seedIndex}
              </span>
              <button
                type="button"
                aria-label="Next board"
                onClick={handleNextSeed}
                className="p-2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded text-stone-300 hover:text-white transition cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleRandomSeed}
              className="chess-btn-primary inline-flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-lg text-xs cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              New Random Line
            </button>
          </div>
        </div>

        {/* 5 Calibrated Difficulty Tiers */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-stone-400">
            <span>Difficulty Tier</span>
            <span className="font-normal normal-case text-stone-300">{tier.desc}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {QUICK_PLAY_TIERS.map((t) => {
              const active = difficulty === t.id && !incomingGhost
              const isGm = t.id === 'grandmaster'
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`quickplay-tier-${t.id}`}
                  onClick={() => {
                    if (incomingGhost) onClearIncomingGhost()
                    setDifficulty(t.id)
                  }}
                  className={`text-left px-3 py-2 min-h-[48px] rounded-lg border transition cursor-pointer ${
                    active
                      ? isGm
                        ? 'bg-rose-500/20 border-rose-400 text-white shadow-sm'
                        : 'bg-[#81b64c]/20 border-[#81b64c] text-white shadow-sm'
                      : 'bg-[#21201d] border-[#3d3b38] text-stone-300 hover:border-stone-500 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs font-extrabold">
                    <span>{t.label}</span>
                    <span
                      className={`text-[10px] font-mono ${
                        active ? 'text-amber-300' : 'text-stone-400'
                      }`}
                    >
                      +{t.coinReward}c
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5 truncate">{t.badgeText}</div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Side Mode + Target Mode + Live Stakes Chips */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1.5 border-t border-[#3d3b38]/80">
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Mode:
            </span>
            <div className="flex flex-wrap gap-0.5 rounded-lg bg-[#21201d] border border-[#3d3b38] p-0.5 max-w-full">
              {SIDE_MODES.map((m) => {
                const active = effectiveSideMode === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={m.testId}
                    disabled={Boolean(incomingGhost) && m.id !== 'solo'}
                    onClick={() => setSideMode(m.id)}
                    className={`px-2.5 py-1.5 min-h-[38px] rounded-md text-xs font-bold transition cursor-pointer disabled:opacity-35 ${
                      active
                        ? 'bg-[#81b64c] text-stone-950'
                        : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Target:
            </span>
            <div className="flex flex-wrap gap-0.5 rounded-lg bg-[#21201d] border border-[#3d3b38] p-0.5 max-w-full">
              {TARGET_MODES.map((m) => {
                const active = targetMode === m.id && !incomingGhost
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`quickplay-mode-${m.id}`}
                    onClick={() => {
                      if (incomingGhost) onClearIncomingGhost()
                      setTargetMode(m.id)
                    }}
                    className={`px-2.5 py-1.5 min-h-[38px] rounded-md text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-stone-950'
                        : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Active Stakes Readout */}
          {!incomingGhost && (
            <div
              data-testid="quickplay-stakes-bar"
              className="flex flex-wrap items-center gap-1.5 text-[11px]"
            >
              {singleSideColor ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-400/35 text-rose-200 font-semibold">
                  <Swords className="w-3 h-3" />
                  {tier.rivalLabel} ({Math.round(tier.opponentAggression * 100)}%)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-200 font-semibold">
                  <ShieldAlert className="w-3 h-3" />
                  Strict Solo Stakes
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-[#21201d] border border-[#3d3b38] font-mono text-stone-300">
                Depth {activePlyCount} ply · Budget {activeMoveBudget}
              </span>
              {!tier.ghostDefault && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#21201d] border border-sky-500/35 text-sky-300 font-semibold">
                  <EyeOff className="w-3 h-3" />
                  Ghost Off
                </span>
              )}
              {tier.hideHints && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/45 text-rose-200 font-semibold">
                  <Lock className="w-3 h-3" />
                  No Hints
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      <DualBoardArena
        puzzle={puzzle}
        skinId={skinId}
        opponentSkinId={singleSideColor ? rivalSkinId : undefined}
        boardThemeId={boardThemeId}
        vfxId={vfxId}
        viewMode={viewMode}
        onChangeViewMode={onChangeViewMode}
        ghostOverlayDefault={ghostOverlayDefault}
        initialGhostOverlay={incomingGhost ? undefined : tier.ghostDefault}
        onToggleGhostDefault={onToggleGhostDefault}
        coinReward={activeSolveReward ? activeSolveReward.totalCoins : baseReward}
        extraSolveBadge={
          activeSolveReward && activeSolveReward.bonusCoins > 0
            ? `Includes +${activeSolveReward.bonusCoins}c Par/3★ bonus!`
            : undefined
        }
        modeLabel="Quick Play"
        playerDisplayName={playerDisplayName}
        singleSideColor={singleSideColor}
        moveBudget={activeMoveBudget}
        opponentAggression={singleSideColor ? tier.opponentAggression : 0}
        rivalLabel={singleSideColor ? tier.rivalLabel : undefined}
        blockSelfBreakingMoves={false}
        enforceSoloStakes={!incomingGhost && !singleSideColor}
        hideHandHoldingHints={incomingGhost ? false : tier.hideHints}
        initialCoachingBanner={initialCoachingBanner}
        incomingGhostChallenge={incomingGhost}
        showPlayNextButton
        onPlayNext={handleNextSeed}
        playNextLabel="Next Quick Play Board"
        onSolved={({ moves, parMoves, stars }) => {
          const speedBonus = moves <= parMoves ? 5 : 0
          const starBonus = stars === 3 ? 10 : 0
          const bonusCoins = speedBonus + starBonus
          const totalCoins = baseReward + bonusCoins
          setLastSolveReward({ puzzleId: puzzle.id, totalCoins, bonusCoins })
          onPuzzleSolved(totalCoins)
        }}
        onStartGhostRace={onStartSelfGhostRace}
      />
    </div>
  )
}
