import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { fireConfetti, clearConfetti } from '../utils/celebration'
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Lock,
  MessageSquare,
  Pointer,
  RefreshCw,
  RotateCcw,
  Target,
  Undo2,
  Users,
  Wand2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { ChessBoardView } from '../components/ChessBoardView'
import { ViewModeToggle } from '../components/ViewModeToggle'
import { getBoardTheme, getPieceSkin } from '../config/cosmetics'
import { generateBlueprint } from '../engine/blueprintGenerator'
import { getNextGuidedHint, getPieceMovementGuide } from '../engine/hintAndBot'
import { checkTargetFeasibility, evaluateTargetMatch } from '../engine/scoringAndFeasibility'
import { getCoopRoleForElo } from '../services/eloSyncService'
import {
  createMultiplayerRoom,
  joinMultiplayerRoom,
  subscribeToMultiplayerRoom,
  updateMultiplayerRoom,
} from '../services/multiplayerRoomService'
import type {
  BoardThemeId,
  BoardViewMode,
  CoopDifficulty,
  MentorPing,
  MultiplayerRoomState,
  PieceSkinId,
  PlayerProfile,
  TargetMode,
  VfxId,
} from '../types/game'

interface CoopArenaViewProps {
  profile: PlayerProfile
  skinId: PieceSkinId
  boardThemeId: BoardThemeId
  vfxId: VfxId
  viewMode: BoardViewMode
  onChangeViewMode: (mode: BoardViewMode) => void
  onToggleGhostDefault: (val: boolean) => void
  onCoopCompleted: (coinReward: number, karmaReward: number) => void
}

type PartnerMode = 'learner-ai' | 'mentor-ai' | 'room'
type CoopPlyDepth = 4 | 6 | 8

const COOP_PLY_OPTIONS: CoopPlyDepth[] = [4, 6, 8]

const QUICK_MENTOR_CHATS = [
  'Open the center pawn!',
  'Jump your Knight out!',
  'Develop the Bishop!',
  'Great teamwork move!',
]

export function CoopArenaView({
  profile,
  skinId,
  boardThemeId,
  vfxId,
  viewMode,
  onChangeViewMode,
  onToggleGhostDefault,
  onCoopCompleted,
}: CoopArenaViewProps) {
  const [difficulty, setDifficulty] = useState<CoopDifficulty>('easy')
  const [partnerMode, setPartnerMode] = useState<PartnerMode>('learner-ai')
  const [targetMode, setTargetMode] = useState<TargetMode>('spotlight')
  const [plyCount, setPlyCount] = useState<CoopPlyDepth>(6)
  const [seedIndex, setSeedIndex] = useState(1)
  const [showGhostOverlay, setShowGhostOverlay] = useState(profile.ghostOverlayDefault)
  const [mobilePeekOpen, setMobilePeekOpen] = useState(false)

  const [fen, setFen] = useState<string>(() => new Chess().fen())
  const [fenHistory, setFenHistory] = useState<string[]>(() => [new Chess().fen()])
  const [sanHistory, setSanHistory] = useState<string[]>([])
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null)
  const [selectedPiece, setSelectedPiece] = useState<PieceSymbol | null>(null)
  const [mentorPing, setMentorPing] = useState<MentorPing | null>(null)
  const [chatLog, setChatLog] = useState<Array<{ sender: string; text: string }>>([])
  const [solved, setSolved] = useState(false)
  const [deadEndReason, setDeadEndReason] = useState<string | null>(null)
  const [nudge, setNudge] = useState<string | null>(null)

  const [roomState, setRoomState] = useState<MultiplayerRoomState | null>(null)
  const [joinCodeInput, setJoinCodeInput] = useState('')
  const [myRoomSide, setMyRoomSide] = useState<Color>('w')

  const aiTimerRef = useRef<number | null>(null)
  const mentorPingRef = useRef<MentorPing | null>(null)
  const solvedRef = useRef(false)
  const deadEndRef = useRef<string | null>(null)
  const coopRole = getCoopRoleForElo(profile.competitiveElo)

  useEffect(() => {
    mentorPingRef.current = mentorPing
  }, [mentorPing])

  useEffect(() => {
    solvedRef.current = solved
  }, [solved])

  useEffect(() => {
    deadEndRef.current = deadEndReason
  }, [deadEndReason])

  const activeSeed = roomState ? roomState.seed : `coop-${seedIndex}`
  const activeDifficulty = roomState?.coopDifficulty ?? difficulty
  const activeTargetMode = roomState ? roomState.targetMode : targetMode
  const activePlyCount = roomState ? roomState.plyCount : plyCount

  const puzzle = useMemo(
    () =>
      generateBlueprint({
        seed: activeSeed,
        plyCount: activePlyCount,
        targetMode: activeTargetMode,
        forgiving: true,
        subtitle: '2-Player Shared Board Co-op · White & Black Build Together',
      }),
    [activeSeed, activePlyCount, activeTargetMode]
  )

  const chess = useMemo(() => new Chess(fen), [fen])
  const targetChess = useMemo(() => new Chess(puzzle.targetFen), [puzzle.targetFen])
  const matchEval = useMemo(
    () => evaluateTargetMatch(chess, puzzle.targetFen, puzzle.targetMode, puzzle.targetSpecs),
    [chess, puzzle]
  )

  const mySide: Color = partnerMode === 'room' ? myRoomSide : 'w'
  const partnerSide: Color = mySide === 'w' ? 'b' : 'w'
  const isSilentHard = activeDifficulty === 'hard'
  const canUsePracticeHelper = !isSilentHard && partnerMode !== 'room'
  const canRewind = partnerMode !== 'room' && sanHistory.length > 0 && !solved
  const isBoardHalted = solved || Boolean(deadEndReason)

  const partnerSkinId: PieceSkinId = useMemo(() => {
    if (partnerMode === 'room' && roomState) {
      const other = Object.values(roomState.players).find((p) => p.uid !== profile.uid)
      if (other?.equippedSkin) return other.equippedSkin
      return skinId === 'sakura' ? 'obsidian-gold' : 'sakura'
    }
    if (partnerMode === 'learner-ai') {
      return skinId === 'sensei-jade' ? 'obsidian-gold' : 'sensei-jade'
    }
    return skinId === 'blueprint' ? 'neon' : 'blueprint'
  }, [partnerMode, roomState, profile.uid, skinId])

  const coopWhiteSkin: PieceSkinId = mySide === 'w' ? skinId : partnerSkinId
  const coopBlackSkin: PieceSkinId = mySide === 'b' ? skinId : partnerSkinId
  const boardSizeClass =
    viewMode === '3d'
      ? 'w-full max-w-[780px]'
      : 'w-full max-w-[min(660px,calc(100vh-11rem))]'
  const [copiedCode, setCopiedCode] = useState(false)
  const karmaReward = isSilentHard ? 75 : 40
  const coinReward = isSilentHard ? 130 : 80

  const detectDeadEnd = (position: Chess): string | null => {
    if (position.isCheckmate()) {
      return 'Checkmate ended the shared board before the cooperative blueprint was completed.'
    }
    if (position.isStalemate()) {
      return 'Stalemate! Neither side has a legal move left to finish the blueprint.'
    }
    if (position.isDraw()) {
      return 'The game ended in a draw before the cooperative blueprint was completed.'
    }
    const feas = checkTargetFeasibility(
      position,
      puzzle.targetMode,
      puzzle.targetSpecs,
      puzzle.targetFen
    )
    if (!feas.feasible) {
      return `Blueprint dead-end: ${feas.reason ?? 'A required piece can no longer reach its target square.'}`
    }
    return null
  }

  const resetCoopBoard = (playClickSound = false) => {
    clearConfetti()
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current)
    if (playClickSound) soundEffects.playUiClick()
    const startFen = new Chess().fen()
    setFen(startFen)
    setFenHistory([startFen])
    setSanHistory([])
    setLastMove(null)
    setMentorPing(null)
    setSolved(false)
    setDeadEndReason(null)
    setNudge(null)

    if (partnerMode === 'room' && roomState) {
      void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
        ...prev,
        sharedFen: startFen,
        sharedSanHistory: [],
        mentorPing: null,
      }))
      return
    }

    setChatLog(
      isSilentHard
        ? []
        : [
            {
              sender: partnerMode === 'learner-ai' ? 'GM_Aria (2180)' : 'System',
              text:
                partnerMode === 'learner-ai'
                  ? 'Welcome! I am playing Black as your Mentor. Follow the glowing suggestion to build our opening!'
                  : 'You are the High-Elo Mentor (White). Send board pings or coaching tips to guide Rookie_Sam (Black)!',
            },
          ]
    )
  }

  useEffect(() => {
    if (partnerMode !== 'room') {
      resetCoopBoard(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle.id, activePlyCount, difficulty, partnerMode])

  // Clear pings/chat instantly if switched to Hard Silent Telepathy
  useEffect(() => {
    if (isSilentHard) {
      setMentorPing(null)
      setChatLog([])
    }
  }, [isSilentHard])

  // Subscribe to Live 2P Co-op Room
  useEffect(() => {
    if (!roomState?.roomCode) return
    return subscribeToMultiplayerRoom(roomState.roomCode, (updated) => {
      setRoomState(updated)
      const nextSanList = updated.sharedSanHistory ?? []
      if (updated.sharedFen) {
        setFen(updated.sharedFen)
        if (nextSanList.length === 0) {
          setFenHistory([updated.sharedFen])
          setLastMove(null)
          setSolved(false)
          setDeadEndReason(null)
          setNudge(null)
        } else {
          const syncedChess = new Chess(updated.sharedFen)
          const syncedEval = evaluateTargetMatch(
            syncedChess,
            puzzle.targetFen,
            puzzle.targetMode,
            puzzle.targetSpecs
          )
          if (syncedEval.isComplete && !solvedRef.current) {
            setSolved(true)
            setDeadEndReason(null)
            soundEffects.playVictory()
            fireConfetti({ particleCount: 70, spread: 75, y: 0.6 })
            onCoopCompleted(coinReward, karmaReward)
          } else if (!syncedEval.isComplete) {
            const dead = detectDeadEnd(syncedChess)
            if (dead && !deadEndRef.current) {
              setDeadEndReason(dead)
              soundEffects.playDefeat()
            } else if (!dead) {
              setDeadEndReason(null)
            }
          }
        }
      }
      if (updated.sharedSanHistory) setSanHistory(updated.sharedSanHistory)
      if (updated.coopDifficulty === 'hard') {
        setMentorPing(null)
        setChatLog([])
      } else {
        setMentorPing(updated.mentorPing ?? null)
        setChatLog((updated.chatMessages ?? []).map((m) => ({ sender: m.sender, text: m.text })))
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomState?.roomCode, puzzle.id])

  const applySharedMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (solved || deadEndReason) return
    const next = new Chess(fen)
    let moved = null
    try {
      moved = next.move({ from, to, promotion })
    } catch {
      return
    }
    if (!moved) return

    const nextSan = [...sanHistory, moved.san]
    const nextFen = next.fen()
    const isCastle = moved.flags.includes('k') || moved.flags.includes('q')
    const isPromotion = Boolean(moved.promotion)

    setFen(nextFen)
    setFenHistory((prev) => [...prev, nextFen])
    setSanHistory(nextSan)
    setLastMove({ from: moved.from, to: moved.to })
    setMentorPing(null)
    setNudge(null)

    if (partnerMode === 'room' && roomState) {
      void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
        ...prev,
        sharedFen: nextFen,
        sharedSanHistory: nextSan,
        mentorPing: null,
      }))
    }

    const ev = evaluateTargetMatch(next, puzzle.targetFen, puzzle.targetMode, puzzle.targetSpecs)
    if (ev.isComplete) {
      setSolved(true)
      setDeadEndReason(null)
      soundEffects.playVictory()
      fireConfetti({ particleCount: 70, spread: 75, y: 0.6 })
      onCoopCompleted(coinReward, karmaReward)
      return
    }

    const dead = detectDeadEnd(next)
    if (dead) {
      setDeadEndReason(dead)
      soundEffects.playDefeat()
      return
    }

    const targetLockedIn = ev.matchedCount > matchEval.matchedCount
    if (next.inCheck()) {
      soundEffects.playCheck()
    } else if (isPromotion) {
      soundEffects.playPromote()
    } else if (isCastle) {
      soundEffects.playCastle()
    } else if (targetLockedIn) {
      soundEffects.playSnapMatch()
    } else if (moved.captured) {
      soundEffects.playCapture()
    } else {
      soundEffects.playMove()
    }

    if (targetLockedIn && (next.inCheck() || isPromotion || isCastle)) {
      soundEffects.playSnapMatch()
    }
  }

  const handleRewindStep = () => {
    if (!canRewind) return
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current)
    soundEffects.playUiClick()

    // Rewind back to the player's own turn cleanly (2 plies if AI already replied, else 1 ply)
    const pliesToPop = chess.turn() === mySide && sanHistory.length >= 2 ? 2 : 1
    const targetLen = Math.max(0, sanHistory.length - pliesToPop)
    const nextSan = sanHistory.slice(0, targetLen)
    const nextFenHistory = fenHistory.slice(0, targetLen + 1)
    const restoredFen = nextFenHistory[nextFenHistory.length - 1] ?? new Chess().fen()

    setFen(restoredFen)
    setFenHistory(nextFenHistory.length > 0 ? nextFenHistory : [restoredFen])
    setSanHistory(nextSan)
    setLastMove(null)
    setDeadEndReason(null)
    setMentorPing(null)
    setNudge(
      pliesToPop === 2
        ? 'Rewound your last turn (and partner reply) — try a different cooperative move!'
        : 'Rewound 1 ply — try a different move!'
    )
  }

  // Easy Mentor AI Guidance on User's Turn (GM_Aria pings best White move)
  useEffect(() => {
    if (
      solved ||
      deadEndReason ||
      isSilentHard ||
      partnerMode !== 'learner-ai' ||
      chess.turn() !== 'w'
    ) {
      return
    }
    const hint = getNextGuidedHint(chess, puzzle, sanHistory)
    if (hint && !hint.recommendRewind) {
      setMentorPing({
        from: hint.from,
        to: hint.to,
        message: hint.reason,
        timestamp: Date.now(),
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, solved, deadEndReason, isSilentHard, partnerMode])

  // Helper to choose a natural Rookie_Sam move when unpinged in Easy mode so Mentor pings genuinely help
  const chooseRookieNaturalMove = (
    currentChess: Chess,
    optimalFrom?: Square,
    optimalTo?: Square
  ): Move | null => {
    const legal = currentChess.moves({ verbose: true })
    if (legal.length === 0) return null

    const safeAlternatives = legal.filter((m) => {
      if (optimalFrom && optimalTo && m.from === optimalFrom && m.to === optimalTo) return false
      const probe = new Chess(currentChess.fen())
      probe.move(m)
      if (probe.isCheckmate() || probe.isStalemate() || probe.isDraw()) return false
      return checkTargetFeasibility(
        probe,
        puzzle.targetMode,
        puzzle.targetSpecs,
        puzzle.targetFen
      ).feasible
    })

    if (safeAlternatives.length === 0) return null
    // Prefer gentle knight/bishop/center-pawn moves so it feels like a real 680-Elo learner
    const developing = safeAlternatives.filter(
      (m) => m.piece === 'n' || m.piece === 'b' || (m.piece === 'p' && !m.captured)
    )
    const pool = developing.length > 0 ? developing : safeAlternatives
    const pickIdx = (sanHistory.length * 3 + seedIndex) % pool.length
    return pool[pickIdx]
  }

  // AI Partner Turn Execution (Black)
  useEffect(() => {
    if (solved || deadEndReason || partnerMode === 'room' || chess.turn() !== partnerSide) return
    const thinkDelayMs = partnerMode === 'mentor-ai' ? 1100 : 520

    aiTimerRef.current = window.setTimeout(() => {
      const activePing = mentorPingRef.current

      // If High-Elo Mentor pinged a legal move in Easy mode, Rookie_Sam follows it!
      if (!isSilentHard && partnerMode === 'mentor-ai' && activePing) {
        const legal = chess.moves({ verbose: true })
        const pinged = legal.find(
          (m) => m.from === activePing.from && m.to === activePing.to
        )
        if (pinged) {
          applySharedMove(pinged.from, pinged.to, pinged.promotion)
          setChatLog((prev) => [
            ...prev.slice(-6),
            { sender: 'Rookie_Sam (680)', text: `Got it! Moving ${pinged.san} just like you showed.` },
          ])
          return
        }
      }

      const best = getNextGuidedHint(chess, puzzle, sanHistory)

      // In Easy Mentor mode, if the Mentor did NOT ping Rookie_Sam, Rookie_Sam occasionally hesitates & tries an imprecise developing move
      if (
        !isSilentHard &&
        partnerMode === 'mentor-ai' &&
        !activePing &&
        (sanHistory.length + seedIndex) % 2 === 1
      ) {
        const rookieMove = chooseRookieNaturalMove(chess, best?.from, best?.to)
        if (rookieMove) {
          applySharedMove(rookieMove.from, rookieMove.to, rookieMove.promotion)
          setChatLog((prev) => [
            ...prev.slice(-6),
            {
              sender: 'Rookie_Sam (680)',
              text: `Hmm, I wasn't sure without a ping — trying ${rookieMove.san}! Ping me a move next turn?`,
            },
          ])
          return
        }
      }

      if (best && !best.recommendRewind) {
        applySharedMove(best.from, best.to)
        if (!isSilentHard && partnerMode === 'mentor-ai') {
          setChatLog((prev) => [
            ...prev.slice(-6),
            {
              sender: 'Rookie_Sam (680)',
              text: `I think ${best.moveSan} moves us closer to the blueprint!`,
            },
          ])
        }
      } else {
        const legal = chess.moves({ verbose: true })
        if (legal.length > 0) {
          applySharedMove(legal[0].from, legal[0].to, legal[0].promotion)
        }
      }
    }, thinkDelayMs)

    return () => {
      if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, solved, deadEndReason, partnerMode, partnerSide, isSilentHard])

  const handlePlaytestStep = () => {
    if (solved || deadEndReason || !canUsePracticeHelper) return
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current)
    const best = getNextGuidedHint(chess, puzzle, sanHistory)
    if (best && !best.recommendRewind) {
      applySharedMove(best.from, best.to)
      return
    }
    const legal = chess.moves({ verbose: true })
    if (legal.length > 0) {
      applySharedMove(legal[0].from, legal[0].to, legal[0].promotion)
    }
  }

  const handlePingForPartner = () => {
    if (isSilentHard || isBoardHalted) return
    // Compute the best upcoming partner move (either right now if partner's turn, or after 1 sample White step)
    const evalChess = new Chess(fen)
    const evalSans = [...sanHistory]
    if (evalChess.turn() === mySide) {
      const myHint = getNextGuidedHint(evalChess, puzzle, evalSans)
      if (myHint && !myHint.recommendRewind) {
        const moved = evalChess.move({ from: myHint.from, to: myHint.to })
        if (moved) evalSans.push(moved.san)
      }
    }
    const partnerHint = getNextGuidedHint(evalChess, puzzle, evalSans)
    if (partnerHint && !partnerHint.recommendRewind) {
      soundEffects.playSnapMatch()
      const partnerLabel = partnerSide === 'b' ? 'Black' : 'White'
      const ping: MentorPing = {
        from: partnerHint.from,
        to: partnerHint.to,
        message: `Mentor suggests ${partnerLabel} move ${partnerHint.from} → ${partnerHint.to}!`,
        timestamp: Date.now(),
      }
      setMentorPing(ping)
      setChatLog((prev) => [...prev.slice(-6), { sender: 'You (Mentor)', text: ping.message }])
      if (partnerMode === 'room' && roomState) {
        void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
          ...prev,
          mentorPing: ping,
          chatMessages: [...(prev.chatMessages ?? []), { sender: profile.displayName, text: ping.message, ts: Date.now() }],
        }))
      }
    } else {
      soundEffects.playBlocked()
      setNudge('No direct partner suggestion available — try Rewind or Reset if blocked.')
    }
  }

  const handleSendQuickChat = (text: string) => {
    if (isSilentHard) return
    soundEffects.playUiClick()
    setChatLog((prev) => [...prev.slice(-6), { sender: `${profile.displayName} (Mentor)`, text }])
    if (partnerMode === 'room' && roomState) {
      void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
        ...prev,
        chatMessages: [...(prev.chatMessages ?? []), { sender: profile.displayName, text, ts: Date.now() }],
      }))
    }
  }

  const handleCreateCoopRoom = async () => {
    soundEffects.playUiClick()
    const startFen = new Chess().fen()
    const created = await createMultiplayerRoom({
      mode: 'coop',
      seed: `coop-${seedIndex}-${Date.now()}`,
      plyCount,
      targetMode,
      coopDifficulty: difficulty,
      sharedFen: startFen,
      sharedSanHistory: [],
      mentorPing: null,
      chatMessages: [],
      players: {
        [profile.uid]: {
          uid: profile.uid,
          name: profile.displayName,
          elo: profile.competitiveElo,
          side: 'w',
          equippedSkin: skinId,
          matchedCount: 0,
          totalCount: puzzle.targetSpecs.length,
          proximityPoints: 0,
          moves: 0,
        },
      },
    })
    setPartnerMode('room')
    setMyRoomSide('w')
    setRoomState(created)
    setFen(startFen)
    setFenHistory([startFen])
    setSanHistory([])
    setSolved(false)
    setDeadEndReason(null)
    setLastMove(null)
  }

  const handleJoinCoopRoom = async () => {
    const joined = await joinMultiplayerRoom(joinCodeInput, {
      uid: profile.uid,
      name: profile.displayName,
      elo: profile.competitiveElo,
      side: 'b',
      equippedSkin: skinId,
    })
    if (!joined || joined.mode !== 'coop') {
      soundEffects.playBlocked()
      setNudge(`No active 2P Co-op room found for "${joinCodeInput.trim().toUpperCase()}".`)
      return
    }
    soundEffects.playUiClick()
    setPartnerMode('room')
    setMyRoomSide('b')
    setRoomState(joined)
    const startFen = joined.sharedFen ?? new Chess().fen()
    setFen(startFen)
    setFenHistory([startFen])
    setSanHistory(joined.sharedSanHistory ?? [])
    setSolved(false)
    setDeadEndReason(null)
    setLastMove(null)
  }

  const isPartnerThinking =
    chess.turn() === partnerSide && !isBoardHalted && partnerMode !== 'room'

  return (
    <div className="space-y-4">
      {/* Co-op Header */}
      <div className="rc-card p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-white">
                  2-Player Shared Co-op · Mentor &amp; Silent Telepathy
                </h2>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${coopRole.badgeClass}`}>
                  Your Role: {coopRole.role} ({profile.competitiveElo})
                </span>
              </div>
              <p className="text-xs text-stone-400">
                One shared board! White and Black cooperate to reconstruct the Real-Chess Blueprint together.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Easy vs Hard Silent Telepathy Toggle (flex-wrap so it never overflows 375px) */}
            <ViewModeToggle value={viewMode} onChange={onChangeViewMode} size="sm" />

            <div className="flex flex-wrap rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38] gap-0.5 max-w-full">
              <button
                type="button"
                disabled={Boolean(roomState)}
                onClick={() => {
                  soundEffects.playUiClick()
                  setDifficulty('easy')
                }}
                className={`px-3 min-h-[40px] rounded-md text-xs font-bold cursor-pointer disabled:opacity-60 ${
                  activeDifficulty === 'easy'
                    ? 'bg-[#81b64c] text-white'
                    : 'text-stone-300'
                }`}
              >
                Easy · Mentor Guide
              </button>
              <button
                type="button"
                disabled={Boolean(roomState)}
                onClick={() => {
                  soundEffects.playUiClick()
                  setDifficulty('hard')
                }}
                className={`inline-flex items-center justify-center gap-1 px-3 min-h-[40px] rounded-md text-xs font-bold cursor-pointer disabled:opacity-60 ${
                  activeDifficulty === 'hard'
                    ? 'bg-rose-600 text-white'
                    : 'text-stone-300'
                }`}
              >
                <Lock className="w-3 h-3" /> Hard · Silent Telepathy
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                const next = !showGhostOverlay
                setShowGhostOverlay(next)
                onToggleGhostDefault(next)
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
                showGhostOverlay
                  ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                  : 'bg-[#21201d] text-stone-300 border-[#3d3b38]'
              }`}
            >
              {showGhostOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              Ghost: {showGhostOverlay ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setSeedIndex((s) => s + 1)
              }}
              className="chess-btn-primary inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg text-xs cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> New Co-op
            </button>
          </div>
        </div>

        {/* Partner Pairing & Depth Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#3d3b38] text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setPartnerMode('learner-ai')
                setRoomState(null)
              }}
              className={`px-3 min-h-[40px] rounded-lg font-bold border cursor-pointer ${
                partnerMode === 'learner-ai'
                  ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#a3d160]'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
              }`}
            >
              You (White) + AI Mentor GM_Aria (2180)
            </button>
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setPartnerMode('mentor-ai')
                setRoomState(null)
              }}
              className={`px-3 min-h-[40px] rounded-lg font-bold border cursor-pointer ${
                partnerMode === 'mentor-ai'
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
              }`}
            >
              You (Mentor) + AI Rookie_Sam (680)
            </button>
            <button
              type="button"
              onClick={() => void handleCreateCoopRoom()}
              className={`px-3 min-h-[40px] rounded-lg font-bold border cursor-pointer ${
                partnerMode === 'room'
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
              }`}
            >
              Create Live 2P Room
            </button>
            {roomState && (
              <span className="inline-flex items-center gap-1.5 px-2.5 min-h-[40px] rounded-lg bg-[#21201d] border border-sky-500/40 font-mono text-sky-300 font-bold">
                {roomState.roomCode}
                <button
                  type="button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    void navigator.clipboard?.writeText(roomState.roomCode)
                    setCopiedCode(true)
                    setTimeout(() => setCopiedCode(false), 1800)
                  }}
                  aria-label="Copy co-op room code"
                  className="inline-flex items-center gap-1 cursor-pointer text-[10px] px-1.5 py-1 rounded hover:bg-sky-500/15"
                >
                  <Copy className="w-3 h-3" />
                  {copiedCode && <span>Copied!</span>}
                </button>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Ply Depth Selector (4 · 6 · 8 moves) */}
            <div
              data-testid="coop-ply-selector"
              className="flex flex-wrap items-center rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38] gap-0.5"
              role="group"
              aria-label="Blueprint depth in moves"
            >
              <span className="px-2 text-[11px] font-semibold text-stone-400">Depth:</span>
              {COOP_PLY_OPTIONS.map((depth) => (
                <button
                  key={depth}
                  type="button"
                  disabled={Boolean(roomState)}
                  onClick={() => {
                    soundEffects.playUiClick()
                    setPlyCount(depth)
                  }}
                  className={`px-2.5 min-h-[36px] rounded-md text-xs font-bold cursor-pointer disabled:opacity-55 ${
                    activePlyCount === depth
                      ? 'bg-[#81b64c] text-white'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  {depth}m
                </button>
              ))}
            </div>

            <select
              value={targetMode}
              disabled={Boolean(roomState)}
              onChange={(e) => {
                soundEffects.playUiClick()
                setTargetMode(e.target.value as TargetMode)
              }}
              aria-label="Co-op target rule"
              className="px-2.5 min-h-[40px] max-w-full rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs font-bold text-stone-200"
            >
              <option value="spotlight">Spotlight Pieces</option>
              <option value="lit-cells">Lit Cells</option>
              <option value="full-board">Full Blueprint</option>
            </select>
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value)}
              placeholder="Join RC-XXXX"
              className="w-28 min-h-[40px] px-2.5 rounded-lg bg-[#21201d] border border-[#4a4742] font-mono text-xs text-white uppercase"
            />
            <button
              type="button"
              onClick={() => void handleJoinCoopRoom()}
              className="px-3 min-h-[40px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] font-bold text-stone-200 cursor-pointer"
            >
              Join
            </button>
          </div>
        </div>
      </div>

      {/* Solved Banner */}
      {solved && (
        <div
          data-testid="coop-solved-banner"
          className="rounded-xl bg-[#302e2b] border-2 border-[#81b64c] p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <CheckCircle2 className="w-7 h-7 text-[#a3d160] shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-extrabold text-white">
                Co-op Blueprint Complete! ({sanHistory.length} shared moves)
              </div>
              <div className="text-xs text-stone-300">
                Earned +{coinReward} Blueprint Coins &amp; +{karmaReward} Mentor Karma!
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEffects.playUiClick()
              setSeedIndex((s) => s + 1)
            }}
            className="chess-btn-primary px-4 min-h-[40px] rounded-lg text-xs cursor-pointer"
          >
            Next Co-op Blueprint
          </button>
        </div>
      )}

      {/* Dead-End / Checkmate / Stalemate Retry Banner */}
      {deadEndReason && !solved && (
        <div
          data-testid="coop-deadend-banner"
          className="rounded-xl bg-[#302e2b] border-2 border-rose-500 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle className="w-7 h-7 text-rose-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-extrabold text-white">
                Shared Board Stalled — Try Again!
              </div>
              <div className="text-xs text-rose-100/90">{deadEndReason}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canRewind && (
              <button
                type="button"
                onClick={handleRewindStep}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-xs font-bold text-amber-100 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" /> Rewind Turn
              </button>
            )}
            <button
              type="button"
              onClick={() => resetCoopBoard(true)}
              className="chess-btn-primary inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-lg text-xs cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Retry Blueprint
            </button>
          </div>
        </div>
      )}

      {/* Main Shared Board + Target & Comms Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 flex flex-col items-center gap-2">
          {/* Mobile Collapsible "Peek Target Board" Bar (< lg) directly above the Play Board */}
          <div className={`${boardSizeClass} lg:hidden rounded-xl bg-[#21201d] border border-[#3d3b38] overflow-hidden`}>
            <button
              type="button"
              data-testid="coop-mobile-peek-toggle"
              onClick={() => {
                soundEffects.playUiClick()
                setMobilePeekOpen((v) => !v)
              }}
              aria-expanded={mobilePeekOpen}
              className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold text-white cursor-pointer hover:bg-[#2a2825]"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Target className="w-4 h-4 text-[#a3d160] shrink-0" />
                <span className="truncate">Peek Target Board</span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="font-mono text-[11px] text-[#a3d160]">
                  {matchEval.matchedCount}/{matchEval.totalCount} · {matchEval.proximityPoints} pts
                </span>
                {mobilePeekOpen ? (
                  <ChevronUp className="w-4 h-4 text-stone-300" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-stone-300" />
                )}
              </span>
            </button>

            {mobilePeekOpen && (
              <div
                data-testid="coop-mobile-peek-panel"
                className="px-3 pb-3 pt-1 border-t border-[#3d3b38] flex flex-col items-center gap-2 bg-[#1a1917]"
              >
                <div className="w-full flex items-center justify-between gap-2 text-[11px] text-stone-300">
                  <span className="font-bold text-white truncate">{puzzle.title}</span>
                  <span className="font-mono text-stone-400 shrink-0">{activePlyCount} ply</span>
                </div>
                <ChessBoardView
                  chess={targetChess}
                  interactive={false}
                  orientation={mySide}
                  skinId={skinId}
                  whiteSkinId={coopWhiteSkin}
                  blackSkinId={coopBlackSkin}
                  boardThemeId={boardThemeId}
                  vfxId={vfxId}
                  viewMode={viewMode}
                  flatIn3D={true}
                  highlightSpecsOnly={true}
                  targetMode={puzzle.targetMode}
                  targetSpecs={puzzle.targetSpecs}
                  matchedSquares={matchEval.matchedSquares}
                  sizeClass="w-full max-w-[260px]"
                />
              </div>
            )}
          </div>

          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs`}>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-bold text-stone-200">
                {partnerSide === 'b'
                  ? partnerMode === 'learner-ai'
                    ? 'Partner (Black): GM_Aria · 2180 Elo'
                    : partnerMode === 'mentor-ai'
                      ? 'Partner (Black): Rookie_Sam · 680 Elo'
                      : 'Partner (Black): Live Player'
                  : 'Partner (White): Live Host'}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200">
                Pieces: {getPieceSkin(partnerSkinId).name}
              </span>
            </div>
            {chess.turn() === partnerSide && !isBoardHalted && (
              <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold">
                {isPartnerThinking ? 'Partner Thinking…' : 'Partner Turn'}
              </span>
            )}
          </div>

          <ChessBoardView
            chess={chess}
            interactive={!isBoardHalted && chess.turn() === mySide}
            orientation={mySide}
            skinId={skinId}
            whiteSkinId={coopWhiteSkin}
            blackSkinId={coopBlackSkin}
            boardThemeId={boardThemeId}
            vfxId={vfxId}
            viewMode={viewMode}
            showGhostOverlay={showGhostOverlay}
            targetMode={puzzle.targetMode}
            targetSpecs={puzzle.targetSpecs}
            matchedSquares={matchEval.matchedSquares}
            hintSquares={
              !isSilentHard && mentorPing
                ? { from: mentorPing.from, to: mentorPing.to }
                : null
            }
            lastMove={lastMove}
            onSelectPiece={(p) => setSelectedPiece(p)}
            onAttemptMove={(from, to, promo) => applySharedMove(from, to, promo)}
            onNudge={(msg) => setNudge(msg)}
            sizeClass={boardSizeClass}
          />

          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs`}>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-bold text-white">
                You ({mySide === 'w' ? 'White' : 'Black'}): {profile.displayName}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#81b64c]/15 border border-[#81b64c]/40 text-[#a3d160]">
                Your Pieces: {getPieceSkin(skinId).name} · Your Board:{' '}
                {getBoardTheme(boardThemeId).name}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {chess.inCheck() && !isBoardHalted && (
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                  IN CHECK
                </span>
              )}
              {chess.turn() === mySide && !isBoardHalted && (
                <span className="px-2 py-0.5 rounded bg-[#81b64c] text-white font-bold">
                  Your Turn
                </span>
              )}
            </div>
          </div>

          {/* Cooperative Controls Bar directly beneath the board */}
          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2`}>
            <div className="flex flex-wrap items-center gap-2">
              {canUsePracticeHelper ? (
                <button
                  type="button"
                  disabled={isBoardHalted}
                  onClick={handlePlaytestStep}
                  className="chess-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] rounded-lg disabled:opacity-40 text-xs cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Easy Practice · Play 1 Step
                </button>
              ) : (
                <span
                  data-testid="coop-authentic-badge"
                  className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-[#21201d] border border-[#3d3b38] text-[11px] font-semibold text-stone-300"
                >
                  <Lock className="w-3.5 h-3.5 text-rose-400" />
                  {isSilentHard
                    ? 'Silent Telepathy · Pure Play'
                    : 'Live 2P Room · Helpers Disabled'}
                </span>
              )}

              {partnerMode !== 'room' && (
                <button
                  type="button"
                  disabled={!canRewind}
                  onClick={handleRewindStep}
                  data-testid="coop-rewind-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Rewind
                </button>
              )}

              <button
                type="button"
                onClick={() => resetCoopBoard(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-stone-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
            </div>
            <span className="text-[11px] font-mono text-stone-400">
              Shared Moves: {sanHistory.length} · Par {activePlyCount}
            </span>
          </div>

          {selectedPiece && (
            <div className={`${boardSizeClass} rounded-lg bg-[#21201d] border border-sky-500/35 px-3 py-2 text-xs text-sky-100`}>
              {getPieceMovementGuide(selectedPiece)}
            </div>
          )}
          {nudge && (
            <div className={`${boardSizeClass} rounded-lg bg-[#302e2b] border border-[#4a4742] px-3 py-2 text-xs text-stone-200 break-words`}>
              {nudge}
            </div>
          )}
        </div>

        {/* Right Side: Pure Target Board + Mentor Comms / Silent Telepathy Lock */}
        <div className="lg:col-span-4 space-y-3">
          {/* Progress */}
          <div className="rc-card p-3.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-bold text-white">
                Shared Match: {matchEval.matchedCount} / {matchEval.totalCount}
              </span>
              <span className="font-mono font-bold text-[#a3d160]">
                {matchEval.proximityPoints} / 1000 pts
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#21201d] overflow-hidden">
              <div
                className="h-full bg-[#81b64c] transition-all duration-300"
                style={{ width: `${Math.round(matchEval.proximityRatio * 100)}%` }}
              />
            </div>
          </div>

          {/* Mentor Comms vs Silent Telepathy Lock */}
          {isSilentHard ? (
            <div
              data-testid="silent-telepathy-lock"
              className="rounded-xl bg-rose-950/35 border border-rose-500/40 p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-rose-200">
                <Lock className="w-4 h-4 text-rose-400 shrink-0" />
                SILENT TELEPATHY ACTIVE — Chat &amp; Pings Locked
              </div>
              <p className="text-xs text-rose-100/85 leading-relaxed">
                Zero communication allowed! Clear central lanes and maneuver pieces in a way that signals your partner purely through chess moves. Reward:{' '}
                <strong className="text-amber-300">+75 Mentor Karma</strong>!
              </p>
            </div>
          ) : (
            <div
              data-testid="mentor-comms-panel"
              className="rc-card p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                  <MessageSquare className="w-4 h-4 text-[#81b64c] shrink-0" />
                  Mentor Guidance &amp; Board Pings
                </div>
                <span className="text-[11px] font-bold text-emerald-300 inline-flex items-center gap-1 shrink-0">
                  <Award className="w-3.5 h-3.5" /> +{karmaReward} Karma
                </span>
              </div>

              {mentorPing && (
                <div className="rounded-lg bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-xs text-amber-100">
                  <strong>Active Ping ({mentorPing.from} → {mentorPing.to}):</strong>{' '}
                  {mentorPing.message}
                </div>
              )}

              <button
                type="button"
                disabled={isBoardHalted}
                onClick={handlePingForPartner}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-[#21201d] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-[#a3d160] disabled:opacity-40 cursor-pointer"
              >
                <Pointer className="w-3.5 h-3.5" /> Suggest &amp; Ping Next Partner Move
              </button>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_MENTOR_CHATS.map((msg) => (
                  <button
                    key={msg}
                    type="button"
                    onClick={() => handleSendQuickChat(msg)}
                    className="px-2.5 min-h-[36px] rounded bg-[#21201d] hover:bg-[#3d3b38] border border-[#3d3b38] text-[11px] text-stone-300 cursor-pointer"
                  >
                    {msg}
                  </button>
                ))}
              </div>

              {chatLog.length > 0 && (
                <div className="max-h-28 overflow-y-auto rounded-lg bg-[#21201d] border border-[#3d3b38] p-2.5 space-y-1 text-xs">
                  {chatLog.map((c, idx) => (
                    <div key={idx}>
                      <strong className="text-[#a3d160]">{c.sender}: </strong>
                      <span className="text-stone-200">{c.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Pure Target Reference */}
          <div className="rc-card p-3.5 flex flex-col items-center gap-2">
            <div className="w-full flex items-center justify-between text-xs gap-2">
              <span className="font-bold text-white truncate">{puzzle.title}</span>
              <ViewModeToggle value={viewMode} onChange={onChangeViewMode} size="sm" />
            </div>
            <ChessBoardView
              chess={targetChess}
              interactive={false}
              orientation={mySide}
              skinId={skinId}
              whiteSkinId={coopWhiteSkin}
              blackSkinId={coopBlackSkin}
              boardThemeId={boardThemeId}
              vfxId={vfxId}
              viewMode={viewMode}
              flatIn3D={true}
              highlightSpecsOnly={true}
              targetMode={puzzle.targetMode}
              targetSpecs={puzzle.targetSpecs}
              matchedSquares={matchEval.matchedSquares}
              sizeClass="w-full max-w-[300px]"
            />
          </div>
        </div>
      </div>
    </div>
  )
}
