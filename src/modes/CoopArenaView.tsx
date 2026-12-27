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
  Sparkles,
  Target,
  Undo2,
  Users,
  Wand2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { CapturedPiecesStrip } from '../components/CapturedPiecesStrip'
import { CharacterPortrait } from '../components/CharacterPortrait'
import {
  ChessBoardView,
  type LastMoveAnnotation,
  type PremoveEntry,
} from '../components/ChessBoardView'
import { ViewModeToggle } from '../components/ViewModeToggle'
import {
  getCharacter,
  pickCharacterLine,
  type CharacterExpression,
  type CharacterId,
} from '../data/characters'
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
import { copyTextSafely } from '../utils/clipboard'
import { haptics } from '../utils/haptics'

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

function getSynergyComboLabel(combo: number): string {
  if (combo >= 4) return `${combo}× Pure Harmony!`
  if (combo === 3) return '3× Telepathy Flow!'
  return `${combo}× In Sync!`
}

function buildCoopChess(sans: string[], fallbackFen?: string): Chess {
  const c = new Chess()
  let replayOk = true
  for (const san of sans) {
    try {
      c.move(san)
    } catch {
      replayOk = false
      break
    }
  }
  if (replayOk && (!fallbackFen || c.fen() === fallbackFen)) {
    return c
  }
  if (fallbackFen) {
    try {
      return new Chess(fallbackFen)
    } catch {
      return new Chess()
    }
  }
  return c
}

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
  const gmMark = useMemo(() => getCharacter('gm-mark'), [])
  const sam = useMemo(() => getCharacter('sam'), [])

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
  const [lastMoveAnnotation, setLastMoveAnnotation] = useState<LastMoveAnnotation | null>(null)
  const [premoveQueue, setPremoveQueue] = useState<PremoveEntry[]>([])
  const [selectedPiece, setSelectedPiece] = useState<PieceSymbol | null>(null)
  const [mentorPing, setMentorPing] = useState<MentorPing | null>(null)
  const [chatLog, setChatLog] = useState<Array<{ sender: string; text: string }>>([])
  const [solved, setSolved] = useState(false)
  const [deadEndReason, setDeadEndReason] = useState<string | null>(null)
  const [nudge, setNudge] = useState<string | null>(null)

  // Team Synergy Combo & Expressive Partner Reactions
  const [synergyCombo, setSynergyCombo] = useState(0)
  const [peakSynergy, setPeakSynergy] = useState(0)
  const [partnerReaction, setPartnerReaction] = useState<string>(() => gmMark.intro)
  const [partnerExpression, setPartnerExpression] = useState<CharacterExpression>('neutral')
  const movesSinceLockRef = useRef(0)

  const [roomState, setRoomState] = useState<MultiplayerRoomState | null>(null)
  const [joinCodeInput, setJoinCodeInput] = useState('')
  const [myRoomSide, setMyRoomSide] = useState<Color>('w')

  const aiTimerRef = useRef<number | null>(null)
  const premoveTimerRef = useRef<number | null>(null)
  const mentorPingRef = useRef<MentorPing | null>(null)
  const solvedRef = useRef(false)
  const deadEndRef = useRef<string | null>(null)
  const coopRole = getCoopRoleForElo(profile.competitiveElo)

  const cancelPremovesAndTimer = useCallback(() => {
    if (premoveTimerRef.current !== null) {
      window.clearTimeout(premoveTimerRef.current)
      premoveTimerRef.current = null
    }
    setPremoveQueue((prev) => (prev.length === 0 ? prev : []))
  }, [])

  const handleQueuePremove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      setPremoveQueue((prev) =>
        prev.length >= 5 ? prev : [...prev, { from, to, promotion }]
      )
    },
    []
  )

  const handleClearPremoves = useCallback(() => {
    cancelPremovesAndTimer()
  }, [cancelPremovesAndTimer])

  const buildCoopMoveAnnotation = (
    square: Square,
    beforeMatchedCount: number,
    afterMatchedCount: number
  ): LastMoveAnnotation => {
    if (afterMatchedCount > beforeMatchedCount) {
      return { square, badge: '!!', color: '#14b8a6' }
    }
    if (afterMatchedCount < beforeMatchedCount) {
      return { square, badge: '?!', color: '#f59e0b' }
    }
    return { square, badge: '✓', color: '#22c55e' }
  }

  const activePartnerId: CharacterId | null =
    partnerMode === 'learner-ai' ? 'gm-mark' : partnerMode === 'mentor-ai' ? 'sam' : null
  const activePartner = activePartnerId === 'gm-mark' ? gmMark : activePartnerId === 'sam' ? sam : null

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

  const chess = useMemo(() => buildCoopChess(sanHistory, fen), [sanHistory, fen])
  const targetChess = useMemo(() => new Chess(puzzle.targetFen), [puzzle.targetFen])
  const matchEval = useMemo(
    () => evaluateTargetMatch(chess, puzzle.targetFen, puzzle.targetMode, puzzle.targetSpecs),
    [chess, puzzle]
  )

  const resolvedRoomSide: Color =
    roomState?.players[profile.uid]?.side ?? myRoomSide
  const mySide: Color = partnerMode === 'room' ? resolvedRoomSide : 'w'
  const partnerSide: Color = mySide === 'w' ? 'b' : 'w'
  const isSilentHard = activeDifficulty === 'hard'
  const canUsePracticeHelper = !isSilentHard && partnerMode !== 'room'
  const canRewind = partnerMode !== 'room' && sanHistory.length > 0 && !solved
  const isBoardHalted = solved || Boolean(deadEndReason)
  const isLivePlayable = !isBoardHalted && !chess.isGameOver()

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
      : 'w-full max-w-[min(660px,calc(100dvh-11rem))]'
  const [copiedCode, setCopiedCode] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (aiTimerRef.current !== null) window.clearTimeout(aiTimerRef.current)
      if (premoveTimerRef.current !== null) window.clearTimeout(premoveTimerRef.current)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    }
  }, [])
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
    cancelPremovesAndTimer()
    if (playClickSound) soundEffects.playUiClick()
    const startFen = new Chess().fen()
    solvedRef.current = false
    deadEndRef.current = null
    mentorPingRef.current = null
    setFen(startFen)
    setFenHistory([startFen])
    setSanHistory([])
    setLastMove(null)
    setLastMoveAnnotation(null)
    setSelectedPiece(null)
    setMentorPing(null)
    setSolved(false)
    setDeadEndReason(null)
    setNudge(null)
    setSynergyCombo(0)
    setPeakSynergy(0)
    movesSinceLockRef.current = 0

    if (partnerMode === 'learner-ai') {
      setPartnerReaction(gmMark.intro)
      setPartnerExpression('neutral')
    } else if (partnerMode === 'mentor-ai') {
      setPartnerReaction(sam.intro)
      setPartnerExpression('neutral')
    }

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
              sender: partnerMode === 'learner-ai' ? gmMark.name : 'Table Note',
              text:
                partnerMode === 'learner-ai'
                  ? gmMark.intro
                  : `You’re coaching ${sam.name} (Black)! Send board pings or quick tips to guide every move.`,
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
      mentorPingRef.current = null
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
        let syncedChess: Chess
        try {
          syncedChess = buildCoopChess(nextSanList, updated.sharedFen)
        } catch {
          return
        }
        setFen(syncedChess.fen())
        if (nextSanList.length === 0) {
          cancelPremovesAndTimer()
          solvedRef.current = false
          deadEndRef.current = null
          setFenHistory([syncedChess.fen()])
          setLastMove(null)
          setLastMoveAnnotation(null)
          setSelectedPiece(null)
          setSolved(false)
          setDeadEndReason(null)
          setNudge(null)
          setSynergyCombo(0)
          movesSinceLockRef.current = 0
        } else {
          const syncedEval = evaluateTargetMatch(
            syncedChess,
            puzzle.targetFen,
            puzzle.targetMode,
            puzzle.targetSpecs
          )
          const verboseMoves = syncedChess.history({ verbose: true })
          if (verboseMoves.length > 0) {
            const lastVerbose = verboseMoves[verboseMoves.length - 1]
            const prevSynced = buildCoopChess(nextSanList.slice(0, -1))
            const prevSyncedEval = evaluateTargetMatch(
              prevSynced,
              puzzle.targetFen,
              puzzle.targetMode,
              puzzle.targetSpecs
            )
            setLastMove({ from: lastVerbose.from, to: lastVerbose.to })
            setLastMoveAnnotation(
              buildCoopMoveAnnotation(
                lastVerbose.to,
                prevSyncedEval.matchedCount,
                syncedEval.matchedCount
              )
            )
          }
          if (syncedEval.isComplete && !solvedRef.current) {
            solvedRef.current = true
            deadEndRef.current = null
            cancelPremovesAndTimer()
            setSolved(true)
            setDeadEndReason(null)
            soundEffects.playVictory()
            haptics.victory()
            fireConfetti({ particleCount: 70, spread: 75, y: 0.6 })
            onCoopCompleted(coinReward, karmaReward)
          } else if (!syncedEval.isComplete) {
            const dead = detectDeadEnd(syncedChess)
            if (dead && !deadEndRef.current) {
              deadEndRef.current = dead
              cancelPremovesAndTimer()
              setDeadEndReason(dead)
              setSynergyCombo(0)
              soundEffects.playDefeat()
            } else if (!dead) {
              deadEndRef.current = null
              setDeadEndReason(null)
            }
          }
        }
      }
      if (updated.sharedSanHistory) setSanHistory(updated.sharedSanHistory)
      if (updated.coopDifficulty === 'hard') {
        mentorPingRef.current = null
        setMentorPing(null)
        setChatLog([])
      } else {
        mentorPingRef.current = updated.mentorPing ?? null
        setMentorPing(updated.mentorPing ?? null)
        setChatLog((updated.chatMessages ?? []).map((m) => ({ sender: m.sender, text: m.text })))
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomState?.roomCode, puzzle.id])

  const applySharedMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (solvedRef.current || deadEndRef.current || solved || deadEndReason) return
    const next = buildCoopChess(sanHistory, fen)
    const beforeEval = evaluateTargetMatch(
      next,
      puzzle.targetFen,
      puzzle.targetMode,
      puzzle.targetSpecs
    )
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

    // Preserve a pre-pinged partner move after player's own turn if still legal for the partner
    const currentPing = mentorPingRef.current
    let nextPing: MentorPing | null = null
    if (currentPing && moved.color !== partnerSide) {
      const stillLegal = next
        .moves({ verbose: true })
        .some((m) => m.from === currentPing.from && m.to === currentPing.to)
      if (stillLegal) {
        nextPing = currentPing
      }
    }

    const ev = evaluateTargetMatch(next, puzzle.targetFen, puzzle.targetMode, puzzle.targetSpecs)
    if (ev.isComplete) {
      solvedRef.current = true
      deadEndRef.current = null
      cancelPremovesAndTimer()
    }

    const moveAnnotation = buildCoopMoveAnnotation(
      moved.to,
      beforeEval.matchedCount,
      ev.matchedCount
    )

    setFen(nextFen)
    setFenHistory((prev) => [...prev, nextFen])
    setSanHistory(nextSan)
    setLastMove({ from: moved.from, to: moved.to })
    setLastMoveAnnotation(moveAnnotation)
    mentorPingRef.current = nextPing
    setMentorPing(nextPing)
    setNudge(null)

    if (partnerMode === 'room' && roomState) {
      void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
        ...prev,
        sharedFen: nextFen,
        sharedSanHistory: nextSan,
        mentorPing: nextPing,
      }))
    }

    const targetLockedIn = ev.matchedCount > beforeEval.matchedCount

    // Team Synergy Combo climbs whenever White & Black lock targets cleanly together (with a 1-move setup bridge)
    let nextSynergy = synergyCombo
    if (targetLockedIn) {
      nextSynergy = synergyCombo + 1
      movesSinceLockRef.current = 0
      setSynergyCombo(nextSynergy)
      setPeakSynergy((prev) => Math.max(prev, nextSynergy))
    } else {
      movesSinceLockRef.current += 1
      if (movesSinceLockRef.current >= 2) {
        nextSynergy = 0
        setSynergyCombo(0)
      }
    }

    if (ev.isComplete) {
      setSolved(true)
      setDeadEndReason(null)
      if (activePartner) {
        setPartnerExpression('cheering')
        setPartnerReaction(pickCharacterLine(activePartner, 'onVictory', seedIndex + nextSan.length))
      }
      soundEffects.playVictory()
      haptics.victory()
      fireConfetti({ particleCount: 70, spread: 75, y: 0.6 })
      onCoopCompleted(coinReward, karmaReward)
      return
    }

    const dead = detectDeadEnd(next)
    if (dead) {
      deadEndRef.current = dead
      cancelPremovesAndTimer()
      setDeadEndReason(dead)
      setSynergyCombo(0)
      if (activePartner) {
        setPartnerExpression('neutral')
        setPartnerReaction(pickCharacterLine(activePartner, 'onDefeat', seedIndex + nextSan.length))
      }
      soundEffects.playDefeat()
      haptics.blocked()
      return
    }

    // Lively partner reaction lines & portrait expressions
    if (activePartner) {
      if (targetLockedIn) {
        setPartnerExpression(nextSynergy >= 3 ? 'cheering' : 'impressed')
        setPartnerReaction(pickCharacterLine(activePartner, 'onFlowStreak', seedIndex + nextSan.length))
      } else if (ev.totalCount - ev.matchedCount === 1) {
        setPartnerExpression('impressed')
        setPartnerReaction(pickCharacterLine(activePartner, 'onCloseCall', seedIndex + nextSan.length))
      } else if (moved.color === partnerSide) {
        setPartnerExpression('neutral')
        setPartnerReaction(pickCharacterLine(activePartner, 'onRivalCounter', seedIndex + nextSan.length))
      } else {
        setPartnerExpression('neutral')
        setPartnerReaction(pickCharacterLine(activePartner, 'onEncouragement', seedIndex + nextSan.length))
      }
    }

    if (next.inCheck()) {
      soundEffects.playCheck()
      haptics.capture()
    } else if (isPromotion) {
      soundEffects.playPromote()
      haptics.lockIn(2)
    } else if (isCastle) {
      soundEffects.playCastle()
      haptics.move()
    } else if (targetLockedIn) {
      soundEffects.playSnapMatch(Math.max(1, nextSynergy))
      haptics.lockIn(Math.max(1, nextSynergy))
    } else if (moved.captured) {
      soundEffects.playCapture(undefined, moved.piece)
      haptics.capture()
    } else {
      soundEffects.playMove(undefined, moved.piece)
      haptics.move()
    }

    if (targetLockedIn && (next.inCheck() || isPromotion || isCastle)) {
      soundEffects.playSnapMatch(Math.max(1, nextSynergy))
    }
  }

  const handleLocalPlayerMove = (
    from: Square,
    to: Square,
    promotion?: PieceSymbol
  ) => {
    if (solvedRef.current || deadEndRef.current || solved || deadEndReason) return
    const current = buildCoopChess(sanHistory, fen)
    if (current.turn() !== mySide || current.isGameOver()) return
    applySharedMove(from, to, promotion)
  }

  const localPlayerMoveRef = useRef(handleLocalPlayerMove)
  localPlayerMoveRef.current = handleLocalPlayerMove

  const runNextPremoveRef = useRef<() => void>(() => {})
  runNextPremoveRef.current = () => {
    premoveTimerRef.current = null
    if (solvedRef.current || deadEndRef.current || solved || deadEndReason) return
    const nextPremove = premoveQueue[0]
    if (!nextPremove) return
    const probe = buildCoopChess(sanHistory, fen)
    if (probe.turn() !== mySide || probe.isGameOver()) return

    const pieceAtFrom = probe.get(nextPremove.from)
    const resolvedPromotion: PieceSymbol | undefined =
      nextPremove.promotion ??
      (pieceAtFrom?.type === 'p' &&
      (nextPremove.to[1] === '8' || nextPremove.to[1] === '1')
        ? 'q'
        : undefined)

    let validMove: Move | null = null
    try {
      validMove = probe.move({
        from: nextPremove.from,
        to: nextPremove.to,
        promotion: resolvedPromotion,
      })
    } catch {
      validMove = null
    }

    if (!validMove) {
      setPremoveQueue([])
      soundEffects.playBlocked()
      setNudge(
        'Your queued premove was no longer legal after your partner’s move — premoves cleared.'
      )
      return
    }

    setPremoveQueue((prev) => prev.slice(1))
    localPlayerMoveRef.current(
      nextPremove.from,
      nextPremove.to,
      validMove.promotion
    )
  }

  useEffect(() => {
    if (solvedRef.current || deadEndRef.current || solved || deadEndReason) return
    if (premoveQueue.length === 0) return
    if (chess.turn() !== mySide || chess.isGameOver()) return

    premoveTimerRef.current = window.setTimeout(() => {
      runNextPremoveRef.current()
    }, 35)

    return () => {
      if (premoveTimerRef.current !== null) {
        window.clearTimeout(premoveTimerRef.current)
        premoveTimerRef.current = null
      }
    }
  }, [fen, premoveQueue, mySide, solved, deadEndReason, chess])

  const handleRewindStep = () => {
    if (!canRewind) return
    if (aiTimerRef.current) window.clearTimeout(aiTimerRef.current)
    cancelPremovesAndTimer()
    soundEffects.playUiClick()

    // Step back cleanly to your own turn (2 moves if partner already replied, else 1 move)
    const movesToPop = chess.turn() === mySide && sanHistory.length >= 2 ? 2 : 1
    const targetLen = Math.max(0, sanHistory.length - movesToPop)
    const nextSan = sanHistory.slice(0, targetLen)
    const nextFenHistory = fenHistory.slice(0, targetLen + 1)
    const restoredFen = nextFenHistory[nextFenHistory.length - 1] ?? new Chess().fen()

    setFen(restoredFen)
    setFenHistory(nextFenHistory.length > 0 ? nextFenHistory : [restoredFen])
    setSanHistory(nextSan)
    setLastMove(null)
    setLastMoveAnnotation(null)
    setDeadEndReason(null)
    setMentorPing(null)
    setSynergyCombo(0)
    movesSinceLockRef.current = 0
    if (activePartner) {
      setPartnerExpression('neutral')
      setPartnerReaction(pickCharacterLine(activePartner, 'onEncouragement', targetLen + seedIndex))
    }
    setNudge(
      movesToPop === 2
        ? 'Stepped back 1 full turn — try a different cooperative move!'
        : 'Stepped back 1 move — try a different move!'
    )
  }

  // Easy Mentor AI Guidance on User's Turn (GM Mark pings best White move)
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

  // Helper to choose a natural Sam move when unpinged in Easy mode so Mentor pings genuinely help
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

      // If Mentor pinged a legal move in Easy mode, Sam follows it!
      if (!isSilentHard && partnerMode === 'mentor-ai' && activePing) {
        const legal = chess.moves({ verbose: true })
        const pinged = legal.find(
          (m) => m.from === activePing.from && m.to === activePing.to
        )
        if (pinged) {
          applySharedMove(pinged.from, pinged.to, pinged.promotion)
          setChatLog((prev) => [
            ...prev.slice(-6),
            { sender: sam.name, text: `Got it! Moving ${pinged.san} just like you showed.` },
          ])
          return
        }
      }

      const best = getNextGuidedHint(chess, puzzle, sanHistory)

      // In Easy Mentor mode, if the Mentor did NOT ping Sam, Sam occasionally tries an imprecise developing move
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
              sender: sam.name,
              text: `Hmm, I wasn't sure without a ping — trying ${rookieMove.san}! Ping me a move next turn?`,
            },
          ])
          return
        }
      }

      if (best && !best.recommendRewind) {
        applySharedMove(best.from, best.to, best.promotion)
        if (!isSilentHard && partnerMode === 'mentor-ai') {
          setChatLog((prev) => [
            ...prev.slice(-6),
            {
              sender: sam.name,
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
    if (chess.turn() === mySide) {
      cancelPremovesAndTimer()
    }
    const best = getNextGuidedHint(chess, puzzle, sanHistory)
    if (best && !best.recommendRewind) {
      applySharedMove(best.from, best.to, best.promotion)
      return
    }
    const legal = chess.moves({ verbose: true })
    if (legal.length > 0) {
      applySharedMove(legal[0].from, legal[0].to, legal[0].promotion)
    }
  }

  const handlePingForPartner = () => {
    if (isSilentHard || isBoardHalted) return
    const evalChess = buildCoopChess(sanHistory, fen)
    const evalSans = [...sanHistory]
    if (evalChess.turn() === mySide) {
      const myHint = getNextGuidedHint(evalChess, puzzle, evalSans)
      if (myHint && !myHint.recommendRewind) {
        try {
          const moved = evalChess.move({
            from: myHint.from,
            to: myHint.to,
            promotion: myHint.promotion,
          })
          if (moved) evalSans.push(moved.san)
        } catch {
          // ignore invalid simulated hint move
        }
      }
    }
    const partnerHint = getNextGuidedHint(evalChess, puzzle, evalSans)
    if (partnerHint && !partnerHint.recommendRewind) {
      soundEffects.playSnapMatch()
      haptics.claim()
      const partnerLabel = partnerSide === 'b' ? 'Black' : 'White'
      const ping: MentorPing = {
        from: partnerHint.from,
        to: partnerHint.to,
        message: `Mentor suggests ${partnerLabel} move ${partnerHint.from} → ${partnerHint.to}!`,
        timestamp: Date.now(),
      }
      mentorPingRef.current = ping
      setMentorPing(ping)
      if (activePartnerId === 'sam') {
        setPartnerExpression('impressed')
        setPartnerReaction(`Ooh, ${partnerHint.from} → ${partnerHint.to}! I see the plan!`)
      }
      setChatLog((prev) => [...prev.slice(-6), { sender: 'You (Mentor)', text: ping.message }])
      if (partnerMode === 'room' && roomState) {
        void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
          ...prev,
          mentorPing: ping,
          chatMessages: [
            ...(prev.chatMessages ?? []),
            { sender: profile.displayName, text: ping.message, ts: Date.now() },
          ].slice(-30),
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
    if (activePartner) {
      setPartnerExpression('cheering')
      setPartnerReaction(pickCharacterLine(activePartner, 'onFlowStreak', chatLog.length + seedIndex))
    }
    if (partnerMode === 'room' && roomState) {
      void updateMultiplayerRoom(roomState.roomCode, (prev) => ({
        ...prev,
        chatMessages: [
          ...(prev.chatMessages ?? []),
          { sender: profile.displayName, text, ts: Date.now() },
        ].slice(-30),
      }))
    }
  }

  const handleNewCoopBlueprint = async () => {
    clearConfetti()
    cancelPremovesAndTimer()
    soundEffects.playUiClick()
    const nextIdx = seedIndex + 1
    setSeedIndex(nextIdx)
    setSelectedPiece(null)
    setLastMoveAnnotation(null)
    if (partnerMode === 'room' && roomState) {
      const startFen = new Chess().fen()
      const nextSeed = `coop-${nextIdx}-${Date.now()}`
      solvedRef.current = false
      deadEndRef.current = null
      mentorPingRef.current = null
      setFen(startFen)
      setFenHistory([startFen])
      setSanHistory([])
      setLastMove(null)
      setMentorPing(null)
      setSolved(false)
      setDeadEndReason(null)
      setNudge(null)
      setSynergyCombo(0)
      setPeakSynergy(0)
      movesSinceLockRef.current = 0
      const updated = await updateMultiplayerRoom(roomState.roomCode, (prev) => ({
        ...prev,
        seed: nextSeed,
        sharedFen: startFen,
        sharedSanHistory: [],
        mentorPing: null,
        updatedAt: Date.now(),
      }))
      if (updated) {
        setRoomState(updated)
      }
    }
  }

  const handleCreateCoopRoom = async () => {
    cancelPremovesAndTimer()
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
    solvedRef.current = false
    deadEndRef.current = null
    mentorPingRef.current = null
    setPartnerMode('room')
    setMyRoomSide('w')
    setRoomState(created)
    setFen(startFen)
    setFenHistory([startFen])
    setSanHistory([])
    setSelectedPiece(null)
    setSolved(false)
    setDeadEndReason(null)
    setLastMove(null)
    setLastMoveAnnotation(null)
    setSynergyCombo(0)
    movesSinceLockRef.current = 0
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
    cancelPremovesAndTimer()
    soundEffects.playUiClick()
    solvedRef.current = false
    deadEndRef.current = null
    mentorPingRef.current = joined.mentorPing ?? null
    setPartnerMode('room')
    setMyRoomSide('b')
    setRoomState(joined)
    const startFen = joined.sharedFen ?? new Chess().fen()
    setFen(startFen)
    setFenHistory([startFen])
    setSanHistory(joined.sharedSanHistory ?? [])
    setSelectedPiece(null)
    setSolved(false)
    setDeadEndReason(null)
    setLastMove(null)
    setLastMoveAnnotation(null)
    setSynergyCombo(0)
    movesSinceLockRef.current = 0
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
                One shared board! White and Black cooperate to sculpt the blueprint side by side.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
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
              onClick={() => void handleNewCoopBlueprint()}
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
              className={`inline-flex items-center gap-2 px-2.5 min-h-[40px] rounded-lg font-bold border cursor-pointer ${
                partnerMode === 'learner-ai'
                  ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#a3d160]'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
              }`}
            >
              <CharacterPortrait characterId="gm-mark" size="sm" className="w-6 h-6" />
              <span>You + {gmMark.name} · {gmMark.title}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEffects.playUiClick()
                setPartnerMode('mentor-ai')
                setRoomState(null)
              }}
              className={`inline-flex items-center gap-2 px-2.5 min-h-[40px] rounded-lg font-bold border cursor-pointer ${
                partnerMode === 'mentor-ai'
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[#21201d] border-[#3d3b38] text-stone-300'
              }`}
            >
              <CharacterPortrait characterId="sam" size="sm" className="w-6 h-6" />
              <span>Coach {sam.name} · {sam.title}</span>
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
                  onClick={async () => {
                    soundEffects.playUiClick()
                    const ok = await copyTextSafely(roomState.roomCode)
                    if (ok) {
                      setCopiedCode(true)
                      setTimeout(() => setCopiedCode(false), 1800)
                    }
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
            {/* Move Depth Selector (4 · 6 · 8 moves) */}
            <div
              data-testid="coop-ply-selector"
              className="flex flex-wrap items-center rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38] gap-0.5"
              role="group"
              aria-label="Blueprint depth in moves"
            >
              <span className="px-2 text-[11px] font-semibold text-stone-400">Length:</span>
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
              <option value="lit-cells">Zone Targets</option>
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
            {activePartnerId ? (
              <CharacterPortrait
                characterId={activePartnerId}
                expression="cheering"
                size="md"
              />
            ) : (
              <CheckCircle2 className="w-7 h-7 text-[#a3d160] shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-base font-extrabold text-white">
                Co-op Blueprint Complete! ({sanHistory.length} shared moves)
              </div>
              <div className="text-xs text-stone-300">
                Earned +{coinReward} Blueprint Coins &amp; +{karmaReward} Mentor Karma!
                {peakSynergy >= 2 ? ` · Peak Synergy: ${getSynergyComboLabel(peakSynergy)}` : ''}
              </div>
              {activePartner && (
                <div className="text-xs italic text-emerald-200/90 mt-0.5">
                  {activePartner.name}: &ldquo;{partnerReaction}&rdquo;
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleNewCoopBlueprint()}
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
                  <span className="font-mono text-stone-400 shrink-0">{activePlyCount} moves</span>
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

          {/* Partner Plate (Top) — clean with expressive CharacterPortrait & CapturedPiecesStrip */}
          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs`}>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {activePartnerId ? (
                <CharacterPortrait
                  characterId={activePartnerId}
                  expression={partnerExpression}
                  size="sm"
                />
              ) : (
                <span
                  className={`w-3 h-3 rounded-sm border shrink-0 ${
                    partnerSide === 'b'
                      ? 'bg-[#2f2d2a] border-stone-500'
                      : 'bg-white border-stone-400'
                  }`}
                />
              )}
              <span className="font-bold text-stone-100 truncate">
                {partnerSide === 'b'
                  ? activePartner
                    ? `${activePartner.name} · ${activePartner.title}${activePartner.eloTag ? ` (${activePartner.eloTag})` : ''}`
                    : 'Partner (Black): Live Player'
                  : 'Partner (White): Live Host'}
              </span>
              <CapturedPiecesStrip
                chess={chess}
                side={partnerSide}
                whiteSkinId={coopWhiteSkin}
                blackSkinId={coopBlackSkin}
              />
            </div>
            <div className="flex items-center gap-2">
              {synergyCombo >= 2 && (
                <span
                  data-testid="coop-synergy-combo"
                  className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                    synergyCombo >= 3
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                      : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  {getSynergyComboLabel(synergyCombo)}
                </span>
              )}
              {chess.turn() === partnerSide && !isBoardHalted && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-300 animate-pulse" />
                  {isPartnerThinking ? 'Thinking…' : 'Partner Turn'}
                </span>
              )}
            </div>
          </div>

          <ChessBoardView
            chess={chess}
            interactive={isLivePlayable}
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
            lastMoveAnnotation={lastMoveAnnotation}
            flowStreak={synergyCombo}
            premoves={premoveQueue}
            premoveColor={isLivePlayable ? mySide : null}
            onQueuePremove={handleQueuePremove}
            onClearPremoves={handleClearPremoves}
            onSelectPiece={(p) => setSelectedPiece(p)}
            onAttemptMove={(from, to, promo) => localPlayerMoveRef.current(from, to, promo)}
            onNudge={(msg) => setNudge(msg)}
            sizeClass={boardSizeClass}
          />

          {/* Player Plate (Bottom) — clean with CapturedPiecesStrip, zero cosmetic badge soup */}
          <div className={`${boardSizeClass} flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#21201d] border border-[#3d3b38] text-xs`}>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className={`w-3 h-3 rounded-sm border shrink-0 ${
                  mySide === 'w'
                    ? 'bg-white border-stone-400'
                    : 'bg-[#2f2d2a] border-stone-500'
                }`}
              />
              <span className="font-bold text-white truncate">
                You ({mySide === 'w' ? 'White' : 'Black'}): {profile.displayName}
              </span>
              <CapturedPiecesStrip
                chess={chess}
                side={mySide}
                whiteSkinId={coopWhiteSkin}
                blackSkinId={coopBlackSkin}
              />
            </div>
            <div className="flex items-center gap-2">
              {chess.inCheck() && !isBoardHalted && (
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                  IN CHECK
                </span>
              )}
              {chess.turn() === mySide && !isBoardHalted && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#81b64c] text-white font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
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
                  data-testid="coop-ask-partner-btn"
                  disabled={isBoardHalted}
                  onClick={handlePlaytestStep}
                  className="chess-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] rounded-lg disabled:opacity-40 text-xs cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Ask Partner for a Move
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

        {/* Right Side: Partner Persona Card + Progress + Mentor Comms / Silent Telepathy Lock + Target Board */}
        <div className="lg:col-span-4 space-y-3">
          {/* Warm Partner Persona & Live Reaction Card */}
          {activePartner && activePartnerId && (
            <div
              data-testid="coop-partner-card"
              className="rounded-xl bg-[#302e2b] border border-[#4a4742] p-3.5 flex items-start gap-3"
            >
              <CharacterPortrait
                characterId={activePartnerId}
                expression={partnerExpression}
                size="md"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-extrabold text-white">{activePartner.name}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-200 border border-emerald-400/35">
                    {activePartner.title}
                  </span>
                </div>
                <p className="text-xs italic text-stone-200 leading-relaxed">
                  &ldquo;{partnerReaction}&rdquo;
                </p>
              </div>
            </div>
          )}

          {/* Progress & Team Synergy */}
          <div className="rc-card p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white">
                Shared Match: {matchEval.matchedCount} / {matchEval.totalCount}
              </span>
              <span className="font-mono font-bold text-[#a3d160] tabular-nums">
                {matchEval.proximityPoints} / 1000 pts
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#21201d] overflow-hidden">
              <div
                className="h-full bg-[#81b64c] transition-all duration-300"
                style={{ width: `${Math.round(matchEval.proximityRatio * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-stone-400">
              <span>Team Synergy</span>
              <span className="font-bold text-amber-300">
                {synergyCombo >= 2
                  ? getSynergyComboLabel(synergyCombo)
                  : synergyCombo === 1
                    ? '1× Locked — keep the rhythm!'
                    : 'Lock consecutive targets to build flow'}
              </span>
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
              <span className="text-[11px] font-mono text-stone-400 shrink-0">{activePlyCount} moves</span>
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
