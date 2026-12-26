import { Chess } from 'chess.js'
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Compass,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { DualBoardArena } from '../components/DualBoardArena'
import { generateBlueprint } from '../engine/blueprintGenerator'
import {
  analyzePositionForSensei,
  type SenseiDiagnostic,
} from '../engine/senseiAnalyzer'
import type {
  BoardThemeId,
  BoardViewMode,
  PieceSkinId,
  TargetMode,
  VfxId,
} from '../types/game'

interface SenseiCoachViewProps {
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  onToggleGhostDefault: (val: boolean) => void
  onPuzzleSolved: (reward: number) => void
  playerDisplayName?: string
}

const FLAWED_DEMO_FEN = 'r1bqkbnr/pppp1ppp/2n5/4N3/8/6P1/PPPP3P/RNBQKB1R w KQkq - 0 4'
const SENSEI_SOLVED_STORAGE_KEY = 'rechess_sensei_solved_seeds_v1'

function loadSolvedSenseiSeeds(): string[] {
  try {
    const raw = localStorage.getItem(SENSEI_SOLVED_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function saveSolvedSenseiSeeds(seeds: string[]) {
  try {
    localStorage.setItem(SENSEI_SOLVED_STORAGE_KEY, JSON.stringify(seeds.slice(-100)))
  } catch {
    // Ignore storage quota errors
  }
}

export function SenseiCoachView({
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  onToggleGhostDefault,
  onPuzzleSolved,
  playerDisplayName,
}: SenseiCoachViewProps) {
  const [seedIndex, setSeedIndex] = useState(1)
  const [studyPlies, setStudyPlies] = useState<4 | 6 | 8>(6)
  const [studyMode, setStudyMode] = useState<TargetMode>('spotlight')
  const [customFen, setCustomFen] = useState<string | null>(null)
  const [liveChess, setLiveChess] = useState<Chess>(() => new Chess())
  const [liveSan, setLiveSan] = useState<string[]>([])
  const [solvedSeeds, setSolvedSeeds] = useState<string[]>(loadSolvedSenseiSeeds)

  const studySeed = `sensei-${studyPlies}-${studyMode}-${seedIndex}`
  const alreadyClaimed = solvedSeeds.includes(studySeed)

  const puzzle = useMemo(
    () =>
      generateBlueprint({
        seed: studySeed,
        plyCount: studyPlies,
        targetMode: studyMode,
        forgiving: true,
        subtitle: 'Sensei Coach Mode — Zero hand-holding, pure strategic awareness',
      }),
    [studySeed, studyPlies, studyMode]
  )

  const targetChess = useMemo(() => new Chess(puzzle.targetFen), [puzzle.targetFen])

  const diagnostics: SenseiDiagnostic[] = useMemo(
    () => analyzePositionForSensei(liveChess, targetChess, liveSan),
    [liveChess, targetChess, liveSan]
  )

  const leadDiagnostic = useMemo(() => {
    const priority: Record<SenseiDiagnostic['severity'], number> = {
      danger: 3,
      flaw: 2,
      advice: 1,
      praise: 0,
    }
    return [...diagnostics].sort((a, b) => priority[b.severity] - priority[a.severity])[0] ?? null
  }, [diagnostics])

  const alertCount = diagnostics.filter(
    (d) => d.severity === 'danger' || d.severity === 'flaw'
  ).length

  const diagnosticPanel = (
    <div className="rc-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-extrabold text-white">
          <Brain className="w-4 h-4 text-[#81b64c]" />
          Sensei Strategic Diagnostics
        </div>
        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#21201d] text-stone-300 border border-[#3d3b38]">
          No Specific Moves Revealed
        </span>
      </div>

      <div className="space-y-2" data-testid="sensei-diagnostics-list">
        {diagnostics.map((d) => {
          const styleMap = {
            danger: 'bg-rose-950/50 border-rose-500/40 text-rose-100',
            flaw: 'bg-amber-950/50 border-amber-500/40 text-amber-100',
            advice: 'bg-sky-950/40 border-sky-500/35 text-sky-100',
            praise: 'bg-[#81b64c]/15 border-[#81b64c]/50 text-stone-100',
          }
          const Icon =
            d.severity === 'danger'
              ? ShieldAlert
              : d.severity === 'flaw'
                ? AlertTriangle
                : d.severity === 'advice'
                  ? Compass
                  : CheckCircle2

          return (
            <div key={d.id} className={`rounded-lg p-3 border text-xs ${styleMap[d.severity]}`}>
              <div className="flex items-center gap-1.5 font-bold mb-1">
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{d.title}</span>
              </div>
              <p className="opacity-90 leading-relaxed">{d.message}</p>
            </div>
          )
        })}
      </div>
    </div>
  )

  return (
    <div className="space-y-2.5">
      <div className="rc-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
            <Brain className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white">
              Sensei Coach · Real-Time Strategic Diagnosis
            </h2>
            <p className="text-[11px] text-stone-400">
              Zero hand-holding — warns when pieces hang or your King shield weakens.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-[#1d1c19] border border-[#3a3834]">
            {([4, 6, 8] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setCustomFen(null)
                  setStudyPlies(p)
                }}
                className={`px-2.5 py-1.5 min-h-[36px] rounded-md text-xs font-semibold transition cursor-pointer ${
                  studyPlies === p
                    ? 'bg-[#81b64c] text-white'
                    : 'text-stone-300 hover:bg-[#2a2825]'
                }`}
              >
                {p} ply
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-[#1d1c19] border border-[#3a3834]">
            {(
              [
                { id: 'spotlight', label: 'Spotlight' },
                { id: 'full-board', label: 'Full Blueprint' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setCustomFen(null)
                  setStudyMode(m.id)
                }}
                className={`px-2.5 py-1.5 min-h-[36px] rounded-md text-xs font-semibold transition cursor-pointer ${
                  studyMode === m.id
                    ? 'bg-[#35332f] text-[#b9e07c] border border-[#81b64c]/50'
                    : 'text-stone-300 hover:bg-[#2a2825]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            title="Optional demo position to preview Sensei danger warnings"
            onClick={() => setCustomFen(FLAWED_DEMO_FEN)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-xs font-semibold cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Load Flawed Position Demo
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomFen(null)
              setSeedIndex((n) => n + 1)
            }}
            className="chess-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg text-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            New Sensei Study
          </button>
        </div>
      </div>

      {/* Explicit Diagnostic Demo Mode Banner */}
      {customFen && (
        <div
          data-testid="sensei-demo-banner"
          className="rounded-xl px-3.5 py-2.5 bg-amber-950/50 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
        >
          <div className="flex items-center gap-2 min-w-0">
            <FlaskConical className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              <strong className="text-amber-200">
                Diagnostic Demo Mode — Inspecting Flawed Position:
              </strong>{' '}
              This sample board showcases Sensei danger warnings and does not match the blueprint target.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setCustomFen(null)}
            className="px-3 py-1.5 min-h-[38px] rounded-lg bg-amber-400 text-stone-950 font-extrabold text-xs hover:bg-amber-300 transition cursor-pointer shrink-0"
          >
            Exit Demo &amp; Return to Puzzle
          </button>
        </div>
      )}

      {/* Compact Mobile Diagnostic Summary Pill (< lg) */}
      {leadDiagnostic && (
        <div
          data-testid="sensei-mobile-summary"
          className={`lg:hidden rounded-xl px-3.5 py-2.5 border text-xs flex items-start justify-between gap-2 ${
            leadDiagnostic.severity === 'danger'
              ? 'bg-rose-950/50 border-rose-500/45 text-rose-100'
              : leadDiagnostic.severity === 'flaw'
                ? 'bg-amber-950/50 border-amber-500/45 text-amber-100'
                : leadDiagnostic.severity === 'advice'
                  ? 'bg-sky-950/40 border-sky-500/40 text-sky-100'
                  : 'bg-[#81b64c]/15 border-[#81b64c]/50 text-stone-100'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-bold">
              {leadDiagnostic.severity === 'danger' ? (
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              ) : leadDiagnostic.severity === 'flaw' ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : leadDiagnostic.severity === 'advice' ? (
                <Compass className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Sensei: {leadDiagnostic.title}</span>
            </div>
            <p className="text-[11px] opacity-90 mt-0.5 leading-snug">
              {leadDiagnostic.message}
            </p>
          </div>
          {alertCount > 0 && (
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/25 shrink-0">
              {alertCount} alert{alertCount === 1 ? '' : 's'}
            </span>
          )}
        </div>
      )}

      <DualBoardArena
        puzzle={puzzle}
        skinId={skinId}
        boardThemeId={boardThemeId}
        vfxId={vfxId}
        viewMode={viewMode}
        onChangeViewMode={onChangeViewMode}
        ghostOverlayDefault={ghostOverlayDefault}
        onToggleGhostDefault={onToggleGhostDefault}
        coinReward={alreadyClaimed ? 0 : 90}
        modeLabel="Sensei Coach"
        playerDisplayName={playerDisplayName}
        extraSolveBadge={
          alreadyClaimed ? 'Practice Re-solve (Study Already Claimed)' : 'Pure Strategic Mastery!'
        }
        hideHandHoldingHints={true}
        extraRightPanel={diagnosticPanel}
        customBoardPositionFen={customFen}
        onStateChange={(chess, san) => {
          setLiveChess(chess)
          setLiveSan(san)
        }}
        onSolved={() => {
          if (alreadyClaimed) return
          const next = [...solvedSeeds, studySeed]
          setSolvedSeeds(next)
          saveSolvedSenseiSeeds(next)
          onPuzzleSolved(90)
        }}
        showPlayNextButton={true}
        onPlayNext={() => {
          setCustomFen(null)
          setSeedIndex((n) => n + 1)
        }}
        playNextLabel="Next Sensei Blueprint"
      />
    </div>
  )
}
