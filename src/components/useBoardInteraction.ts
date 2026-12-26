import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'
import { haptics } from '../utils/haptics'

interface UseBoardInteractionParams {
  chess: Chess
  interactive: boolean
  onSelectPiece?: (piece: PieceSymbol | null, square: Square | null) => void
  onAttemptMove?: (from: Square, to: Square, promotion?: PieceSymbol) => void
  onNudge?: (message: string) => void
}

export interface BoardInteractionState {
  selectedSquare: Square | null
  legalTargets: Map<Square, Move>
  pendingPromotion: { from: Square; to: Square } | null
  handleSquareClick: (sq: Square) => void
  selectSquareDirect: (sq: Square) => boolean
  commitMoveDirect: (from: Square, to: Square) => boolean
  finishPromotion: (promo: PieceSymbol) => void
  cancelPromotion: () => void
  clearSelection: () => void
}

/**
 * Shared square-selection, legal-target lookup, pawn promotion, and coaching nudge
 * state machine used identically by both the 2D board and the WebGL 3D board.
 */
export function useBoardInteraction({
  chess,
  interactive,
  onSelectPiece,
  onAttemptMove,
  onNudge,
}: UseBoardInteractionParams): BoardInteractionState {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null)
  const [legalTargets, setLegalTargets] = useState<Map<Square, Move>>(new Map())
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square
    to: Square
  } | null>(null)

  const onSelectPieceRef = useRef(onSelectPiece)
  onSelectPieceRef.current = onSelectPiece

  const fen = chess.fen()
  const turn: Color = chess.turn()
  const inCheck = chess.inCheck()

  const clearSelection = () => {
    setSelectedSquare(null)
    setLegalTargets(new Map())
    setPendingPromotion(null)
    onSelectPieceRef.current?.(null, null)
  }

  // Clear active square selection if the position changes externally (AI reply, rewind, reset)
  useEffect(() => {
    setSelectedSquare(null)
    setLegalTargets(new Map())
    setPendingPromotion(null)
    onSelectPieceRef.current?.(null, null)
  }, [fen])

  // Clear selection & pending promotion if board becomes non-interactive (timeout, solve, lock)
  useEffect(() => {
    if (interactive) return
    setSelectedSquare(null)
    setLegalTargets(new Map())
    setPendingPromotion(null)
    onSelectPieceRef.current?.(null, null)
  }, [interactive])

  // Escape key cleanly deselects active square or cancels pending promotion
  useEffect(() => {
    if (!selectedSquare && !pendingPromotion) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (pendingPromotion) {
        setPendingPromotion(null)
        setSelectedSquare(null)
        setLegalTargets(new Map())
        onSelectPieceRef.current?.(null, null)
        soundEffects.playUiClick()
      } else if (selectedSquare) {
        setSelectedSquare(null)
        setLegalTargets(new Map())
        onSelectPieceRef.current?.(null, null)
        soundEffects.playUiClick()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [selectedSquare, pendingPromotion])

  const selectSquare = (sq: Square, pieceType: PieceSymbol): boolean => {
    const verboseMoves = chess.moves({ square: sq, verbose: true })
    const map = new Map<Square, Move>()
    for (const m of verboseMoves) {
      map.set(m.to, m)
    }
    setSelectedSquare(sq)
    setLegalTargets(map)
    onSelectPiece?.(pieceType, sq)
    if (verboseMoves.length === 0) {
      soundEffects.playBlocked()
      haptics.blocked()
      onNudge?.(
        inCheck
          ? 'Your King is in Check! Pick a move that shields or moves your King out of danger.'
          : 'This piece has no open legal squares right now. Try selecting another piece of this turn!'
      )
      return false
    } else {
      soundEffects.playSelect()
      haptics.pickup()
      return true
    }
  }

  const selectSquareDirect = (sq: Square): boolean => {
    if (!interactive || pendingPromotion) return false
    const pieceOnSq = chess.get(sq)
    if (!pieceOnSq || pieceOnSq.color !== turn) return false
    return selectSquare(sq, pieceOnSq.type)
  }

  const commitMoveDirect = (from: Square, to: Square): boolean => {
    if (!interactive || pendingPromotion || from === to) return false
    const pieceOnFrom = chess.get(from)
    if (!pieceOnFrom || pieceOnFrom.color !== turn) return false
    const verboseMoves = chess.moves({ square: from, verbose: true })
    const moveObj = verboseMoves.find((m) => m.to === to)
    if (!moveObj) return false
    if (moveObj.promotion) {
      setPendingPromotion({ from, to })
      return true
    }
    clearSelection()
    onAttemptMove?.(from, to)
    return true
  }

  const handleSquareClick = (sq: Square) => {
    if (!interactive || pendingPromotion) return

    const pieceOnSq = chess.get(sq)

    if (selectedSquare && legalTargets.has(sq)) {
      const moveObj = legalTargets.get(sq)!
      if (moveObj.promotion) {
        setPendingPromotion({ from: selectedSquare, to: sq })
        return
      }
      const from = selectedSquare
      clearSelection()
      onAttemptMove?.(from, sq)
      return
    }

    if (pieceOnSq && pieceOnSq.color === turn) {
      if (selectedSquare === sq) {
        clearSelection()
      } else {
        selectSquare(sq, pieceOnSq.type)
      }
      return
    }

    if (pieceOnSq && pieceOnSq.color !== turn) {
      clearSelection()
      soundEffects.playBlocked()
      haptics.blocked()
      onNudge?.(
        `It is ${turn === 'w' ? 'White' : 'Black'}'s turn — tap or drag a ${turn === 'w' ? 'light (White)' : 'dark (Black)'} piece to move.`
      )
      return
    }

    if (selectedSquare) {
      clearSelection()
    }
  }

  const finishPromotion = (promo: PieceSymbol) => {
    if (!pendingPromotion) return
    const { from, to } = pendingPromotion
    setPendingPromotion(null)
    clearSelection()
    onAttemptMove?.(from, to, promo)
  }

  const cancelPromotion = () => {
    if (!pendingPromotion) return
    setPendingPromotion(null)
    clearSelection()
    soundEffects.playUiClick()
  }

  return {
    selectedSquare,
    legalTargets,
    pendingPromotion,
    handleSquareClick,
    selectSquareDirect,
    commitMoveDirect,
    finishPromotion,
    cancelPromotion,
    clearSelection,
  }
}
