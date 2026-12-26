import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { useEffect, useState } from 'react'
import { soundEffects } from '../audio/soundEffects'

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

  const fen = chess.fen()
  const turn: Color = chess.turn()
  const inCheck = chess.inCheck()

  const clearSelection = () => {
    setSelectedSquare(null)
    setLegalTargets(new Map())
    setPendingPromotion(null)
    onSelectPiece?.(null, null)
  }

  // Clear active square selection if the position changes externally (AI reply, rewind, reset)
  useEffect(() => {
    setSelectedSquare(null)
    setLegalTargets(new Map())
    setPendingPromotion(null)
  }, [fen])

  const selectSquare = (sq: Square, pieceType: PieceSymbol) => {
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
      onNudge?.(
        inCheck
          ? 'Your King is in Check! Pick a move that shields or moves your King out of danger.'
          : 'This piece has no open legal squares right now. Try selecting another piece of this turn!'
      )
    } else {
      soundEffects.playSelect()
    }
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
      onNudge?.(
        `It is ${turn === 'w' ? 'White' : 'Black'}'s turn — click a ${turn === 'w' ? 'light (White)' : 'dark (Black)'} piece to move.`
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
    finishPromotion,
    cancelPromotion,
    clearSelection,
  }
}
