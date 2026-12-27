import {
  BookOpen,
  Check,
  CloudLightning,
  CloudRain,
  Coffee,
  Droplets,
  FastForward,
  Flame,
  Headphones,
  Moon,
  Mountain,
  Play,
  Sparkles,
  TrainFront,
  Vibrate,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
} from 'lucide-react'
import { type ComponentType, useEffect, useMemo, useRef, useState } from 'react'
import {
  AMBIENT_MOODS,
  COZY_PRESETS,
  type AmbientMoodCategory,
  type AmbientMoodConfig,
  type AmbientMoodIconName,
  type AmbientMoodId,
  type CozyPreset,
  ambientSoundscapes,
  getAmbientMood,
} from '../audio/ambientSoundscapes'
import { soundEffects } from '../audio/soundEffects'

export interface AudioMoodDrawerProps {
  mood: AmbientMoodId
  sfxVolume: number
  ambientVolume: number
  muted: boolean
  autoMatchMood: boolean
  onSelectMood: (mood: AmbientMoodId) => void
  onChangeSfxVolume: (volume: number) => void
  onChangeAmbientVolume: (volume: number) => void
  onToggleMute: () => void
  onToggleAutoMatch: () => void
  ambientVisualsEnabled?: boolean
  onToggleAmbientVisuals?: (enabled: boolean) => void
  hapticsEnabled?: boolean
  onToggleHaptics?: (enabled: boolean) => void
  premovesEnabled?: boolean
  onTogglePremoves?: (enabled: boolean) => void
  onApplyCozyPreset?: (preset: CozyPreset) => void
}

const MOOD_ICONS: Record<AmbientMoodIconName, ComponentType<{ className?: string }>> = {
  VolumeX,
  CloudRain,
  CloudLightning,
  Wind,
  Flame,
  Coffee,
  Waves,
  Moon,
  Droplets,
  BookOpen,
  Mountain,
  TrainFront,
}

const CATEGORY_ORDER: Array<{ id: AmbientMoodCategory; label: string }> = [
  { id: 'cozy', label: 'Cozy' },
  { id: 'nature', label: 'Nature' },
  { id: 'focus', label: 'Focus' },
]

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

export function AudioMoodDrawer({
  mood,
  sfxVolume,
  ambientVolume,
  muted,
  autoMatchMood,
  onSelectMood,
  onChangeSfxVolume,
  onChangeAmbientVolume,
  onToggleMute,
  onToggleAutoMatch,
  ambientVisualsEnabled = true,
  onToggleAmbientVisuals,
  hapticsEnabled = true,
  onToggleHaptics,
  premovesEnabled = true,
  onTogglePremoves,
  onApplyCozyPreset,
}: AudioMoodDrawerProps) {
  const [open, setOpen] = useState(false)
  const [previewPulse, setPreviewPulse] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const previewTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([])

  const activeMood = getAmbientMood(mood)
  const ActiveIcon = muted
    ? VolumeX
    : mood === 'off'
      ? Volume2
      : MOOD_ICONS[activeMood.iconName] ?? Headphones

  const safeSfxPct = Math.round(clamp01(sfxVolume) * 100)
  const safeAmbientPct = Math.round(clamp01(ambientVolume) * 100)
  const isAmbientActive = !muted && mood !== 'off' && safeAmbientPct > 0

  const groupedMoods = useMemo(() => {
    const groups: Record<AmbientMoodCategory, AmbientMoodConfig[]> = {
      cozy: [],
      nature: [],
      focus: [],
    }
    for (const item of AMBIENT_MOODS) {
      groups[item.category].push(item)
    }
    return groups
  }, [])

  // Cleanup any preview timers on unmount
  useEffect(() => {
    return () => {
      for (const t of previewTimersRef.current) {
        clearTimeout(t)
      }
      previewTimersRef.current = []
    }
  }, [])

  // Close on outside pointerdown or Escape key
  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const clearPreviewTimers = () => {
    for (const t of previewTimersRef.current) {
      clearTimeout(t)
    }
    previewTimersRef.current = []
  }

  const handleTestSfx = () => {
    if (muted || safeSfxPct === 0) return
    clearPreviewTimers()
    soundEffects.unlockAudio()
    soundEffects.playMove(undefined, 'n')
    setPreviewPulse(true)
    const snapTimer = setTimeout(() => {
      soundEffects.playSnapMatch(2)
    }, 150)
    const pulseTimer = setTimeout(() => {
      setPreviewPulse(false)
    }, 360)
    previewTimersRef.current.push(snapTimer, pulseTimer)
  }

  const handlePickMood = (nextMood: AmbientMoodId) => {
    soundEffects.unlockAudio()
    ambientSoundscapes.unlockAudio()
    if (muted && nextMood !== 'off') {
      onToggleMute()
    }
    if (nextMood !== 'off' && safeAmbientPct === 0) {
      onChangeAmbientVolume(0.45)
    }
    soundEffects.playUiClick()
    onSelectMood(nextMood)
  }

  const handlePickCozyPreset = (preset: CozyPreset) => {
    soundEffects.unlockAudio()
    ambientSoundscapes.unlockAudio()
    if (muted) {
      onToggleMute()
    }
    if (safeAmbientPct === 0) {
      onChangeAmbientVolume(0.45)
    }
    soundEffects.playUiClick()
    if (onApplyCozyPreset) {
      onApplyCozyPreset(preset)
    } else {
      onSelectMood(preset.moodId)
    }
  }

  const handleMuteClick = () => {
    if (muted) {
      soundEffects.unlockAudio()
      ambientSoundscapes.unlockAudio()
    }
    onToggleMute()
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="audio-mood-trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Sound and Atmosphere: ${muted ? 'Muted' : isAmbientActive ? activeMood.name : 'SFX Only'}`}
        title={
          muted
            ? 'Audio Muted — Open Sound & Atmosphere'
            : mood !== 'off' && safeAmbientPct === 0
              ? `${activeMood.name} (Atmosphere Volume 0%)`
              : `Atmosphere: ${activeMood.name}`
        }
        onClick={() => {
          soundEffects.unlockAudio()
          ambientSoundscapes.unlockAudio()
          setOpen((prev) => !prev)
        }}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rc-btn-ghost text-xs font-bold relative touch-manipulation"
      >
        <span
          className="inline-flex items-center justify-center shrink-0"
          style={isAmbientActive ? { color: activeMood.accentHex } : undefined}
        >
          <ActiveIcon
            className={`w-3.5 h-3.5 shrink-0 ${
              muted
                ? 'text-stone-400'
                : isAmbientActive
                  ? ''
                  : 'text-stone-200'
            }`}
          />
        </span>
        <span className="hidden sm:inline max-w-[76px] truncate">
          {muted ? 'Muted' : !isAmbientActive ? 'SFX' : activeMood.shortLabel}
        </span>
        {isAmbientActive && (
          <span
            aria-hidden="true"
            className="relative inline-flex w-2 h-2 shrink-0 items-center justify-center"
          >
            <span
              className="absolute inset-0 rounded-full opacity-55 animate-ping motion-reduce:animate-none"
              style={{ backgroundColor: activeMood.accentHex }}
            />
            <span
              className="relative w-1.5 h-1.5 rounded-full"
              style={{
                backgroundColor: activeMood.accentHex,
                boxShadow: `0 0 8px ${activeMood.accentHex}`,
              }}
            />
          </span>
        )}
      </button>

      {open && (
        <>
          {/* Mobile Bottom-Sheet Backdrop */}
          <div
            aria-hidden="true"
            data-testid="audio-mood-backdrop"
            onClick={() => setOpen(false)}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px] z-[60] sm:hidden"
          />

          {/* Responsive Popover (Desktop) / Bottom Sheet (Mobile) */}
          <div
            role="dialog"
            aria-label="Sound and Atmosphere Controls"
            data-testid="audio-mood-drawer"
            className="fixed inset-x-0 bottom-0 z-[61] rounded-t-3xl max-h-[86dvh] pb-safe flex flex-col sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[376px] sm:max-h-[82dvh] sm:rounded-2xl sm:pb-0 rc-card shadow-2xl overflow-hidden"
          >
            {/* Mobile Sheet Handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-[#4a4742]" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#3d3b38] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Headphones
                  className="w-4 h-4 shrink-0"
                  style={{ color: isAmbientActive ? activeMood.accentHex : '#81b64c' }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-xs font-extrabold text-white truncate">
                      Sound &amp; Atmosphere
                    </h3>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#81b64c]/15 text-[#a3d160] shrink-0">
                      Zero Music
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400 truncate">
                    {muted ? 'All audio muted' : activeMood.moodLine}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="audio-toggle-mute"
                  onClick={handleMuteClick}
                  aria-pressed={muted}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition ${
                    muted
                      ? 'border-rose-500/45 bg-rose-950/50 text-rose-300'
                      : 'border-[#4a4742] bg-[#21201d] text-stone-200 hover:bg-[#302e2b]'
                  }`}
                >
                  {muted ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>Muted</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[#81b64c]" />
                      <span>Mute All</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Close Sound and Atmosphere panel"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-[#302e2b] transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="overflow-y-auto overscroll-contain p-3.5 space-y-3.5">
              {/* 1-Tap Cozy Presets */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-stone-300">
                    1-Tap Cozy Presets
                  </span>
                  <span className="text-[10px] text-stone-400">
                    Sound + Studio Theme
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {COZY_PRESETS.map((preset) => {
                    const PresetIcon = MOOD_ICONS[preset.iconName] ?? Sparkles
                    const isActive = mood === preset.moodId && !muted && safeAmbientPct > 0
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`cozy-preset-${preset.id}`}
                        aria-pressed={isActive}
                        onClick={() => handlePickCozyPreset(preset)}
                        style={
                          isActive
                            ? {
                                borderColor: preset.accentHex,
                                backgroundColor: `${preset.accentHex}1c`,
                              }
                            : undefined
                        }
                        className={`flex flex-col items-start gap-1 p-2 rounded-xl border text-left transition ${
                          isActive
                            ? 'ring-1 ring-white/15'
                            : 'border-[#3d3b38] bg-[#21201d] hover:bg-[#302e2b] hover:border-[#4a4742]'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: isActive ? preset.accentHex : `${preset.accentHex}24`,
                            color: isActive ? '#141210' : preset.accentHex,
                          }}
                        >
                          <PresetIcon className="w-3 h-3" />
                        </span>
                        <span className="text-[10px] font-extrabold text-white leading-tight truncate w-full">
                          {preset.name}
                        </span>
                        <span className="text-[9px] text-stone-400 leading-tight line-clamp-1 w-full">
                          {preset.subtitle}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Volume Sliders & Controls */}
              <div className="rounded-xl border border-[#3d3b38] bg-[#21201d] p-3 space-y-3">
                {/* SFX Volume */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="rc-sfx-volume-slider"
                      className="text-[11px] font-bold text-stone-200"
                    >
                      Board Sounds
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono tabular-nums text-stone-400 w-8 text-right">
                        {safeSfxPct}%
                      </span>
                      <button
                        type="button"
                        data-testid="audio-test-sfx"
                        disabled={muted || safeSfxPct === 0}
                        title={
                          muted
                            ? 'Unmute audio to preview board sounds'
                            : safeSfxPct === 0
                              ? 'Raise Board Sounds volume above 0% to preview'
                              : 'Preview board piece & lock-in sounds'
                        }
                        onClick={handleTestSfx}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold transition disabled:opacity-45 disabled:cursor-not-allowed ${
                          previewPulse
                            ? 'border-[#81b64c] bg-[#81b64c]/20 text-[#a3d160]'
                            : 'border-[#4a4742] bg-[#302e2b] text-stone-200 hover:border-[#81b64c]'
                        }`}
                      >
                        <Play className="w-2.5 h-2.5 fill-current" />
                        <span>Preview</span>
                      </button>
                    </div>
                  </div>
                  <input
                    id="rc-sfx-volume-slider"
                    data-testid="sfx-volume-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={safeSfxPct}
                    onChange={(e) => {
                      const next = Number(e.target.value) / 100
                      onChangeSfxVolume(clamp01(next))
                    }}
                    className={`w-full accent-[#81b64c] cursor-pointer h-1.5 rounded-lg ${
                      muted ? 'opacity-45' : ''
                    }`}
                  />
                </div>

                {/* Atmosphere Volume */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="rc-ambient-volume-slider"
                      className="text-[11px] font-bold text-stone-200"
                    >
                      Atmosphere Volume
                    </label>
                    <span className="text-[11px] font-mono tabular-nums text-stone-400">
                      {safeAmbientPct}%
                    </span>
                  </div>
                  <input
                    id="rc-ambient-volume-slider"
                    data-testid="ambient-volume-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={safeAmbientPct}
                    onChange={(e) => {
                      const next = Number(e.target.value) / 100
                      onChangeAmbientVolume(clamp01(next))
                    }}
                    className={`w-full accent-[#81b64c] cursor-pointer h-1.5 rounded-lg ${
                      muted || mood === 'off' ? 'opacity-45' : ''
                    }`}
                  />
                </div>

                {/* Auto-match toggle */}
                <div className="pt-2 border-t border-[#3d3b38] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-200">
                      <Sparkles className="w-3.5 h-3.5 text-[#81b64c] shrink-0" />
                      <span>Auto-match mood to 3D scene</span>
                    </div>
                    <p className="text-[10px] text-stone-400 leading-snug mt-0.5">
                      Pairs your 3D environment with a fitting natural soundscape
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoMatchMood}
                    data-testid="audio-toggle-automatch"
                    onClick={() => {
                      soundEffects.playUiClick()
                      onToggleAutoMatch()
                    }}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition ${
                      autoMatchMood
                        ? 'bg-[#81b64c] border-[#81b64c]'
                        : 'bg-[#302e2b] border-[#4a4742]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                        autoMatchMood ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                {/* Living atmosphere visuals toggle */}
                {onToggleAmbientVisuals && (
                  <div className="pt-2 border-t border-[#3d3b38] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-200">
                        <CloudRain className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>Living atmosphere visuals</span>
                      </div>
                      <p className="text-[10px] text-stone-400 leading-snug mt-0.5">
                        Soft drifting rain, embers, and sunlight synced to your soundscape
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={ambientVisualsEnabled}
                      data-testid="audio-toggle-ambient-visuals"
                      onClick={() => {
                        soundEffects.playUiClick()
                        onToggleAmbientVisuals(!ambientVisualsEnabled)
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition ${
                        ambientVisualsEnabled
                          ? 'bg-[#81b64c] border-[#81b64c]'
                          : 'bg-[#302e2b] border-[#4a4742]'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                          ambientVisualsEnabled ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* Touch haptics toggle */}
                {onToggleHaptics && (
                  <div className="pt-2 border-t border-[#3d3b38] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-200">
                        <Vibrate className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Touch haptics</span>
                      </div>
                      <p className="text-[10px] text-stone-400 leading-snug mt-0.5">
                        Subtle tactile taps on piece pickups, captures, and lock-ins
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hapticsEnabled}
                      data-testid="audio-toggle-haptics"
                      onClick={() => {
                        soundEffects.playUiClick()
                        onToggleHaptics(!hapticsEnabled)
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition ${
                        hapticsEnabled
                          ? 'bg-[#81b64c] border-[#81b64c]'
                          : 'bg-[#302e2b] border-[#4a4742]'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                          hapticsEnabled ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* Premoves (Queue Ahead) toggle */}
                <div className="pt-2 border-t border-[#3d3b38] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-200">
                      <FastForward className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Premoves (Queue Ahead)</span>
                    </div>
                    <p className="text-[10px] text-stone-400 leading-snug mt-0.5">
                      Queue moves during opponent turns (also toggleable below any board)
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Toggle Premoves (Queue Ahead)"
                    aria-pressed={premovesEnabled}
                    data-testid="drawer-premove-toggle"
                    onClick={() => {
                      soundEffects.playUiClick()
                      onTogglePremoves?.(!premovesEnabled)
                    }}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition ${
                      premovesEnabled
                        ? 'bg-[#81b64c] border-[#81b64c]'
                        : 'bg-[#302e2b] border-[#4a4742]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                        premovesEnabled ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* 12 Free Atmospheres Grouped by Category */}
              <div className="space-y-3">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-stone-300">
                    Ambient Atmospheres
                  </span>
                  <span className="text-[10px] font-semibold text-[#a3d160]">
                    All 12 Free
                  </span>
                </div>

                {CATEGORY_ORDER.map(({ id: categoryId, label }) => {
                  const items = groupedMoods[categoryId]
                  return (
                    <div key={categoryId} className="space-y-1.5">
                      <div className="px-0.5 text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                        {label}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {items.map((item) => {
                          const Icon = MOOD_ICONS[item.iconName] ?? Headphones
                          const selected = item.id === mood
                          return (
                            <button
                              key={item.id}
                              type="button"
                              data-testid={`ambient-mood-${item.id}`}
                              aria-pressed={selected}
                              onClick={() => handlePickMood(item.id)}
                              style={
                                selected
                                  ? {
                                      borderColor: item.accentHex,
                                      backgroundColor: `${item.accentHex}1c`,
                                    }
                                  : undefined
                              }
                              className={`flex items-start gap-2 p-2.5 rounded-xl border text-left transition ${
                                selected
                                  ? 'ring-1 ring-white/15'
                                  : 'border-[#3d3b38] bg-[#21201d] hover:bg-[#302e2b] hover:border-[#4a4742]'
                              }`}
                            >
                              <span
                                style={
                                  selected
                                    ? { backgroundColor: item.accentHex, color: '#141210' }
                                    : undefined
                                }
                                className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                  selected ? '' : 'bg-[#302e2b] text-stone-300'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[11px] font-bold text-white truncate">
                                    {item.name}
                                  </span>
                                  {selected && (
                                    <Check
                                      className="w-3 h-3 shrink-0"
                                      style={{ color: item.accentHex }}
                                    />
                                  )}
                                </div>
                                <p className="text-[10px] text-stone-400 line-clamp-2 leading-tight mt-0.5">
                                  {item.tagline}
                                </p>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Footer */}
              <p className="px-0.5 pt-1 text-[10px] text-stone-400 leading-snug">
                Handcrafted tactile board sounds &amp; peaceful nature soundscapes — zero background music.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
