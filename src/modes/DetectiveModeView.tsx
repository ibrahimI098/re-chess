import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { CheckCircle2, Circle, Eye, EyeOff, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DualBoardArena } from '../components/DualBoardArena'
import { REAL_CHESS_BLUEPRINTS } from '../data/realChessLibrary'
import { buildBlueprintFromRealLine } from '../engine/blueprintGenerator'
import type { BoardThemeId, BoardViewMode, PieceSkinId, VfxId } from '../types/game'

export interface DetectiveCaseSpec {
  id: string
  number: number
  title: string
  lineId: string
  plyCount: number
  crimeSummary: string
  expectedCaptures: number
  keySquare: Square
  keyPiece: PieceSymbol
  reward: number
}

export const DETECTIVE_CASES: DetectiveCaseSpec[] = [
  {
    id: 'case-1-scandi',
    number: 1,
    title: 'Case #1 · The Scandinavian Queen Raid',
    lineId: 'w1-scandinavian',
    plyCount: 6,
    crimeSummary: 'Witnesses report 2 captures in the center before Black tucked the Queen safely onto a5.',
    expectedCaptures: 2,
    keySquare: 'a5',
    keyPiece: 'q',
    reward: 80,
  },
  {
    id: 'case-2-petrov',
    number: 2,
    title: 'Case #2 · The Petrov Counter-Strike',
    lineId: 'w1-petrov-classical',
    plyCount: 8,
    crimeSummary: 'Both central Knights traded pawns on e5 and e4 within 8 moves.',
    expectedCaptures: 2,
    keySquare: 'e4',
    keyPiece: 'n',
    reward: 90,
  },
  {
    id: 'case-3-caro',
    number: 3,
    title: 'Case #3 · The Caro-Kann Exchange',
    lineId: 'w1-caro-kann',
    plyCount: 8,
    crimeSummary: 'Both e4 and d5 clashed, leaving a White Knight standing boldly on e4 while Black’s Bishop reached f5.',
    expectedCaptures: 2,
    keySquare: 'f5',
    keyPiece: 'b',
    reward: 95,
  },
  {
    id: 'case-4-scotch',
    number: 4,
    title: 'Case #4 · The Scotch Center Clash',
    lineId: 'w2-scotch-classical',
    plyCount: 8,
    crimeSummary: 'Exactly 2 captures cleared d4 so White’s Knight planted firmly in the center.',
    expectedCaptures: 2,
    keySquare: 'd4',
    keyPiece: 'n',
    reward: 100,
  },
  {
    id: 'case-5-berlin',
    number: 5,
    title: 'Case #5 · The Berlin Trade Mystery',
    lineId: 'w4-ruy-berlin',
    plyCount: 12,
    crimeSummary: '3 captures occurred including a Bishop-for-Knight swap on c6 after White castled Kingside.',
    expectedCaptures: 3,
    keySquare: 'c6',
    keyPiece: 'p',
    reward: 120,
  },
  {
    id: 'case-6-evans',
    number: 6,
    title: 'Case #6 · The Evans Wing Bait',
    lineId: 'w4-evans-gambit',
    plyCount: 12,
    crimeSummary: 'Witnesses spotted White sacrificing the b4 pawn, followed by a second capture on d4.',
    expectedCaptures: 2,
    keySquare: 'a5',
    keyPiece: 'b',
    reward: 120,
  },
  {
    id: 'case-7-smith-morra',
    number: 7,
    title: 'Case #7 · Smith-Morra Tunnel',
    lineId: 'w7-smith-morra',
    plyCount: 12,
    crimeSummary: '4 captures cleared the c-file completely, landing a White Knight on c3.',
    expectedCaptures: 4,
    keySquare: 'c3',
    keyPiece: 'n',
    reward: 135,
  },
  {
    id: 'case-8-fried-liver',
    number: 8,
    title: 'Case #8 · The Fried Liver Sacrificial Scene',
    lineId: 'w7-fried-liver',
    plyCount: 12,
    crimeSummary: 'Black’s King was dragged onto f7 after 4 dramatic central & Kingside captures.',
    expectedCaptures: 4,
    keySquare: 'f7',
    keyPiece: 'k',
    reward: 150,
  },
  {
    id: 'case-9-opera',
    number: 9,
    title: 'Case #9 · Paris Opera Box (1858)',
    lineId: 'w8-opera-game',
    plyCount: 12,
    crimeSummary: 'Paul Morphy recaptured with the Queen on f3 after 4 captures while lining up against f7.',
    expectedCaptures: 4,
    keySquare: 'c4',
    keyPiece: 'b',
    reward: 160,
  },
  {
    id: 'case-10-deepblue',
    number: 10,
    title: 'Case #10 · Deep Blue Decider (1997)',
    lineId: 'w8-deep-blue-kasparov',
    plyCount: 12,
    crimeSummary: 'After 2 captures on e4, a White Knight leaped aggressively onto g5 targeting f7.',
    expectedCaptures: 2,
    keySquare: 'g5',
    keyPiece: 'n',
    reward: 180,
  },
]

export function buildDetectivePuzzle(spec: DetectiveCaseSpec) {
  const line = REAL_CHESS_BLUEPRINTS.find((l) => l.id === spec.lineId) ?? REAL_CHESS_BLUEPRINTS[0]
  return buildBlueprintFromRealLine(line, spec.plyCount, 'full-board', {
    id: spec.id,
    seed: spec.id,
    title: spec.title,
    subtitle: `Forensic Case · ${line.name} (${line.eco})`,
  })
}

interface DetectiveModeViewProps {
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  onToggleGhostDefault: (val: boolean) => void
  completedDetectiveIds: string[]
  onCaseSolved: (caseId: string, reward: number) => void
  playerDisplayName?: string
}

export function DetectiveModeView({
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  onToggleGhostDefault,
  completedDetectiveIds,
  onCaseSolved,
  playerDisplayName,
}: DetectiveModeViewProps) {
  const [activeIdx, setActiveIdx] = useState<number>(() => {
    const firstUnsolved = DETECTIVE_CASES.findIndex(
      (c) => !completedDetectiveIds.includes(c.id)
    )
    return firstUnsolved === -1 ? 0 : firstUnsolved
  })
  const [blindfoldTarget, setBlindfoldTarget] = useState(false)
  const [liveChess, setLiveChess] = useState<Chess>(() => new Chess())
  const [liveSan, setLiveSan] = useState<string[]>([])
  const [solvedCaseId, setSolvedCaseId] = useState<string | null>(null)

  const activeCase = DETECTIVE_CASES[activeIdx]
  const puzzle = useMemo(() => buildDetectivePuzzle(activeCase), [activeCase])
  const alreadySolved = completedDetectiveIds.includes(activeCase.id)
  const isSolvedThisRun = solvedCaseId === activeCase.id

  const capturesObserved = useMemo(
    () => liveSan.filter((s) => s.includes('x')).length,
    [liveSan]
  )

  const expectedKeyColor = useMemo(
    () => puzzle.targetSpecs.find((spec) => spec.square === activeCase.keySquare)?.color,
    [puzzle.targetSpecs, activeCase.keySquare]
  )

  const liveKeyPiece = liveChess.get(activeCase.keySquare)
  const keyOccupied =
    liveKeyPiece?.type === activeCase.keyPiece &&
    (!expectedKeyColor || liveKeyPiece.color === expectedKeyColor)

  const withinBudget = liveSan.length <= puzzle.parMoves
  const budgetSolvedOk = isSolvedThisRun && withinBudget
  const overBudget = liveSan.length > puzzle.parMoves
  const allCluesVerified =
    liveSan.length > 0 &&
    withinBudget &&
    capturesObserved === activeCase.expectedCaptures &&
    keyOccupied

  const moveBudgetLabel = budgetSolvedOk
    ? `Move Budget: Cleared (${liveSan.length} / ${puzzle.parMoves} moves)`
    : overBudget
      ? `Move Budget: Over Par (${liveSan.length} / ${puzzle.parMoves} moves)`
      : `Move Budget: In Progress (${liveSan.length} / ${puzzle.parMoves} moves)`

  const cluePanel = (
    <div className="rc-card p-4 space-y-2.5">
      <div className="flex items-center gap-2 text-sm font-extrabold text-white">
        <Search className="w-4 h-4 text-sky-400" />
        Forensic Evidence Checklist
      </div>
      <p className="text-xs text-stone-300 leading-relaxed">{activeCase.crimeSummary}</p>
      <div className="space-y-1.5 text-xs">
        {[
          {
            label: moveBudgetLabel,
            ok: budgetSolvedOk,
            warn: overBudget,
          },
          {
            label: `Captures Matched: ${capturesObserved} / ${activeCase.expectedCaptures} captures`,
            ok: capturesObserved === activeCase.expectedCaptures,
            warn: capturesObserved > activeCase.expectedCaptures,
          },
          {
            label: `Key Crime-Scene Landmark on ${activeCase.keySquare}`,
            ok: keyOccupied,
            warn: false,
          },
        ].map((clue) => (
          <div
            key={clue.label}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border ${
              clue.ok
                ? 'bg-[#81b64c]/15 border-[#81b64c]/50 text-[#a3d160]'
                : clue.warn
                  ? 'bg-amber-950/45 border-amber-500/45 text-amber-200'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
            }`}
          >
            {clue.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Circle className="w-3.5 h-3.5 shrink-0 text-stone-500" />
            )}
            <span>{clue.label}</span>
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <div className="space-y-2.5">
      <div className="rc-card px-3.5 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-sm font-extrabold text-white">
              Crime Scene Detective · Forensic Board Reconstruction
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="detective-blindfold-toggle"
              onClick={() => setBlindfoldTarget((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] rounded-lg border text-xs font-semibold cursor-pointer ${
                blindfoldTarget
                  ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
              }`}
            >
              {blindfoldTarget ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {blindfoldTarget ? 'Mystery Blindfold: ON' : 'Hide Target Blueprint'}
            </button>
            <div className="text-xs font-mono font-bold px-2.5 py-1.5 min-h-[38px] inline-flex items-center rounded-lg bg-[#21201d] border border-[#3d3b38] text-sky-300">
              Solved: {completedDetectiveIds.length} / {DETECTIVE_CASES.length} Cases
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {DETECTIVE_CASES.map((c, idx) => {
            const done = completedDetectiveIds.includes(c.id)
            const selected = idx === activeIdx
            return (
              <button
                key={c.id}
                type="button"
                title={c.title}
                onClick={() => {
                  setSolvedCaseId(null)
                  setActiveIdx(idx)
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-lg border text-xs font-semibold transition cursor-pointer ${
                  selected
                    ? 'bg-[#81b64c]/20 border-[#81b64c] text-white'
                    : 'bg-[#21201d] border-[#3d3b38] text-stone-300 hover:border-stone-500'
                }`}
              >
                <span>Case #{c.number}</span>
                {done && <CheckCircle2 className="w-3.5 h-3.5 text-[#a3d160]" />}
              </button>
            )
          })}
        </div>
      </div>

      {/* Compact Mobile Forensic Clue Pill (< lg) */}
      <div
        data-testid="detective-mobile-clues"
        className="lg:hidden rc-card px-3.5 py-2.5 space-y-1.5 text-xs"
      >
        <p className="text-[11px] text-stone-300 leading-snug">{activeCase.crimeSummary}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span
            className={`px-2 py-0.5 rounded-md border ${
              budgetSolvedOk
                ? 'bg-[#81b64c]/15 border-[#81b64c]/50 text-[#a3d160]'
                : overBudget
                  ? 'bg-amber-950/45 border-amber-500/45 text-amber-200'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
            }`}
          >
            Moves {liveSan.length}/{puzzle.parMoves}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md border ${
              capturesObserved === activeCase.expectedCaptures
                ? 'bg-[#81b64c]/15 border-[#81b64c]/50 text-[#a3d160]'
                : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
            }`}
          >
            Captures {capturesObserved}/{activeCase.expectedCaptures}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md border ${
              keyOccupied
                ? 'bg-[#81b64c]/15 border-[#81b64c]/50 text-[#a3d160]'
                : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
            }`}
          >
            Landmark {activeCase.keySquare} {keyOccupied ? '✓' : '○'}
          </span>
        </div>
      </div>

      <DualBoardArena
        puzzle={puzzle}
        skinId={skinId}
        boardThemeId={boardThemeId}
        vfxId={vfxId}
        viewMode={viewMode}
        onChangeViewMode={onChangeViewMode}
        ghostOverlayDefault={ghostOverlayDefault}
        initialGhostOverlay={blindfoldTarget ? false : ghostOverlayDefault}
        lockGhostOverlay={blindfoldTarget}
        onToggleGhostDefault={onToggleGhostDefault}
        coinReward={alreadySolved ? 0 : activeCase.reward}
        modeLabel="Detective Mode"
        playerDisplayName={playerDisplayName}
        hideTargetBoard={blindfoldTarget}
        extraSolveBadge={
          allCluesVerified ? 'Master Detective · All 3 Clues Verified!' : 'Case Closed!'
        }
        extraRightPanel={cluePanel}
        onStateChange={(c, s) => {
          setLiveChess(c)
          setLiveSan(s)
        }}
        onSolved={() => {
          setSolvedCaseId(activeCase.id)
          onCaseSolved(activeCase.id, activeCase.reward)
        }}
        showPlayNextButton={activeIdx < DETECTIVE_CASES.length - 1}
        onPlayNext={() => {
          setSolvedCaseId(null)
          setActiveIdx((i) => Math.min(DETECTIVE_CASES.length - 1, i + 1))
        }}
        playNextLabel="Next Case File"
      />
    </div>
  )
}
