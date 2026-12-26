import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AMBIENT_MOODS,
  type AmbientMoodId,
  AmbientSoundscapeEngine,
  ambientSoundscapes,
  getAmbientMood,
} from '../ambientSoundscapes'
import { type BoardSurface, SoundEngine, soundEffects } from '../soundEffects'
import { AudioMoodDrawer } from '../../components/AudioMoodDrawer'

interface MockParamCall {
  method: string
  args: number[]
}

class MockAudioParam {
  value = 0
  calls: MockParamCall[] = []

  setValueAtTime(value: number, time: number) {
    this.value = value
    this.calls.push({ method: 'setValueAtTime', args: [value, time] })
    return this
  }

  linearRampToValueAtTime(value: number, time: number) {
    this.value = value
    this.calls.push({ method: 'linearRampToValueAtTime', args: [value, time] })
    return this
  }

  exponentialRampToValueAtTime(value: number, time: number) {
    this.value = value
    this.calls.push({ method: 'exponentialRampToValueAtTime', args: [value, time] })
    return this
  }

  setTargetAtTime(target: number, startTime: number, timeConstant: number) {
    this.value = target
    this.calls.push({ method: 'setTargetAtTime', args: [target, startTime, timeConstant] })
    return this
  }

  cancelScheduledValues(startTime: number) {
    this.calls.push({ method: 'cancelScheduledValues', args: [startTime] })
    return this
  }
}

class MockAudioNode {
  connectedTo: unknown[] = []
  disconnected = false

  connect(target: unknown) {
    this.connectedTo.push(target)
    return target
  }

  disconnect() {
    this.disconnected = true
  }
}

class MockGainNode extends MockAudioNode {
  gain = new MockAudioParam()
}

class MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType = 'lowpass'
  frequency = new MockAudioParam()
  Q = new MockAudioParam()
}

class MockOscillatorNode extends MockAudioNode {
  type: OscillatorType = 'sine'
  frequency = new MockAudioParam()
  started = false
  stopped = false

  start() {
    this.started = true
  }

  stop() {
    this.stopped = true
  }
}

class MockAudioBufferSourceNode extends MockAudioNode {
  buffer: AudioBuffer | null = null
  loop = false
  started = false
  stopped = false

  start() {
    this.started = true
  }

  stop() {
    this.stopped = true
  }
}

class MockDynamicsCompressorNode extends MockAudioNode {
  threshold = new MockAudioParam()
  knee = new MockAudioParam()
  ratio = new MockAudioParam()
  attack = new MockAudioParam()
  release = new MockAudioParam()
}

class MockAudioContext {
  static instances: MockAudioContext[] = []

  currentTime = 10
  sampleRate = 8000
  state: AudioContextState = 'running'
  destination = new MockAudioNode()

  gains: MockGainNode[] = []
  filters: MockBiquadFilterNode[] = []
  oscillators: MockOscillatorNode[] = []
  bufferSources: MockAudioBufferSourceNode[] = []
  compressors: MockDynamicsCompressorNode[] = []
  resumeCalls = 0
  closeCalls = 0

  constructor() {
    MockAudioContext.instances.push(this)
  }

  createGain() {
    const g = new MockGainNode()
    this.gains.push(g)
    return g
  }

  createBiquadFilter() {
    const f = new MockBiquadFilterNode()
    this.filters.push(f)
    return f
  }

  createOscillator() {
    const o = new MockOscillatorNode()
    this.oscillators.push(o)
    return o
  }

  createBufferSource() {
    const s = new MockAudioBufferSourceNode()
    this.bufferSources.push(s)
    return s
  }

  createDynamicsCompressor() {
    const c = new MockDynamicsCompressorNode()
    this.compressors.push(c)
    return c
  }

  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length)
    return {
      length,
      sampleRate,
      duration: length / sampleRate,
      numberOfChannels: 1,
      getChannelData: () => data,
    }
  }

  resume() {
    this.resumeCalls += 1
    this.state = 'running'
    return Promise.resolve()
  }

  close() {
    this.closeCalls += 1
    this.state = 'closed'
    return Promise.resolve()
  }
}

const ALL_EXPECTED_MOODS: AmbientMoodId[] = [
  'off',
  'rainy-window',
  'soft-thunderstorm',
  'open-meadow',
  'cozy-fireplace',
  'quiet-cafe',
  'ocean-shore',
  'night-forest',
  'zen-fountain',
  'library-study',
  'mountain-wind',
  'cozy-train',
]

const ALL_SURFACES: BoardSurface[] = ['wood', 'marble', 'stone', 'glass', 'metal', 'solid']

function installMockAudioContext() {
  MockAudioContext.instances = []
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    writable: true,
    value: MockAudioContext,
  })
}

function removeAudioContext() {
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    writable: true,
    value: undefined,
  })
  Object.defineProperty(window, 'webkitAudioContext', {
    configurable: true,
    writable: true,
    value: undefined,
  })
}

describe('AMBIENT_MOODS catalog', () => {
  it('defines all 12 unique free moods with complete metadata', () => {
    expect(AMBIENT_MOODS).toHaveLength(12)
    const ids = AMBIENT_MOODS.map((m) => m.id)
    expect(new Set(ids).size).toBe(12)
    for (const expectedId of ALL_EXPECTED_MOODS) {
      expect(ids).toContain(expectedId)
    }

    const categories = new Set(AMBIENT_MOODS.map((m) => m.category))
    expect(categories).toEqual(new Set(['cozy', 'nature', 'focus']))

    for (const mood of AMBIENT_MOODS) {
      expect(mood.name.trim().length).toBeGreaterThan(0)
      expect(mood.shortLabel.trim().length).toBeGreaterThan(0)
      expect(mood.tagline.trim().length).toBeGreaterThan(0)
      expect(mood.iconName.trim().length).toBeGreaterThan(0)
      expect(mood.recommendedEnvironmentId.trim().length).toBeGreaterThan(0)
    }
  })

  it('resolves valid mood configs and falls back safely to off for unknown IDs', () => {
    expect(getAmbientMood('cozy-fireplace').name).toBe('Hearth Fireplace')
    expect(getAmbientMood('ocean-shore').category).toBe('nature')
    expect(getAmbientMood('unknown-mood' as AmbientMoodId).id).toBe('off')
  })
})

describe('SoundEngine — headless jsdom safety', () => {
  beforeEach(() => {
    removeAudioContext()
  })

  it('executes every method safely without AudioContext and clamps volume', () => {
    const engine = new SoundEngine()
    expect(engine.getVolume()).toBeGreaterThan(0)
    expect(engine.getVolume()).toBeLessThanOrEqual(1)

    engine.setVolume(-0.5)
    expect(engine.getVolume()).toBe(0)
    engine.setVolume(2.4)
    expect(engine.getVolume()).toBe(1)
    engine.setVolume(Number.NaN)
    expect(engine.getVolume()).toBe(0.75)
    engine.setVolume(0.6)
    expect(engine.getVolume()).toBe(0.6)

    expect(() => {
      engine.unlockAudio()
      engine.setMuted(false)
      for (const surface of ALL_SURFACES) {
        engine.setSurface(surface)
        expect(engine.getSurface()).toBe(surface)
        engine.playMove()
        engine.playMove(surface)
        engine.playCapture(surface)
        engine.playCastle(surface)
      }
      engine.playSelect()
      engine.playPromote()
      engine.playSnapMatch()
      engine.playCheck()
      engine.playObstructionWarning()
      engine.playBlocked()
      engine.playCountdownTick()
      engine.playVictory()
      engine.playDefeat()
      engine.playUiClick()
      engine.setMuted(true)
      engine.playMove()
      engine.dispose()
    }).not.toThrow()
  })
})

describe('SoundEngine — procedural WebAudio synthesis & material adaptation', () => {
  let engine: SoundEngine

  beforeEach(() => {
    installMockAudioContext()
    engine = new SoundEngine()
  })

  afterEach(() => {
    engine.dispose()
    soundEffects.dispose()
    removeAudioContext()
  })

  it('synthesizes tactile filtered noise & resonant voices for every sound cue', () => {
    const cues: Array<{ name: string; fn: () => void }> = [
      { name: 'playSelect', fn: () => engine.playSelect() },
      { name: 'playMove', fn: () => engine.playMove() },
      { name: 'playCapture', fn: () => engine.playCapture() },
      { name: 'playCastle', fn: () => engine.playCastle() },
      { name: 'playPromote', fn: () => engine.playPromote() },
      { name: 'playSnapMatch', fn: () => engine.playSnapMatch() },
      { name: 'playCheck', fn: () => engine.playCheck() },
      { name: 'playObstructionWarning', fn: () => engine.playObstructionWarning() },
      { name: 'playBlocked', fn: () => engine.playBlocked() },
      { name: 'playCountdownTick', fn: () => engine.playCountdownTick() },
      { name: 'playVictory', fn: () => engine.playVictory() },
      { name: 'playDefeat', fn: () => engine.playDefeat() },
      { name: 'playUiClick', fn: () => engine.playUiClick() },
    ]

    for (const cue of cues) {
      const ctxBefore = MockAudioContext.instances[0]
      const oscBefore = ctxBefore ? ctxBefore.oscillators.length : 0
      const srcBefore = ctxBefore ? ctxBefore.bufferSources.length : 0

      cue.fn()

      const ctx = MockAudioContext.instances[0]
      expect(ctx, `${cue.name} should initialize AudioContext`).toBeDefined()
      const createdVoices =
        ctx.oscillators.length - oscBefore + (ctx.bufferSources.length - srcBefore)
      expect(createdVoices, `${cue.name} should create WebAudio voices`).toBeGreaterThan(0)
    }
  })

  it('adapts acoustic resonance and filter frequencies across all 6 BoardSurface materials', () => {
    const avgFilterFreqBySurface: Record<string, number> = {}

    for (const surface of ALL_SURFACES) {
      const localEngine = new SoundEngine()
      MockAudioContext.instances = []
      localEngine.playMove(surface)
      const ctx = MockAudioContext.instances[0]
      expect(ctx.filters.length).toBeGreaterThan(0)
      expect(ctx.bufferSources.length).toBeGreaterThan(0)
      expect(ctx.oscillators.length).toBeGreaterThan(0)

      const freqs = ctx.filters.map((f) => f.frequency.calls[0]?.args[0] ?? 0)
      avgFilterFreqBySurface[surface] = freqs.reduce((a, b) => a + b, 0) / freqs.length
      localEngine.dispose()
    }

    // Glass & marble must have crisper/higher resonant frequencies than warm wood
    expect(avgFilterFreqBySurface.glass).toBeGreaterThan(avgFilterFreqBySurface.marble)
    expect(avgFilterFreqBySurface.marble).toBeGreaterThan(avgFilterFreqBySurface.wood)
    expect(avgFilterFreqBySurface.metal).toBeGreaterThan(avgFilterFreqBySurface.wood)
  })

  it('respects setMuted and setVolume(0) and resumes suspended contexts in unlockAudio', () => {
    engine.unlockAudio()
    const ctx = MockAudioContext.instances[0]
    expect(ctx).toBeDefined()

    // Simulate suspended mobile AudioContext
    ctx.state = 'suspended'
    engine.unlockAudio()
    expect(ctx.resumeCalls).toBeGreaterThan(0)
    expect(ctx.state).toBe('running')

    // Muted engine does not emit sound voices
    engine.setMuted(true)
    expect(engine.isMuted()).toBe(true)
    const oscBeforeMute = ctx.oscillators.length
    const srcBeforeMute = ctx.bufferSources.length
    engine.playMove('marble')
    engine.playCapture('wood')
    engine.playVictory()
    expect(ctx.oscillators.length).toBe(oscBeforeMute)
    expect(ctx.bufferSources.length).toBe(srcBeforeMute)

    // Unmuting restores synthesis
    engine.setMuted(false)
    engine.playMove('stone')
    expect(ctx.oscillators.length).toBeGreaterThan(oscBeforeMute)

    // Volume 0 silences synthesis
    engine.setVolume(0)
    expect(engine.getVolume()).toBe(0)
    const oscAtZero = ctx.oscillators.length
    engine.playSnapMatch()
    expect(ctx.oscillators.length).toBe(oscAtZero)

    // Restoring volume resumes synthesis
    engine.setVolume(0.85)
    expect(engine.getVolume()).toBe(0.85)
    engine.playSnapMatch()
    expect(ctx.oscillators.length).toBeGreaterThan(oscAtZero)
  })

  it('disposes cleanly and can re-initialize afterward', () => {
    engine.playMove('wood')
    const ctx1 = MockAudioContext.instances[0]
    engine.dispose()
    expect(ctx1.closeCalls).toBe(1)

    engine.playUiClick()
    expect(MockAudioContext.instances.length).toBe(2)
  })
})

describe('AmbientSoundscapeEngine — headless jsdom safety', () => {
  beforeEach(() => {
    removeAudioContext()
  })

  it('handles all 12 moods, volume clamping, mute, and dispose without AudioContext', () => {
    const ambient = new AmbientSoundscapeEngine()
    expect(ambient.getState().mood).toBe('off')
    expect(ambient.getState().isPlaying).toBe(false)

    ambient.setVolume(-1)
    expect(ambient.getState().volume).toBe(0)
    ambient.setVolume(5)
    expect(ambient.getState().volume).toBe(1)
    ambient.setVolume(Number.POSITIVE_INFINITY)
    expect(ambient.getState().volume).toBe(0.38)
    ambient.setVolume(0.45)
    expect(ambient.getState().volume).toBe(0.45)

    expect(() => {
      for (const mood of ALL_EXPECTED_MOODS) {
        ambient.setMood(mood)
        expect(ambient.getState().mood).toBe(mood)
        expect(ambient.getState().isPlaying).toBe(false)
      }
      ambient.setMuted(true)
      expect(ambient.getState().muted).toBe(true)
      ambient.setMuted(false)
      ambient.unlockAudio()
      ambient.dispose()
    }).not.toThrow()
  })
})

describe('AmbientSoundscapeEngine — 12 procedural moods, crossfade & cleanup', () => {
  let ambient: AmbientSoundscapeEngine

  beforeEach(() => {
    vi.useFakeTimers()
    installMockAudioContext()
    ambient = new AmbientSoundscapeEngine()
  })

  afterEach(() => {
    ambient.dispose()
    ambientSoundscapes.dispose()
    vi.useRealTimers()
    removeAudioContext()
  })

  it('starts every one of the 11 active moods with looping beds, smooth 400ms fade-in, and fires procedural events cleanly', () => {
    const activeMoods = ALL_EXPECTED_MOODS.filter((id) => id !== 'off')

    for (const moodId of activeMoods) {
      ambient.setMood(moodId)
      const state = ambient.getState()
      expect(state.mood).toBe(moodId)
      expect(state.isPlaying).toBe(true)

      const ctx = MockAudioContext.instances[0]
      expect(ctx).toBeDefined()
      expect(ctx.bufferSources.length).toBeGreaterThan(0)
      expect(ctx.filters.length).toBeGreaterThan(0)

      // Advance fake timers so procedural rain/thunder/crackles/drops/ticks execute cleanly
      expect(() => vi.advanceTimersByTime(16000)).not.toThrow()
    }

    // Switching back to off triggers smooth 400ms fade-out and cleans up after fade window
    ambient.setMood('off')
    expect(ambient.getState().mood).toBe('off')
    expect(ambient.getState().isPlaying).toBe(false)

    vi.advanceTimersByTime(600)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('crossfades smoothly on rapid mood switching and leaves zero leaked timers after dispose', () => {
    ambient.setMood('rainy-window')
    const ctx = MockAudioContext.instances[0]
    const firstLayerGain = ctx.gains[1] // gains[0] is masterGain, gains[1] is first layerGain
    expect(
      firstLayerGain.gain.calls.some(
        (c) => c.method === 'linearRampToValueAtTime' && c.args[0] === 1
      )
    ).toBe(true)

    // Rapid switches within 400ms crossfade window
    vi.advanceTimersByTime(120)
    ambient.setMood('cozy-fireplace')
    expect(
      firstLayerGain.gain.calls.some(
        (c) => c.method === 'linearRampToValueAtTime' && c.args[0] <= 0.001
      )
    ).toBe(true)

    vi.advanceTimersByTime(80)
    ambient.setMood('ocean-shore')
    vi.advanceTimersByTime(50)
    ambient.setMood('cozy-train')

    // Dispose tears down active + all fading layers immediately with zero remaining timers
    ambient.dispose()
    expect(ambient.getState().isPlaying).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    expect(ctx.closeCalls).toBe(1)
  })

  it('silences and resumes cleanly across setMuted(true) and setMuted(false)', () => {
    ambient.setMood('library-study')
    expect(ambient.getState().isPlaying).toBe(true)

    ambient.setMuted(true)
    expect(ambient.getState().muted).toBe(true)
    expect(ambient.getState().isPlaying).toBe(false)

    // Wait for fade-out cleanup to finish
    vi.advanceTimersByTime(500)
    expect(vi.getTimerCount()).toBe(0)

    // Changing mood while muted stores selection without starting audio
    ambient.setMood('zen-fountain')
    expect(ambient.getState().mood).toBe('zen-fountain')
    expect(ambient.getState().isPlaying).toBe(false)

    // Unmuting starts the selected mood automatically
    ambient.setMuted(false)
    expect(ambient.getState().muted).toBe(false)
    expect(ambient.getState().isPlaying).toBe(true)
  })

  it('clamps volume bounds and updates master gain', () => {
    ambient.setMood('mountain-wind')
    const ctx = MockAudioContext.instances[0]
    const masterGain = ctx.gains[0]

    ambient.setVolume(0.72)
    expect(ambient.getState().volume).toBe(0.72)
    expect(masterGain.gain.value).toBeCloseTo(0.72, 2)

    ambient.setVolume(-0.2)
    expect(ambient.getState().volume).toBe(0)
    expect(masterGain.gain.value).toBe(0)

    ambient.setVolume(1.5)
    expect(ambient.getState().volume).toBe(1)
    expect(masterGain.gain.value).toBe(1)
  })
})

describe('AudioMoodDrawer component', () => {
  let host: HTMLDivElement

  beforeEach(() => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    installMockAudioContext()
    host = document.createElement('div')
    document.body.appendChild(host)
  })

  afterEach(() => {
    host.remove()
    soundEffects.dispose()
    ambientSoundscapes.dispose()
    removeAudioContext()
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })

  it('opens drawer, renders all 12 grouped moods, and invokes all control callbacks', async () => {
    const onSelectMood = vi.fn()
    const onChangeSfxVolume = vi.fn()
    const onChangeAmbientVolume = vi.fn()
    const onToggleMute = vi.fn()
    const onToggleAutoMatch = vi.fn()

    const root = createRoot(host)
    await act(async () => {
      root.render(
        createElement(AudioMoodDrawer, {
          mood: 'rainy-window',
          sfxVolume: 0.75,
          ambientVolume: 0.4,
          muted: false,
          autoMatchMood: true,
          onSelectMood,
          onChangeSfxVolume,
          onChangeAmbientVolume,
          onToggleMute,
          onToggleAutoMatch,
        })
      )
    })

    const trigger = host.querySelector('[data-testid="audio-mood-trigger"]') as HTMLButtonElement
    expect(trigger).not.toBeNull()
    expect(trigger.textContent).toContain('Rainy')

    await act(async () => {
      trigger.click()
    })

    const drawer = host.querySelector('[data-testid="audio-mood-drawer"]')
    expect(drawer).not.toBeNull()
    expect(drawer?.textContent).toContain('Cozy')
    expect(drawer?.textContent).toContain('Nature')
    expect(drawer?.textContent).toContain('Focus')

    // All 12 moods rendered
    for (const mood of AMBIENT_MOODS) {
      expect(host.querySelector(`[data-testid="ambient-mood-${mood.id}"]`)).not.toBeNull()
    }

    // Select a mood
    const hearthBtn = host.querySelector('[data-testid="ambient-mood-cozy-fireplace"]') as HTMLButtonElement
    await act(async () => {
      hearthBtn.click()
    })
    expect(onSelectMood).toHaveBeenCalledWith('cozy-fireplace')

    // Toggle Mute All
    const muteBtn = host.querySelector('[data-testid="audio-toggle-mute"]') as HTMLButtonElement
    await act(async () => {
      muteBtn.click()
    })
    expect(onToggleMute).toHaveBeenCalledTimes(1)

    // Toggle Auto-match
    const autoMatchBtn = host.querySelector('[data-testid="audio-toggle-automatch"]') as HTMLButtonElement
    await act(async () => {
      autoMatchBtn.click()
    })
    expect(onToggleAutoMatch).toHaveBeenCalledTimes(1)

    // Test SFX button
    const testSfxBtn = host.querySelector('[data-testid="audio-test-sfx"]') as HTMLButtonElement
    await act(async () => {
      testSfxBtn.click()
    })

    // Volume sliders & change callbacks
    const sfxSlider = host.querySelector('[data-testid="sfx-volume-slider"]') as HTMLInputElement
    const ambientSlider = host.querySelector('[data-testid="ambient-volume-slider"]') as HTMLInputElement
    expect(sfxSlider.value).toBe('75')
    expect(ambientSlider.value).toBe('40')

    const nativeInputSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )?.set
    await act(async () => {
      nativeInputSetter?.call(sfxSlider, '55')
      sfxSlider.dispatchEvent(new Event('input', { bubbles: true }))
      nativeInputSetter?.call(ambientSlider, '25')
      ambientSlider.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(onChangeSfxVolume).toHaveBeenCalledWith(0.55)
    expect(onChangeAmbientVolume).toHaveBeenCalledWith(0.25)

    await act(async () => {
      root.unmount()
    })
  })
})
