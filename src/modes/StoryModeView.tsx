import { Chess, type Color, type PieceSymbol } from 'chess.js'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Crown,
  Eye,
  EyeOff,
  FastForward,
  Footprints,
  Lock,
  Search,
  Shield,
  Skull,
  Star,
  Swords,
  Target,
  Unlock,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { CharacterPortrait } from '../components/CharacterPortrait'
import { ChessBoardView } from '../components/ChessBoardView'
import { DualBoardArena } from '../components/DualBoardArena'
import {
  getStoryWorldRival,
  pickCharacterLine,
  type CharacterExpression,
} from '../data/characters'
import { STORY_WORLDS } from '../data/realChessLibrary'
import {
  buildStoryStageBundle,
  getStoryMoveBudget,
  getStoryRivalAggression,
  type StoryStageBundle,
} from '../engine/storyBriefingEngine'
import type {
  BoardThemeId,
  BoardViewMode,
  PieceSkinId,
  VfxId,
} from '../types/game'
import { clearConfetti } from '../utils/celebration'

export function buildStoryStagePuzzle(
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
  stageInWorld: number,
  playerColor: Color = 'w'
): { puzzle: StoryStageBundle['puzzle']; meta: StoryStageBundle['briefing'] } {
  const bundle = buildStoryStageBundle(worldIndex, stageInWorld, playerColor)
  return { puzzle: bundle.puzzle, meta: bundle.briefing }
}

export function getRankTitleFromElo(elo: number): string {
  if (elo >= 2200) return 'Grandmaster'
  if (elo >= 1900) return 'International Master'
  if (elo >= 1550) return 'Candidate Master'
  if (elo >= 1150) return 'Club Player'
  if (elo >= 750) return 'Rising Tactician'
  return 'Beginner Architect'
}

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}

const WORLD_OPPONENT_SKINS: Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, PieceSkinId> = {
  1: 'rosewood',
  2: 'minimal',
  3: 'marble-onyx',
  4: 'copper-patina',
  5: 'molten-lava',
  6: 'glacier',
  7: 'neon',
  8: 'obsidian-gold',
}

interface StoryModeViewProps {
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  onToggleGhostDefault: (val: boolean) => void
  storyStars: Record<string, number>
  storyUnlockAll: boolean
  onToggleUnlockAll: () => void
  onStageSolved: (
    stageKey: string,
    stars: number,
    reward: number,
    meta?: { stars?: number; rewinds?: number }
  ) => void
  playerDisplayName?: string
  architectTitle?: string
  onRecordPersonalBest?: (key: string, moves: number, elapsedMs: number) => boolean
  onFlowStreak?: (streak: number) => void
}

export function StoryModeView({
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  onToggleGhostDefault,
  storyStars,
  storyUnlockAll,
  onToggleUnlockAll,
  onStageSolved,
  playerDisplayName,
  architectTitle,
  onRecordPersonalBest,
  onFlowStreak,
}: StoryModeViewProps) {
  const [selectedWorld, setSelectedWorld] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8>(() => {
    for (let g = 1; g <= 240; g++) {
      const w = Math.ceil(g / 30) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
      const s = ((g - 1) % 30) + 1
      if (!storyStars[`w${w}-s${s}`]) return w
    }
    return 1
  })
  const [stageFilter, setStageFilter] = useState('')
  const [activeStageNum, setActiveStageNum] = useState<number | null>(null) // 1..30
  const [chosenColor, setChosenColor] = useState<Color>('w')
  const [pickingSideBeforeStart, setPickingSideBeforeStart] = useState(false)
  const [liveSanHistory, setLiveSanHistory] = useState<string[]>([])
  const [revealStepHints, setRevealStepHints] = useState(false)
  const [stageWasReplay, setStageWasReplay] = useState(false)
  const [stageSolvedKey, setStageSolvedKey] = useState<string | null>(null)
  const [newPbKey, setNewPbKey] = useState<string | null>(null)

  const totalStars = useMemo(
    () => Object.values(storyStars).reduce((acc, s) => acc + s, 0),
    [storyStars]
  )
  const completedStagesCount = Object.keys(storyStars).length
  const storyElo = 400 + totalStars * 3
  const rankTitle = getRankTitleFromElo(storyElo)

  const highestUnlockedGlobal = useMemo(() => {
    for (let g = 1; g <= 240; g++) {
      const w = Math.ceil(g / 30)
      const s = ((g - 1) % 30) + 1
      if (!storyStars[`w${w}-s${s}`]) return g
    }
    return 240
  }, [storyStars])

  const worldMeta = STORY_WORLDS.find((w) => w.worldIndex === selectedWorld) ?? STORY_WORLDS[0]
  const worldRival = getStoryWorldRival(selectedWorld)
  const rawWorldOpponentSkin = WORLD_OPPONENT_SKINS[selectedWorld]
  const opponentSkinId: PieceSkinId =
    rawWorldOpponentSkin === skinId
      ? skinId === 'sensei-jade'
        ? 'sakura'
        : 'sensei-jade'
      : rawWorldOpponentSkin

  const whitePreview = useMemo(() => {
    if (activeStageNum === null) return null
    return buildStoryStageBundle(selectedWorld, activeStageNum, 'w')
  }, [selectedWorld, activeStageNum])

  const blackPreview = useMemo(() => {
    if (activeStageNum === null) return null
    return buildStoryStageBundle(selectedWorld, activeStageNum, 'b')
  }, [selectedWorld, activeStageNum])

  const activeBundle = chosenColor === 'w' ? whitePreview : blackPreview

  const openStage = (
    worldIdx: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
    stageNum: number,
    options: { skipSidePicker: boolean; color?: Color }
  ) => {
    clearConfetti()
    soundEffects.playUiClick()
    const targetKey = `w${worldIdx}-s${stageNum}`
    setStageWasReplay((storyStars[targetKey] ?? 0) > 0)
    setStageSolvedKey(null)
    setSelectedWorld(worldIdx)
    setActiveStageNum(stageNum)
    if (options.color) setChosenColor(options.color)
    setPickingSideBeforeStart(!options.skipSidePicker)
    setLiveSanHistory([])
    setRevealStepHints(false)
  }

  const navigateToGlobalStage = (targetGlobal: number, skipSidePicker: boolean) => {
    if (targetGlobal < 1 || targetGlobal > 240) return
    const nextWorld = Math.ceil(targetGlobal / 30) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
    const nextStage = ((targetGlobal - 1) % 30) + 1
    openStage(nextWorld, nextStage, { skipSidePicker })
  }

  // Pre-compute current world's 30 stage bundles and filter results
  const currentWorldStages = useMemo(() => {
    return Array.from({ length: 30 }, (_, idx) => {
      const stageNum = idx + 1
      const bundle = buildStoryStageBundle(selectedWorld, stageNum, chosenColor)
      return { stageNum, ...bundle }
    })
  }, [selectedWorld, chosenColor])

  const trimmedQuery = stageFilter.trim().toLowerCase()

  const filteredWorldStages = useMemo(() => {
    if (!trimmedQuery) return currentWorldStages
    return currentWorldStages.filter(({ puzzle, briefing }) => {
      const hay = `#${briefing.globalStageNumber} ${puzzle.openingName ?? ''} ${puzzle.eco ?? ''} ${briefing.bossTitle ?? ''}`.toLowerCase()
      return hay.includes(trimmedQuery)
    })
  }, [currentWorldStages, trimmedQuery])

  const otherWorldsMatchCount = useMemo(() => {
    if (!trimmedQuery || filteredWorldStages.length > 0) return 0
    let count = 0
    for (let w = 1; w <= 8; w++) {
      if (w === selectedWorld) continue
      const worldIdx = w as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
      for (let s = 1; s <= 30; s++) {
        const { puzzle, briefing } = buildStoryStageBundle(worldIdx, s, 'w')
        const hay = `#${briefing.globalStageNumber} ${puzzle.openingName ?? ''} ${puzzle.eco ?? ''} ${briefing.bossTitle ?? ''}`.toLowerCase()
        if (hay.includes(trimmedQuery)) count++
      }
    }
    return count
  }, [trimmedQuery, filteredWorldStages.length, selectedWorld])

  // Pre-Stage Side Selector & Mission Briefing Screen
  if (activeStageNum !== null && pickingSideBeforeStart && whitePreview && blackPreview) {
    const stageBriefing = whitePreview.briefing
    const stageCoinReward = 45 + selectedWorld * 15
    const baseTotalReward = stageCoinReward + stageBriefing.bonusCoins
    const existingStars = storyStars[stageBriefing.stageKey] ?? 0
    const expectedCoins = existingStars > 0 ? Math.round(baseTotalReward * 0.2) : baseTotalReward
    const isWorldBoss = stageBriefing.bossKind === 'world-boss'

    return (
      <div className="space-y-4">
        <div className="rc-card px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              clearConfetti()
              soundEffects.playUiClick()
              setActiveStageNum(null)
              setPickingSideBeforeStart(false)
            }}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-xs font-bold text-stone-200 border border-[#4a4742] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to World {selectedWorld} Map
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {existingStars > 0 && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/40">
                Replay Bonus (20%): +{expectedCoins}c
              </span>
            )}
            <span className="text-xs font-mono font-bold text-[#a3d160]">
              Stage {stageBriefing.globalStageNumber} / 240
            </span>
          </div>
        </div>

        <div
          data-testid="story-side-picker"
          className={`rounded-2xl bg-[#302e2b] border p-4 sm:p-5 space-y-4 shadow-xl ${
            stageBriefing.isBossStage
              ? isWorldBoss
                ? 'border-amber-400/80 ring-1 ring-amber-400/30'
                : 'border-amber-500/60'
              : 'border-[#3d3b38]'
          }`}
        >
          {stageBriefing.isBossStage && (
            <div
              data-testid="story-boss-banner"
              className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 ${
                isWorldBoss
                  ? 'bg-amber-500/15 border-amber-400/60 text-amber-100'
                  : 'bg-amber-950/40 border-amber-500/45 text-amber-100'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-extrabold">
                {isWorldBoss ? (
                  <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                ) : (
                  <Skull className="w-4 h-4 text-amber-300 shrink-0" />
                )}
                <span>{stageBriefing.bossTitle}</span>
              </div>
              <span className="text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/50">
                {isWorldBoss ? 'World Boss' : 'Mini-Boss'} · +{stageBriefing.bonusCoins}c Bonus
              </span>
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#21201d] text-[#a3d160] border border-[#3d3b38]">
                    {whitePreview.puzzle.eco}
                  </span>
                  <h2 className="text-lg sm:text-xl font-extrabold text-white">
                    {whitePreview.puzzle.title}
                  </h2>
                </div>
                <p className="text-xs text-stone-300 max-w-2xl">
                  Choose which side you command! You will move <strong>only your chosen color</strong> while{' '}
                  <strong>{worldRival.name}</strong> ({worldRival.title}) replies on the opposite side.
                </p>
              </div>

              {/* Rival Greeting Card */}
              <div
                data-testid="story-rival-prestage-card"
                className="rounded-xl px-3 py-2.5 bg-[#21201d] border border-[#3d3b38] flex items-center gap-3 max-w-xl"
              >
                <CharacterPortrait
                  characterId={worldRival.id}
                  expression={stageBriefing.isBossStage ? 'impressed' : 'neutral'}
                  size="md"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-extrabold text-white">{worldRival.name}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#302e2b] text-amber-300 border border-[#4a4742]">
                      {worldRival.title}
                    </span>
                    {worldRival.eloTag && (
                      <span className="text-[10px] font-mono text-stone-400">{worldRival.eloTag}</span>
                    )}
                  </div>
                  <p className="text-xs text-stone-300 italic leading-snug">
                    “{stageBriefing.isBossStage
                      ? pickCharacterLine(worldRival, 'onRivalCounter', stageBriefing.stageKey)
                      : worldRival.intro}”
                  </p>
                </div>
              </div>
            </div>

            {/* Target Formation Preview Thumbnail */}
            <div className="flex items-center gap-3 rounded-xl bg-[#21201d] border border-[#3d3b38] p-2.5 shrink-0">
              <ChessBoardView
                chess={new Chess(whitePreview.puzzle.targetFen)}
                interactive={false}
                skinId={skinId}
                boardThemeId={boardThemeId}
                vfxId={vfxId}
                viewMode="2d"
                highlightSpecsOnly={true}
                targetMode={whitePreview.puzzle.targetMode}
                targetSpecs={whitePreview.puzzle.targetSpecs}
                sizeClass="w-28"
              />
              <div className="text-xs space-y-1 pr-2 max-w-[160px]">
                <div className="font-bold text-white">Target Formation</div>
                <div className="text-[11px] text-stone-400">
                  {whitePreview.puzzle.openingName}
                </div>
                <div className="text-[11px] font-mono text-amber-300 font-bold">
                  Reward: +{expectedCoins}c
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Play as WHITE */}
            <div className="rounded-xl bg-[#21201d] border border-[#4a4742] p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-sm bg-white border border-stone-400" />
                    <span className="text-base font-extrabold text-white">Command White</span>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#302e2b] text-[#a3d160]">
                    {whitePreview.briefing.playerMoveCount} moves · {whitePreview.briefing.capturesCount} captures
                  </span>
                </div>
                <div className="text-xs space-y-1.5">
                  <p className="text-rose-200/90">
                    <strong>Enemy (Black) Plan:</strong> {whitePreview.briefing.enemyPlan}
                  </p>
                  <p className="text-stone-200">
                    <strong>Your Job:</strong> {whitePreview.briefing.yourJob}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setStageWasReplay((storyStars[stageBriefing.stageKey] ?? 0) > 0)
                  setChosenColor('w')
                  setPickingSideBeforeStart(false)
                  setLiveSanHistory([])
                  setRevealStepHints(false)
                }}
                className="chess-btn-primary w-full min-h-[42px] py-2.5 rounded-lg text-xs cursor-pointer"
              >
                Start Stage as White →
              </button>
            </div>

            {/* Play as BLACK */}
            <div className="rounded-xl bg-[#21201d] border border-[#4a4742] p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-sm bg-[#2f2d2a] border border-stone-400" />
                    <span className="text-base font-extrabold text-white">Command Black</span>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#302e2b] text-sky-300">
                    {blackPreview.briefing.playerMoveCount} moves · {blackPreview.briefing.capturesCount} captures
                  </span>
                </div>
                <div className="text-xs space-y-1.5">
                  <p className="text-rose-200/90">
                    <strong>Enemy (White) Plan:</strong> {blackPreview.briefing.enemyPlan}
                  </p>
                  <p className="text-stone-200">
                    <strong>Your Job:</strong> {blackPreview.briefing.yourJob}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setStageWasReplay((storyStars[stageBriefing.stageKey] ?? 0) > 0)
                  setChosenColor('b')
                  setPickingSideBeforeStart(false)
                  setLiveSanHistory([])
                  setRevealStepHints(false)
                }}
                className="chess-btn-primary w-full min-h-[42px] py-2.5 rounded-lg text-xs cursor-pointer"
              >
                Start Stage as Black (Flipped Board) →
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Active Single-Side Story Stage
  if (activeBundle) {
    const { puzzle, briefing } = activeBundle
    const stageCoinReward = 45 + selectedWorld * 15
    const baseTotalReward = stageCoinReward + briefing.bonusCoins
    const displayCoinReward = stageWasReplay
      ? Math.round(baseTotalReward * 0.2)
      : baseTotalReward
    const opponentAggression = getStoryRivalAggression(selectedWorld)
    const rivalLabel = `${worldRival.name} · ${worldRival.title}`
    const moveBudget = getStoryMoveBudget(selectedWorld, puzzle.parMoves)
    const isWorldBoss = briefing.bossKind === 'world-boss'
    const maskStepSansByDefault = selectedWorld >= 4
    const showStepList = !maskStepSansByDefault || revealStepHints

    // Match each step against actual played player SANs (not blind turn count!)
    const playerPlayedSan = liveSanHistory.filter(
      (_, idx) => (idx % 2 === 0 ? 'w' : 'b') === chosenColor
    )
    const remainingPlayed = [...playerPlayedSan]
    const stepDoneFlags = briefing.playerMoveSteps.map((step) => {
      const matchIdx = remainingPlayed.indexOf(step.san)
      if (matchIdx !== -1) {
        remainingPlayed.splice(matchIdx, 1)
        return true
      }
      return false
    })
    const matchedStepsCount = stepDoneFlags.filter(Boolean).length
    const playerMovesLeft = Math.max(0, moveBudget - playerPlayedSan.length)
    const hasCaptureRecently =
      liveSanHistory.length > 0 && liveSanHistory[liveSanHistory.length - 1].includes('x')
    const solvedThisStage = stageSolvedKey === briefing.stageKey

    const rivalExpression: CharacterExpression = solvedThisStage
      ? 'cheering'
      : matchedStepsCount >= 2 || hasCaptureRecently
        ? 'impressed'
        : 'neutral'

    const rivalBanter = solvedThisStage
      ? pickCharacterLine(worldRival, 'onVictory', briefing.stageKey)
      : playerMovesLeft <= 2 && playerPlayedSan.length > 0
        ? pickCharacterLine(worldRival, 'onCloseCall', `${briefing.stageKey}-${playerPlayedSan.length}`)
        : hasCaptureRecently
          ? pickCharacterLine(worldRival, 'onRivalCounter', `${briefing.stageKey}-${liveSanHistory.length}`)
          : matchedStepsCount >= 2
            ? pickCharacterLine(worldRival, 'onFlowStreak', `${briefing.stageKey}-${matchedStepsCount}`)
            : briefing.isBossStage
              ? pickCharacterLine(worldRival, 'onRivalCounter', briefing.stageKey)
              : worldRival.intro

    const prevGlobal = briefing.globalStageNumber - 1
    const nextGlobal = briefing.globalStageNumber + 1
    const canGoPrev = prevGlobal >= 1
    const canGoNext =
      nextGlobal <= 240 && (storyUnlockAll || nextGlobal <= highestUnlockedGlobal)

    const extraSolveBadge = stageWasReplay
      ? `Replay Bonus (20% · +${displayCoinReward}c)`
      : briefing.isBossStage
        ? `${isWorldBoss ? 'World Boss' : 'Mini-Boss'} Bonus (+${briefing.bonusCoins}c)`
        : undefined

    const storyJobPanel = (
      <div
        data-testid="story-mission-briefing"
        className={`rc-card p-4 space-y-3 ${
          briefing.isBossStage ? 'border-amber-400/60' : ''
        }`}
      >
        {briefing.isBossStage && (
          <div
            data-testid="story-active-boss-badge"
            className="rounded-lg bg-amber-500/15 border border-amber-400/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="inline-flex items-center gap-1.5 font-extrabold text-amber-200">
              {isWorldBoss ? (
                <Crown className="w-4 h-4 text-amber-300 shrink-0" />
              ) : (
                <Skull className="w-4 h-4 text-amber-300 shrink-0" />
              )}
              {briefing.bossTitle}
            </span>
            <span className="font-mono font-bold text-amber-300">
              +{briefing.bonusCoins}c Boss Bonus
            </span>
          </div>
        )}

        {/* World Rival Live Portrait & Reactive Banter */}
        <div
          data-testid="story-rival-banter"
          className="rounded-xl bg-[#21201d] border border-[#3d3b38] p-2.5 flex items-center gap-2.5"
        >
          <CharacterPortrait
            characterId={worldRival.id}
            expression={rivalExpression}
            size="sm"
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-extrabold text-white">{worldRival.name}</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#302e2b] text-amber-300">
                {worldRival.title}
              </span>
            </div>
            <p className="text-[11px] text-stone-300 italic leading-snug">
              “{rivalBanter}”
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Target className="w-4 h-4 text-[#81b64c]" />
            Your Mission ({chosenColor === 'w' ? 'White' : 'Black'} Counter-Plan)
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            {stageWasReplay && (
              <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/40">
                Replay Bonus (20%) · +{displayCoinReward}c
              </span>
            )}
            {briefing.capturesCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/35">
                <Swords className="w-3 h-3 inline mr-1" />
                {briefing.capturesCount} Capture{briefing.capturesCount > 1 ? 's' : ''}
              </span>
            )}
            {briefing.maxPieceHops >= 2 && (
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                <Footprints className="w-3 h-3 inline mr-1" />
                {briefing.maxPieceHops}-Move Piece Journey
              </span>
            )}
          </div>
        </div>

        <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-3 text-xs space-y-1.5">
          <div className="text-stone-200">
            <strong className="text-[#a3d160]">Your Job:</strong> Move{' '}
            <strong>{chosenColor === 'w' ? 'White' : 'Black'}</strong> pieces while {worldRival.name} plays{' '}
            <strong>{chosenColor === 'w' ? 'Black' : 'White'}</strong>. {briefing.yourJob}
          </div>
          <div className="text-rose-200/90">
            <strong className="text-rose-300">{worldRival.name}&apos;s Plan:</strong> {briefing.enemyPlan}
          </div>
        </div>

        <div
          data-testid="story-lose-condition"
          className="rounded-lg bg-rose-950/30 border border-rose-500/35 px-3 py-1.5 text-[11px] text-rose-100/95 leading-snug"
        >
          <strong className="text-rose-300">Stakes ({moveBudget}m budget):</strong> Complete your formation first — leave a key piece hanging and {worldRival.name} will strike!{puzzle.forgiving ? ' Safe-move guard ON.' : ''}
        </div>

        {briefing.multiHopJourneys.length > 0 && (
          <div className="rounded-lg bg-amber-950/30 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-100">
            <strong className="text-amber-300">Multi-Step Maneuver: </strong>
            {briefing.multiHopJourneys
              .slice(0, 2)
              .map(
                (j) =>
                  `${PIECE_NAME[j.piece]} makes ${j.hops} ${j.hops === 1 ? 'move' : 'moves'} (${j.path.join(' → ')})`
              )
              .join(' · ')}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Why Your Moves Matter ({matchedStepsCount}/{briefing.playerMoveSteps.length} Key Steps)
            </div>
            {maskStepSansByDefault && (
              <button
                type="button"
                data-testid="story-reveal-steps-btn"
                onClick={() => {
                  soundEffects.playUiClick()
                  setRevealStepHints((v) => !v)
                }}
                className="inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-md bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-[11px] font-bold text-amber-200 cursor-pointer"
              >
                {revealStepHints ? (
                  <>
                    <EyeOff className="w-3 h-3" /> Hide Step Hints
                  </>
                ) : (
                  <>
                    <Eye className="w-3 h-3" /> Reveal Step Hints
                  </>
                )}
              </button>
            )}
          </div>

          {showStepList ? (
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {briefing.playerMoveSteps.map((step, idx) => {
                const done = stepDoneFlags[idx]
                return (
                  <div
                    key={`${step.san}-${idx}`}
                    className={`flex items-start gap-2 rounded-lg p-2 text-xs border ${
                      done
                        ? 'bg-[#81b64c]/15 border-[#81b64c]/50 text-[#d9f99d]'
                        : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#a3d160] shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-stone-500 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-mono font-bold text-white mr-1.5">
                        Step {step.playerStepIndex} ({step.san}):
                      </span>
                      <span>{step.reason}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div
              data-testid="story-masked-steps-notice"
              className="rounded-lg bg-[#21201d] border border-[#3d3b38] px-3 py-2.5 text-xs text-stone-400 leading-relaxed"
            >
              Exact move notation is hidden on Worlds 4–8 to keep the challenge authentic ({matchedStepsCount}/{briefing.playerMoveSteps.length} key steps matched so far). Tap{' '}
              <strong className="text-amber-200">Reveal Step Hints</strong> if you want the move-by-move breakdown.
            </div>
          )}
        </div>

        {/* Quick Same-Side Continuation inside panel when next stage is unlocked */}
        {canGoNext && (
          <div className="pt-1 border-t border-[#3d3b38] flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigateToGlobalStage(nextGlobal, true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#81b64c]/50 text-xs font-bold text-[#a3d160] cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              Quick Next (Same Side · #{nextGlobal})
            </button>
          </div>
        )}
      </div>
    )

    return (
      <div className="space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rc-card px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                clearConfetti()
                soundEffects.playUiClick()
                setActiveStageNum(null)
                setPickingSideBeforeStart(false)
              }}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-xs font-bold text-stone-200 border border-[#4a4742] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              World {selectedWorld} Map
            </button>

            {/* Instant White / Black Switcher */}
            <div className="inline-flex rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38]">
              <button
                type="button"
                onClick={() => {
                  clearConfetti()
                  soundEffects.playUiClick()
                  setStageWasReplay((storyStars[briefing.stageKey] ?? 0) > 0)
                  setStageSolvedKey(null)
                  setChosenColor('w')
                  setLiveSanHistory([])
                  setRevealStepHints(false)
                }}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded text-xs font-bold cursor-pointer ${
                  chosenColor === 'w' ? 'bg-[#81b64c] text-white' : 'text-stone-300'
                }`}
              >
                <Shield className="w-3 h-3" /> White
              </button>
              <button
                type="button"
                onClick={() => {
                  clearConfetti()
                  soundEffects.playUiClick()
                  setStageWasReplay((storyStars[briefing.stageKey] ?? 0) > 0)
                  setStageSolvedKey(null)
                  setChosenColor('b')
                  setLiveSanHistory([])
                  setRevealStepHints(false)
                }}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded text-xs font-bold cursor-pointer ${
                  chosenColor === 'b' ? 'bg-[#81b64c] text-white' : 'text-stone-300'
                }`}
              >
                <Shield className="w-3 h-3" /> Black
              </button>
            </div>

            {/* Prev / Quick Next (Same Side) Navigation Pills */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={!canGoPrev}
                onClick={() => navigateToGlobalStage(prevGlobal, true)}
                aria-label="Previous stage"
                className="inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#3d3b38] text-xs font-bold text-stone-200 disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={!canGoNext}
                onClick={() => navigateToGlobalStage(nextGlobal, true)}
                data-testid="story-quick-next-same-side"
                className="inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#81b64c]/45 text-xs font-bold text-[#a3d160] disabled:opacity-35 cursor-pointer"
              >
                Quick Next (Same Side) <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-bold">
            {briefing.isBossStage && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/50 text-[11px]">
                {isWorldBoss ? <Crown className="w-3 h-3" /> : <Skull className="w-3 h-3" />}
                {isWorldBoss ? 'World Boss' : 'Mini-Boss'} +{briefing.bonusCoins}c
              </span>
            )}
            {stageWasReplay && (
              <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/40 text-[11px]">
                Replay (20%)
              </span>
            )}
            <span className="text-[#a3d160]">
              Stage {briefing.globalStageNumber} / 240 · Elo {storyElo} ({rankTitle})
            </span>
          </div>
        </div>

        {/* Compact Mobile Mission Objective + World Rival Pill (< lg) directly above the Play Board */}
        <div
          data-testid="story-mobile-mission-pill"
          className={`lg:hidden rounded-xl px-3 py-2.5 border space-y-1.5 ${
            briefing.isBossStage
              ? 'bg-amber-950/30 border-amber-400/55'
              : 'bg-[#21201d] border-[#3d3b38]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <CharacterPortrait
                characterId={worldRival.id}
                expression={rivalExpression}
                size="sm"
              />
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1 font-extrabold text-white">
                  {briefing.isBossStage ? (
                    isWorldBoss ? (
                      <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    ) : (
                      <Skull className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    )
                  ) : (
                    <Target className="w-3.5 h-3.5 text-[#a3d160] shrink-0" />
                  )}
                  <span className="truncate">
                    {briefing.isBossStage
                      ? briefing.bossTitle
                      : `vs ${worldRival.name} (${chosenColor === 'w' ? 'White' : 'Black'})`}
                  </span>
                </div>
                <p className="text-[11px] text-stone-400 italic truncate">
                  “{rivalBanter}”
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/40 text-rose-200 font-bold shrink-0">
              {moveBudget}m max
            </span>
          </div>
          <p className="text-xs text-stone-200 leading-snug">
            {briefing.yourJob}
          </p>
        </div>

        <DualBoardArena
          puzzle={puzzle}
          skinId={skinId}
          opponentSkinId={opponentSkinId}
          boardThemeId={boardThemeId}
          vfxId={vfxId}
          viewMode={viewMode}
          onChangeViewMode={onChangeViewMode}
          ghostOverlayDefault={ghostOverlayDefault}
          onToggleGhostDefault={onToggleGhostDefault}
          coinReward={displayCoinReward}
          extraSolveBadge={extraSolveBadge}
          modeLabel="Story Mode"
          playerDisplayName={playerDisplayName}
          architectTitle={architectTitle}
          isNewPersonalBest={newPbKey === puzzle.id}
          onFlowStreak={onFlowStreak}
          singleSideColor={chosenColor}
          moveBudget={moveBudget}
          opponentAggression={opponentAggression}
          rivalLabel={rivalLabel}
          blockSelfBreakingMoves={puzzle.forgiving}
          extraRightPanel={storyJobPanel}
          onStateChange={(_, san) => {
            setLiveSanHistory(san)
            if (san.length === 0) {
              setStageSolvedKey(null)
              if ((storyStars[briefing.stageKey] ?? 0) > 0) {
                setStageWasReplay(true)
              }
            }
          }}
          onSolved={(stats) => {
            setStageSolvedKey(briefing.stageKey)
            const isPb =
              onRecordPersonalBest?.(
                `story-${briefing.stageKey}-${chosenColor}`,
                stats.moves,
                stats.elapsedMs
              ) ?? false
            setNewPbKey(isPb ? puzzle.id : null)
            onStageSolved(briefing.stageKey, stats.stars, baseTotalReward, {
              stars: stats.stars,
              rewinds: stats.rewinds,
            })
          }}
          showPlayNextButton={briefing.globalStageNumber < 240}
          onPlayNext={() => navigateToGlobalStage(nextGlobal, false)}
          playNextLabel={`Next Stage (Pick Side · ${nextGlobal} / 240)`}
        />
      </div>
    )
  }

  // World & 240-Stage Selection Map
  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="rc-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#81b64c]/20 border border-[#81b64c]/50 flex items-center justify-center text-[#a3d160] shrink-0">
            <Crown className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                Story Mode · Zero to Grandmaster (240 Unique Stages)
              </h2>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#81b64c] text-white">
                Elo {storyElo} · {rankTitle}
              </span>
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              Choose White or Black before every stage — conquer Mini-Bosses (#10, #20) &amp; World Bosses (#30) for bonus coins!
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 min-h-[38px] inline-flex items-center rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-mono text-amber-300 font-bold">
            ★ {totalStars} / 720 · {completedStagesCount}/240 Stages
          </div>
          <button
            type="button"
            data-testid="story-unlock-all-toggle"
            onClick={() => {
              soundEffects.playUiClick()
              onToggleUnlockAll()
            }}
            className={`inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg text-xs font-bold border transition cursor-pointer ${
              storyUnlockAll
                ? 'bg-[#81b64c]/25 border-[#81b64c] text-[#a3d160]'
                : 'bg-[#21201d] border-[#4a4742] text-stone-300 hover:border-stone-500'
            }`}
          >
            {storyUnlockAll ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {storyUnlockAll ? 'Free Explore: All Worlds Open' : 'Open All Worlds'}
          </button>
        </div>
      </div>

      {/* 8 Worlds Selector — compact 2-col on mobile (< sm), 4-col on sm+ */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
        {STORY_WORLDS.map((w) => {
          const worldStarTotal = Array.from(
            { length: 30 },
            (_, i) => storyStars[`w${w.worldIndex}-s${i + 1}`] ?? 0
          ).reduce((a, b) => a + b, 0)
          const selected = selectedWorld === w.worldIndex
          const cardRival = getStoryWorldRival(w.worldIndex)
          return (
            <button
              key={w.worldIndex}
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setSelectedWorld(w.worldIndex)
              }}
              className={`text-left rounded-xl p-2.5 sm:p-3.5 border transition cursor-pointer ${
                selected
                  ? 'bg-[#81b64c]/20 border-[#81b64c] text-white'
                  : 'bg-[#302e2b] border-[#3d3b38] text-stone-300 hover:border-stone-500'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] sm:text-xs font-bold">
                <span className="text-[#a3d160]">
                  World {w.worldIndex}
                  <span className="hidden sm:inline"> · {w.eloRange}</span>
                </span>
                <span className="text-amber-300 font-mono tabular-nums">{worldStarTotal}/90 ★</span>
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-white mt-0.5 truncate">
                {w.name}
              </div>
              <div className="text-[10px] font-semibold text-amber-300/90 mt-0.5 truncate">
                Rival: {cardRival.name} · {cardRival.title}
              </div>
              <div className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5 line-clamp-1 sm:line-clamp-2">
                {w.description}
              </div>
            </button>
          )
        })}
      </div>

      {/* Selected World's 30 Stages */}
      <div className="rc-card p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CharacterPortrait
              characterId={worldRival.id}
              expression="neutral"
              size="md"
            />
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                World {worldMeta.worldIndex}: {worldMeta.name} ({worldMeta.rankTitle} · Elo{' '}
                {worldMeta.eloRange})
              </h3>
              <p className="text-xs text-stone-200 italic leading-snug">
                <span className="not-italic font-bold text-amber-300 mr-1.5">
                  {worldRival.name} ({worldRival.title}):
                </span>
                “{worldRival.intro}”
              </p>
              <p className="text-[11px] text-stone-400">
                Stages 1–10: Zone Targets · Stages 11–20: Spotlight Pieces · Stages 21–30: Full Counter Mastery · Bosses at #10, #20 &amp; #30
              </p>
            </div>
          </div>
          <div className="relative w-full sm:w-auto shrink-0">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              placeholder="Filter opening, boss, or #..."
              className="w-full sm:w-52 pl-8 pr-3 min-h-[38px] rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs text-white focus:outline-none focus:border-[#81b64c]"
            />
          </div>
        </div>

        {filteredWorldStages.length === 0 ? (
          <div
            data-testid="story-search-empty"
            className="rounded-xl bg-[#21201d] border border-[#3d3b38] p-6 text-center space-y-2.5"
          >
            <div className="text-sm font-bold text-white">
              No stages in World {selectedWorld} match &ldquo;{stageFilter.trim()}&rdquo;
            </div>
            <p className="text-xs text-stone-400">
              {otherWorldsMatchCount > 0
                ? `Found ${otherWorldsMatchCount} matching stage${otherWorldsMatchCount === 1 ? '' : 's'} in other worlds — switch worlds above or clear your search.`
                : 'Try searching by opening name, ECO code (e.g. C50), Boss, or stage number (e.g. #10).'}
            </p>
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setStageFilter('')
              }}
              className="chess-btn-primary px-4 min-h-[40px] rounded-lg text-xs cursor-pointer"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2.5">
            {filteredWorldStages.map(({ stageNum, puzzle, briefing }) => {
              const stars = storyStars[briefing.stageKey] ?? 0
              const unlocked = storyUnlockAll || briefing.globalStageNumber <= highestUnlockedGlobal
              const isWorldBoss = briefing.bossKind === 'world-boss'
              const isMiniBoss = briefing.bossKind === 'mini-boss'

              const cardTone = !unlocked
                ? briefing.isBossStage
                  ? 'bg-amber-950/15 border-amber-500/25 text-stone-500 cursor-not-allowed'
                  : 'bg-[#21201d]/60 border-[#302e2b] text-stone-500 cursor-not-allowed'
                : isWorldBoss
                  ? 'bg-gradient-to-br from-amber-500/20 via-[#2a251c] to-[#21201d] border-amber-400/80 hover:border-amber-300 text-white cursor-pointer shadow-md'
                  : isMiniBoss
                    ? 'bg-gradient-to-br from-amber-950/45 to-[#21201d] border-amber-500/60 hover:border-amber-400 text-white cursor-pointer'
                    : stars > 0
                      ? 'bg-[#21201d] border-[#81b64c]/60 hover:border-[#81b64c] text-white cursor-pointer'
                      : 'bg-[#21201d] border-[#4a4742] hover:border-[#81b64c] text-white cursor-pointer'

              return (
                <button
                  key={briefing.stageKey}
                  type="button"
                  disabled={!unlocked}
                  data-boss-kind={briefing.bossKind ?? undefined}
                  title={briefing.bossTitle ?? puzzle.openingName}
                  onClick={() =>
                    openStage(selectedWorld, stageNum, { skipSidePicker: false })
                  }
                  className={`rounded-xl p-2.5 border text-left transition ${cardTone}`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs font-mono font-bold">
                    <span className="inline-flex items-center gap-1">
                      {isWorldBoss && <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                      {isMiniBoss && <Skull className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      <span>#{briefing.globalStageNumber}</span>
                    </span>
                    {!unlocked ? (
                      <Lock className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                    ) : stars > 0 ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#a3d160] shrink-0" />
                    ) : null}
                  </div>

                  {briefing.isBossStage && (
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <span
                        className={`text-[9px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                          isWorldBoss
                            ? 'bg-amber-400/20 text-amber-200 border-amber-400/60'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/45'
                        }`}
                      >
                        {isWorldBoss ? 'World Boss' : 'Mini-Boss'} +{briefing.bonusCoins}c
                      </span>
                    </div>
                  )}

                  <div className="text-[11px] font-semibold truncate mt-1">
                    {briefing.isBossStage ? briefing.bossTitle?.split('·')[1]?.trim() ?? puzzle.openingName : puzzle.openingName}
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[10px]">
                    <span className="text-stone-400">
                      {briefing.playerMoveCount}m ·{' '}
                      {briefing.targetMode === 'lit-cells'
                        ? 'Zone'
                        : briefing.targetMode === 'spotlight'
                          ? 'Spot'
                          : 'Full'}
                    </span>
                    <span className="inline-flex text-amber-400">
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`w-3 h-3 ${s <= stars ? 'fill-amber-400 text-amber-400' : 'text-stone-600'}`}
                        />
                      ))}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
