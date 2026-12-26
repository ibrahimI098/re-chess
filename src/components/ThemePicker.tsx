import { Check, Moon, Palette, Sparkles, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { UI_THEMES, getUiTheme } from '../config/uiThemes'
import type { BoardThemeId, UiThemeId } from '../types/game'

interface ThemePickerProps {
  value: UiThemeId
  onChange: (theme: UiThemeId) => void
  onSuggestBoard?: (boardId: BoardThemeId) => void
  variant?: 'popover' | 'showcase'
}

export function ThemePicker({
  value,
  onChange,
  onSuggestBoard,
  variant = 'popover',
}: ThemePickerProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const active = getUiTheme(value)

  useEffect(() => {
    if (!open) return
    const handleOutside = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handleOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  if (variant === 'showcase') {
    return (
      <div
        data-testid="theme-showcase-grid"
        className="rc-card p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#81b64c]" />
            <h2 className="text-sm font-extrabold text-white">
              Choose Your Interface Atmosphere
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#81b64c]/15 text-[#a3d160] font-semibold">
              {active.name} Active
            </span>
          </div>
          <p className="text-xs text-stone-400">
            Designed for eye comfort — switch anytime between warm daylight &amp; cozy night themes
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {UI_THEMES.map((theme) => {
            const selected = theme.id === value
            return (
              <button
                key={theme.id}
                type="button"
                data-testid={`ui-theme-${theme.id}`}
                onClick={() => onChange(theme.id)}
                className={`group text-left rounded-xl p-2.5 border transition cursor-pointer ${
                  selected
                    ? 'border-[#81b64c] ring-2 ring-[#81b64c]/35 bg-[#302e2b]'
                    : 'border-[#3d3b38] bg-[#21201d] hover:border-[#4a4742]'
                }`}
              >
                {/* Mini UI Swatch Preview */}
                <div
                  style={{ backgroundColor: theme.previewBg }}
                  className="h-11 rounded-lg border border-black/15 p-1.5 flex flex-col justify-between mb-2 shadow-inner"
                >
                  <div className="flex items-center justify-between">
                    <span
                      style={{ backgroundColor: theme.previewCard }}
                      className="w-10 h-3 rounded-xs border border-black/10"
                    />
                    <span
                      style={{ backgroundColor: theme.previewAccent }}
                      className="w-3.5 h-3.5 rounded-full shadow-xs"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span
                      style={{ backgroundColor: theme.previewText }}
                      className="w-6 h-1.5 rounded-full opacity-75"
                    />
                    <span
                      style={{ backgroundColor: theme.previewAccent }}
                      className="w-4 h-1.5 rounded-full"
                    />
                  </div>
                </div>

                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] sm:text-xs font-extrabold text-white leading-tight">
                    {theme.name}
                  </span>
                  {selected ? (
                    <Check className="w-3.5 h-3.5 text-[#81b64c] shrink-0 mt-0.5" />
                  ) : theme.mode === 'light' ? (
                    <Sun className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <Moon className="w-3 h-3 text-sky-400 shrink-0 mt-0.5" />
                  )}
                </div>
                <div className="text-[10px] text-stone-400 truncate mt-0.5">
                  {theme.tagline}
                </div>
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-stone-400">
          <span>
            <strong className="text-stone-200">{active.name}:</strong>{' '}
            {active.psychologyNote}
          </span>
          {onSuggestBoard && (
            <button
              type="button"
              onClick={() => onSuggestBoard(active.suggestedBoard)}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#a3d160] hover:underline cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Pair Suggested Board Surface
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="theme-picker-trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        title="Change Interface Color & Theme"
        className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[34px] px-2.5 py-1.5 rc-btn-ghost text-xs font-bold touch-manipulation"
      >
        <span
          style={{
            backgroundColor: active.previewBg,
            borderColor: active.previewAccent,
          }}
          className="w-3.5 h-3.5 rounded-full border-2 shrink-0"
        />
        <Palette className="w-3.5 h-3.5 text-[#81b64c]" />
        <span className="hidden sm:inline">{active.name}</span>
      </button>

      {open && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-[60] sm:hidden"
          />
          <div
            role="dialog"
            aria-label="Interface color and theme picker"
            data-testid="theme-picker-popover"
            className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 max-h-[80dvh] overflow-y-auto overscroll-contain rounded-2xl rc-card p-3 shadow-2xl z-[61] space-y-2.5"
          >
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-extrabold text-white">
              Interface Color &amp; Theme
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              {active.mode === 'light' ? 'Daylight' : 'Night'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {UI_THEMES.map((theme) => {
              const selected = theme.id === value
              return (
                <button
                  key={theme.id}
                  type="button"
                  data-testid={`popover-theme-${theme.id}`}
                  onClick={() => {
                    onChange(theme.id)
                    setOpen(false)
                  }}
                  className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-2 rounded-xl border text-left transition cursor-pointer touch-manipulation ${
                    selected
                      ? 'border-[#81b64c] bg-[#81b64c]/15'
                      : 'border-[#3d3b38] bg-[#21201d] hover:bg-[#302e2b]'
                  }`}
                >
                  <span
                    style={{ backgroundColor: theme.previewBg }}
                    className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg border border-black/20 flex items-center justify-center shrink-0"
                  >
                    <span
                      style={{ backgroundColor: theme.previewAccent }}
                      className="w-2.5 h-2.5 rounded-full"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] sm:text-xs font-bold text-white leading-tight">
                      {theme.name}
                    </div>
                    <div className="text-[10px] text-stone-400 leading-tight mt-0.5">
                      {theme.mode === 'light' ? 'Warm Light' : 'Cozy Dark'}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          <p className="px-1 text-[11px] text-stone-400 leading-snug">
            {active.psychologyNote}
          </p>
        </div>
        </>
      )}
    </div>
  )
}
