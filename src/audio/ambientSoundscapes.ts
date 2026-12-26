import type { UiThemeId } from '../types/game'

export type AmbientMoodId =
  | 'off'
  | 'rainy-window'
  | 'soft-thunderstorm'
  | 'open-meadow'
  | 'cozy-fireplace'
  | 'quiet-cafe'
  | 'ocean-shore'
  | 'night-forest'
  | 'zen-fountain'
  | 'library-study'
  | 'mountain-wind'
  | 'cozy-train'

export type AmbientMoodCategory = 'nature' | 'cozy' | 'focus'

export type AmbientMoodIconName =
  | 'VolumeX'
  | 'CloudRain'
  | 'CloudLightning'
  | 'Wind'
  | 'Flame'
  | 'Coffee'
  | 'Waves'
  | 'Moon'
  | 'Droplets'
  | 'BookOpen'
  | 'Mountain'
  | 'TrainFront'

export type RecommendedEnvironmentId =
  | 'studio'
  | 'golden-hour'
  | 'neon-city'
  | 'zen-garden'
  | 'arctic-dawn'
  | 'deep-cosmos'
  | 'rainy-cafe'
  | 'open-meadow'
  | 'cozy-library'
  | 'ocean-pavilion'

export interface AmbientMoodConfig {
  id: AmbientMoodId
  name: string
  shortLabel: string
  tagline: string
  moodLine: string
  accentHex: string
  category: AmbientMoodCategory
  iconName: AmbientMoodIconName
  recommendedEnvironmentId: RecommendedEnvironmentId
}

export interface CozyPreset {
  id: 'rainy-study' | 'sunlit-meadow' | 'midnight-hearth'
  name: string
  subtitle: string
  moodId: AmbientMoodId
  uiThemeId: UiThemeId
  environmentId: RecommendedEnvironmentId
  accentHex: string
  iconName: AmbientMoodIconName
}

export const COZY_PRESETS: CozyPreset[] = [
  {
    id: 'rainy-study',
    name: 'Rainy Study',
    subtitle: 'Rainy Window · Walnut Study',
    moodId: 'rainy-window',
    uiThemeId: 'walnut-hearth',
    environmentId: 'rainy-cafe',
    accentHex: '#60a5fa',
    iconName: 'CloudRain',
  },
  {
    id: 'sunlit-meadow',
    name: 'Sunlit Meadow',
    subtitle: 'Open Meadow · Sunlit Café',
    moodId: 'open-meadow',
    uiThemeId: 'sunlit-cafe',
    environmentId: 'open-meadow',
    accentHex: '#eab308',
    iconName: 'Wind',
  },
  {
    id: 'midnight-hearth',
    name: 'Midnight Hearth',
    subtitle: 'Hearth Fire · Botanical Lounge',
    moodId: 'cozy-fireplace',
    uiThemeId: 'emerald-lounge',
    environmentId: 'cozy-library',
    accentHex: '#f97316',
    iconName: 'Flame',
  },
]

export interface AmbientSoundscapeState {
  mood: AmbientMoodId
  volume: number
  muted: boolean
  isPlaying: boolean
}

export const AMBIENT_MOODS: AmbientMoodConfig[] = [
  {
    id: 'off',
    name: 'Silence (SFX Only)',
    shortLabel: 'Off',
    tagline: 'Pure tactile board foley with no background atmosphere.',
    moodLine: 'Only the crisp weight of carved pieces on your board.',
    accentHex: '#a8a29e',
    category: 'focus',
    iconName: 'VolumeX',
    recommendedEnvironmentId: 'studio',
  },
  {
    id: 'rainy-window',
    name: 'Rainy Window',
    shortLabel: 'Rainy',
    tagline: 'Steady soft rain against warm glass & cozy room hush.',
    moodLine: 'Warm tea, soft glass rain, and unhurried calculation.',
    accentHex: '#60a5fa',
    category: 'cozy',
    iconName: 'CloudRain',
    recommendedEnvironmentId: 'rainy-cafe',
  },
  {
    id: 'soft-thunderstorm',
    name: 'Distant Storm',
    shortLabel: 'Storm',
    tagline: 'Gentle rain with soft, low rolling thunder far away.',
    moodLine: 'Distant thunder rolling across the hills while you stay sheltered.',
    accentHex: '#818cf8',
    category: 'nature',
    iconName: 'CloudLightning',
    recommendedEnvironmentId: 'neon-city',
  },
  {
    id: 'open-meadow',
    name: 'Open Meadow Breeze',
    shortLabel: 'Meadow',
    tagline: 'Airy gusts swaying gently through sunlit tall grass.',
    moodLine: 'Golden pollen drifting across a quiet sunlit wooden table.',
    accentHex: '#eab308',
    category: 'nature',
    iconName: 'Wind',
    recommendedEnvironmentId: 'open-meadow',
  },
  {
    id: 'cozy-fireplace',
    name: 'Hearth Fireplace',
    shortLabel: 'Hearth',
    tagline: 'Warm low ember rumble & gentle cedar wood crackles.',
    moodLine: 'Crackling cedar logs and glowing embers for late-night boards.',
    accentHex: '#f97316',
    category: 'cozy',
    iconName: 'Flame',
    recommendedEnvironmentId: 'cozy-library',
  },
  {
    id: 'quiet-cafe',
    name: 'Quiet Café',
    shortLabel: 'Café',
    tagline: 'Soft muffled room ambience & subtle warm murmur.',
    moodLine: 'A corner table in a sunlit café with gentle afternoon hum.',
    accentHex: '#d97706',
    category: 'cozy',
    iconName: 'Coffee',
    recommendedEnvironmentId: 'rainy-cafe',
  },
  {
    id: 'ocean-shore',
    name: 'Calm Ocean Shore',
    shortLabel: 'Ocean',
    tagline: 'Slow rhythmic surf swells & gentle water receding.',
    moodLine: 'Unrushed coastal tides breathing in rhythm with every turn.',
    accentHex: '#38bdf8',
    category: 'nature',
    iconName: 'Waves',
    recommendedEnvironmentId: 'ocean-pavilion',
  },
  {
    id: 'night-forest',
    name: 'Midnight Forest',
    shortLabel: 'Forest',
    tagline: 'Cool nocturnal breeze with gentle spaced cricket chirps.',
    moodLine: 'Fireflies and cool pine air beneath a calm midnight canopy.',
    accentHex: '#a3e635',
    category: 'nature',
    iconName: 'Moon',
    recommendedEnvironmentId: 'deep-cosmos',
  },
  {
    id: 'zen-fountain',
    name: 'Zen Bamboo Fountain',
    shortLabel: 'Zen',
    tagline: 'Trickling courtyard stream & occasional pure water drops.',
    moodLine: 'Still courtyard water and falling petals for clear sightlines.',
    accentHex: '#f472b6',
    category: 'focus',
    iconName: 'Droplets',
    recommendedEnvironmentId: 'zen-garden',
  },
  {
    id: 'library-study',
    name: 'Quiet Library',
    shortLabel: 'Library',
    tagline: 'Velvet reading-room hush & calm distant clock tick.',
    moodLine: 'Warm brass reading lamps and hushed oak shelves.',
    accentHex: '#fbbf24',
    category: 'focus',
    iconName: 'BookOpen',
    recommendedEnvironmentId: 'cozy-library',
  },
  {
    id: 'mountain-wind',
    name: 'Alpine Wind',
    shortLabel: 'Alpine',
    tagline: 'Crisp high-altitude breeze gliding over open peaks.',
    moodLine: 'Crisp mountain air and drifting snow for razor-sharp focus.',
    accentHex: '#93c5fd',
    category: 'nature',
    iconName: 'Mountain',
    recommendedEnvironmentId: 'arctic-dawn',
  },
  {
    id: 'cozy-train',
    name: 'Night Train Cabin',
    shortLabel: 'Train',
    tagline: 'Gentle rhythmic rail cadence, warm hum & light rain.',
    moodLine: 'Passing lantern glow and soft rail rhythms through the night.',
    accentHex: '#f59e0b',
    category: 'cozy',
    iconName: 'TrainFront',
    recommendedEnvironmentId: 'golden-hour',
  },
]

const VALID_MOOD_IDS = new Set<string>(AMBIENT_MOODS.map((m) => m.id))

export function getAmbientMood(id: AmbientMoodId): AmbientMoodConfig {
  return AMBIENT_MOODS.find((m) => m.id === id) ?? AMBIENT_MOODS[0]
}

const FADE_DURATION_SEC = 0.4
const FADE_CLEANUP_MS = 460

type NoiseColor = 'white' | 'pink' | 'brown'

interface ActiveSoundscapeLayer {
  id: AmbientMoodId
  layerGain: GainNode
  nodes: AudioNode[]
  sources: AudioScheduledSourceNode[]
  timers: Set<ReturnType<typeof setTimeout>>
  cleanupTimer: ReturnType<typeof setTimeout> | null
  disposed: boolean
}

function clampVolume(vol: number): number {
  if (!Number.isFinite(vol)) return 0.38
  return Math.max(0, Math.min(1, vol))
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  )
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

/**
 * Generates a seamless loopable noise buffer (white, pink, or brown) using
 * equal-power boundary crossfading so looped playback has zero clicks or seams.
 */
function createSeamlessNoiseBuffer(
  ctx: AudioContext,
  color: NoiseColor,
  durationSec = 4
): AudioBuffer {
  const sampleRate = Math.max(8000, ctx.sampleRate || 44100)
  const length = Math.min(Math.floor(sampleRate * durationSec), 192000)
  const crossfadeSamples = Math.min(Math.floor(sampleRate * 0.15), Math.floor(length / 4))
  const rawLen = length + crossfadeSamples
  const raw = new Float32Array(rawLen)

  if (color === 'white') {
    for (let i = 0; i < rawLen; i++) {
      raw[i] = Math.random() * 2 - 1
    }
  } else if (color === 'pink') {
    // Paul Kellet's 7-stage studio pink-noise filter (-3 dB/octave)
    let b0 = 0
    let b1 = 0
    let b2 = 0
    let b3 = 0
    let b4 = 0
    let b5 = 0
    let b6 = 0
    for (let i = 0; i < rawLen; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.99886 * b0 + white * 0.0555179
      b1 = 0.99332 * b1 + white * 0.0750759
      b2 = 0.96900 * b2 + white * 0.1538520
      b3 = 0.86650 * b3 + white * 0.3104856
      b4 = 0.55000 * b4 + white * 0.5329522
      b5 = -0.7616 * b5 - white * 0.0168980
      raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11
      b6 = white * 0.115926
    }
  } else {
    // Warm leaky-integrator brown noise (-6 dB/octave)
    let last = 0
    for (let i = 0; i < rawLen; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.024 * white) / 1.024
      raw[i] = Math.max(-1, Math.min(1, last * 3.1))
    }
  }

  const buffer = ctx.createBuffer(1, length, sampleRate)
  const out = buffer.getChannelData(0)

  for (let i = 0; i < length; i++) {
    out[i] = raw[i]
  }
  // Equal-power wrap of tail into head for clickless looping
  for (let i = 0; i < crossfadeSamples; i++) {
    const t = i / Math.max(1, crossfadeSamples)
    const fadeIn = Math.sin(t * Math.PI * 0.5)
    const fadeOut = Math.cos(t * Math.PI * 0.5)
    out[i] = raw[i] * fadeIn + raw[length + i] * fadeOut
  }

  return buffer
}

/**
 * Infinite procedural WebAudio ambient atmosphere engine for Re:Chess.
 * Strictly zero music — generates 12 natural/cozy/focus soundscapes in real time
 * with smooth 400ms crossfades and deterministic cleanup.
 */
export class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private noiseCache: Partial<Record<NoiseColor, AudioBuffer>> = {}
  private mood: AmbientMoodId = 'off'
  private volume = 0.38
  private muted = false
  private activeLayer: ActiveSoundscapeLayer | null = null
  private fadingLayers = new Set<ActiveSoundscapeLayer>()

  setMood(id: AmbientMoodId): void {
    const nextMood: AmbientMoodId = VALID_MOOD_IDS.has(id) ? id : 'off'
    const moodChanged = nextMood !== this.mood
    this.mood = nextMood

    if (nextMood === 'off') {
      if (this.activeLayer) {
        this.fadeOutLayer(this.activeLayer)
        this.activeLayer = null
      }
      return
    }

    if (this.muted || this.volume <= 0) {
      if (this.activeLayer) {
        this.fadeOutLayer(this.activeLayer)
        this.activeLayer = null
      }
      return
    }

    // Already playing this exact mood
    if (!moodChanged && this.activeLayer && this.activeLayer.id === nextMood && !this.activeLayer.disposed) {
      this.resumeIfNeeded()
      return
    }

    this.startMoodLayer(nextMood)
  }

  setVolume(vol: number): void {
    const prevVol = this.volume
    this.volume = clampVolume(vol)
    this.syncMasterGain()

    if (this.volume <= 0) {
      if (this.activeLayer) {
        this.fadeOutLayer(this.activeLayer)
        this.activeLayer = null
      }
    } else if (prevVol <= 0 && !this.muted && this.mood !== 'off' && !this.activeLayer) {
      this.startMoodLayer(this.mood)
    }
  }

  setMuted(muted: boolean): void {
    const nextMuted = Boolean(muted)
    if (nextMuted === this.muted) return
    this.muted = nextMuted
    this.syncMasterGain()

    if (nextMuted) {
      if (this.activeLayer) {
        this.fadeOutLayer(this.activeLayer)
        this.activeLayer = null
      }
    } else if (this.mood !== 'off' && this.volume > 0) {
      this.startMoodLayer(this.mood)
    }
  }

  unlockAudio(): void {
    const ctx = this.ensureContext()
    if (!ctx) return
    this.resumeIfNeeded()
    try {
      // Silent 1-sample unlock pulse for mobile Safari / iOS WebKit
      const buffer = ctx.createBuffer(1, 1, Math.max(8000, ctx.sampleRate || 44100))
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(ctx.destination)
      src.start(0)
    } catch {
      // Safe no-op in restricted/headless environments
    }
    if (!this.muted && this.volume > 0 && this.mood !== 'off' && !this.activeLayer) {
      this.startMoodLayer(this.mood)
    }
  }

  getState(): AmbientSoundscapeState {
    return {
      mood: this.mood,
      volume: this.volume,
      muted: this.muted,
      isPlaying: Boolean(
        !this.muted &&
          this.volume > 0 &&
          this.mood !== 'off' &&
          this.activeLayer &&
          !this.activeLayer.disposed
      ),
    }
  }

  dispose(): void {
    if (this.activeLayer) {
      this.teardownLayerImmediately(this.activeLayer)
      this.activeLayer = null
    }
    for (const layer of Array.from(this.fadingLayers)) {
      this.teardownLayerImmediately(layer)
    }
    this.fadingLayers.clear()

    try {
      if (this.masterGain) {
        this.masterGain.disconnect()
      }
      if (this.ctx && typeof this.ctx.close === 'function' && this.ctx.state !== 'closed') {
        const maybePromise = this.ctx.close()
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {})
        }
      }
    } catch {
      // Ignore cleanup errors
    } finally {
      this.ctx = null
      this.masterGain = null
      this.noiseCache = {}
    }
  }

  private ensureContext(): AudioContext | null {
    const AudioCtx = getAudioContextCtor()
    if (!AudioCtx) return null
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioCtx()
        this.noiseCache = {}
        const master = this.ctx.createGain()
        master.gain.value = this.muted ? 0 : this.volume
        master.connect(this.ctx.destination)
        this.masterGain = master
      }
      return this.ctx
    } catch {
      return null
    }
  }

  private resumeIfNeeded(): void {
    if (!this.ctx) return
    try {
      const state = this.ctx.state as string
      if (state === 'suspended' || state === 'interrupted') {
        const maybePromise = this.ctx.resume()
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {})
        }
      }
    } catch {
      // Safe no-op in headless/restricted contexts
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return
    try {
      const now = this.ctx.currentTime
      const target = this.muted ? 0 : this.volume
      if (typeof this.masterGain.gain.cancelScheduledValues === 'function') {
        this.masterGain.gain.cancelScheduledValues(now)
      }
      if (typeof this.masterGain.gain.setTargetAtTime === 'function') {
        this.masterGain.gain.setTargetAtTime(target, now, 0.04)
      } else {
        this.masterGain.gain.value = target
      }
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  private getNoiseBuffer(ctx: AudioContext, color: NoiseColor): AudioBuffer {
    const cached = this.noiseCache[color]
    if (cached) return cached
    const created = createSeamlessNoiseBuffer(ctx, color, 4)
    this.noiseCache[color] = created
    return created
  }

  private startMoodLayer(moodId: Exclude<AmbientMoodId, 'off'>): void {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    this.resumeIfNeeded()

    // Crossfade out the currently playing mood smoothly over 400ms
    if (this.activeLayer) {
      this.fadeOutLayer(this.activeLayer)
      this.activeLayer = null
    }

    let layer: ActiveSoundscapeLayer | null = null
    try {
      const now = ctx.currentTime
      const layerGain = ctx.createGain()
      layerGain.gain.setValueAtTime(0.0001, now)
      layerGain.gain.linearRampToValueAtTime(1.0, now + FADE_DURATION_SEC)
      layerGain.connect(this.masterGain)

      layer = {
        id: moodId,
        layerGain,
        nodes: [layerGain],
        sources: [],
        timers: new Set(),
        cleanupTimer: null,
        disposed: false,
      }

      this.buildSoundscapeGraph(ctx, layer, moodId)
      this.activeLayer = layer
    } catch {
      if (layer) {
        this.teardownLayerImmediately(layer)
      }
      // Safe fallback in environments with partial WebAudio support
    }
  }

  private fadeOutLayer(layer: ActiveSoundscapeLayer): void {
    if (layer.disposed) return
    // Immediately cancel procedural micro-event timers so no new bursts start during fade-out
    for (const t of layer.timers) {
      clearTimeout(t)
    }
    layer.timers.clear()

    // Cap simultaneous crossfading layers to <= 2 to prevent WebAudio node exhaustion on rapid toggles
    while (this.fadingLayers.size >= 2) {
      const oldest = this.fadingLayers.values().next().value as ActiveSoundscapeLayer | undefined
      if (!oldest) break
      this.fadingLayers.delete(oldest)
      this.teardownLayerImmediately(oldest)
    }

    this.fadingLayers.add(layer)

    try {
      const ctx = this.ctx
      if (ctx) {
        const now = ctx.currentTime
        const param = layer.layerGain.gain as AudioParam & {
          cancelAndHoldAtTime?: (time: number) => AudioParam
        }
        // Read current interpolated gain BEFORE cancelling scheduled ramps to avoid snapping to 1.0
        const rawCurrent = Number.isFinite(param.value) ? param.value : 1
        const currentVal = Math.max(0.0001, Math.min(1, rawCurrent))
        if (typeof param.cancelAndHoldAtTime === 'function') {
          param.cancelAndHoldAtTime(now)
        } else {
          if (typeof param.cancelScheduledValues === 'function') {
            param.cancelScheduledValues(now)
          }
          param.setValueAtTime(currentVal, now)
        }
        param.linearRampToValueAtTime(0.0001, now + FADE_DURATION_SEC)
      }
    } catch {
      // Proceed to cleanup timer
    }

    if (layer.cleanupTimer) {
      clearTimeout(layer.cleanupTimer)
    }
    layer.cleanupTimer = setTimeout(() => {
      this.teardownLayerImmediately(layer)
      this.fadingLayers.delete(layer)
    }, FADE_CLEANUP_MS)
  }

  private teardownLayerImmediately(layer: ActiveSoundscapeLayer): void {
    if (layer.disposed) return
    layer.disposed = true

    if (layer.cleanupTimer) {
      clearTimeout(layer.cleanupTimer)
      layer.cleanupTimer = null
    }
    for (const t of layer.timers) {
      clearTimeout(t)
    }
    layer.timers.clear()

    for (const src of layer.sources) {
      try {
        src.stop()
      } catch {
        // Already stopped
      }
      try {
        src.disconnect()
      } catch {
        // Ignore disconnect errors
      }
    }
    layer.sources = []

    for (const node of layer.nodes) {
      try {
        node.disconnect()
      } catch {
        // Ignore disconnect errors
      }
    }
    layer.nodes = []
  }

  /** Helper: attach a looping filtered noise bed to a soundscape layer */
  private addNoiseBed(
    ctx: AudioContext,
    layer: ActiveSoundscapeLayer,
    opts: {
      color: NoiseColor
      filterType: BiquadFilterType
      freq: number
      q?: number
      gain: number
      secondFilterType?: BiquadFilterType
      secondFreq?: number
      lfoFreqHz?: number
      lfoFreqDepth?: number
      lfoGainHz?: number
      lfoGainDepth?: number
    }
  ): { filter: BiquadFilterNode; gainNode: GainNode } {
    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx, opts.color)
    src.loop = true

    const filter = ctx.createBiquadFilter()
    filter.type = opts.filterType
    filter.frequency.setValueAtTime(opts.freq, ctx.currentTime)
    if (opts.q !== undefined) {
      filter.Q.setValueAtTime(opts.q, ctx.currentTime)
    }

    const gainNode = ctx.createGain()
    gainNode.gain.setValueAtTime(opts.gain, ctx.currentTime)

    src.connect(filter)

    if (opts.secondFilterType && opts.secondFreq !== undefined) {
      const f2 = ctx.createBiquadFilter()
      f2.type = opts.secondFilterType
      f2.frequency.setValueAtTime(opts.secondFreq, ctx.currentTime)
      filter.connect(f2)
      f2.connect(gainNode)
      layer.nodes.push(f2)
    } else {
      filter.connect(gainNode)
    }

    gainNode.connect(layer.layerGain)
    src.start(ctx.currentTime, randRange(0, Math.max(0, (src.buffer.duration || 4) - 0.2)))

    layer.sources.push(src)
    layer.nodes.push(filter, gainNode)

    // Optional slow LFO on filter cutoff frequency
    if (opts.lfoFreqHz && opts.lfoFreqDepth) {
      const lfo = ctx.createOscillator()
      lfo.type = 'sine'
      lfo.frequency.setValueAtTime(opts.lfoFreqHz, ctx.currentTime)
      const depth = ctx.createGain()
      depth.gain.setValueAtTime(opts.lfoFreqDepth, ctx.currentTime)
      lfo.connect(depth)
      depth.connect(filter.frequency)
      lfo.start(ctx.currentTime)
      layer.sources.push(lfo)
      layer.nodes.push(depth)
    }

    // Optional slow LFO on bed gain (e.g. ocean swells / fireplace flicker / breeze gusts)
    if (opts.lfoGainHz && opts.lfoGainDepth) {
      const lfo = ctx.createOscillator()
      lfo.type = 'sine'
      lfo.frequency.setValueAtTime(opts.lfoGainHz, ctx.currentTime)
      const depth = ctx.createGain()
      depth.gain.setValueAtTime(opts.lfoGainDepth, ctx.currentTime)
      lfo.connect(depth)
      depth.connect(gainNode.gain)
      lfo.start(ctx.currentTime)
      layer.sources.push(lfo)
      layer.nodes.push(depth)
    }

    return { filter, gainNode }
  }

  /** Helper: schedule a repeating procedural micro-event cleanly bound to layer lifecycle */
  private scheduleLoopEvent(
    layer: ActiveSoundscapeLayer,
    getDelayMs: () => number,
    fire: () => void,
    initialDelayMs?: number
  ): void {
    const enqueue = (delay: number) => {
      if (layer.disposed) return
      const handle = setTimeout(() => {
        layer.timers.delete(handle)
        if (layer.disposed || !this.ctx || this.muted || this.volume <= 0) return
        // Never pile up scheduled transients while AudioContext clock is frozen (suspended/interrupted)
        if (this.ctx.state === 'running') {
          try {
            fire()
          } catch {
            // Safe no-op on transient error
          }
        }
        enqueue(getDelayMs())
      }, delay)
      layer.timers.add(handle)
    }

    enqueue(initialDelayMs ?? getDelayMs())
  }

  /** Helper: one-shot filtered noise transient routed into layer.layerGain */
  private spawnNoiseEvent(
    ctx: AudioContext,
    layer: ActiveSoundscapeLayer,
    opts: {
      color: NoiseColor
      filterType: BiquadFilterType
      freq: number
      freqEnd?: number
      q?: number
      attack: number
      duration: number
      peakGain: number
      delaySec?: number
    }
  ): void {
    const start = ctx.currentTime + (opts.delaySec ?? 0)
    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx, opts.color)
    src.loop = true
    const maxOffset = Math.max(0, (src.buffer.duration || 4) - 0.1)
    const offset = maxOffset > 0 ? randRange(0, maxOffset) : 0

    const filter = ctx.createBiquadFilter()
    filter.type = opts.filterType
    filter.frequency.setValueAtTime(Math.max(40, opts.freq), start)
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), start + opts.duration)
    }
    if (opts.q !== undefined) {
      filter.Q.setValueAtTime(opts.q, start)
    }

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.peakGain), start + opts.attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(opts.attack + 0.01, opts.duration))

    src.connect(filter)
    filter.connect(gain)
    gain.connect(layer.layerGain)

    src.start(start, offset, opts.duration + 0.04)
    src.stop(start + opts.duration + 0.05)
  }

  private buildSoundscapeGraph(
    ctx: AudioContext,
    layer: ActiveSoundscapeLayer,
    moodId: Exclude<AmbientMoodId, 'off'>
  ): void {
    switch (moodId) {
      case 'rainy-window': {
        // Warm indoor room hush
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 250,
          gain: 0.28,
        })
        // Steady rain sheet on exterior window
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 1350,
          q: 0.65,
          gain: 0.24,
          lfoFreqHz: 0.09,
          lfoFreqDepth: 220,
        })
        // Delicate high mist patter
        this.addNoiseBed(ctx, layer, {
          color: 'white',
          filterType: 'highpass',
          freq: 3200,
          secondFilterType: 'lowpass',
          secondFreq: 6800,
          gain: 0.045,
          lfoGainHz: 0.14,
          lfoGainDepth: 0.014,
        })
        // Soft intermittent window raindrop taps
        this.scheduleLoopEvent(
          layer,
          () => randRange(190, 720),
          () => {
            this.spawnNoiseEvent(ctx, layer, {
              color: 'white',
              filterType: 'bandpass',
              freq: randRange(1900, 4200),
              q: randRange(6, 10),
              attack: 0.002,
              duration: randRange(0.016, 0.032),
              peakGain: randRange(0.025, 0.065),
            })
          },
          350
        )
        break
      }

      case 'soft-thunderstorm': {
        // Deep low atmospheric air
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 185,
          gain: 0.32,
        })
        // Steady storm rain body
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 1150,
          q: 0.6,
          gain: 0.26,
          lfoFreqHz: 0.075,
          lfoFreqDepth: 240,
        })
        // Rain spray shimmer
        this.addNoiseBed(ctx, layer, {
          color: 'white',
          filterType: 'bandpass',
          freq: 4100,
          q: 0.8,
          gain: 0.045,
        })
        // Distant soft rolling thunder
        this.scheduleLoopEvent(
          layer,
          () => randRange(9000, 18500),
          () => {
            const rumbleDur = randRange(3.6, 6.2)
            this.spawnNoiseEvent(ctx, layer, {
              color: 'brown',
              filterType: 'lowpass',
              freq: randRange(105, 160),
              freqEnd: 58,
              q: 1.2,
              attack: randRange(0.45, 1.1),
              duration: rumbleDur,
              peakGain: randRange(0.28, 0.48),
            })
            // Soft secondary distant echo swell
            this.spawnNoiseEvent(ctx, layer, {
              color: 'brown',
              filterType: 'lowpass',
              freq: randRange(80, 120),
              freqEnd: 48,
              attack: 0.7,
              duration: rumbleDur * 0.75,
              peakGain: randRange(0.16, 0.28),
              delaySec: randRange(0.9, 1.8),
            })
          },
          3200
        )
        break
      }

      case 'open-meadow': {
        // Warm open air base
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 510,
          q: 1.05,
          gain: 0.22,
          lfoFreqHz: 0.11,
          lfoFreqDepth: 190,
          lfoGainHz: 0.07,
          lfoGainDepth: 0.08,
        })
        // Sunlit tall-grass rustle swaying with breeze
        this.addNoiseBed(ctx, layer, {
          color: 'white',
          filterType: 'bandpass',
          freq: 2750,
          q: 1.5,
          gain: 0.055,
          lfoFreqHz: 0.13,
          lfoFreqDepth: 520,
          lfoGainHz: 0.09,
          lfoGainDepth: 0.025,
        })
        // Occasional gentle passing meadow gust
        this.scheduleLoopEvent(
          layer,
          () => randRange(4200, 9200),
          () => {
            this.spawnNoiseEvent(ctx, layer, {
              color: 'pink',
              filterType: 'bandpass',
              freq: randRange(650, 1050),
              freqEnd: randRange(360, 560),
              q: 1.6,
              attack: randRange(0.8, 1.4),
              duration: randRange(2.4, 4.0),
              peakGain: randRange(0.08, 0.14),
            })
          },
          1800
        )
        break
      }

      case 'cozy-fireplace': {
        // Warm low hearth rumble with organic flame flutter
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 165,
          gain: 0.42,
          lfoGainHz: 0.24,
          lfoGainDepth: 0.09,
          lfoFreqHz: 0.19,
          lfoFreqDepth: 35,
        })
        // Soft glowing ember breath
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 640,
          q: 1.1,
          gain: 0.09,
          lfoGainHz: 0.37,
          lfoGainDepth: 0.03,
        })
        // Procedural cedar wood crackles & occasional warm log pops
        this.scheduleLoopEvent(
          layer,
          () => randRange(160, 880),
          () => {
            const isPop = Math.random() < 0.22
            if (isPop) {
              this.spawnNoiseEvent(ctx, layer, {
                color: 'pink',
                filterType: 'bandpass',
                freq: randRange(680, 1150),
                q: 3.2,
                attack: 0.0015,
                duration: randRange(0.018, 0.034),
                peakGain: randRange(0.11, 0.2),
              })
            } else {
              this.spawnNoiseEvent(ctx, layer, {
                color: 'white',
                filterType: 'bandpass',
                freq: randRange(2600, 6200),
                q: randRange(2.2, 4.8),
                attack: 0.001,
                duration: randRange(0.005, 0.016),
                peakGain: randRange(0.07, 0.18),
              })
            }
          },
          240
        )
        break
      }

      case 'quiet-cafe': {
        // Cozy room floor warmth
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 230,
          gain: 0.26,
        })
        // Muffled distant conversation formants (zero intelligible speech, pure warm hush)
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 390,
          q: 2.1,
          gain: 0.15,
          lfoFreqHz: 0.17,
          lfoFreqDepth: 75,
          lfoGainHz: 0.12,
          lfoGainDepth: 0.04,
        })
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 820,
          q: 2.5,
          gain: 0.1,
          lfoFreqHz: 0.28,
          lfoFreqDepth: 130,
          lfoGainHz: 0.19,
          lfoGainDepth: 0.035,
        })
        // Occasional subtle ceramic cup tap or soft espresso steam hush
        this.scheduleLoopEvent(
          layer,
          () => randRange(5500, 13000),
          () => {
            if (Math.random() < 0.32) {
              // Gentle distant steam wand hush
              this.spawnNoiseEvent(ctx, layer, {
                color: 'white',
                filterType: 'bandpass',
                freq: 3400,
                freqEnd: 2600,
                q: 1.4,
                attack: 0.15,
                duration: randRange(0.6, 1.1),
                peakGain: 0.035,
              })
            } else {
              // Delicate ceramic saucer tap
              const start = ctx.currentTime
              const osc = ctx.createOscillator()
              const gain = ctx.createGain()
              osc.type = 'sine'
              osc.frequency.setValueAtTime(randRange(2350, 2950), start)
              gain.gain.setValueAtTime(0.0001, start)
              gain.gain.linearRampToValueAtTime(0.022, start + 0.002)
              gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.065)
              osc.connect(gain)
              gain.connect(layer.layerGain)
              osc.start(start)
              osc.stop(start + 0.08)
            }
          },
          3200
        )
        break
      }

      case 'ocean-shore': {
        // Deep calm ocean swell undertone (~10.5s natural wave period)
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 200,
          gain: 0.34,
          lfoGainHz: 0.095,
          lfoGainDepth: 0.12,
          lfoFreqHz: 0.095,
          lfoFreqDepth: 60,
        })
        // Rolling surf & water receding over sand
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'lowpass',
          freq: 980,
          q: 0.7,
          gain: 0.22,
          lfoFreqHz: 0.095,
          lfoFreqDepth: 680,
          lfoGainHz: 0.095,
          lfoGainDepth: 0.12,
        })
        // Soft sea-foam crest shimmer
        this.addNoiseBed(ctx, layer, {
          color: 'white',
          filterType: 'highpass',
          freq: 2400,
          secondFilterType: 'lowpass',
          secondFreq: 5600,
          gain: 0.04,
          lfoGainHz: 0.095,
          lfoGainDepth: 0.03,
        })
        break
      }

      case 'night-forest': {
        // Cool nocturnal pine canopy hush
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 160,
          gain: 0.22,
        })
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 430,
          q: 1.0,
          gain: 0.14,
          lfoFreqHz: 0.08,
          lfoFreqDepth: 110,
          lfoGainHz: 0.06,
          lfoGainDepth: 0.04,
        })
        // Gentle spaced nocturnal cricket stridulation bursts (natural, non-musical)
        this.scheduleLoopEvent(
          layer,
          () => randRange(2100, 5200),
          () => {
            const pulses = Math.random() < 0.5 ? 3 : 4
            const carrier = randRange(4150, 4550)
            const vol = randRange(0.014, 0.03)
            const now = ctx.currentTime
            for (let i = 0; i < pulses; i++) {
              const t = now + i * 0.055
              const osc = ctx.createOscillator()
              const gain = ctx.createGain()
              osc.type = 'sine'
              osc.frequency.setValueAtTime(carrier, t)
              gain.gain.setValueAtTime(0.0001, t)
              gain.gain.linearRampToValueAtTime(vol, t + 0.006)
              gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036)
              osc.connect(gain)
              gain.connect(layer.layerGain)
              osc.start(t)
              osc.stop(t + 0.045)
            }
          },
          1200
        )
        break
      }

      case 'zen-fountain': {
        // Dual liquid trickling stream resonances
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 920,
          q: 1.8,
          gain: 0.17,
          lfoFreqHz: 0.21,
          lfoFreqDepth: 180,
          lfoGainHz: 0.15,
          lfoGainDepth: 0.04,
        })
        this.addNoiseBed(ctx, layer, {
          color: 'white',
          filterType: 'bandpass',
          freq: 2150,
          q: 2.2,
          gain: 0.055,
          lfoFreqHz: 0.34,
          lfoFreqDepth: 360,
        })
        // Natural water-drop bubble chirps (upward acoustic resonance)
        this.scheduleLoopEvent(
          layer,
          () => randRange(1100, 3200),
          () => {
            const start = ctx.currentTime
            const baseHz = randRange(580, 960)
            const osc = ctx.createOscillator()
            const gain = ctx.createGain()
            osc.type = 'sine'
            osc.frequency.setValueAtTime(baseHz, start)
            osc.frequency.exponentialRampToValueAtTime(baseHz * randRange(1.75, 2.25), start + 0.046)
            gain.gain.setValueAtTime(0.0001, start)
            gain.gain.linearRampToValueAtTime(randRange(0.025, 0.055), start + 0.004)
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.068)
            osc.connect(gain)
            gain.connect(layer.layerGain)
            osc.start(start)
            osc.stop(start + 0.08)
          },
          900
        )
        // Rare distant bamboo shishi-odoshi hollow wood knock
        this.scheduleLoopEvent(
          layer,
          () => randRange(15000, 24000),
          () => {
            const start = ctx.currentTime
            const osc = ctx.createOscillator()
            const gain = ctx.createGain()
            osc.type = 'sine'
            osc.frequency.setValueAtTime(420, start)
            osc.frequency.exponentialRampToValueAtTime(240, start + 0.09)
            gain.gain.setValueAtTime(0.0001, start)
            gain.gain.linearRampToValueAtTime(0.05, start + 0.003)
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14)
            osc.connect(gain)
            gain.connect(layer.layerGain)
            osc.start(start)
            osc.stop(start + 0.16)
          },
          9500
        )
        break
      }

      case 'library-study': {
        // Velvet whisper-quiet reading room tone
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 205,
          gain: 0.19,
        })
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'lowpass',
          freq: 640,
          gain: 0.055,
        })
        // Calm distant mechanical clock tick-tock (1 Hz)
        let isTick = true
        this.scheduleLoopEvent(
          layer,
          () => 1000,
          () => {
            const freq = isTick ? 2150 : 1680
            const peak = isTick ? 0.042 : 0.032
            isTick = !isTick
            this.spawnNoiseEvent(ctx, layer, {
              color: 'white',
              filterType: 'bandpass',
              freq,
              q: 6.5,
              attack: 0.001,
              duration: 0.012,
              peakGain: peak,
            })
          },
          600
        )
        // Very rare soft paper page-turn rustle
        this.scheduleLoopEvent(
          layer,
          () => randRange(14000, 26000),
          () => {
            this.spawnNoiseEvent(ctx, layer, {
              color: 'white',
              filterType: 'bandpass',
              freq: 2600,
              freqEnd: 1400,
              q: 1.5,
              attack: 0.06,
              duration: 0.24,
              peakGain: 0.025,
            })
          },
          8000
        )
        break
      }

      case 'mountain-wind': {
        // Wide ridge air foundation
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 270,
          gain: 0.28,
          lfoFreqHz: 0.065,
          lfoFreqDepth: 65,
          lfoGainHz: 0.065,
          lfoGainDepth: 0.08,
        })
        // Crisp alpine breeze gliding across open peaks
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 680,
          q: 2.2,
          gain: 0.2,
          lfoFreqHz: 0.085,
          lfoFreqDepth: 250,
          lfoGainHz: 0.095,
          lfoGainDepth: 0.075,
        })
        // High thin crisp ridge air shimmer
        this.addNoiseBed(ctx, layer, {
          color: 'white',
          filterType: 'bandpass',
          freq: 2250,
          q: 1.4,
          gain: 0.042,
          lfoFreqHz: 0.12,
          lfoFreqDepth: 450,
          lfoGainHz: 0.11,
          lfoGainDepth: 0.018,
        })
        break
      }

      case 'cozy-train': {
        // Warm sleeper cabin rumble
        this.addNoiseBed(ctx, layer, {
          color: 'brown',
          filterType: 'lowpass',
          freq: 148,
          gain: 0.36,
          lfoGainHz: 0.22,
          lfoGainDepth: 0.04,
        })
        // Cabin air & track roll hum
        this.addNoiseBed(ctx, layer, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 310,
          q: 0.9,
          gain: 0.14,
        })
        // Light rain mist on sleeper window
        this.addNoiseBed(ctx, layer, {
          color: 'white',
          filterType: 'bandpass',
          freq: 2700,
          q: 0.85,
          gain: 0.042,
          lfoGainHz: 0.13,
          lfoGainDepth: 0.012,
        })
        // Soothing rhythmic rail-joint cadence ("da-dum ... da-dum")
        this.scheduleLoopEvent(
          layer,
          () => randRange(1380, 1520),
          () => {
            this.spawnNoiseEvent(ctx, layer, {
              color: 'brown',
              filterType: 'lowpass',
              freq: 135,
              attack: 0.012,
              duration: 0.095,
              peakGain: 0.22,
            })
            this.spawnNoiseEvent(ctx, layer, {
              color: 'brown',
              filterType: 'lowpass',
              freq: 112,
              attack: 0.012,
              duration: 0.11,
              peakGain: 0.19,
              delaySec: 0.185,
            })
          },
          550
        )
        break
      }
    }
  }
}

export const ambientSoundscapes = new AmbientSoundscapeEngine()
