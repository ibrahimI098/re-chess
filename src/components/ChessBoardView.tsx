import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { Check, Eraser, Pencil, ShieldAlert, X } from 'lucide-react'
import {
  Component,
  lazy,
  memo,
  Suspense,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { soundEffects } from '../audio/soundEffects'
import { getBoardTheme, getVfxConfig } from '../config/cosmetics'
import { getSurfaceOverlayStyle } from '../config/surfaces'
import {
  MOVE_INDICATOR_PALETTE,
  getReadableCoordStyle,
} from '../utils/boardContrast'
import type {
  BoardThemeId,
  BoardViewMode,
  EnvironmentId,
  PieceSkinId,
  TargetCellSpec,
  TargetMode,
  VfxId,
} from '../types/game'
import {
  usePremovesEnabled,
  useSetPremovesEnabled,
} from './CosmeticsContext'
import { PromotionPicker } from './PromotionPicker'
import { ChessPieceSvg } from './pieces/ChessPieceSvg'
import { useBoardInteraction } from './useBoardInteraction'

const LazyChessBoard3D = lazy(() => import('./board3d/ChessBoard3D'))
if (import.meta.env.MODE === 'test') {
  void import('./board3d/ChessBoard3D')
}

interface Board3DErrorBoundaryProps {
  fallback: ReactNode
  children: ReactNode
}

interface Board3DErrorBoundaryState {
  hasError: boolean
}

class Board3DErrorBoundary extends Component<
  Board3DErrorBoundaryProps,
  Board3DErrorBoundaryState
> {
  state: Board3DErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): Board3DErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch() {
    // Gracefully fall back to crisp 2D board instead of crashing the app.
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback
    }
    return this.props.children
  }
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const
const DRAG_DEADZONE_PX = 6
const TOUCH_LIFT_OFFSET_PX = 28
export const MAX_PREMOVES = 5

const MARK_PALETTE = [
  { id: 'gold', label: 'Gold', hex: '#f59e0b' },
  { id: 'green', label: 'Green', hex: '#84cc16' },
  { id: 'red', label: 'Red', hex: '#ef4444' },
  { id: 'blue', label: 'Blue', hex: '#38bdf8' },
] as const

export interface PremoveEntry {
  from: Square
  to: Square
  promotion?: PieceSymbol
}

export interface LastMoveAnnotation {
  square: Square
  badge: '!!' | '!' | '✓' | '?!'
  color: string
}

function squareToDisplayRC(
  sq: Square,
  orientation: Color
): { row: number; col: number } {
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number])
  const rankIdx = RANKS.indexOf(sq[1] as (typeof RANKS)[number])
  return {
    col: orientation === 'b' ? 7 - fileIdx : fileIdx,
    row: orientation === 'b' ? 7 - rankIdx : rankIdx,
  }
}

function pointToSquare(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  orientation: Color
): Square | null {
  if (rect.width <= 0 || rect.height <= 0) return null
  const relX = clientX - rect.left
  const relY = clientY - rect.top
  if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) {
    return null
  }
  const col = Math.min(7, Math.max(0, Math.floor((relX / rect.width) * 8)))
  const row = Math.min(7, Math.max(0, Math.floor((relY / rect.height) * 8)))
  const fileIdx = orientation === 'b' ? 7 - col : col
  const rankIdx = orientation === 'b' ? 7 - row : row
  return `${FILES[fileIdx]}${RANKS[rankIdx]}` as Square
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function countBoardPieces(chess: Chess): number {
  let count = 0
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) count += 1
    }
  }
  return count
}

export function getPremoveTargets(
  sq: Square,
  piece: PieceSymbol,
  color: Color
): Set<Square> {
  const targets = new Set<Square>()
  const f = FILES.indexOf(sq[0] as (typeof FILES)[number])
  const r = Number(sq[1]) - 1 // 0..7 where 0 is rank 1, 7 is rank 8
  if (f < 0 || r < 0 || r > 7) return targets

  const add = (nf: number, nr: number) => {
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && (nf !== f || nr !== r)) {
      targets.add(`${FILES[nf]}${nr + 1}` as Square)
    }
  }

  const addRays = (dirs: ReadonlyArray<[number, number]>) => {
    for (const [df, dr] of dirs) {
      for (let step = 1; step < 8; step++) {
        const nf = f + df * step
        const nr = r + dr * step
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) break
        add(nf, nr)
      }
    }
  }

  switch (piece) {
    case 'p': {
      const dir = color === 'w' ? 1 : -1
      add(f, r + dir)
      add(f - 1, r + dir)
      add(f + 1, r + dir)
      if ((color === 'w' && r === 1) || (color === 'b' && r === 6)) {
        add(f, r + dir * 2)
      }
      break
    }
    case 'n': {
      const jumps: ReadonlyArray<[number, number]> = [
        [1, 2], [2, 1], [2, -1], [1, -2],
        [-1, -2], [-2, -1], [-2, 1], [-1, 2],
      ]
      for (const [df, dr] of jumps) add(f + df, r + dr)
      break
    }
    case 'b':
      addRays([[1, 1], [1, -1], [-1, 1], [-1, -1]])
      break
    case 'r':
      addRays([[1, 0], [-1, 0], [0, 1], [0, -1]])
      break
    case 'q':
      addRays([
        [1, 1], [1, -1], [-1, 1], [-1, -1],
        [1, 0], [-1, 0], [0, 1], [0, -1],
      ])
      break
    case 'k': {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df !== 0 || dr !== 0) add(f + df, r + dr)
        }
      }
      if (color === 'w' && sq === 'e1') {
        add(6, 0) // g1
        add(2, 0) // c1
      } else if (color === 'b' && sq === 'e8') {
        add(6, 7) // g8
        add(2, 7) // c8
      }
      break
    }
  }

  return targets
}

export function computeVirtualPremoveBoard(
  chess: Chess,
  premoves: ReadonlyArray<PremoveEntry>
): Map<Square, { type: PieceSymbol; color: Color }> {
  const boardMap = new Map<Square, { type: PieceSymbol; color: Color }>()
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) {
        boardMap.set(cell.square, { type: cell.type, color: cell.color })
      }
    }
  }
  for (const pm of premoves) {
    const moving = boardMap.get(pm.from)
    if (!moving) continue
    boardMap.delete(pm.from)
    boardMap.set(pm.to, {
      type: pm.promotion ?? moving.type,
      color: moving.color,
    })
  }
  return boardMap
}

interface ActivePointerDrag {
  pointerId: number
  fromSq: Square
  piece: PieceSymbol
  color: Color
  pointerType: string
  startX: number
  startY: number
  squareSize: number
  isDragging: boolean
  isPremove: boolean
}

interface DraggingPieceVisual {
  fromSq: Square
  piece: PieceSymbol
  color: Color
  squareSize: number
  isPremove: boolean
}

interface FloatingLockBadge {
  id: number
  sq: Square
  label: string
  tone: 'lock' | 'flow' | 'architect'
}

interface TacticalArrow {
  from: Square
  to: Square
  color: string
}

function renderTacticalArrow(
  arrow: TacticalArrow,
  orientation: Color,
  index: number,
  options?: { dashed?: boolean; opacity?: number; keyPrefix?: string }
) {
  const fromRC = squareToDisplayRC(arrow.from, orientation)
  const toRC = squareToDisplayRC(arrow.to, orientation)
  const x1 = fromRC.col * 100 + 50
  const y1 = fromRC.row * 100 + 50
  const x2 = toRC.col * 100 + 50
  const y2 = toRC.row * 100 + 50
  const dc = toRC.col - fromRC.col
  const dr = toRC.row - fromRC.row
  const isKnight = Math.abs(dc) * Math.abs(dr) === 2

  const headLength = 28
  const headHalfWidth = 17
  const strokeWidth = options?.dashed ? 11 : 13
  const dashArray = options?.dashed ? '18 12' : undefined
  const opacity = options?.opacity ?? 0.82
  const keyPrefix = options?.keyPrefix ?? 'arrow'

  if (isKnight) {
    // Orthogonal L-elbow along the longer leg first, rounded corner, crisp arrowhead
    const elbowX = Math.abs(dc) === 2 ? x2 : x1
    const elbowY = Math.abs(dc) === 2 ? y1 : y2
    const endDx = x2 - elbowX
    const endDy = y2 - elbowY
    const endLen = Math.hypot(endDx, endDy) || 1
    const ux = endDx / endLen
    const uy = endDy / endLen

    const tipX = x2 - ux * 10
    const tipY = y2 - uy * 10
    const shaftEndX = tipX - ux * (headLength - 4)
    const shaftEndY = tipY - uy * (headLength - 4)

    const startDx = elbowX - x1
    const startDy = elbowY - y1
    const startLen = Math.hypot(startDx, startDy) || 1
    const sux = startDx / startLen
    const suy = startDy / startLen
    const startX = x1 + sux * 16
    const startY = y1 + suy * 16
    const cornerRadius = 20
    const preElbowX = elbowX - sux * cornerRadius
    const preElbowY = elbowY - suy * cornerRadius
    const postElbowX = elbowX + ux * cornerRadius
    const postElbowY = elbowY + uy * cornerRadius

    const perpX = -uy
    const perpY = ux
    const baseLeftX = tipX - ux * headLength + perpX * headHalfWidth
    const baseLeftY = tipY - uy * headLength + perpY * headHalfWidth
    const baseRightX = tipX - ux * headLength - perpX * headHalfWidth
    const baseRightY = tipY - uy * headLength - perpY * headHalfWidth

    const d = `M ${startX} ${startY} L ${preElbowX} ${preElbowY} Q ${elbowX} ${elbowY} ${postElbowX} ${postElbowY} L ${shaftEndX} ${shaftEndY}`

    return (
      <g key={`${keyPrefix}-${arrow.from}-${arrow.to}-${index}`} opacity={opacity}>
        <path
          d={d}
          fill="none"
          stroke={arrow.color}
          strokeWidth={strokeWidth}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon
          points={`${tipX},${tipY} ${baseLeftX},${baseLeftY} ${baseRightX},${baseRightY}`}
          fill={arrow.color}
        />
      </g>
    )
  }

  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy) || 1
  const ux = dx / dist
  const uy = dy / dist
  const startX = x1 + ux * 16
  const startY = y1 + uy * 16
  const tipX = x2 - ux * 10
  const tipY = y2 - uy * 10
  const shaftEndX = tipX - ux * (headLength - 4)
  const shaftEndY = tipY - uy * (headLength - 4)

  const perpX = -uy
  const perpY = ux
  const baseLeftX = tipX - ux * headLength + perpX * headHalfWidth
  const baseLeftY = tipY - uy * headLength + perpY * headHalfWidth
  const baseRightX = tipX - ux * headLength - perpX * headHalfWidth
  const baseRightY = tipY - uy * headLength - perpY * headHalfWidth

  return (
    <g key={`${keyPrefix}-${arrow.from}-${arrow.to}-${index}`} opacity={opacity}>
      <line
        x1={startX}
        y1={startY}
        x2={shaftEndX}
        y2={shaftEndY}
        stroke={arrow.color}
        strokeWidth={strokeWidth}
        strokeDasharray={dashArray}
        strokeLinecap="round"
      />
      <polygon
        points={`${tipX},${tipY} ${baseLeftX},${baseLeftY} ${baseRightX},${baseRightY}`}
        fill={arrow.color}
      />
    </g>
  )
}

export interface ChessBoardViewProps {
  chess: Chess
  interactive?: boolean
  orientation?: Color
  skinId?: PieceSkinId
  whiteSkinId?: PieceSkinId
  blackSkinId?: PieceSkinId
  boardThemeId?: BoardThemeId
  vfxId?: VfxId
  environmentId?: EnvironmentId
  viewMode?: BoardViewMode
  flatIn3D?: boolean
  showGhostOverlay?: boolean
  targetMode?: TargetMode
  targetSpecs?: TargetCellSpec[]
  matchedSquares?: Square[]
  hintSquares?: { from: Square; to: Square } | null
  lastMove?: { from: Square; to: Square } | null
  highlightSpecsOnly?: boolean
  flowStreak?: number
  onSelectPiece?: (piece: PieceSymbol | null, square: Square | null) => void
  onAttemptMove?: (from: Square, to: Square, promotion?: PieceSymbol) => void
  onNudge?: (message: string) => void
  sizeClass?: string
  premoves?: Array<{ from: Square; to: Square; promotion?: PieceSymbol }>
  premoveColor?: Color | null
  onQueuePremove?: (from: Square, to: Square, promotion?: PieceSymbol) => void
  onClearPremoves?: () => void
  lastMoveAnnotation?: { square: Square; badge: '!!' | '!' | '✓' | '?!'; color: string } | null
}

export const ChessBoardView = memo(function ChessBoardView(props: ChessBoardViewProps) {
  const { viewMode = '2d', flatIn3D = false, sizeClass = 'w-full max-w-[460px]' } = props

  if (viewMode === '3d' && !flatIn3D) {
    const premoveCount = props.premoves?.length ?? 0
    return (
      <div className={sizeClass}>
        <Board3DErrorBoundary
          fallback={
            <div className="space-y-1.5 w-full">
              <div className="text-[11px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-400/35 rounded-lg px-2.5 py-1 text-center">
                3D view unavailable on this device — showing 2D board
              </div>
              <ChessBoardView2D {...props} viewMode="2d" sizeClass="w-full" />
            </div>
          }
        >
          <Suspense fallback={<ChessBoardView2D {...props} viewMode="2d" sizeClass="w-full" />}>
            <LazyChessBoard3D {...props} sizeClass="w-full" />
          </Suspense>
        </Board3DErrorBoundary>
        {premoveCount > 0 && props.onClearPremoves && (
          <div className="mt-1.5 flex justify-end px-1">
            <button
              type="button"
              data-testid="cancel-premove-button"
              onClick={() => {
                soundEffects.playUiClick()
                props.onClearPremoves?.()
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 border border-rose-400/55 text-[11px] font-bold shadow-sm transition cursor-pointer touch-manipulation"
            >
              <X className="w-3 h-3" />
              <span>Cancel Premove ({premoveCount})</span>
            </button>
          </div>
        )}
      </div>
    )
  }

  return <ChessBoardView2D {...props} />
})

function ChessBoardView2D(props: ChessBoardViewProps) {
  const {
    chess,
    interactive = true,
    orientation = 'w',
    skinId = 'staunton',
    whiteSkinId,
    blackSkinId,
    boardThemeId = 'emerald-club',
    vfxId = 'emerald-snap',
    showGhostOverlay = false,
    targetMode = 'spotlight',
    targetSpecs = [],
    matchedSquares = [],
    hintSquares = null,
    lastMove = null,
    highlightSpecsOnly = false,
    flowStreak,
    onSelectPiece,
    onAttemptMove,
    onNudge,
    sizeClass = 'w-full max-w-[460px]',
    premoves = [],
    premoveColor = null,
    onQueuePremove,
    onClearPremoves,
    lastMoveAnnotation = null,
  } = props

  const contextPremovesEnabled = usePremovesEnabled()
  const contextSetPremoves = useSetPremovesEnabled()
  const [localPremovesEnabled, setLocalPremovesEnabled] = useState(true)
  const premovesEnabled = contextSetPremoves
    ? contextPremovesEnabled
    : localPremovesEnabled
  const canConfigurePremoves = Boolean(
    interactive && premoveColor && onQueuePremove
  )

  const turn: Color = chess.turn()
  const isPremoveMode = Boolean(
    premovesEnabled &&
      interactive &&
      premoveColor &&
      turn !== premoveColor &&
      onQueuePremove
  )

  const interaction = useBoardInteraction({
    chess,
    interactive: interactive && !isPremoveMode,
    onSelectPiece,
    onAttemptMove,
    onNudge,
  })
  const {
    selectedSquare,
    legalTargets,
    pendingPromotion,
    handleSquareClick,
    selectSquareDirect,
    commitMoveDirect,
    finishPromotion,
    clearSelection,
  } = interaction

  const [dismissedPromotion, setDismissedPromotion] = useState<{
    from: Square
    to: Square
  } | null>(null)

  const fen = chess.fen()
  const vfx = getVfxConfig(vfxId)

  // Premove selection state (when opponent's turn and premoveColor is active)
  const [premoveSelectedSq, setPremoveSelectedSq] = useState<Square | null>(null)
  const virtualBoard = useMemo(
    () => (isPremoveMode ? computeVirtualPremoveBoard(chess, premoves) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isPremoveMode, fen, premoves]
  )
  const premoveTargets = useMemo(() => {
    if (!isPremoveMode || !premoveSelectedSq || !virtualBoard) {
      return new Set<Square>()
    }
    const vPiece = virtualBoard.get(premoveSelectedSq)
    if (!vPiece || vPiece.color !== premoveColor) return new Set<Square>()
    return getPremoveTargets(premoveSelectedSq, vPiece.type, vPiece.color)
  }, [isPremoveMode, premoveSelectedSq, virtualBoard, premoveColor])

  // Drag-and-drop refs & discrete visual state (zero per-frame React re-renders)
  const gridRef = useRef<HTMLDivElement | null>(null)
  const dragGhostRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<ActivePointerDrag | null>(null)
  const dragPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const suppressClickUntilRef = useRef(0)
  const selectedOnPointerDownRef = useRef(false)
  const lastDragDropMoveRef = useRef<{ from: Square; to: Square } | null>(null)
  const commitMoveDirectRef = useRef(commitMoveDirect)
  commitMoveDirectRef.current = commitMoveDirect
  const onQueuePremoveRef = useRef(onQueuePremove)
  onQueuePremoveRef.current = onQueuePremove
  const premovesLenRef = useRef(premoves.length)
  premovesLenRef.current = premoves.length
  const [draggingPiece, setDraggingPiece] = useState<DraggingPieceVisual | null>(null)
  const [dragHoverSq, setDragHoverSq] = useState<Square | null>(null)

  // Right-click & Mobile Mark Mode tactical annotations
  const rightDragRef = useRef<{ fromSq: Square; color: string } | null>(null)
  const markDragRef = useRef<{ pointerId: number; fromSq: Square; color: string } | null>(null)
  const [markMode, setMarkMode] = useState(false)
  const [markColor, setMarkColor] = useState<string>(MARK_PALETTE[0].hex)
  const [tacticalSquares, setTacticalSquares] = useState<Map<Square, string>>(() => new Map())
  const [tacticalArrows, setTacticalArrows] = useState<TacticalArrow[]>([])

  // Square landing ripple state
  const prevMoveSigRef = useRef<string>(
    lastMove ? `${fen}|${lastMove.from}|${lastMove.to}` : ''
  )
  const prevPieceCountRef = useRef<number>(countBoardPieces(chess))
  const rippleCounterRef = useRef<number>(0)
  const [landingRipple, setLandingRipple] = useState<{
    sq: Square
    key: number
    color: string
  } | null>(null)

  // Floating lock-in & flow streak micro-popups
  const prevMatchedRef = useRef<Set<Square>>(new Set(matchedSquares))
  const prevBadgeFenRef = useRef<string>(fen)
  const internalStreakRef = useRef<number>(0)
  const badgeCounterRef = useRef<number>(0)
  const [lockBadges, setLockBadges] = useState<FloatingLockBadge[]>([])
  const badgeTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  const clearAnnotations = useCallback(() => {
    setTacticalSquares((prev) => (prev.size === 0 ? prev : new Map()))
    setTacticalArrows((prev) => (prev.length === 0 ? prev : []))
  }, [])

  const applyTacticalMark = useCallback((fromSq: Square, endSq: Square, color: string) => {
    if (endSq === fromSq) {
      setTacticalSquares((prev) => {
        const next = new Map(prev)
        if (next.get(fromSq) === color) {
          next.delete(fromSq)
        } else {
          next.set(fromSq, color)
        }
        return next
      })
    } else {
      setTacticalArrows((prev) => {
        const existingIdx = prev.findIndex(
          (a) => a.from === fromSq && a.to === endSq
        )
        if (existingIdx >= 0) {
          if (prev[existingIdx].color === color) {
            return prev.filter((_, idx) => idx !== existingIdx)
          }
          const copy = [...prev]
          copy[existingIdx] = { from: fromSq, to: endSq, color }
          return copy
        }
        return [...prev, { from: fromSq, to: endSq, color }]
      })
    }
  }, [])

  const cancelActiveDrag = useCallback(() => {
    dragRef.current = null
    rightDragRef.current = null
    markDragRef.current = null
    selectedOnPointerDownRef.current = false
    setDraggingPiece(null)
    setDragHoverSq(null)
  }, [])

  // Clear tactical annotations, premove selection & active drag whenever FEN changes
  useEffect(() => {
    clearAnnotations()
    cancelActiveDrag()
    setPremoveSelectedSq(null)
  }, [fen, clearAnnotations, cancelActiveDrag])

  // Clear premove selection when leaving premove mode
  useEffect(() => {
    if (!isPremoveMode) {
      setPremoveSelectedSq(null)
    }
  }, [isPremoveMode])

  const handleTogglePremoves = useCallback(() => {
    const next = !premovesEnabled
    soundEffects.playUiClick()
    if (!next) {
      if (dragRef.current?.isPremove) {
        cancelActiveDrag()
      }
      setPremoveSelectedSq(null)
      onClearPremoves?.()
    }
    if (contextSetPremoves) {
      contextSetPremoves(next)
    } else {
      setLocalPremovesEnabled(next)
    }
  }, [premovesEnabled, contextSetPremoves, cancelActiveDrag, onClearPremoves])

  // Clear active premove selection and queued premoves if premovesEnabled is toggled off externally
  useEffect(() => {
    if (!premovesEnabled) {
      if (dragRef.current?.isPremove) {
        cancelActiveDrag()
      }
      setPremoveSelectedSq(null)
      if (premoves.length > 0) {
        onClearPremoves?.()
      }
    }
  }, [premovesEnabled, premoves.length, cancelActiveDrag, onClearPremoves])

  // Cancel any in-flight drag, right-click drag, or stuck Mark Mode if board locks (interactive -> false)
  useEffect(() => {
    if (!interactive) {
      cancelActiveDrag()
      setPremoveSelectedSq(null)
      setMarkMode(false)
    }
  }, [interactive, cancelActiveDrag])

  // Escape key clears queued premoves, active premove selection, or tactical Mark Mode
  useEffect(() => {
    if (premoves.length === 0 && !premoveSelectedSq && !markMode) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (premoveSelectedSq) {
        setPremoveSelectedSq(null)
      }
      if (premoves.length > 0 && onClearPremoves) {
        e.preventDefault()
        soundEffects.playUiClick()
        onClearPremoves()
        return
      }
      if (markMode) {
        e.preventDefault()
        setMarkMode(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [premoves.length, premoveSelectedSq, markMode, onClearPremoves])

  // Cleanup badge timers on unmount
  useEffect(() => {
    const timers = badgeTimersRef.current
    return () => {
      for (const t of timers) {
        clearTimeout(t)
      }
      timers.clear()
    }
  }, [])

  // Landing ripple when lastMove advances
  const lastMoveFrom = lastMove?.from ?? null
  const lastMoveTo = lastMove?.to ?? null
  const matchedSquaresKey = matchedSquares.join(',')

  useEffect(() => {
    const currentPieceCount = countBoardPieces(chess)
    const moveSig =
      lastMoveFrom && lastMoveTo ? `${fen}|${lastMoveFrom}|${lastMoveTo}` : ''

    let clearTimer: ReturnType<typeof setTimeout> | null = null

    if (
      moveSig &&
      moveSig !== prevMoveSigRef.current &&
      lastMoveTo &&
      !prefersReducedMotion()
    ) {
      const isMatch = matchedSquares.includes(lastMoveTo)
      const isCapture = currentPieceCount < prevPieceCountRef.current
      const color = isMatch
        ? vfx.hex
        : isCapture
          ? '#f43f5e'
          : 'rgba(255, 255, 255, 0.55)'
      rippleCounterRef.current += 1
      setLandingRipple({ sq: lastMoveTo, key: rippleCounterRef.current, color })
      clearTimer = setTimeout(() => {
        setLandingRipple(null)
      }, 420)
    }

    prevMoveSigRef.current = moveSig
    prevPieceCountRef.current = currentPieceCount

    return () => {
      if (clearTimer) clearTimeout(clearTimer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, lastMoveFrom, lastMoveTo, matchedSquaresKey, vfx.hex])

  // Floating lock-in & flow streak micro-popups when matchedSquares gains new squares
  useEffect(() => {
    const currentSet = new Set<Square>(matchedSquares)
    const newlyLocked: Square[] = []
    for (const sq of matchedSquares) {
      if (!prevMatchedRef.current.has(sq)) {
        newlyLocked.push(sq)
      }
    }

    if (newlyLocked.length > 0) {
      internalStreakRef.current += 1
      const effectiveStreak =
        flowStreak !== undefined ? flowStreak : internalStreakRef.current

      if (!prefersReducedMotion()) {
        const tone: FloatingLockBadge['tone'] =
          effectiveStreak >= 3 ? 'architect' : effectiveStreak === 2 ? 'flow' : 'lock'
        const label =
          effectiveStreak >= 3
            ? `${effectiveStreak}× ARCHITECT!`
            : effectiveStreak === 2
              ? '2× FLOW!'
              : '+LOCK'

        const created: FloatingLockBadge[] = newlyLocked.slice(0, 2).map((sq) => {
          badgeCounterRef.current += 1
          return {
            id: badgeCounterRef.current,
            sq,
            label,
            tone,
          }
        })
        const createdIds = new Set(created.map((b) => b.id))
        setLockBadges((prev) => [...prev, ...created])

        const timer = setTimeout(() => {
          badgeTimersRef.current.delete(timer)
          setLockBadges((prev) => prev.filter((b) => !createdIds.has(b.id)))
        }, 900)
        badgeTimersRef.current.add(timer)
      }
    } else if (fen !== prevBadgeFenRef.current) {
      if (
        matchedSquares.length === 0 ||
        matchedSquares.length <= prevMatchedRef.current.size
      ) {
        internalStreakRef.current = 0
      }
    }

    prevMatchedRef.current = currentSet
    prevBadgeFenRef.current = fen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchedSquaresKey, fen, flowStreak])

  // Global pointer tracking while dragging a piece (stable deps: zero 4Hz listener thrashing)
  useEffect(() => {
    const updateGhostPosition = (
      clientX: number,
      clientY: number,
      pointerType: string,
      squareSize: number,
      rect: DOMRect
    ) => {
      const liftY = pointerType === 'touch' ? TOUCH_LIFT_OFFSET_PX : 0
      const x = clientX - rect.left - squareSize / 2
      const y = clientY - rect.top - squareSize / 2 - liftY
      dragPosRef.current = { x, y }
      if (dragGhostRef.current) {
        dragGhostRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.14)`
      }
    }

    const handleWindowPointerMove = (e: PointerEvent) => {
      const active = dragRef.current
      if (!active || e.pointerId !== active.pointerId) return
      const gridEl = gridRef.current
      if (!gridEl) return
      const rect = gridEl.getBoundingClientRect()
      if (rect.width <= 0) return

      const dist = Math.hypot(e.clientX - active.startX, e.clientY - active.startY)
      if (!active.isDragging) {
        if (dist < DRAG_DEADZONE_PX) return
        active.isDragging = true
        active.squareSize = rect.width / 8
        updateGhostPosition(
          e.clientX,
          e.clientY,
          active.pointerType,
          active.squareSize,
          rect
        )
        setDraggingPiece({
          fromSq: active.fromSq,
          piece: active.piece,
          color: active.color,
          squareSize: active.squareSize,
          isPremove: active.isPremove,
        })
      } else {
        updateGhostPosition(
          e.clientX,
          e.clientY,
          active.pointerType,
          active.squareSize,
          rect
        )
      }

      const effectiveY =
        e.clientY - (active.pointerType === 'touch' ? TOUCH_LIFT_OFFSET_PX : 0)
      const hoverSq = pointToSquare(e.clientX, effectiveY, rect, orientation)
      setDragHoverSq((prev) => (prev === hoverSq ? prev : hoverSq))
    }

    const finishDrag = (e: PointerEvent, cancelled: boolean) => {
      if (e.button === 2 || cancelled) {
        rightDragRef.current = null
      }

      // Finish mobile/desktop Mark Mode primary drag
      const activeMark = markDragRef.current
      if (activeMark && e.pointerId === activeMark.pointerId) {
        markDragRef.current = null
        if (!cancelled) {
          suppressClickUntilRef.current = performance.now() + 300
          const gridRect = gridRef.current?.getBoundingClientRect()
          const endSq =
            gridRect && gridRect.width > 0
              ? pointToSquare(e.clientX, e.clientY, gridRect, orientation) ?? activeMark.fromSq
              : activeMark.fromSq
          applyTacticalMark(activeMark.fromSq, endSq, activeMark.color)
        }
        return
      }

      const active = dragRef.current
      if (!active) {
        if (selectedOnPointerDownRef.current) {
          setTimeout(() => {
            selectedOnPointerDownRef.current = false
          }, 0)
        }
        return
      }
      if (e.pointerId !== active.pointerId) return
      dragRef.current = null

      if (active.isDragging) {
        suppressClickUntilRef.current = performance.now() + 300
        selectedOnPointerDownRef.current = false
        setDraggingPiece(null)
        setDragHoverSq(null)

        if (!cancelled && gridRef.current) {
          const rect = gridRef.current.getBoundingClientRect()
          const effectiveY =
            e.clientY - (active.pointerType === 'touch' ? TOUCH_LIFT_OFFSET_PX : 0)
          const dropSq = pointToSquare(e.clientX, effectiveY, rect, orientation)
          if (dropSq && dropSq !== active.fromSq) {
            if (active.isPremove) {
              const validPremoveTargets = getPremoveTargets(
                active.fromSq,
                active.piece,
                active.color
              )
              if (
                validPremoveTargets.has(dropSq) &&
                premovesLenRef.current < MAX_PREMOVES
              ) {
                const promotion: PieceSymbol | undefined =
                  active.piece === 'p' && (dropSq[1] === '8' || dropSq[1] === '1')
                    ? 'q'
                    : undefined
                onQueuePremoveRef.current?.(active.fromSq, dropSq, promotion)
                soundEffects.playSelect()
              }
              setPremoveSelectedSq(null)
            } else {
              lastDragDropMoveRef.current = { from: active.fromSq, to: dropSq }
              const committed = commitMoveDirectRef.current(active.fromSq, dropSq)
              if (!committed) {
                lastDragDropMoveRef.current = null
              }
            }
          }
        }
      } else {
        // Not a drag — allow normal click flow, but clean up any stale flag next tick
        setTimeout(() => {
          selectedOnPointerDownRef.current = false
        }, 0)
      }
    }

    const handleWindowPointerUp = (e: PointerEvent) => finishDrag(e, false)
    const handleWindowPointerCancel = (e: PointerEvent) => finishDrag(e, true)
    const handleWindowBlur = () => cancelActiveDrag()
    const handleVisibilityChange = () => {
      if (document.hidden) cancelActiveDrag()
    }

    window.addEventListener('pointermove', handleWindowPointerMove)
    window.addEventListener('pointerup', handleWindowPointerUp)
    window.addEventListener('pointercancel', handleWindowPointerCancel)
    window.addEventListener('blur', handleWindowBlur)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove)
      window.removeEventListener('pointerup', handleWindowPointerUp)
      window.removeEventListener('pointercancel', handleWindowPointerCancel)
      window.removeEventListener('blur', handleWindowBlur)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [orientation, cancelActiveDrag, applyTacticalMark])

  const handleCancelPromotion = () => {
    setDismissedPromotion(pendingPromotion)
    const maybeCancel = (interaction as { cancelPromotion?: () => void })
      .cancelPromotion
    if (typeof maybeCancel === 'function') {
      maybeCancel()
    } else {
      clearSelection()
    }
  }

  const activePendingPromotion =
    pendingPromotion && pendingPromotion !== dismissedPromotion
      ? pendingPromotion
      : null

  const resolvedWhiteSkin = whiteSkinId ?? skinId
  const resolvedBlackSkin = blackSkinId ?? skinId
  const theme = getBoardTheme(boardThemeId)
  const surfaceStyle = getSurfaceOverlayStyle(theme.surface)
  const inCheck = chess.inCheck()

  const specMap = new Map<Square, TargetCellSpec>()
  for (const spec of targetSpecs) {
    specMap.set(spec.square, spec)
  }
  const matchedSet = new Set<Square>(matchedSquares)

  // Precompute premove highlight & badge maps
  const premoveFromSet = new Set<Square>()
  const premoveToBadgeMap = new Map<Square, number>()
  premoves.forEach((pm, idx) => {
    premoveFromSet.add(pm.from)
    premoveToBadgeMap.set(pm.to, idx + 1)
  })

  const displayRanks = orientation === 'b' ? [...RANKS].reverse() : RANKS
  const displayFiles = orientation === 'b' ? [...FILES].reverse() : FILES
  const isLastMoveFromDrag = Boolean(
    lastMove &&
      lastDragDropMoveRef.current &&
      lastDragDropMoveRef.current.from === lastMove.from &&
      lastDragDropMoveRef.current.to === lastMove.to
  )
  const slideDelta =
    lastMove && !pendingPromotion
      ? (() => {
          const fromRC = squareToDisplayRC(lastMove.from, orientation)
          const toRC = squareToDisplayRC(lastMove.to, orientation)
          return {
            to: lastMove.to,
            dx: `${(fromRC.col - toRC.col) * 100}%`,
            dy: `${(fromRC.row - toRC.row) * 100}%`,
          }
        })()
      : null

  const handleSquarePointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    sq: Square
  ) => {
    if (!interactive) return

    // Right-click: cancel queued premoves first, otherwise start tactical annotation
    if (e.button === 2) {
      if (premoves.length > 0 && onClearPremoves) {
        setPremoveSelectedSq(null)
        soundEffects.playUiClick()
        onClearPremoves()
        return
      }
      const color = e.shiftKey
        ? '#ef4444'
        : e.altKey
          ? '#38bdf8'
          : e.ctrlKey || e.metaKey
            ? '#84cc16'
            : '#f59e0b'
      rightDragRef.current = { fromSq: sq, color }
      return
    }

    if (e.button !== 0) return

    // Mark Mode: primary tap/drag draws highlight or arrow in selected color
    if (markMode) {
      markDragRef.current = { pointerId: e.pointerId, fromSq: sq, color: markColor }
      return
    }

    // Ignore secondary touches while a primary pointer drag is active
    if (dragRef.current) return

    // Left-click clears any tactical highlights/arrows
    clearAnnotations()

    if (activePendingPromotion) return

    // Premove Mode: select/drag own piece to queue up to 5 premoves
    if (isPremoveMode && virtualBoard && premoveColor) {
      const vPiece = virtualBoard.get(sq)
      if (!vPiece || vPiece.color !== premoveColor) {
        selectedOnPointerDownRef.current = false
        return
      }
      if (premoves.length >= MAX_PREMOVES) {
        selectedOnPointerDownRef.current = false
        return
      }

      const wasAlreadySelected = premoveSelectedSq === sq
      if (!wasAlreadySelected) {
        setPremoveSelectedSq(sq)
        selectedOnPointerDownRef.current = true
        soundEffects.playSelect()
      } else {
        selectedOnPointerDownRef.current = false
      }

      const gridRect = gridRef.current?.getBoundingClientRect()
      const squareSize = gridRect && gridRect.width > 0 ? gridRect.width / 8 : 52

      dragRef.current = {
        pointerId: e.pointerId,
        fromSq: sq,
        piece: vPiece.type,
        color: vPiece.color,
        pointerType: e.pointerType || 'mouse',
        startX: e.clientX,
        startY: e.clientY,
        squareSize,
        isDragging: false,
        isPremove: true,
      }
      return
    }

    const pieceOnSq = chess.get(sq)
    if (!pieceOnSq || pieceOnSq.color !== turn) {
      selectedOnPointerDownRef.current = false
      return
    }

    const wasAlreadySelected = selectedSquare === sq
    if (!wasAlreadySelected) {
      const hasMoves = selectSquareDirect(sq)
      selectedOnPointerDownRef.current = true
      if (!hasMoves) return
    } else {
      selectedOnPointerDownRef.current = false
    }

    const gridRect = gridRef.current?.getBoundingClientRect()
    const squareSize = gridRect && gridRect.width > 0 ? gridRect.width / 8 : 52

    dragRef.current = {
      pointerId: e.pointerId,
      fromSq: sq,
      piece: pieceOnSq.type,
      color: pieceOnSq.color,
      pointerType: e.pointerType || 'mouse',
      startX: e.clientX,
      startY: e.clientY,
      squareSize,
      isDragging: false,
      isPremove: false,
    }
  }

  const handleSquarePointerUp = (
    e: ReactPointerEvent<HTMLButtonElement>,
    sq: Square
  ) => {
    if (!interactive || e.button !== 2 || !rightDragRef.current) return
    const { fromSq, color } = rightDragRef.current
    rightDragRef.current = null

    const gridRect = gridRef.current?.getBoundingClientRect()
    const endSq =
      gridRect && gridRect.width > 0
        ? pointToSquare(e.clientX, e.clientY, gridRect, orientation) ?? sq
        : sq

    applyTacticalMark(fromSq, endSq, color)
  }

  const handleSquareButtonClick = (sq: Square) => {
    if (!interactive) return
    if (performance.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0
      return
    }
    if (markMode) {
      applyTacticalMark(sq, sq, markColor)
      return
    }
    if (selectedOnPointerDownRef.current) {
      selectedOnPointerDownRef.current = false
      return
    }
    clearAnnotations()
    lastDragDropMoveRef.current = null

    if (isPremoveMode && virtualBoard && premoveColor) {
      if (premoveSelectedSq && premoveTargets.has(sq)) {
        if (premoves.length < MAX_PREMOVES) {
          const moving = virtualBoard.get(premoveSelectedSq)
          const promotion: PieceSymbol | undefined =
            moving?.type === 'p' && (sq[1] === '8' || sq[1] === '1')
              ? 'q'
              : undefined
          onQueuePremove?.(premoveSelectedSq, sq, promotion)
          soundEffects.playSelect()
        }
        setPremoveSelectedSq(null)
        return
      }
      const vPiece = virtualBoard.get(sq)
      if (vPiece && vPiece.color === premoveColor) {
        if (premoveSelectedSq === sq) {
          setPremoveSelectedSq(null)
        } else if (premoves.length < MAX_PREMOVES) {
          setPremoveSelectedSq(sq)
          soundEffects.playSelect()
        }
        return
      }
      setPremoveSelectedSq(null)
      return
    }

    handleSquareClick(sq)
  }

  const hasTacticalMarks = tacticalSquares.size > 0 || tacticalArrows.length > 0

  return (
    <div
      data-board-view="2d"
      data-board-orientation={orientation}
      data-white-skin={resolvedWhiteSkin}
      data-black-skin={resolvedBlackSkin}
      data-board-theme={boardThemeId}
      className={`relative select-none ${sizeClass}`}
    >
      <div
        className={`relative rounded-2xl p-1.5 sm:p-3 border-2 ${theme.frameBg} ${theme.frameBorder} ring-1 ring-white/10 shadow-[0_22px_55px_rgba(0,0,0,0.62)] transition-colors duration-200`}
      >
        <div
          className="relative aspect-square w-full"
          onContextMenu={(e) => {
            if (interactive) e.preventDefault()
          }}
        >
          <div
            ref={gridRef}
            className="grid grid-cols-8 grid-rows-8 w-full h-full overflow-hidden rounded-lg ring-1 ring-black/40"
          >
            {displayRanks.map((rank, rIdx) =>
              displayFiles.map((file, fIdx) => {
                const sq = `${file}${rank}` as Square
                const trueFileIdx = FILES.indexOf(file)
                const isLight = (trueFileIdx + Number(rank)) % 2 === 0
                const piece = chess.get(sq)
                const isSelected = selectedSquare === sq
                const isPremoveSelected = isPremoveMode && premoveSelectedSq === sq
                const isPremoveTarget = isPremoveMode && premoveTargets.has(sq)
                const isPremoveFrom = premoveFromSet.has(sq)
                const premoveBadgeNum = premoveToBadgeMap.get(sq)
                const legalMove = legalTargets.get(sq)
                const isCaptureTarget = Boolean(legalMove && (legalMove.captured || piece))
                const isHintFrom = hintSquares?.from === sq
                const isHintTo = hintSquares?.to === sq
                const isLastMove = lastMove?.from === sq || lastMove?.to === sq
                const isKingChecked = inCheck && piece?.type === 'k' && piece.color === turn
                const isOwnInteractivePiece = Boolean(
                  interactive &&
                    (isPremoveMode
                      ? virtualBoard?.get(sq)?.color === premoveColor
                      : piece && piece.color === turn)
                )
                const isDragOrigin = draggingPiece?.fromSq === sq
                const isDragLegalHover = Boolean(
                  draggingPiece &&
                    dragHoverSq === sq &&
                    (draggingPiece.isPremove
                      ? getPremoveTargets(
                          draggingPiece.fromSq,
                          draggingPiece.piece,
                          draggingPiece.color
                        ).has(sq)
                      : legalMove)
                )
                const tacticalHighlightColor = tacticalSquares.get(sq)
                const showQualityBadge = Boolean(
                  lastMoveAnnotation && lastMoveAnnotation.square === sq
                )

                const spec = specMap.get(sq)
                const isMatched = matchedSet.has(sq)
                const showSpecHere = Boolean(spec) && (showGhostOverlay || highlightSpecsOnly)
                const baseSquareHex = isLight ? theme.lightSquare : theme.darkSquare
                const preferredCoordHex = isLight ? theme.darkSquare : theme.lightSquare
                const activeCoordOverlay = isSelected
                  ? 'selected'
                  : isKingChecked
                    ? 'check'
                    : isHintFrom
                      ? 'hintFrom'
                      : isHintTo
                        ? 'hintTo'
                        : isLastMove
                          ? 'lastMove'
                          : null
                const coordStyle = getReadableCoordStyle(
                  baseSquareHex,
                  preferredCoordHex,
                  activeCoordOverlay
                )

                return (
                  <button
                    key={sq}
                    type="button"
                    data-square={sq}
                    aria-label={`Square ${sq}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''}`}
                    onPointerDown={(e) => handleSquarePointerDown(e, sq)}
                    onPointerUp={(e) => handleSquarePointerUp(e, sq)}
                    onClick={() => handleSquareButtonClick(sq)}
                    style={{
                      backgroundColor: baseSquareHex,
                    }}
                    className={`relative w-full h-full min-w-0 min-h-0 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#81b64c] focus-visible:ring-inset ${
                      isOwnInteractivePiece || markMode ? 'touch-none' : 'touch-manipulation'
                    } ${
                      interactive
                        ? markMode
                          ? 'cursor-crosshair hover:brightness-105'
                          : isOwnInteractivePiece
                            ? 'cursor-grab active:cursor-grabbing hover:brightness-105'
                            : 'cursor-pointer hover:brightness-105'
                        : 'cursor-default'
                    }`}
                  >
                    {/* Board surface micro-texture overlay */}
                    {surfaceStyle && (
                      <span
                        style={surfaceStyle}
                        className="absolute inset-0 pointer-events-none"
                      />
                    )}

                    {/* High-contrast framed last move highlight */}
                    {isLastMove && !isSelected && !isPremoveSelected && (
                      <span className="absolute inset-0 bg-[#facc15]/42 ring-2 ring-inset ring-[#ca8a04]/85 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.45)] pointer-events-none" />
                    )}

                    {/* Queued Premove origin & destination crimson-rose tints */}
                    {isPremoveFrom && (
                      <span
                        data-premove-from={sq}
                        className="absolute inset-0 bg-rose-500/35 ring-2 ring-inset ring-rose-400/80 pointer-events-none z-[11]"
                      />
                    )}
                    {premoveBadgeNum !== undefined && (
                      <span
                        data-premove-to={sq}
                        className="absolute inset-0 bg-rose-600/45 ring-2 ring-inset ring-rose-300/95 pointer-events-none z-[11]"
                      />
                    )}

                    {/* High-contrast framed selected square highlight */}
                    {isSelected && (
                      <span className="absolute inset-0 bg-[#facc15]/56 ring-3 ring-inset ring-[#84cc16] shadow-[inset_0_0_0_4.5px_rgba(9,9,11,0.62)] pointer-events-none" />
                    )}

                    {/* Premove selected piece highlight */}
                    {isPremoveSelected && (
                      <span
                        data-premove-selected={sq}
                        className="absolute inset-0 bg-rose-500/45 ring-3 ring-inset ring-rose-300 shadow-[inset_0_0_0_4px_rgba(9,9,11,0.55)] pointer-events-none z-[12]"
                      />
                    )}

                    {/* Right-click / Mark Mode tactical square highlight circle/tint */}
                    {tacticalHighlightColor && (
                      <span
                        data-tactical-highlight={sq}
                        data-tactical-color={tacticalHighlightColor}
                        style={{
                          borderColor: tacticalHighlightColor,
                          backgroundColor: `${tacticalHighlightColor}2e`,
                        }}
                        className="absolute inset-0.5 rounded-full border-[3.5px] pointer-events-none z-[12]"
                      />
                    )}

                    {/* Drag-and-drop magnetic destination hover ring */}
                    {isDragLegalHover && (
                      <span
                        data-drag-hover={sq}
                        className={`absolute inset-0 pointer-events-none z-[25] ${
                          draggingPiece?.isPremove || isCaptureTarget
                            ? 'ring-4 ring-inset ring-rose-300/95 bg-rose-500/20'
                            : 'ring-4 ring-inset ring-white/90 bg-white/15'
                        }`}
                      />
                    )}

                    {/* Square landing ripple */}
                    {landingRipple && landingRipple.sq === sq && (
                      <span
                        key={landingRipple.key}
                        data-landing-ripple={sq}
                        style={{ borderColor: landingRipple.color }}
                        className="absolute inset-1 rounded-full border-2 animate-rc-ripple pointer-events-none z-[15]"
                      />
                    )}

                    {/* High-contrast Hint / Mentor Ping highlights (visible on green, gold, blue & black boards) */}
                    {isHintFrom && (
                      <>
                        <span className="absolute inset-0 ring-3 ring-inset ring-amber-300 bg-amber-400/38 shadow-[inset_0_0_0_5px_rgba(9,9,11,0.78)] animate-pulse pointer-events-none" />
                        <span className="absolute bottom-0.5 left-0.5 z-30 text-[7px] font-black uppercase tracking-tight px-1 py-px rounded bg-amber-300 text-slate-950 border border-slate-950 shadow pointer-events-none leading-none">
                          FROM
                        </span>
                      </>
                    )}
                    {isHintTo && (
                      <>
                        <span className="absolute inset-0 ring-3 ring-inset ring-lime-300 bg-cyan-400/36 shadow-[inset_0_0_0_5px_rgba(9,9,11,0.78)] animate-pulse pointer-events-none" />
                        <span className="absolute bottom-0.5 left-0.5 z-30 text-[7px] font-black uppercase tracking-tight px-1 py-px rounded bg-lime-300 text-slate-950 border border-slate-950 shadow pointer-events-none leading-none">
                          TO
                        </span>
                      </>
                    )}

                    {/* King in check indicator */}
                    {isKingChecked && (
                      <span className="absolute inset-0 bg-rose-600/58 ring-2 ring-inset ring-rose-200 shadow-[inset_0_0_0_3.5px_rgba(9,9,11,0.65)] animate-pulse pointer-events-none" />
                    )}

                    {/* Matched square VFX pulse */}
                    {showSpecHere && isMatched && (
                      <span
                        className={`absolute inset-0.5 rounded-sm ring-2 outline outline-1 outline-black/75 ${vfx.ringClass} animate-lock-pulse pointer-events-none z-10`}
                      />
                    )}

                    {/* Unmatched Lit-Cells or Ghost Blueprint overlay */}
                    {showSpecHere && !isMatched && (
                      <>
                        {targetMode === 'lit-cells' || !spec?.piece ? (
                          <span
                            className={`absolute inset-1 rounded-md border-2 border-dashed shadow-[0_0_0_1.5px_rgba(9,9,11,0.78),inset_0_0_0_1.5px_rgba(9,9,11,0.5)] pointer-events-none z-10 flex items-end justify-end p-0.5 ${
                              spec?.color === 'w'
                                ? 'border-sky-300 bg-sky-400/24'
                                : 'border-pink-300 bg-fuchsia-400/24'
                            }`}
                          >
                            <span
                              className={`text-[8px] font-black px-1 rounded leading-tight border border-slate-950 shadow ${
                                spec?.color === 'w'
                                  ? 'bg-sky-300 text-slate-950'
                                  : 'bg-pink-300 text-slate-950'
                              }`}
                            >
                              {spec?.color === 'w' ? 'W' : 'B'}
                            </span>
                          </span>
                        ) : (
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 animate-ghost-float">
                            <ChessPieceSvg
                              piece={spec.piece}
                              color={spec.color}
                              skinId={spec.color === 'w' ? resolvedWhiteSkin : resolvedBlackSkin}
                              ghost={true}
                              className="w-4/5 h-4/5"
                            />
                          </div>
                        )}
                      </>
                    )}

                    {/* Real Piece */}
                    {piece && (() => {
                      const isSlidePiece = slideDelta?.to === sq
                      const useSettleAnim = isSlidePiece && isLastMoveFromDrag
                      const useSlideAnim = isSlidePiece && !isLastMoveFromDrag
                      const slideStyle = useSlideAnim
                        ? ({
                            '--rc-dx': slideDelta.dx,
                            '--rc-dy': slideDelta.dy,
                          } as CSSProperties)
                        : undefined
                      return (
                        <div
                          key={`${fen}-${sq}`}
                          style={slideStyle}
                          className={`relative z-20 flex items-center justify-center w-full h-full transition-transform duration-200 ${
                            useSettleAnim
                              ? 'animate-rc-settle'
                              : useSlideAnim
                                ? 'animate-rc-slide'
                                : ''
                          } ${
                            isDragOrigin
                              ? 'opacity-25 scale-90'
                              : isSelected || isPremoveSelected
                                ? 'scale-[1.08] drop-shadow-[0_6px_8px_rgba(0,0,0,0.45)]'
                                : ''
                          }`}
                        >
                          <ChessPieceSvg
                            piece={piece.type}
                            color={piece.color}
                            skinId={piece.color === 'w' ? resolvedWhiteSkin : resolvedBlackSkin}
                          />
                        </div>
                      )
                    })()}

                    {/* Matched checkmark badge (hide if replaced by move quality badge on same corner) */}
                    {showSpecHere && isMatched && !showQualityBadge && (
                      <span
                        className={`absolute top-0.5 right-0.5 z-30 w-3.5 h-3.5 rounded-full flex items-center justify-center border border-black/65 ring-1 ring-white/85 shadow ${vfx.badgeClass}`}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}

                    {/* Live Move Quality Corner Badge (!! / ! / ✓ / ?!) */}
                    {showQualityBadge && lastMoveAnnotation && (
                      <span
                        data-move-quality-badge={lastMoveAnnotation.badge}
                        data-move-quality-square={sq}
                        style={{ backgroundColor: lastMoveAnnotation.color }}
                        className="absolute top-0.5 right-0.5 z-[34] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center text-[10px] font-black leading-none text-white border-[1.5px] border-stone-950 shadow-[0_2px_6px_rgba(0,0,0,0.6)] pointer-events-none"
                      >
                        {lastMoveAnnotation.badge}
                      </span>
                    )}

                    {/* Queued Premove Numbered Badge (1, 2, 3...) */}
                    {premoveBadgeNum !== undefined && (
                      <span
                        data-premove-badge={premoveBadgeNum}
                        data-premove-badge-square={sq}
                        className="absolute bottom-0.5 left-0.5 z-[34] w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-black leading-none bg-rose-600 text-white border border-rose-100 shadow-[0_2px_6px_rgba(0,0,0,0.6)] pointer-events-none"
                      >
                        {premoveBadgeNum}
                      </span>
                    )}

                    {/* King Check miniature icon */}
                    {isKingChecked && (
                      <span className="absolute top-0.5 left-0.5 z-30 bg-rose-600 text-white border border-white/80 rounded-full p-0.5 shadow">
                        <ShieldAlert className="w-2.5 h-2.5" />
                      </span>
                    )}

                    {/* Premove geometric target indicator */}
                    {isPremoveTarget && (
                      <span
                        data-premove-target={sq}
                        className="absolute z-30 w-[26%] h-[26%] rounded-full bg-rose-400/80 border-2 border-rose-100 shadow-[0_0_0_2px_rgba(9,9,11,0.55)] pointer-events-none"
                      />
                    )}

                    {/* Universal High-Contrast Dual-Ring Legal Move Dots & Capture Reticles */}
                    {legalMove && !isCaptureTarget && (
                      <span
                        data-legal-move="move"
                        style={{
                          backgroundColor: MOVE_INDICATOR_PALETTE.moveCoreHex,
                          borderColor: MOVE_INDICATOR_PALETTE.moveRingHex,
                          boxShadow: `0 0 0 2px ${MOVE_INDICATOR_PALETTE.moveOuterHex}, 0 2px 6px rgba(0,0,0,0.62)`,
                        }}
                        className="absolute z-30 w-[29%] h-[29%] rounded-full border-2 pointer-events-none"
                      />
                    )}
                    {legalMove && isCaptureTarget && (
                      <>
                        <span className="absolute inset-0 bg-rose-500/20 pointer-events-none z-10" />
                        <span
                          data-legal-move="capture"
                          style={{
                            borderColor: MOVE_INDICATOR_PALETTE.captureCoreHex,
                            boxShadow: `0 0 0 2px ${MOVE_INDICATOR_PALETTE.captureOuterHex}, inset 0 0 0 2px ${MOVE_INDICATOR_PALETTE.captureRingHex}, 0 2px 8px rgba(0,0,0,0.65)`,
                          }}
                          className="absolute inset-[5%] z-30 rounded-full border-[3.5px] pointer-events-none"
                        />
                      </>
                    )}

                    {/* Adaptive High-Contrast Coordinates */}
                    {fIdx === 0 && (
                      <span
                        style={coordStyle}
                        className="absolute top-0.5 left-1 z-30 text-[11px] font-extrabold leading-none pointer-events-none"
                      >
                        {rank}
                      </span>
                    )}
                    {rIdx === 7 && (
                      <span
                        style={coordStyle}
                        className="absolute bottom-0.5 right-1 z-30 text-[11px] font-extrabold leading-none pointer-events-none"
                      >
                        {file}
                      </span>
                    )}
                  </button>
                )
              })
            )}
          </div>

          {/* Queued Premoves Dashed Crimson Trajectory Arrows */}
          {premoves.length > 0 && (
            <svg
              viewBox="0 0 800 800"
              data-testid="premove-arrows-svg"
              className="absolute inset-0 w-full h-full pointer-events-none z-[33]"
            >
              {premoves.map((pm, idx) =>
                renderTacticalArrow(
                  { from: pm.from, to: pm.to, color: '#f43f5e' },
                  orientation,
                  idx,
                  { dashed: true, opacity: 0.9, keyPrefix: 'premove' }
                )
              )}
            </svg>
          )}

          {/* Right-Click / Mark Mode Tactical SVG Arrows Layer */}
          {tacticalArrows.length > 0 && (
            <svg
              viewBox="0 0 800 800"
              data-testid="tactical-arrows-svg"
              className="absolute inset-0 w-full h-full pointer-events-none z-[35]"
            >
              {tacticalArrows.map((arrow, idx) =>
                renderTacticalArrow(arrow, orientation, idx)
              )}
            </svg>
          )}

          {/* Unclipped Floating Lock-In & Flow Streak Micro-Popups */}
          {lockBadges.length > 0 && (
            <div className="absolute inset-0 pointer-events-none z-40">
              {lockBadges.map((badge) => {
                const { row, col } = squareToDisplayRC(badge.sq, orientation)
                const badgeStyleClass =
                  badge.tone === 'architect'
                    ? 'bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-stone-950 border-amber-100 shadow-[0_6px_16px_rgba(245,158,11,0.5)]'
                    : badge.tone === 'flow'
                      ? 'bg-amber-400 text-stone-950 border-amber-100 shadow-[0_6px_14px_rgba(245,158,11,0.45)]'
                      : `${vfx.badgeClass} border-white/80 shadow-[0_4px_12px_rgba(0,0,0,0.45)]`
                return (
                  <span
                    key={badge.id}
                    data-lock-badge={badge.sq}
                    style={{
                      left: `${(col + 0.5) * 12.5}%`,
                      top: `${row * 12.5}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full border text-[10px] font-black tracking-wide whitespace-nowrap animate-rc-float-badge ${badgeStyleClass}`}
                  >
                    {badge.label}
                  </span>
                )
              })}
            </div>
          )}

          {/* Zero-Rerender Lifted Drag Piece Overlay */}
          {draggingPiece && (
            <div
              ref={dragGhostRef}
              data-testid="drag-piece-overlay"
              style={{
                width: `${draggingPiece.squareSize}px`,
                height: `${draggingPiece.squareSize}px`,
                transform: `translate3d(${dragPosRef.current.x}px, ${dragPosRef.current.y}px, 0) scale(1.14)`,
                willChange: 'transform',
              }}
              className="absolute top-0 left-0 z-50 pointer-events-none flex items-center justify-center drop-shadow-[0_14px_16px_rgba(0,0,0,0.52)]"
            >
              <ChessPieceSvg
                piece={draggingPiece.piece}
                color={draggingPiece.color}
                skinId={
                  draggingPiece.color === 'w' ? resolvedWhiteSkin : resolvedBlackSkin
                }
              />
            </div>
          )}
        </div>

        {/* Promotion Modal */}
        {activePendingPromotion && (
          <PromotionPicker
            turn={turn}
            skinId={turn === 'w' ? resolvedWhiteSkin : resolvedBlackSkin}
            onPick={(promo) => {
              lastDragDropMoveRef.current = null
              finishPromotion(promo)
            }}
            onCancel={handleCancelPromotion}
          />
        )}
      </div>

      {/* Sleek Board Utility Bar: Mobile+Desktop Mark / Draw Toggle + Cancel Premove Pill */}
      {(interactive || premoves.length > 0) && (
        <div
          data-testid="board-mark-bar"
          className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 px-1"
        >
          {interactive && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#21201d]/95 border border-[#3d3b38] px-2 py-1 shadow-sm">
              <button
                type="button"
                data-testid="mark-mode-toggle"
                aria-pressed={markMode}
                title="Toggle tactical Mark / Draw mode (tap square to highlight, drag to draw arrow)"
                onClick={() => {
                  soundEffects.playUiClick()
                  setMarkMode((v) => !v)
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold transition cursor-pointer touch-manipulation ${
                  markMode
                    ? 'bg-amber-400/20 text-amber-200 border border-amber-400/55'
                    : 'text-stone-300 hover:text-white border border-transparent'
                }`}
              >
                <Pencil className="w-3 h-3" />
                <span>Mark</span>
              </button>

              <div className="flex items-center gap-1.5 pl-0.5" role="group" aria-label="Mark colors">
                {MARK_PALETTE.map((swatch) => {
                  const isActive = markColor === swatch.hex
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      data-mark-color={swatch.id}
                      aria-label={`Mark color ${swatch.label}`}
                      aria-pressed={isActive}
                      onClick={() => {
                        setMarkColor(swatch.hex)
                        if (!markMode) setMarkMode(true)
                      }}
                      style={{ backgroundColor: swatch.hex }}
                      className={`w-4.5 h-4.5 rounded-full transition cursor-pointer touch-manipulation ${
                        isActive
                          ? 'ring-2 ring-white ring-offset-1 ring-offset-[#21201d] scale-110'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    />
                  )
                })}
              </div>

              {markMode && (
                <span className="hidden sm:inline text-[10px] text-amber-200/80 pl-0.5 select-none">
                  Tap square · drag arrow
                </span>
              )}

              {(markMode || hasTacticalMarks) && (
                <button
                  type="button"
                  data-testid="clear-marks-button"
                  disabled={!hasTacticalMarks}
                  onClick={() => {
                    soundEffects.playUiClick()
                    clearAnnotations()
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-stone-300 hover:text-white hover:bg-[#302e2b] disabled:opacity-35 transition cursor-pointer touch-manipulation"
                >
                  <Eraser className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          )}

          {(canConfigurePremoves || (premoves.length > 0 && onClearPremoves)) && (
            <div className="inline-flex items-center gap-1.5 ml-auto">
              {canConfigurePremoves && (
                <button
                  type="button"
                  data-testid="premove-toggle-button"
                  aria-pressed={premovesEnabled}
                  title="Toggle premoves (queue moves ahead during opponent's turn)"
                  onClick={handleTogglePremoves}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border shadow-sm transition cursor-pointer touch-manipulation ${
                    premovesEnabled
                      ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-400/45'
                      : 'bg-[#21201d]/95 hover:bg-[#2c2a26] text-stone-400 border-[#3d3b38]'
                  }`}
                >
                  <span>{premovesEnabled ? 'Premove: ON' : 'Premove: OFF'}</span>
                </button>
              )}

              {premoves.length > 0 && onClearPremoves && (
                <button
                  type="button"
                  data-testid="cancel-premove-button"
                  onClick={() => {
                    soundEffects.playUiClick()
                    setPremoveSelectedSq(null)
                    onClearPremoves()
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 border border-rose-400/55 text-[11px] font-bold shadow-sm transition cursor-pointer touch-manipulation"
                >
                  <X className="w-3 h-3" />
                  <span>Cancel Premove ({premoves.length})</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
