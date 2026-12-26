import type { Color, PieceSymbol } from 'chess.js'
import { X } from 'lucide-react'
import { useEffect } from 'react'
import type { PieceSkinId } from '../types/game'
import { ChessPieceSvg } from './pieces/ChessPieceSvg'

interface PromotionPickerProps {
  turn: Color
  skinId: PieceSkinId
  onPick: (promo: PieceSymbol) => void
  onCancel?: () => void
}

const PROMOTION_CHOICES: Array<{ piece: PieceSymbol; label: string }> = [
  { piece: 'q', label: 'Queen' },
  { piece: 'n', label: 'Knight' },
  { piece: 'r', label: 'Rook' },
  { piece: 'b', label: 'Bishop' },
]

/**
 * Overlay picker displayed when a pawn reaches the promotion rank in either 2D or 3D view.
 * Supports Escape, backdrop tap, and explicit Cancel so accidental taps can always be undone.
 */
export function PromotionPicker({
  turn,
  skinId,
  onPick,
  onCancel,
}: PromotionPickerProps) {
  useEffect(() => {
    if (!onCancel) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        onCancel()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose pawn promotion piece"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel?.()
        }
      }}
      className="absolute inset-0 z-40 bg-black/80 backdrop-blur-xs rounded-xl flex flex-col items-center justify-center p-4 gap-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col items-center gap-3 rounded-2xl bg-[#1e1d1a]/95 border border-[#3d3b38] px-4 py-4 shadow-2xl max-w-full"
      >
        <div className="text-sm font-bold text-white text-center">
          Pawn Reached the End! Choose Promotion:
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {PROMOTION_CHOICES.map(({ piece, label }) => (
            <button
              key={piece}
              type="button"
              aria-label={`Promote to ${label}`}
              title={label}
              onClick={() => onPick(piece)}
              className="w-14 h-14 rounded-xl bg-[#302e2b] hover:bg-[#81b64c]/30 border border-[#81b64c] flex items-center justify-center transition cursor-pointer touch-manipulation"
            >
              <ChessPieceSvg piece={piece} color={turn} skinId={skinId} />
            </button>
          ))}
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#272522] hover:bg-[#35322e] border border-[#4a4742] text-xs font-bold text-stone-200 transition cursor-pointer touch-manipulation"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}
