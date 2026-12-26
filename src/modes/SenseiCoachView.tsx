import { Chess } from 'chess.js'
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { CharacterPortrait } from '../components/CharacterPortrait'
import { DualBoardArena } from '../components/DualBoardArena'
import { getCharacter, pickCharacterLine } from '../data/characters'
import { generateBlueprint } from '../engine/blueprintGenerator'
import {
  analyzePositionForSensei,
  computePositionHarmony,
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
  onPuzzleSolved: (
    reward: number,
    meta?: { stars?: number; rewinds?: number }
  ) => void
  playerDisplayName?: string
  architectTitle?: string
  onRecordPersonalBest?: (key: string, moves: number, elapsedMs: number) => boolean
  onFlowStreak?: (streak: number) => void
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
  architectTitle,
  onRecordPersonalBest,
  onFlowStreak,
}: SenseiCoachViewProps) {
  const [seedIndex, setSeedIndex] = useState(1)
  const [studyPlies, setStudyPlies] = useState<4 | 6 | 8>(6)
  const [studyMode, setStudyMode] = useState<TargetMode>('spotlight')
  const [customFen, setCustomFen] = useState<string | null>(null)
  const [liveChess, setLiveChess] = useState<Chess>(() => new Chess())
  const [liveSan, setLiveSan] = useState<string[]>([])
  const [solvedSeeds, setSolvedSeeds] = useState<string[]>(loadSolvedSenseiSeeds)
  const [newPbKey, setNewPbKey] = useState<string | null>(null)

  const masterKenji = getCharacter('master-kenji')
  const studySeed = `sensei-${studyPlies}-${studyMode}-${seedIndex}`
  const alreadyClaimed = solvedSeeds.includes(studySeed)
  const [wasClaimedBeforeSolve, setWasClaimedBeforeSolve] = useState<boolean>(
    () => loadSolvedSenseiSeeds().includes(`sensei-6-spotlight-1`)
  )

  useEffect(() => {
    setWasClaimedBeforeSolve(solvedSeeds.includes(studySeed))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studySeed])

  const puzzle = useMemo(
    () =>
      generateBlueprint({
        seed: studySeed,
        plyCount: studyPlies,
        targetMode: studyMode,
        forgiving: true,
        subtitle: 'Master Kenji — Calm strategic awareness, zero hand-holding',
      }),
    [studySeed, studyPlies, studyMode]
  )

  const targetChess = useMemo(() => new Chess(puzzle.targetFen), [puzzle.targetFen])

  const diagnostics: SenseiDiagnostic[] = useMemo(
    () => analyzePositionForSensei(liveChess, targetChess, liveSan),
    [liveChess, targetChess, liveSan]
  )

  // Score the side that just moved (or side to move at move 0) so blundering a piece lowers YOUR harmony instead of jumping to the opponent's score
  const harmonyColor = useMemo(
    () => (liveSan.length === 0 ? liveChess.turn() : liveChess.turn() === 'w' ? 'b' : 'w'),
    [liveChess, liveSan.length]
  )
  const harmony = useMemo(
    () => computePositionHarmony(liveChess, harmonyColor),
    [liveChess, harmonyColor]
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

  const kenjiExpression =
    harmony.score >= 82
      ? 'cheering'
      : harmony.score >= 64
        ? 'impressed'
        : 'neutral'

  const harmonyToneClass =
    harmony.score >= 82
      ? 'from-emerald-400 to-[#a3d160]'
      : harmony.score >= 64
        ? 'from-[#81b64c] to-amber-300'
        : harmony.score >= 45
          ? 'from-amber-400 to-orange-400'
          : 'from-rose-500 to-amber-400'

  const harmonyBadgeClass =
    harmony.score >= 82
      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
      : harmony.score >= 64
        ? 'bg-[#81b64c]/15 border-[#81b64c]/45 text-[#d9f99d]'
        : harmony.score >= 45
          ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
          : 'bg-rose-500/15 border-rose-400/45 text-rose-200'

  const kenjiQuote =
    alertCount > 0
      ? pickCharacterLine(masterKenji, 'onCloseCall', `${studySeed}-${liveSan.length}`)
      : liveSan.length > 0
        ? pickCharacterLine(masterKenji, 'onFlowStreak', `${studySeed}-${liveSan.length}`)
        : masterKenji.intro

  const diagnosticPanel = (
    <div className="rc-card p-4 space-y-3">
      {/* Master Kenji Header */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <CharacterPortrait
            characterId="master-kenji"
            expression={kenjiExpression}
            size="sm"
          />
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-white truncate">
              Master Kenji&apos;s Notes
            </div>
            <p className="text-[11px] text-stone-400 italic truncate">
              “{kenjiQuote}”
            </p>
          </div>
        </div>
        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#21201d] text-stone-300 border border-[#3d3b38] shrink-0">
          No Moves Spoiled
        </span>
      </div>

      {/* Live Position Harmony Meter */}
      <div
        data-testid="sensei-harmony-meter"
        className="rounded-xl p-3 bg-[#21201d] border border-[#3d3b38] space-y-2"
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-extrabold text-white">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            Position Harmony
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${harmonyBadgeClass}`}
            >
              {harmony.label}
            </span>
            <span className="font-mono tabular-nums font-extrabold text-white text-xs">
              {harmony.score}%
            </span>
          </div>
        </div>
        <div className="h-2 rounded-full bg-[#302e2b] overflow-hidden">
          <div
            className={`h-full rounded-full bg-gradient-to-r transition-all duration-300 ${harmonyToneClass}`}
            style={{ width: `${Math.max(4, Math.min(100, harmony.score))}%` }}
          />
        </div>
        <p className="text-[11px] text-stone-400 leading-snug">{harmony.summary}</p>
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
        <div className="flex items-center gap-2.5 min-w-0">
          <CharacterPortrait
            characterId="master-kenji"
            expression={kenjiExpression}
            size="sm"
          />
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-white">
              Master Kenji · Calm Strategic Coaching
            </h2>
            <p className="text-[11px] text-stone-400">
              Pure intuition training — warns gently when pieces hang or your King shelter weakens.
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
                {p} Moves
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
            data-testid="sensei-tricky-demo-btn"
            title="Inspect a tricky position to see Master Kenji's danger guidance in action"
            onClick={() => setCustomFen(FLAWED_DEMO_FEN)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-xs font-semibold cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Try a Tricky Position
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
            New Study
          </button>
        </div>
      </div>

      {/* Warm Tricky-Position Practice Banner */}
      {customFen && (
        <div
          data-testid="sensei-demo-banner"
          className="rounded-xl px-3.5 py-2.5 bg-amber-950/50 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
        >
          <div className="flex items-center gap-2 min-w-0">
            <FlaskConical className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              <strong className="text-amber-200">
                Practice Study — Spotting Vulnerable Pieces:
              </strong>{' '}
              Watch how Master Kenji&apos;s Position Harmony rises as you rescue exposed pieces and shelter your King.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setCustomFen(null)}
            className="px-3 py-1.5 min-h-[38px] rounded-lg bg-amber-400 text-stone-950 font-extrabold text-xs hover:bg-amber-300 transition cursor-pointer shrink-0"
          >
            Return to Study Board
          </button>
        </div>
      )}

      {/* Compact Mobile Summary Pill (< lg) */}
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
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 font-bold">
              {leadDiagnostic.severity === 'danger' ? (
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              ) : leadDiagnostic.severity === 'flaw' ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : leadDiagnostic.severity === 'advice' ? (
                <Compass className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Master Kenji: {leadDiagnostic.title}</span>
            </div>
            <p className="text-[11px] opacity-90 leading-snug">
              {leadDiagnostic.message}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className="text-[10px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-full bg-black/25">
              {harmony.score}% Harmony
            </span>
            {alertCount > 0 && (
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/25">
                {alertCount} note{alertCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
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
        coinReward={customFen || wasClaimedBeforeSolve ? 0 : 90}
        modeLabel="Sensei Coach"
        playerDisplayName={playerDisplayName}
        architectTitle={architectTitle}
        isNewPersonalBest={newPbKey === studySeed}
        onFlowStreak={onFlowStreak}
        extraSolveBadge={
          customFen
            ? 'Practice Study — Demo Position'
            : wasClaimedBeforeSolve
              ? 'Practice Re-solve (Study Already Claimed)'
              : 'Pure Strategic Harmony!'
        }
        hideHandHoldingHints={true}
        extraRightPanel={diagnosticPanel}
        customBoardPositionFen={customFen}
        onStateChange={(chess, san) => {
          setLiveChess(chess)
          setLiveSan(san)
          if (san.length === 0) {
            setWasClaimedBeforeSolve(alreadyClaimed)
          }
        }}
        onSolved={(stats) => {
          if (customFen) return
          const isPb =
            onRecordPersonalBest?.(
              `sensei-${studySeed}`,
              stats.moves,
              stats.elapsedMs
            ) ?? false
          setNewPbKey(isPb ? studySeed : null)
          if (alreadyClaimed) return
          const next = [...solvedSeeds, studySeed]
          setSolvedSeeds(next)
          saveSolvedSenseiSeeds(next)
          onPuzzleSolved(90, { stars: stats.stars, rewinds: stats.rewinds })
        }}
        showPlayNextButton={true}
        onPlayNext={() => {
          setCustomFen(null)
          setSeedIndex((n) => n + 1)
        }}
        playNextLabel="Next Sensei Study"
      />
    </div>
  )
}
