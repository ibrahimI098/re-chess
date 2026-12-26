import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import {
  ArrowLeft,
  ArrowUpDown,
  Eye,
  Hammer,
  Heart,
  Link2,
  Play,
  PlusCircle,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { ChessBoardView } from '../components/ChessBoardView'
import { DualBoardArena } from '../components/DualBoardArena'
import { ViewModeToggle } from '../components/ViewModeToggle'
import { ChessPieceSvg } from '../components/pieces/ChessPieceSvg'
import { getBoardTheme } from '../config/cosmetics'
import { REAL_CHESS_BLUEPRINTS } from '../data/realChessLibrary'
import { buildBlueprintFromMoves } from '../engine/blueprintGenerator'
import { evaluateTargetMatch } from '../engine/scoringAndFeasibility'
import type {
  BoardThemeId,
  BoardViewMode,
  CustomBlueprintItem,
  PieceSkinId,
  TargetMode,
  VfxId,
} from '../types/game'
import { encodeCustomBlueprintUrl } from '../utils/challengeUrl'
import { copyTextSafely } from '../utils/clipboard'

const CREATOR_PUBLISHED_SIGS_KEY = 'rechess_creator_published_sigs_v1'
const CREATOR_SOLVED_IDS_KEY = 'rechess_creator_solved_ids_v1'

function loadStringList(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function saveStringList(storageKey: string, list: string[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(list.slice(-200)))
  } catch {
    // Ignore storage quota errors
  }
}

function formatTargetModeLabel(mode: TargetMode): string {
  switch (mode) {
    case 'lit-cells':
      return 'Zone Targets'
    case 'full-board':
      return 'Full Board'
    default:
      return 'Spotlight'
  }
}

function ShelfMiniBoard({
  movesSan,
  boardThemeId,
  skinId,
}: {
  movesSan: string[]
  boardThemeId: BoardThemeId
  skinId: PieceSkinId
}) {
  const boardMatrix = useMemo(() => {
    const c = new Chess()
    for (const san of movesSan) {
      try {
        const res = c.move(san)
        if (!res) break
      } catch {
        break
      }
    }
    return c.board()
  }, [movesSan])

  const theme = getBoardTheme(boardThemeId)

  return (
    <div
      data-testid="shelf-mini-board"
      aria-hidden="true"
      className="w-[68px] h-[68px] shrink-0 rounded-lg overflow-hidden border border-[#4a4742] shadow-inner grid grid-cols-8 grid-rows-8"
    >
      {boardMatrix.map((row, rIdx) =>
        row.map((cell, cIdx) => {
          const isLight = (rIdx + cIdx) % 2 === 0
          return (
            <span
              key={`${rIdx}-${cIdx}`}
              style={{ backgroundColor: isLight ? theme.lightSquare : theme.darkSquare }}
              className="flex items-center justify-center w-full h-full"
            >
              {cell && (
                <ChessPieceSvg
                  piece={cell.type}
                  color={cell.color}
                  skinId={skinId}
                  className="w-[90%] h-[90%]"
                />
              )}
            </span>
          )
        })
      )}
    </div>
  )
}

const FEATURED_COMMUNITY_BLUEPRINTS: CustomBlueprintItem[] = REAL_CHESS_BLUEPRINTS.slice(
  0,
  6
).map((line, idx) => ({
  id: `featured-${line.id}`,
  title: line.name,
  creator: line.eraOrPlayers,
  strategyNote: line.strategySummary,
  targetMode: idx % 2 === 0 ? 'spotlight' : 'lit-cells',
  movesSan: line.movesSan.slice(0, 6),
  likes: 42 + idx * 19,
  createdAt: 'Featured Real Strategy',
}))

type ShelfModeFilter = 'all' | TargetMode

interface CreatorStudioViewProps {
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  ghostOverlayDefault: boolean
  onToggleGhostDefault: (val: boolean) => void
  displayName: string
  architectTitle?: string
  customBlueprints: CustomBlueprintItem[]
  upvotedBlueprintIds: string[]
  incomingBlueprint: CustomBlueprintItem | null
  onClearIncomingBlueprint: () => void
  onPublishBlueprint: (item: CustomBlueprintItem) => void
  onToggleUpvote: (id: string) => void
  onDeleteBlueprint?: (id: string) => void
  onPuzzleSolved: (reward: number, meta?: { stars?: number; rewinds?: number }) => void
  onRecordPersonalBest?: (key: string, moves: number, elapsedMs: number) => boolean
  onFlowStreak?: (streak: number) => void
}

export function CreatorStudioView({
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  ghostOverlayDefault,
  onToggleGhostDefault,
  displayName,
  architectTitle,
  customBlueprints,
  upvotedBlueprintIds,
  incomingBlueprint,
  onClearIncomingBlueprint,
  onPublishBlueprint,
  onToggleUpvote,
  onDeleteBlueprint,
  onPuzzleSolved,
  onRecordPersonalBest,
  onFlowStreak,
}: CreatorStudioViewProps) {
  const [subTab, setSubTab] = useState<'create' | 'shelf'>(
    incomingBlueprint ? 'shelf' : 'create'
  )
  const [playingItem, setPlayingItem] = useState<CustomBlueprintItem | null>(
    incomingBlueprint
  )
  const [isTestPlayingDraft, setIsTestPlayingDraft] = useState(false)
  const [publishedSigs, setPublishedSigs] = useState<string[]>(() =>
    loadStringList(CREATOR_PUBLISHED_SIGS_KEY)
  )
  const [solvedShelfIds, setSolvedShelfIds] = useState<string[]>(() =>
    loadStringList(CREATOR_SOLVED_IDS_KEY)
  )
  const [wasShelfSolvedBeforeRun, setWasShelfSolvedBeforeRun] = useState<boolean>(false)
  const [newPbId, setNewPbId] = useState<string | null>(null)

  useEffect(() => {
    if (playingItem) {
      setWasShelfSolvedBeforeRun(solvedShelfIds.includes(playingItem.id))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingItem?.id])

  // Creator Editor State
  const [fenHistory, setFenHistory] = useState<string[]>([new Chess().fen()])
  const [movesSan, setMovesSan] = useState<string[]>([])
  const [editorOrientation, setEditorOrientation] = useState<Color>('w')
  const [previewTargetRings, setPreviewTargetRings] = useState(true)
  const [copiedShelfId, setCopiedShelfId] = useState<string | null>(null)
  const copiedTimerRef = useRef<number | null>(null)
  const [title, setTitle] = useState('My Classical Center Trap')
  const [strategyNote, setStrategyNote] = useState(
    'Control the center squares and aim minor pieces toward f7.'
  )
  const [targetMode, setTargetMode] = useState<TargetMode>('spotlight')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [statusIsWarning, setStatusIsWarning] = useState(false)

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current)
        copiedTimerRef.current = null
      }
    }
  }, [])

  // Community Shelf Filter & Search State
  const [shelfModeFilter, setShelfModeFilter] = useState<ShelfModeFilter>('all')
  const [shelfSearch, setShelfSearch] = useState('')

  const currentChess = useMemo(
    () => new Chess(fenHistory[fenHistory.length - 1]),
    [fenHistory]
  )

  const livePreviewSpecs = useMemo(() => {
    if (movesSan.length === 0) return []
    return buildBlueprintFromMoves({
      id: 'editor-preview',
      seed: 'editor-preview',
      movesSan,
      targetMode,
      title: 'Preview',
    }).targetSpecs
  }, [movesSan, targetMode])

  const editorBoardClass =
    viewMode === '3d'
      ? 'w-full max-w-[760px]'
      : 'w-full max-w-[min(640px,calc(100dvh-11.5rem))]'

  const allShelfItems = useMemo(
    () => [...customBlueprints, ...FEATURED_COMMUNITY_BLUEPRINTS],
    [customBlueprints]
  )

  const filteredShelfItems = useMemo(() => {
    const query = shelfSearch.trim().toLowerCase()
    return allShelfItems.filter((item) => {
      if (shelfModeFilter !== 'all' && item.targetMode !== shelfModeFilter) {
        return false
      }
      if (query) {
        const haystack = `${item.title} ${item.creator} ${item.strategyNote} ${item.movesSan.join(' ')}`.toLowerCase()
        if (!haystack.includes(query)) return false
      }
      return true
    })
  }, [allShelfItems, shelfModeFilter, shelfSearch])

  const handleEditorMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (movesSan.length >= 80) {
      soundEffects.playBlocked()
      setStatusIsWarning(true)
      setStatusMessage('Maximum 80 moves per custom blueprint reached — publish or undo a move!')
      return
    }
    const next = new Chess(fenHistory[fenHistory.length - 1])
    try {
      const m = next.move({ from, to, promotion })
      if (!m) {
        soundEffects.playBlocked()
        return
      }
      if (m.flags.includes('k') || m.flags.includes('q')) {
        soundEffects.playCastle()
      } else if (m.captured) {
        soundEffects.playCapture()
      } else {
        soundEffects.playMove()
      }
      setFenHistory((prev) => [...prev, next.fen()])
      setMovesSan((prev) => [...prev, m.san])
      setStatusMessage(null)
      setStatusIsWarning(false)
    } catch {
      soundEffects.playBlocked()
    }
  }

  const handleLoadStarter = (lineId: string) => {
    const line = REAL_CHESS_BLUEPRINTS.find((l) => l.id === lineId)
    if (!line) return
    const c = new Chess()
    const fens = [c.fen()]
    const sans: string[] = []
    for (const san of line.movesSan.slice(0, 6)) {
      c.move(san)
      fens.push(c.fen())
      sans.push(san)
    }
    soundEffects.playUiClick()
    setFenHistory(fens)
    setMovesSan(sans)
    setTitle(`${line.name} Remix`.slice(0, 80))
    setStrategyNote(line.strategySummary.slice(0, 240))
    setStatusIsWarning(false)
    setStatusMessage(`Loaded starter moves from ${line.name}. Customize further or publish!`)
  }

  const buildItemFromEditor = (): CustomBlueprintItem => ({
    id: `custom-${Date.now()}`,
    title: title.trim().slice(0, 80) || 'Untitled Chess Blueprint',
    creator: displayName,
    strategyNote: strategyNote.trim().slice(0, 240) || 'Custom legal chess blueprint.',
    targetMode,
    movesSan,
    likes: 1,
    createdAt: 'Just now',
  })

  const isDraftAlreadySolvedAtStart = (): boolean => {
    if (movesSan.length < 2) return true
    const bp = buildBlueprintFromMoves({
      id: 'draft-check',
      seed: 'draft-check',
      movesSan,
      targetMode,
      title: 'Draft',
    })
    return evaluateTargetMatch(new Chess(), bp.targetFen, bp.targetMode, bp.targetSpecs).isComplete
  }

  const handlePublish = () => {
    if (movesSan.length < 2) {
      soundEffects.playBlocked()
      setStatusIsWarning(true)
      setStatusMessage('Play at least 2 legal moves on the editor board before publishing!')
      return
    }

    if (isDraftAlreadySolvedAtStart()) {
      soundEffects.playBlocked()
      setStatusIsWarning(true)
      setStatusMessage(
        'Pieces returned to their starting squares — sculpt a position that differs from the starting board before publishing!'
      )
      return
    }

    const signature = `${targetMode}|${movesSan.join(' ')}`
    const isDuplicate =
      publishedSigs.includes(signature) ||
      customBlueprints.some(
        (bp) => bp.targetMode === targetMode && bp.movesSan.join(' ') === movesSan.join(' ')
      )
    if (isDuplicate) {
      soundEffects.playBlocked()
      setStatusIsWarning(true)
      setStatusMessage(
        'You already published a blueprint with these exact moves & target mode. Tweak a move or switch Target Mode to publish a new one!'
      )
      return
    }

    const item = buildItemFromEditor()
    const nextSigs = [...publishedSigs, signature]
    setPublishedSigs(nextSigs)
    saveStringList(CREATOR_PUBLISHED_SIGS_KEY, nextSigs)
    soundEffects.playSnapMatch()
    onPublishBlueprint(item)
    setStatusIsWarning(false)
    setStatusMessage(`Published "${item.title}" to Community Shelf (+25 Coins & +25 Mentor Karma)!`)
    setSubTab('shelf')
  }

  const handleCopyShareLink = async () => {
    if (movesSan.length < 2) {
      soundEffects.playBlocked()
      setStatusIsWarning(true)
      setStatusMessage('Play at least 2 legal moves before generating a share link!')
      return
    }
    if (isDraftAlreadySolvedAtStart()) {
      soundEffects.playBlocked()
      setStatusIsWarning(true)
      setStatusMessage(
        'Pieces are back on their starting squares — sculpt a changed board position before sharing!'
      )
      return
    }
    const item = buildItemFromEditor()
    const url = encodeCustomBlueprintUrl(item)
    soundEffects.playUiClick()
    const copied = await copyTextSafely(url)
    setStatusIsWarning(false)
    if (copied) {
      setStatusMessage('Share link copied — send it to a friend!')
    } else {
      setStatusMessage(`Share link ready: ${url}`)
    }
  }

  const handleTestPlayDraft = () => {
    if (movesSan.length < 2) {
      soundEffects.playBlocked()
      setStatusIsWarning(true)
      setStatusMessage('Play at least 2 legal moves on the board to test-play your draft!')
      return
    }
    if (isDraftAlreadySolvedAtStart()) {
      soundEffects.playBlocked()
      setStatusIsWarning(true)
      setStatusMessage(
        'Pieces are back on their starting squares — move pieces into a new formation to test-play!'
      )
      return
    }
    soundEffects.playUiClick()
    setIsTestPlayingDraft(true)
    setPlayingItem(buildItemFromEditor())
  }

  if (playingItem) {
    const playablePuzzle = buildBlueprintFromMoves({
      id: playingItem.id,
      seed: playingItem.id,
      movesSan: playingItem.movesSan,
      targetMode: playingItem.targetMode,
      title: playingItem.title,
      subtitle: isTestPlayingDraft
        ? `Draft Test-Play · By ${playingItem.creator}`
        : `Community Blueprint by ${playingItem.creator}`,
      strategySummary: playingItem.strategyNote,
      forgiving: true,
    })

    const alreadySolvedShelf = solvedShelfIds.includes(playingItem.id)

    return (
      <div className="space-y-4">
        <div className="rc-card px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              setPlayingItem(null)
              setIsTestPlayingDraft(false)
              if (incomingBlueprint) onClearIncomingBlueprint()
            }}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-xs font-bold text-stone-200 border border-[#4a4742] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {isTestPlayingDraft ? 'Back to Editor' : 'Back to Creator Shelf'}
          </button>
          <span className="text-xs text-[#a3d160] font-bold">
            {isTestPlayingDraft
              ? 'Test-Playing Your Draft'
              : `Playing Community Board · By ${playingItem.creator}`}
          </span>
        </div>

        <DualBoardArena
          puzzle={playablePuzzle}
          skinId={skinId}
          boardThemeId={boardThemeId}
          vfxId={vfxId}
          viewMode={viewMode}
          onChangeViewMode={onChangeViewMode}
          ghostOverlayDefault={ghostOverlayDefault}
          onToggleGhostDefault={onToggleGhostDefault}
          coinReward={isTestPlayingDraft || wasShelfSolvedBeforeRun ? 0 : 60}
          modeLabel="Creator Shelf"
          playerDisplayName={displayName}
          architectTitle={architectTitle}
          isNewPersonalBest={newPbId === playingItem.id}
          onFlowStreak={onFlowStreak}
          extraSolveBadge={
            isTestPlayingDraft
              ? 'Draft Verified Solvable ✓'
              : wasShelfSolvedBeforeRun
                ? 'Practice Re-solve (Blueprint Already Claimed)'
                : undefined
          }
          onStateChange={(_, san) => {
            if (san.length === 0) {
              setWasShelfSolvedBeforeRun(alreadySolvedShelf)
            }
          }}
          onSolved={(stats) => {
            if (isTestPlayingDraft) return
            const isPb =
              onRecordPersonalBest?.(
                `creator-${playingItem.id}`,
                stats.moves,
                stats.elapsedMs
              ) ?? false
            setNewPbId(isPb ? playingItem.id : null)
            if (alreadySolvedShelf) return
            const nextSolved = [...solvedShelfIds, playingItem.id]
            setSolvedShelfIds(nextSolved)
            saveStringList(CREATOR_SOLVED_IDS_KEY, nextSolved)
            onPuzzleSolved(60, { stars: stats.stars, rewinds: stats.rewinds })
          }}
        />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rc-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 shrink-0 rounded-xl bg-[#81b64c]/20 border border-[#81b64c]/40 flex items-center justify-center text-[#a3d160]">
            <Hammer className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-white">
              Community Blueprint Creator &amp; Shelf
            </h2>
            <p className="text-xs text-stone-400">
              Sculpt any board with real legal moves (100% guaranteed solvable!), test-play it, or share via link.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1 w-full sm:w-auto rounded-lg bg-[#21201d] p-1 border border-[#3d3b38]">
          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              setSubTab('create')
            }}
            className={`flex-1 sm:flex-initial min-h-[40px] px-3 py-2 rounded-md text-xs font-bold cursor-pointer ${
              subTab === 'create' ? 'bg-[#81b64c] text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            Create Blueprint
          </button>
          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              setSubTab('shelf')
            }}
            className={`flex-1 sm:flex-initial min-h-[40px] px-3 py-2 rounded-md text-xs font-bold cursor-pointer ${
              subTab === 'shelf' ? 'bg-[#81b64c] text-white' : 'text-stone-300 hover:text-white'
            }`}
          >
            Community Shelf ({allShelfItems.length})
          </button>
        </div>
      </div>

      {subTab === 'create' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 flex flex-col items-center gap-2.5 min-w-0">
            <div className={`${editorBoardClass} flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#21201d] border border-[#3d3b38]`}>
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <span>Sculpting Turn: {currentChess.turn() === 'w' ? 'White' : 'Black'}</span>
                <span className="text-[11px] font-mono text-[#a3d160]">
                  ({movesSan.length} {movesSan.length === 1 ? 'move' : 'moves'})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <ViewModeToggle
                  value={viewMode}
                  onChange={(mode) => {
                    soundEffects.playUiClick()
                    onChangeViewMode(mode)
                  }}
                  size="sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    setEditorOrientation((o) => (o === 'w' ? 'b' : 'w'))
                  }}
                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#302e2b] border border-[#4a4742] text-xs font-semibold text-stone-200 cursor-pointer"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" /> Flip
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    setPreviewTargetRings((v) => !v)
                  }}
                  className={`inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    previewTargetRings
                      ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#a3d160]'
                      : 'bg-[#302e2b] border-[#4a4742] text-stone-300'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" /> Target Rings
                </button>
              </div>
            </div>

            <ChessBoardView
              chess={currentChess}
              interactive={true}
              orientation={editorOrientation}
              skinId={skinId}
              boardThemeId={boardThemeId}
              vfxId={vfxId}
              viewMode={viewMode}
              highlightSpecsOnly={previewTargetRings && livePreviewSpecs.length > 0}
              targetMode={targetMode}
              targetSpecs={livePreviewSpecs}
              matchedSquares={previewTargetRings ? livePreviewSpecs.map((s) => s.square) : []}
              onAttemptMove={handleEditorMove}
              onNudge={(msg) => {
                setStatusIsWarning(false)
                setStatusMessage(msg)
              }}
              sizeClass={editorBoardClass}
            />

            <div className={`${editorBoardClass} flex flex-wrap gap-2`}>
              <button
                type="button"
                disabled={fenHistory.length <= 1}
                onClick={() => {
                  soundEffects.playUiClick()
                  setFenHistory((p) => p.slice(0, -1))
                  setMovesSan((p) => p.slice(0, -1))
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] disabled:opacity-40 text-xs font-semibold text-stone-200 border border-[#4a4742] cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" /> Undo Move
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setFenHistory([new Chess().fen()])
                  setMovesSan([])
                  setStatusIsWarning(false)
                  setStatusMessage('Editor board reset.')
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] text-xs font-semibold text-stone-200 border border-[#4a4742] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Clear Moves
              </button>
              <button
                type="button"
                data-testid="creator-test-play-btn"
                onClick={handleTestPlayDraft}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/45 text-xs font-bold cursor-pointer ml-auto"
              >
                <Play className="w-3.5 h-3.5" /> Test-Play
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 rc-card p-4 space-y-3.5 min-w-0">
            <div>
              <div className="text-xs font-bold text-stone-300 mb-1.5">
                Start From a Real Opening Template (Optional)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'w1-italian-open', label: 'Italian' },
                  { id: 'w1-queens-pawn', label: "Queen's Pawn" },
                  { id: 'w5-sicilian-najdorf', label: 'Sicilian' },
                  { id: 'w4-ruy-lopez-morphy', label: 'Ruy Lopez' },
                  { id: 'w3-london-pyramid', label: 'London' },
                ].map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleLoadStarter(tpl.id)}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-md bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-[11px] font-semibold text-stone-200 cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-300 block">Blueprint Title</label>
              <input
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] border border-[#4a4742] text-sm text-white focus:outline-none focus:border-[#81b64c]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-300 block">Strategy Note</label>
              <textarea
                rows={2}
                maxLength={240}
                value={strategyNote}
                onChange={(e) => setStrategyNote(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#21201d] border border-[#4a4742] text-xs text-white focus:outline-none focus:border-[#81b64c]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-300 block">Target Mode</label>
              <select
                value={targetMode}
                onChange={(e) => {
                  soundEffects.playUiClick()
                  setTargetMode(e.target.value as TargetMode)
                }}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] border border-[#4a4742] text-xs text-white"
              >
                <option value="spotlight">Spotlight Pieces</option>
                <option value="lit-cells">Zone Targets (Any Piece)</option>
                <option value="full-board">Full Board (64 Squares)</option>
              </select>
            </div>

            <div className="rounded-lg bg-[#21201d] border border-[#3d3b38] p-2.5 text-xs font-mono text-stone-300">
              Recorded Moves ({movesSan.length}):{' '}
              {movesSan.length === 0 ? (
                <span>
                  Play moves on the board{' '}
                  <span className="hidden lg:inline">←</span>
                  <span className="lg:hidden">↑</span>
                </span>
              ) : (
                movesSan.join(' ')
              )}
            </div>

            {statusMessage && (
              <div
                className={`rounded-lg px-3 py-2 text-xs border ${
                  statusIsWarning
                    ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                    : 'bg-[#81b64c]/20 border-[#81b64c]/50 text-[#a3d160]'
                }`}
              >
                {statusMessage}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePublish}
                className="chess-btn-primary flex-1 min-w-[170px] min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                Publish to Shelf (+25 Coins)
              </button>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2.5 rounded-lg bg-[#21201d] hover:bg-[#3d3b38] text-xs font-bold text-stone-200 border border-[#4a4742] cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                Copy Link
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Community Shelf Filter & Search Bar */}
          <div className="rc-card p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-1 rounded-lg bg-[#21201d] p-1 border border-[#3d3b38]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'lit-cells', label: 'Zone Targets' },
                  { id: 'spotlight', label: 'Spotlight' },
                  { id: 'full-board', label: 'Full Board' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    setShelfModeFilter(tab.id)
                  }}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                    shelfModeFilter === tab.id
                      ? 'bg-[#81b64c] text-white'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[180px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={shelfSearch}
                onChange={(e) => setShelfSearch(e.target.value)}
                aria-label="Search community blueprints"
                placeholder="Search title, creator, or moves..."
                className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-[#81b64c]"
              />
            </div>
          </div>

          {filteredShelfItems.length === 0 ? (
            <div className="rc-card p-8 text-center space-y-3">
              <div className="text-sm font-extrabold text-white">
                No blueprints match this filter
              </div>
              <p className="text-xs text-stone-400">
                Try clearing your search or switching back to All target modes.
              </p>
              <button
                type="button"
                onClick={() => {
                  soundEffects.playUiClick()
                  setShelfModeFilter('all')
                  setShelfSearch('')
                }}
                className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-lg bg-[#81b64c] hover:bg-[#95bb4a] text-xs font-bold text-white cursor-pointer"
              >
                Reset Shelf Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredShelfItems.map((item) => {
                const upvoted = upvotedBlueprintIds.includes(item.id)
                const displayLikes = item.likes + (upvoted ? 1 : 0)
                return (
                  <div
                    key={item.id}
                    className="rc-card p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#21201d] text-[#a3d160] border border-[#3d3b38]">
                          {item.movesSan.length} moves · {formatTargetModeLabel(item.targetMode)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            soundEffects.playUiClick()
                            onToggleUpvote(item.id)
                          }}
                          className={`inline-flex items-center gap-1 min-h-[36px] text-xs font-bold px-2.5 py-1 rounded cursor-pointer ${
                            upvoted ? 'text-rose-400 bg-rose-500/15' : 'text-stone-400 hover:text-white'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${upvoted ? 'fill-rose-400' : ''}`} />
                          {displayLikes}
                        </button>
                      </div>

                      <div className="flex items-start gap-3">
                        <ShelfMiniBoard
                          movesSan={item.movesSan}
                          boardThemeId={boardThemeId}
                          skinId={skinId}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-sm font-extrabold text-white leading-snug line-clamp-2">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-stone-400 truncate">
                            By {item.creator}
                          </div>
                          <p className="text-xs text-stone-300 line-clamp-2 leading-snug">
                            {item.strategyNote}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          soundEffects.playUiClick()
                          setIsTestPlayingDraft(false)
                          setPlayingItem(item)
                        }}
                        className="chess-btn-primary flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Play This Blueprint
                      </button>
                      <button
                        type="button"
                        title="Copy playable share link"
                        onClick={() => {
                          const url = encodeCustomBlueprintUrl(item)
                          soundEffects.playUiClick()
                          void copyTextSafely(url).then((ok) => {
                            if (!ok) return
                            setCopiedShelfId(item.id)
                            if (copiedTimerRef.current !== null) {
                              window.clearTimeout(copiedTimerRef.current)
                            }
                            copiedTimerRef.current = window.setTimeout(() => {
                              setCopiedShelfId(null)
                              copiedTimerRef.current = null
                            }, 1800)
                          })
                        }}
                        className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 rounded-lg bg-[#21201d] hover:bg-[#302e2b] border border-[#4a4742] text-xs font-semibold text-stone-200 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        {copiedShelfId === item.id ? 'Copied' : 'Share'}
                      </button>
                      {item.id.startsWith('custom-') && onDeleteBlueprint && (
                        <button
                          type="button"
                          title="Delete custom blueprint"
                          onClick={() => {
                            soundEffects.playUiClick()
                            onDeleteBlueprint(item.id)
                          }}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-lg bg-[#21201d] hover:bg-rose-500/20 border border-[#4a4742] text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
