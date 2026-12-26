import { Chess } from 'chess.js'
import { Award, CheckCircle2, GraduationCap, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { CharacterPortrait } from '../components/CharacterPortrait'
import { DualBoardArena } from '../components/DualBoardArena'
import { getCharacter, pickCharacterLine } from '../data/characters'
import type {
  BlueprintPuzzle,
  BoardThemeId,
  BoardViewMode,
  PieceSkinId,
  TargetCellSpec,
  TargetMode,
  VfxId,
} from '../types/game'

export interface AcademyLessonSpec {
  id: string
  number: number
  title: string
  concept: string
  tacticalTakeaway: string
  coachIntro: string
  solutionSan: string[]
  targetMode: TargetMode
  targetSpecs: TargetCellSpec[]
  reward: number
}

export const ACADEMY_LESSONS: AcademyLessonSpec[] = [
  {
    id: 'lesson-1-knight',
    number: 1,
    title: "The Knight's L-Jump",
    concept: 'Jumping Over Pieces',
    tacticalTakeaway: 'Knights leap over pawn walls to claim central outposts on move one.',
    coachIntro:
      'Knights move in an "L" shape (2 squares + 1 sideways) and leap right over Pawns! Step 1: Jump White Knight g1 → f3. Step 2: Jump Black Knight b8 → c6 (or tap "Play 1 Move").',
    solutionSan: ['Nf3', 'Nc6'],
    targetMode: 'spotlight',
    targetSpecs: [
      { square: 'f3', piece: 'n', color: 'w' },
      { square: 'c6', piece: 'n', color: 'b' },
    ],
    reward: 50,
  },
  {
    id: 'lesson-2-pawns',
    number: 2,
    title: 'Opening the Center Gate',
    concept: 'Pawn Basics',
    tacticalTakeaway: 'Central pawn pushes claim space and open diagonals for Bishops & Queen.',
    coachIntro:
      'On its first move, a Pawn can step forward 1 OR 2 squares. Advancing center pawns opens paths for your Bishops and Queen!',
    solutionSan: ['e4', 'e5'],
    targetMode: 'spotlight',
    targetSpecs: [
      { square: 'e4', piece: 'p', color: 'w' },
      { square: 'e5', piece: 'p', color: 'b' },
    ],
    reward: 50,
  },
  {
    id: 'lesson-3-bishops',
    number: 3,
    title: 'Bishop Diagonals',
    concept: 'Sliding Long Range',
    tacticalTakeaway: 'Active Bishops control long diagonals aimed directly at the enemy camp.',
    coachIntro:
      'Once central pawns step forward, Bishops slide diagonally across the whole board! Build this classic mirrored Bishop setup.',
    solutionSan: ['e4', 'e5', 'Bc4', 'Bc5'],
    targetMode: 'spotlight',
    targetSpecs: [
      { square: 'c4', piece: 'b', color: 'w' },
      { square: 'c5', piece: 'b', color: 'b' },
      { square: 'e4', piece: 'p', color: 'w' },
    ],
    reward: 65,
  },
  {
    id: 'lesson-4-capture',
    number: 4,
    title: 'Diagonal Pawn Capture',
    concept: 'How Pawns Capture',
    tacticalTakeaway: 'Pawns capture diagonally while tempo development chases an early Queen.',
    coachIntro:
      'Pawns march straight ahead, but they CAPTURE diagonally! Watch how White captures on d5, Black recaptures with the Queen, and White develops a Knight.',
    solutionSan: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'],
    targetMode: 'spotlight',
    targetSpecs: [
      { square: 'd5', piece: 'q', color: 'b' },
      { square: 'c3', piece: 'n', color: 'w' },
    ],
    reward: 80,
  },
  {
    id: 'lesson-5-castling',
    number: 5,
    title: 'Royal Castling Shield',
    concept: 'Castling (King + Rook)',
    tacticalTakeaway: 'Castling shelters the King behind pawns and activates the Rook in one turn.',
    coachIntro:
      'Castling lets your King jump 2 squares toward a Rook while the Rook leaps over! Develop the Knight & Bishop first, then click your White King on e1 and tap g1.',
    solutionSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O'],
    targetMode: 'spotlight',
    targetSpecs: [
      { square: 'g1', piece: 'k', color: 'w' },
      { square: 'f1', piece: 'r', color: 'w' },
      { square: 'c4', piece: 'b', color: 'w' },
    ],
    reward: 100,
  },
  {
    id: 'lesson-6-check',
    number: 6,
    title: 'Delivering & Blocking Check',
    concept: 'Understanding Check',
    tacticalTakeaway: 'Every Check forces an immediate defense: interpose, capture, or step away.',
    coachIntro:
      'When a piece attacks the enemy King, it is CHECK! The defender MUST respond (move, block, or capture). Recreate a Bishop Check and Black pawn block.',
    solutionSan: ['e4', 'e6', 'd4', 'd5', 'Bb5+', 'c6'],
    targetMode: 'spotlight',
    targetSpecs: [
      { square: 'b5', piece: 'b', color: 'w' },
      { square: 'c6', piece: 'p', color: 'b' },
      { square: 'd5', piece: 'p', color: 'b' },
    ],
    reward: 100,
  },
  {
    id: 'lesson-7-attack',
    number: 7,
    title: 'Coordinated Attack Formation',
    concept: 'Teamwork Tactics',
    tacticalTakeaway: 'Coordinating Knight + Bishop against a single weak square creates decisive pressure.',
    coachIntro:
      'Great chess players aim multiple pieces at one weak square (like f7). Recreate this classic tactical launchpad!',
    solutionSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'],
    targetMode: 'spotlight',
    targetSpecs: [
      { square: 'g5', piece: 'n', color: 'w' },
      { square: 'c4', piece: 'b', color: 'w' },
      { square: 'f6', piece: 'n', color: 'b' },
    ],
    reward: 120,
  },
  {
    id: 'lesson-8-full',
    number: 8,
    title: "Queen's Gambit Blueprint",
    concept: 'Full Board Mastery',
    tacticalTakeaway: 'Challenge the center with c4 while developing Knights behind your pawn chain.',
    coachIntro:
      'Final Academy test: recreate the entire 64-square opening of one of the most famous chess battles in history!',
    solutionSan: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'],
    targetMode: 'full-board',
    targetSpecs: [],
    reward: 160,
  },
]

export function buildAcademyPuzzle(lesson: AcademyLessonSpec): BlueprintPuzzle {
  const c = new Chess()
  for (const san of lesson.solutionSan) {
    c.move(san)
  }
  const fullSpecs: TargetCellSpec[] = []
  if (lesson.targetMode === 'full-board') {
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
    const board = c.board()
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        const cell = board[r][col]
        if (!cell) continue
        fullSpecs.push({
          square: `${files[col]}${8 - r}` as TargetCellSpec['square'],
          piece: cell.type,
          color: cell.color,
        })
      }
    }
  }

  return {
    id: lesson.id,
    title: `Lesson ${lesson.number}: ${lesson.title}`,
    subtitle: `${lesson.concept} — Guided interactive practice with Coach Daniel`,
    seed: lesson.id,
    targetFen: c.fen(),
    targetMode: lesson.targetMode,
    targetSpecs: lesson.targetMode === 'full-board' ? fullSpecs : lesson.targetSpecs,
    parMoves: lesson.solutionSan.length,
    solutionSan: lesson.solutionSan,
    forgiving: true,
    coachingNotes: [lesson.coachIntro],
    strategySummary: lesson.tacticalTakeaway,
  }
}

interface AcademyViewProps {
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  onToggleGhostDefault: (val: boolean) => void
  completedAcademyIds: string[]
  onLessonSolved: (
    lessonId: string,
    reward: number,
    meta?: { stars?: number; rewinds?: number }
  ) => void
  onOpenStory?: () => void
  playerDisplayName?: string
  architectTitle?: string
  onRecordPersonalBest?: (key: string, moves: number, elapsedMs: number) => boolean
  onFlowStreak?: (streak: number) => void
}

export function AcademyView({
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  onToggleGhostDefault,
  completedAcademyIds,
  onLessonSolved,
  onOpenStory,
  playerDisplayName,
  architectTitle,
  onRecordPersonalBest,
  onFlowStreak,
}: AcademyViewProps) {
  const [activeIdx, setActiveIdx] = useState<number>(() => {
    const firstUnsolved = ACADEMY_LESSONS.findIndex(
      (lesson) => !completedAcademyIds.includes(lesson.id)
    )
    return firstUnsolved === -1 ? 0 : firstUnsolved
  })
  const [justSolvedId, setJustSolvedId] = useState<string | null>(null)
  const [newPbKey, setNewPbKey] = useState<string | null>(null)

  const coachDaniel = getCharacter('coach-daniel')
  const activeLesson = ACADEMY_LESSONS[activeIdx]
  const puzzle = useMemo(() => buildAcademyPuzzle(activeLesson), [activeLesson])
  const alreadyCompleted = completedAcademyIds.includes(activeLesson.id)
  const [wasCompletedBeforeSolve, setWasCompletedBeforeSolve] = useState<boolean>(
    () => completedAcademyIds.includes(ACADEMY_LESSONS[activeIdx]?.id ?? '')
  )

  useEffect(() => {
    setWasCompletedBeforeSolve(completedAcademyIds.includes(activeLesson.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLesson.id])
  const solvedNow = justSolvedId === activeLesson.id
  const graduatedAll = completedAcademyIds.length >= ACADEMY_LESSONS.length

  const danielExpression =
    solvedNow || graduatedAll
      ? 'cheering'
      : alreadyCompleted || completedAcademyIds.length >= 4
        ? 'impressed'
        : 'neutral'

  const danielLine = solvedNow
    ? pickCharacterLine(coachDaniel, 'onVictory', activeLesson.id)
    : alreadyCompleted
      ? pickCharacterLine(coachDaniel, 'onFlowStreak', `${activeLesson.id}-done`)
      : pickCharacterLine(coachDaniel, 'onEncouragement', activeLesson.id)

  return (
    <div className="space-y-2.5">
      <div className="rc-card px-3.5 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[#a3d160]" />
            <h2 className="text-sm font-extrabold text-white">
              Guided Academy · Zero-to-Chess Curriculum
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 font-semibold">
              +15 Mentor Karma per lesson
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums font-bold px-2.5 py-1 rounded-lg bg-[#21201d] border border-[#3d3b38] text-[#a3d160]">
            Completed: {completedAcademyIds.length} / {ACADEMY_LESSONS.length}
          </div>
        </div>

        {/* Warm Coach Daniel Teacher Strip */}
        <div
          data-testid="academy-coach-daniel"
          className="rounded-xl px-3 py-2.5 bg-[#21201d] border border-[#3d3b38] flex items-center gap-3"
        >
          <CharacterPortrait
            characterId="coach-daniel"
            expression={danielExpression}
            size="md"
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-white">
                {coachDaniel.name}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#81b64c]/15 text-[#a3d160] border border-[#81b64c]/35">
                {coachDaniel.title}
              </span>
              <span className="text-[11px] text-stone-400">
                Lesson #{activeLesson.number}: {activeLesson.title}
              </span>
            </div>
            <p className="text-xs text-stone-200 leading-snug italic">
              “{danielLine}”
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {ACADEMY_LESSONS.map((lesson, idx) => {
            const done = completedAcademyIds.includes(lesson.id)
            const selected = idx === activeIdx
            return (
              <button
                key={lesson.id}
                type="button"
                title={lesson.title}
                onClick={() => {
                  setJustSolvedId(null)
                  setActiveIdx(idx)
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] rounded-lg border text-xs font-semibold transition cursor-pointer ${
                  selected
                    ? 'bg-[#81b64c]/20 border-[#81b64c] text-white'
                    : 'bg-[#21201d] border-[#3d3b38] text-stone-300 hover:border-stone-500'
                }`}
              >
                <span>
                  #{lesson.number} {lesson.concept}
                </span>
                {done && <CheckCircle2 className="w-3.5 h-3.5 text-[#a3d160] shrink-0" />}
              </button>
            )
          })}
        </div>
      </div>

      {/* Academy Diploma Stamp Celebration (8/8 Complete) */}
      {graduatedAll && (
        <div
          data-testid="academy-diploma-stamp"
          className="rc-card px-4 py-3.5 border-[#81b64c]/70 bg-gradient-to-r from-emerald-950/35 via-[#2a2925] to-amber-950/25 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <CharacterPortrait
              characterId="coach-daniel"
              expression="cheering"
              size="md"
            />
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-white">
                  <Award className="w-4 h-4 text-amber-300 shrink-0" />
                  Academy Diploma Stamped!
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-200 -rotate-2">
                  <Sparkles className="w-2.5 h-2.5" />
                  8/8 Certified
                </span>
              </div>
              <p className="text-xs text-stone-200 leading-snug">
                <strong className="text-white">Academy Graduate!</strong> You mastered all 8 foundational lessons (+120 Mentor Karma earned). Coach Daniel says you&apos;re ready for the 240-stage Story Campaign!
              </p>
            </div>
          </div>
          {onOpenStory && (
            <button
              type="button"
              onClick={onOpenStory}
              className="chess-btn-primary px-3.5 py-2 min-h-[38px] rounded-lg text-xs cursor-pointer shrink-0"
            >
              Enter Story Campaign →
            </button>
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
        coinReward={wasCompletedBeforeSolve ? 0 : activeLesson.reward}
        modeLabel="Guided Academy"
        playerDisplayName={playerDisplayName}
        architectTitle={architectTitle}
        isNewPersonalBest={newPbKey === activeLesson.id}
        onFlowStreak={onFlowStreak}
        extraSolveBadge={wasCompletedBeforeSolve ? 'Lesson Mastered ✓' : '+15 Mentor Karma!'}
        initialCoachingBanner={activeLesson.coachIntro}
        onStateChange={(_, san) => {
          if (san.length === 0) {
            setJustSolvedId(null)
            setWasCompletedBeforeSolve(alreadyCompleted)
          }
        }}
        onSolved={(stats) => {
          setJustSolvedId(activeLesson.id)
          const isPb =
            onRecordPersonalBest?.(
              `academy-${activeLesson.id}`,
              stats.moves,
              stats.elapsedMs
            ) ?? false
          setNewPbKey(isPb ? activeLesson.id : null)
          onLessonSolved(activeLesson.id, activeLesson.reward, {
            stars: stats.stars,
            rewinds: stats.rewinds,
          })
        }}
        showPlayNextButton={activeIdx < ACADEMY_LESSONS.length - 1}
        onPlayNext={() => {
          setJustSolvedId(null)
          setActiveIdx((i) => Math.min(ACADEMY_LESSONS.length - 1, i + 1))
        }}
        playNextLabel="Next Lesson"
      />
    </div>
  )
}
