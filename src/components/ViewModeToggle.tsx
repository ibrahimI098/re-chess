import { Box, Square } from 'lucide-react'
import type { BoardViewMode } from '../types/game'

interface ViewModeToggleProps {
  value: BoardViewMode
  onChange: (mode: BoardViewMode) => void
  size?: 'sm' | 'md'
}

/**
 * Shared 2D / 3D board perspective toggle used consistently across play arenas and Store preview.
 */
export function ViewModeToggle({
  value,
  onChange,
  size = 'md',
}: ViewModeToggleProps) {
  const iconCls = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'
  const btnCls =
    size === 'sm'
      ? 'min-h-[36px] px-2.5 py-1 text-[11px]'
      : 'min-h-[40px] px-3 py-1.5 text-xs'

  return (
    <div
      role="group"
      aria-label="Board view mode"
      className="inline-flex rounded-lg bg-[#21201d] p-0.5 border border-[#3d3b38]"
    >
      <button
        type="button"
        data-testid="view-mode-2d"
        aria-pressed={value === '2d'}
        onClick={() => onChange('2d')}
        className={`inline-flex items-center justify-center gap-1 rounded-md font-bold transition cursor-pointer touch-manipulation ${btnCls} ${
          value === '2d'
            ? 'bg-[#81b64c] text-white rc-keep-white shadow-xs'
            : 'text-stone-400 hover:text-stone-100'
        }`}
      >
        <Square className={iconCls} />
        2D
      </button>
      <button
        type="button"
        data-testid="view-mode-3d"
        aria-pressed={value === '3d'}
        onClick={() => onChange('3d')}
        className={`inline-flex items-center justify-center gap-1 rounded-md font-bold transition cursor-pointer touch-manipulation ${btnCls} ${
          value === '3d'
            ? 'bg-[#81b64c] text-white rc-keep-white shadow-xs'
            : 'text-stone-400 hover:text-stone-100'
        }`}
      >
        <Box className={iconCls} />
        3D
      </button>
    </div>
  )
}
