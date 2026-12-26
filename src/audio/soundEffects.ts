import type { PieceSymbol } from 'chess.js'
import type { BoardSurface } from '../types/game'

interface PieceWeightProfile {
  pitchMul: number
  gainMul: number
  bodyGainMul: number
}

const PIECE_WEIGHT_PROFILES: Record<PieceSymbol, PieceWeightProfile> = {
  p: { pitchMul: 1.12, gainMul: 0.86, bodyGainMul: 0.86 },
  n: { pitchMul: 1.0, gainMul: 1.0, bodyGainMul: 1.0 },
  b: { pitchMul: 1.0, gainMul: 1.0, bodyGainMul: 1.0 },
  r: { pitchMul: 0.84, gainMul: 1.06, bodyGainMul: 1.12 },
  q: { pitchMul: 0.84, gainMul: 1.06, bodyGainMul: 1.12 },
  k: { pitchMul: 0.84, gainMul: 1.06, bodyGainMul: 1.12 },
}

const DEFAULT_PIECE_WEIGHT: PieceWeightProfile = {
  pitchMul: 1.0,
  gainMul: 1.0,
  bodyGainMul: 1.0,
}

function resolvePieceWeight(piece?: PieceSymbol): PieceWeightProfile {
  return piece && piece in PIECE_WEIGHT_PROFILES ? PIECE_WEIGHT_PROFILES[piece] : DEFAULT_PIECE_WEIGHT
}

interface SurfaceAcousticProfile {
  /** Initial impact body pitch (Hz) before rapid damping drop */
  bodyStartHz: number
  /** Resting damped body pitch (Hz) */
  bodyEndHz: number
  /** Duration of body resonance (seconds) */
  bodyDur: number
  /** Peak gain of the body resonance */
  bodyGain: number
  /** Primary material knock / clack center frequency (Hz) */
  knockHz: number
  /** Filter Q for the material knock */
  knockQ: number
  /** Duration of the knock transient (seconds) */
  knockDur: number
  /** Peak gain of the knock */
  knockGain: number
  /** Contact friction noise bandpass center frequency (Hz) */
  noiseHz: number
  /** Contact noise bandpass Q */
  noiseQ: number
  /** Contact noise burst duration (seconds) */
  noiseDur: number
  /** Contact noise peak gain */
  noiseGain: number
  /** Optional high crystalline/metallic overtone frequency (Hz) */
  overtoneHz?: number
  /** Optional overtone decay duration (seconds) */
  overtoneDur?: number
  /** Optional overtone peak gain */
  overtoneGain?: number
  /** Delay before tiny micro-settle tap (seconds) */
  settleDelay: number
}

const SURFACE_PROFILES: Record<BoardSurface, SurfaceAcousticProfile> = {
  wood: {
    bodyStartHz: 310,
    bodyEndHz: 118,
    bodyDur: 0.088,
    bodyGain: 0.34,
    knockHz: 840,
    knockQ: 3.2,
    knockDur: 0.034,
    knockGain: 0.24,
    noiseHz: 1450,
    noiseQ: 1.4,
    noiseDur: 0.022,
    noiseGain: 0.28,
    settleDelay: 0.019,
  },
  marble: {
    bodyStartHz: 520,
    bodyEndHz: 230,
    bodyDur: 0.064,
    bodyGain: 0.24,
    knockHz: 1850,
    knockQ: 6.5,
    knockDur: 0.044,
    knockGain: 0.3,
    noiseHz: 3200,
    noiseQ: 2.2,
    noiseDur: 0.015,
    noiseGain: 0.32,
    overtoneHz: 3120,
    overtoneDur: 0.036,
    overtoneGain: 0.08,
    settleDelay: 0.014,
  },
  stone: {
    bodyStartHz: 390,
    bodyEndHz: 165,
    bodyDur: 0.074,
    bodyGain: 0.3,
    knockHz: 1320,
    knockQ: 4.5,
    knockDur: 0.038,
    knockGain: 0.27,
    noiseHz: 2250,
    noiseQ: 1.8,
    noiseDur: 0.019,
    noiseGain: 0.3,
    settleDelay: 0.016,
  },
  glass: {
    bodyStartHz: 880,
    bodyEndHz: 540,
    bodyDur: 0.052,
    bodyGain: 0.14,
    knockHz: 2680,
    knockQ: 10.5,
    knockDur: 0.072,
    knockGain: 0.26,
    noiseHz: 4600,
    noiseQ: 3.0,
    noiseDur: 0.012,
    noiseGain: 0.24,
    overtoneHz: 4220,
    overtoneDur: 0.058,
    overtoneGain: 0.14,
    settleDelay: 0.012,
  },
  metal: {
    bodyStartHz: 610,
    bodyEndHz: 315,
    bodyDur: 0.066,
    bodyGain: 0.2,
    knockHz: 1580,
    knockQ: 8.8,
    knockDur: 0.068,
    knockGain: 0.25,
    noiseHz: 3800,
    noiseQ: 2.8,
    noiseDur: 0.014,
    noiseGain: 0.26,
    overtoneHz: 2590,
    overtoneDur: 0.055,
    overtoneGain: 0.13,
    settleDelay: 0.013,
  },
  solid: {
    bodyStartHz: 340,
    bodyEndHz: 135,
    bodyDur: 0.076,
    bodyGain: 0.3,
    knockHz: 1080,
    knockQ: 3.8,
    knockDur: 0.03,
    knockGain: 0.24,
    noiseHz: 1900,
    noiseQ: 1.6,
    noiseDur: 0.018,
    noiseGain: 0.28,
    settleDelay: 0.016,
  },
}

function clampVolume(vol: number): number {
  if (!Number.isFinite(vol)) return 0.75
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

const MAX_ACTIVE_VOICES = 24

interface ActiveVoiceHandle {
  source: AudioScheduledSourceNode
  nodes: AudioNode[]
  endTime: number
}

/**
 * Procedural, material-adaptive WebAudio foley synthesizer for Re:Chess.
 * Strictly zero music or melodies — every cue is crafted from filtered noise
 * transients, damped physical body resonances, and crisp tactile envelopes.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private muted = false
  private volume = 0.75
  private surface: BoardSurface = 'wood'
  private jitterStep = 0
  private cueLastPlayedAt = new Map<string, number>()
  private activeVoices: ActiveVoiceHandle[] = []

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted)
    this.syncMasterGain()
  }

  isMuted(): boolean {
    return this.muted
  }

  setVolume(vol: number): void {
    this.volume = clampVolume(vol)
    this.syncMasterGain()
  }

  getVolume(): number {
    return this.volume
  }

  setSurface(surface: BoardSurface): void {
    if (surface in SURFACE_PROFILES) {
      this.surface = surface
    }
  }

  getSurface(): BoardSurface {
    return this.surface
  }

  /**
   * Safely initialize and resume the AudioContext on the first mobile touch
   * or desktop pointer gesture. Never throws in headless / jsdom environments.
   */
  unlockAudio(): void {
    const ctx = this.ensureContext()
    if (!ctx) return
    try {
      const state = ctx.state as string
      if (state === 'suspended' || state === 'interrupted') {
        const maybePromise = ctx.resume()
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {})
        }
      }
      // Silent 1-sample unlock pulse for mobile Safari / iOS WebKit
      const buffer = ctx.createBuffer(1, 1, Math.max(8000, ctx.sampleRate || 44100))
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(ctx.destination)
      src.onended = () => {
        try {
          src.disconnect()
        } catch {
          // Ignore disconnect errors
        }
      }
      src.start(0)
    } catch {
      // Safe no-op in restricted/headless environments
    }
  }

  dispose(): void {
    for (const voice of this.activeVoices) {
      this.teardownVoice(voice, true)
    }
    this.activeVoices = []
    this.cueLastPlayedAt.clear()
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
      this.noiseBuffer = null
    }
  }

  private teardownVoice(voice: ActiveVoiceHandle, stopSource: boolean): void {
    if (stopSource) {
      try {
        voice.source.stop()
      } catch {
        // Already stopped
      }
    }
    try {
      voice.source.onended = null
    } catch {
      // Ignore
    }
    try {
      voice.source.disconnect()
    } catch {
      // Ignore
    }
    for (const node of voice.nodes) {
      try {
        node.disconnect()
      } catch {
        // Ignore
      }
    }
  }

  private registerVoice(
    ctx: AudioContext,
    source: AudioScheduledSourceNode,
    nodes: AudioNode[],
    endTime: number
  ): void {
    const now = ctx.currentTime
    if (this.activeVoices.length > 0) {
      this.activeVoices = this.activeVoices.filter((v) => v.endTime > now)
    }
    while (this.activeVoices.length >= MAX_ACTIVE_VOICES) {
      const oldest = this.activeVoices.shift()
      if (oldest) {
        this.teardownVoice(oldest, true)
      }
    }
    const handle: ActiveVoiceHandle = { source, nodes, endTime }
    this.activeVoices.push(handle)
    source.onended = () => {
      const idx = this.activeVoices.indexOf(handle)
      if (idx >= 0) {
        this.activeVoices.splice(idx, 1)
      }
      this.teardownVoice(handle, false)
    }
  }

  private ensureContext(): AudioContext | null {
    const AudioCtx = getAudioContextCtor()
    if (!AudioCtx) return null
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioCtx()
        this.noiseBuffer = null
        const gain = this.ctx.createGain()
        gain.gain.value = this.muted ? 0 : this.volume
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor()
          comp.threshold.value = -10
          comp.knee.value = 12
          comp.ratio.value = 4
          comp.attack.value = 0.003
          comp.release.value = 0.12
          gain.connect(comp)
          comp.connect(this.ctx.destination)
        } else {
          gain.connect(this.ctx.destination)
        }
        this.masterGain = gain
      }
      return this.ctx
    } catch {
      return null
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return
    try {
      const target = this.muted ? 0 : this.volume
      const now = this.ctx.currentTime
      if (typeof this.masterGain.gain.setTargetAtTime === 'function') {
        this.masterGain.gain.setTargetAtTime(target, now, 0.015)
      } else {
        this.masterGain.gain.value = target
      }
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  private getPlayableContext(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted || this.volume <= 0) return null
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return null
    try {
      const state = ctx.state as string
      if (state === 'suspended' || state === 'interrupted') {
        const maybePromise = ctx.resume()
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {})
        }
      }
      return { ctx, out: this.masterGain }
    } catch {
      return null
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer
    try {
      const sampleRate = Math.max(8000, ctx.sampleRate || 44100)
      const length = Math.min(Math.floor(sampleRate * 0.5), 24000)
      const buffer = ctx.createBuffer(1, length, sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1
      }
      this.noiseBuffer = buffer
      return buffer
    } catch {
      return null
    }
  }

  /** Subtle deterministic-plus-organic micro pitch multiplier (±3.5%) to avoid robotic repetition */
  private nextPitchJitter(): number {
    this.jitterStep = (this.jitterStep + 1) % 7
    const spread = ((this.jitterStep - 3) / 3) * 0.025 + (Math.random() - 0.5) * 0.02
    return 1 + spread
  }

  private resolveProfile(surface?: BoardSurface): SurfaceAcousticProfile {
    const key = surface && surface in SURFACE_PROFILES ? surface : this.surface
    return SURFACE_PROFILES[key]
  }

  private scheduleNoiseBurst(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      startTime: number
      duration: number
      filterType: BiquadFilterType
      freq: number
      freqEnd?: number
      q?: number
      gainPeak: number
      attack?: number
    }
  ): void {
    const buffer = this.getNoiseBuffer(ctx)
    if (!buffer) return
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    // Random offset into buffer so each burst has a unique texture
    const maxOffset = Math.max(0, (buffer.duration || 0.5) - 0.02)
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0

    const filter = ctx.createBiquadFilter()
    filter.type = opts.filterType
    filter.frequency.setValueAtTime(Math.max(40, opts.freq), opts.startTime)
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, opts.freqEnd),
        opts.startTime + opts.duration
      )
    }
    if (opts.q !== undefined) {
      filter.Q.setValueAtTime(opts.q, opts.startTime)
    }

    const gain = ctx.createGain()
    const attack = opts.attack ?? 0.0025
    gain.gain.setValueAtTime(0.0001, opts.startTime)
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gainPeak), opts.startTime + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + Math.max(attack + 0.004, opts.duration))

    src.connect(filter)
    filter.connect(gain)
    gain.connect(out)

    const endTime = opts.startTime + opts.duration + 0.025
    this.registerVoice(ctx, src, [filter, gain], endTime)
    src.start(opts.startTime, offset, opts.duration + 0.02)
    src.stop(endTime)
  }

  private scheduleResonantPulse(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      startTime: number
      duration: number
      type?: OscillatorType
      freqStart: number
      freqEnd?: number
      gainPeak: number
      attack?: number
      filterFreq?: number
      filterType?: BiquadFilterType
    }
  ): void {
    const osc = ctx.createOscillator()
    osc.type = opts.type ?? 'sine'
    osc.frequency.setValueAtTime(Math.max(30, opts.freqStart), opts.startTime)
    if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(30, opts.freqEnd),
        opts.startTime + Math.max(0.01, opts.duration * 0.72)
      )
    }

    const gain = ctx.createGain()
    const attack = opts.attack ?? 0.002
    gain.gain.setValueAtTime(0.0001, opts.startTime)
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.gainPeak), opts.startTime + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + Math.max(attack + 0.005, opts.duration))

    const ownedNodes: AudioNode[] = [gain]
    if (opts.filterFreq !== undefined) {
      const filter = ctx.createBiquadFilter()
      filter.type = opts.filterType ?? 'lowpass'
      filter.frequency.setValueAtTime(opts.filterFreq, opts.startTime)
      osc.connect(filter)
      filter.connect(gain)
      ownedNodes.push(filter)
    } else {
      osc.connect(gain)
    }

    gain.connect(out)
    const endTime = opts.startTime + opts.duration + 0.025
    this.registerVoice(ctx, osc, ownedNodes, endTime)
    osc.start(opts.startTime)
    osc.stop(endTime)
  }

  private playSurfaceImpact(
    ctx: AudioContext,
    out: AudioNode,
    profile: SurfaceAcousticProfile,
    startTime: number,
    intensity = 1,
    pitchMul = 1,
    bodyGainMul = 1
  ): void {
    const p = pitchMul * this.nextPitchJitter()

    // 1. Damped physical body thud
    this.scheduleResonantPulse(ctx, out, {
      startTime,
      duration: profile.bodyDur,
      type: 'sine',
      freqStart: profile.bodyStartHz * p,
      freqEnd: profile.bodyEndHz * p,
      gainPeak: profile.bodyGain * intensity * bodyGainMul,
      attack: 0.002,
    })

    // 2. Material characteristic knock resonance
    this.scheduleNoiseBurst(ctx, out, {
      startTime,
      duration: profile.knockDur,
      filterType: 'bandpass',
      freq: profile.knockHz * p,
      q: profile.knockQ,
      gainPeak: profile.knockGain * intensity,
      attack: 0.0015,
    })

    // 3. Crisp contact click transient
    this.scheduleNoiseBurst(ctx, out, {
      startTime,
      duration: profile.noiseDur,
      filterType: 'bandpass',
      freq: profile.noiseHz * p,
      q: profile.noiseQ,
      gainPeak: profile.noiseGain * intensity,
      attack: 0.001,
    })

    // 4. Optional crystalline / metallic surface overtone
    if (profile.overtoneHz && profile.overtoneDur && profile.overtoneGain) {
      this.scheduleResonantPulse(ctx, out, {
        startTime,
        duration: profile.overtoneDur,
        type: 'sine',
        freqStart: profile.overtoneHz * p,
        freqEnd: profile.overtoneHz * p * 0.985,
        gainPeak: profile.overtoneGain * intensity,
        attack: 0.0015,
      })
    }

    // 5. Tiny realistic secondary piece-base micro-settle tap
    this.scheduleNoiseBurst(ctx, out, {
      startTime: startTime + profile.settleDelay,
      duration: 0.014,
      filterType: 'bandpass',
      freq: profile.knockHz * p * 1.12,
      q: Math.max(1.5, profile.knockQ * 0.7),
      gainPeak: profile.noiseGain * 0.22 * intensity,
      attack: 0.0015,
    })
  }

  /** Subtle felt-base pickup tick when selecting a piece */
  playSelect(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime
      const p = this.nextPitchJitter()
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now,
        duration: 0.018,
        filterType: 'highpass',
        freq: 2100 * p,
        q: 1.2,
        gainPeak: 0.09,
        attack: 0.0015,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.028,
        type: 'sine',
        freqStart: 620 * p,
        freqEnd: 780 * p,
        gainPeak: 0.065,
        attack: 0.0015,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Tactile single piece placement adapted to the active or passed BoardSurface & piece weight */
  playMove(surface?: BoardSurface, piece?: PieceSymbol): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const profile = this.resolveProfile(surface)
      const weight = resolvePieceWeight(piece)
      this.playSurfaceImpact(
        ctx,
        out,
        profile,
        ctx.currentTime,
        weight.gainMul,
        weight.pitchMul,
        weight.bodyGainMul
      )
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Authoritative piece capture: crisp strike/slide followed by heavier landing thud */
  playCapture(surface?: BoardSurface, piece?: PieceSymbol): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime
      const profile = this.resolveProfile(surface)
      const weight = resolvePieceWeight(piece)
      const p = this.nextPitchJitter() * weight.pitchMul

      // Piece-on-piece collision click + brief slide
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now,
        duration: 0.026,
        filterType: 'bandpass',
        freq: profile.knockHz * 1.38 * p,
        freqEnd: profile.knockHz * 0.9 * p,
        q: Math.max(2.2, profile.knockQ * 0.85),
        gainPeak: 0.34 * weight.gainMul,
        attack: 0.001,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.04,
        type: 'triangle',
        freqStart: profile.bodyStartHz * 1.45 * p,
        freqEnd: profile.bodyEndHz * 1.15 * p,
        gainPeak: 0.16 * weight.bodyGainMul,
        attack: 0.001,
      })

      // Firm weighted placement on the captured square
      this.playSurfaceImpact(
        ctx,
        out,
        profile,
        now + 0.032,
        1.18 * weight.gainMul,
        0.92 * weight.pitchMul,
        weight.bodyGainMul
      )
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Distinct two-piece castling cadence (King settles, then Rook slides & clicks in) */
  playCastle(surface?: BoardSurface): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime
      const profile = this.resolveProfile(surface)

      // King placement (slightly deeper weight)
      this.playSurfaceImpact(ctx, out, profile, now, 0.98, 0.93)
      // Brief felt slide whisper
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now + 0.055,
        duration: 0.048,
        filterType: 'bandpass',
        freq: 1650,
        freqEnd: 2300,
        q: 1.4,
        gainPeak: 0.075,
        attack: 0.01,
      })
      // Rook placement (slightly crisper/lighter)
      this.playSurfaceImpact(ctx, out, profile, now + 0.115, 0.92, 1.1)
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Regal tactile promotion: firm landing + ascending crystalline resonant bloom */
  playPromote(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime
      const profile = this.resolveProfile()

      this.playSurfaceImpact(ctx, out, profile, now, 1.0, 1.05)

      // Crisp shimmer burst + pure harmonic overtone bloom (non-melodic tactile chime)
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now + 0.035,
        duration: 0.22,
        filterType: 'bandpass',
        freq: 2600,
        freqEnd: 5400,
        q: 3.5,
        gainPeak: 0.11,
        attack: 0.015,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now + 0.04,
        duration: 0.34,
        type: 'sine',
        freqStart: 1046.5,
        freqEnd: 1052,
        gainPeak: 0.13,
        attack: 0.008,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now + 0.095,
        duration: 0.38,
        type: 'sine',
        freqStart: 1567.98,
        freqEnd: 1574,
        gainPeak: 0.12,
        attack: 0.008,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /**
   * Precision mechanical brass-tumbler lock-in cue when a piece matches a blueprint target.
   * Shifts knock center frequency up +7% per combo step (capped at +35%) and tightens the
   * secondary detent delay — purely physical foley, strictly zero melody.
   */
  playSnapMatch(comboStep = 1): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime
      const step = Number.isFinite(comboStep) ? Math.max(1, Math.floor(comboStep)) : 1
      const pitchShift = 1 + Math.min(0.35, (step - 1) * 0.07)
      const settleDelay = Math.max(0.016, 0.036 - (step - 1) * 0.0038)

      // 1. Primary brass-tumbler clasp click
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now,
        duration: 0.015,
        filterType: 'bandpass',
        freq: 3400 * pitchShift,
        q: 3.8,
        gainPeak: 0.19,
        attack: 0.001,
      })

      // 2. Tight damped mechanical housing knock resonance
      this.scheduleResonantPulse(ctx, out, {
        startTime: now + 0.003,
        duration: 0.095,
        type: 'sine',
        freqStart: 880 * pitchShift,
        freqEnd: 825 * pitchShift,
        gainPeak: 0.115,
        attack: 0.002,
      })

      // 3. Tightened secondary detent settle click
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now + settleDelay,
        duration: 0.012,
        filterType: 'bandpass',
        freq: 4250 * pitchShift,
        q: 4.4,
        gainPeak: 0.14,
        attack: 0.001,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now + settleDelay,
        duration: 0.13,
        type: 'sine',
        freqStart: 1320 * pitchShift,
        freqEnd: 1275 * pitchShift,
        gainPeak: 0.105,
        attack: 0.0025,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Crisp, tense double-tap alert for Check (never harsh square-wave buzzing) */
  playCheck(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime

      // Sharp two-tap wooden/metal attention knock
      for (let i = 0; i < 2; i++) {
        const t = now + i * 0.092
        const pitch = i === 0 ? 1 : 1.16
        this.scheduleNoiseBurst(ctx, out, {
          startTime: t,
          duration: 0.022,
          filterType: 'bandpass',
          freq: 2500 * pitch,
          q: 3.2,
          gainPeak: 0.24,
          attack: 0.001,
        })
        this.scheduleResonantPulse(ctx, out, {
          startTime: t,
          duration: 0.11,
          type: 'triangle',
          freqStart: 690 * pitch,
          freqEnd: 660 * pitch,
          gainPeak: 0.13,
          attack: 0.002,
          filterFreq: 1900,
        })
      }
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Muted hollow double-thump warning when a target square or path is obstructed */
  playObstructionWarning(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime

      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.11,
        type: 'triangle',
        freqStart: 270,
        freqEnd: 185,
        gainPeak: 0.18,
        attack: 0.003,
        filterFreq: 720,
      })
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now,
        duration: 0.032,
        filterType: 'bandpass',
        freq: 620,
        q: 2.0,
        gainPeak: 0.14,
        attack: 0.002,
      })

      this.scheduleResonantPulse(ctx, out, {
        startTime: now + 0.115,
        duration: 0.16,
        type: 'triangle',
        freqStart: 210,
        freqEnd: 132,
        gainPeak: 0.2,
        attack: 0.003,
        filterFreq: 580,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Soft damped tactile bump for illegal moves or blocked actions */
  playBlocked(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime

      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.085,
        type: 'sine',
        freqStart: 158,
        freqEnd: 92,
        gainPeak: 0.22,
        attack: 0.002,
      })
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now,
        duration: 0.024,
        filterType: 'lowpass',
        freq: 520,
        gainPeak: 0.12,
        attack: 0.002,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Crisp mechanical chess-clock escapement tick for countdowns */
  playCountdownTick(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime
      const p = this.nextPitchJitter()

      this.scheduleNoiseBurst(ctx, out, {
        startTime: now,
        duration: 0.011,
        filterType: 'bandpass',
        freq: 2850 * p,
        q: 5.5,
        gainPeak: 0.22,
        attack: 0.0008,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.024,
        type: 'sine',
        freqStart: 1080 * p,
        freqEnd: 820 * p,
        gainPeak: 0.085,
        attack: 0.001,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Crisp celebratory glass/chime percussive shimmer (NOT a music loop) */
  playVictory(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime

      // Delicate percussive crystal-chime shimmer strikes (pure resonant overtones)
      const shimmerPartials = [
        { delay: 0.0, freq: 1046.5, dur: 0.42, gain: 0.12 },
        { delay: 0.055, freq: 1318.5, dur: 0.48, gain: 0.11 },
        { delay: 0.11, freq: 1567.98, dur: 0.56, gain: 0.12 },
        { delay: 0.175, freq: 2093.0, dur: 0.72, gain: 0.11 },
        { delay: 0.19, freq: 3135.96, dur: 0.54, gain: 0.05 },
      ]

      for (const partial of shimmerPartials) {
        const t = now + partial.delay
        // Soft mallet transient per chime
        this.scheduleNoiseBurst(ctx, out, {
          startTime: t,
          duration: 0.014,
          filterType: 'bandpass',
          freq: Math.min(6000, partial.freq * 2.2),
          q: 4.0,
          gainPeak: 0.09,
          attack: 0.001,
        })
        this.scheduleResonantPulse(ctx, out, {
          startTime: t,
          duration: partial.dur,
          type: 'sine',
          freqStart: partial.freq,
          gainPeak: partial.gain,
          attack: 0.004,
        })
      }

      // Airy celebratory sparkle mist
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now + 0.08,
        duration: 0.36,
        filterType: 'highpass',
        freq: 4800,
        q: 1.0,
        gainPeak: 0.045,
        attack: 0.03,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Calm, dignified damped low settle for defeat or time-out */
  playDefeat(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime

      // Two soft descending damped wood/felt settles
      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.24,
        type: 'sine',
        freqStart: 245,
        freqEnd: 175,
        gainPeak: 0.16,
        attack: 0.006,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now + 0.17,
        duration: 0.36,
        type: 'sine',
        freqStart: 175,
        freqEnd: 118,
        gainPeak: 0.18,
        attack: 0.008,
      })
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now + 0.04,
        duration: 0.26,
        filterType: 'lowpass',
        freq: 640,
        freqEnd: 240,
        gainPeak: 0.06,
        attack: 0.02,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Warm metallic coin clink foley for claiming quests, stamps, and rewards (zero melody) */
  playCoinClaim(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime
      const p = this.nextPitchJitter()

      // First coin strike transient + warm brass ring
      this.scheduleNoiseBurst(ctx, out, {
        startTime: now,
        duration: 0.013,
        filterType: 'bandpass',
        freq: 4600 * p,
        q: 5.0,
        gainPeak: 0.14,
        attack: 0.0008,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.17,
        type: 'sine',
        freqStart: 2180 * p,
        freqEnd: 2145 * p,
        gainPeak: 0.11,
        attack: 0.0015,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.12,
        type: 'sine',
        freqStart: 3460 * p,
        freqEnd: 3420 * p,
        gainPeak: 0.06,
        attack: 0.0015,
      })

      // Secondary coin-stack clink settle
      const second = now + 0.062
      this.scheduleNoiseBurst(ctx, out, {
        startTime: second,
        duration: 0.012,
        filterType: 'bandpass',
        freq: 5200 * p,
        q: 5.2,
        gainPeak: 0.12,
        attack: 0.0008,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: second,
        duration: 0.21,
        type: 'sine',
        freqStart: 2620 * p,
        freqEnd: 2585 * p,
        gainPeak: 0.105,
        attack: 0.0015,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: second,
        duration: 0.14,
        type: 'sine',
        freqStart: 4180 * p,
        freqEnd: 4140 * p,
        gainPeak: 0.055,
        attack: 0.0015,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  /** Crisp minimal tactile click for UI switches and drawer buttons */
  playUiClick(): void {
    const audio = this.getPlayableContext()
    if (!audio) return
    try {
      const { ctx, out } = audio
      const now = ctx.currentTime
      const p = this.nextPitchJitter()

      this.scheduleNoiseBurst(ctx, out, {
        startTime: now,
        duration: 0.009,
        filterType: 'bandpass',
        freq: 3100 * p,
        q: 2.6,
        gainPeak: 0.13,
        attack: 0.0008,
      })
      this.scheduleResonantPulse(ctx, out, {
        startTime: now,
        duration: 0.02,
        type: 'sine',
        freqStart: 1120 * p,
        freqEnd: 760 * p,
        gainPeak: 0.055,
        attack: 0.001,
      })
    } catch {
      // Ignore WebAudio restrictions
    }
  }
}

export type { BoardSurface }
export const soundEffects = new SoundEngine()
