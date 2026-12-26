/**
 * Semantic, low-fatigue mobile haptic micro-pulses for Re:Chess.
 * Strictly gated by user preference and `prefers-reduced-motion`,
 * and guaranteed to be a safe no-op in jsdom or unsupported browsers.
 */

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export class HapticsEngine {
  private enabled = true

  setEnabled(enabled: boolean): void {
    this.enabled = Boolean(enabled)
  }

  isEnabled(): boolean {
    return this.enabled
  }

  private pulse(pattern: number | number[]): boolean {
    if (!this.enabled || prefersReducedMotion()) {
      return false
    }
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return false
    }
    try {
      return Boolean(navigator.vibrate(pattern))
    } catch {
      return false
    }
  }

  /** Feather-light tick when lifting or selecting a piece */
  pickup(): boolean {
    return this.pulse(8)
  }

  /** Crisp single tap when a piece lands cleanly */
  move(): boolean {
    return this.pulse(12)
  }

  /** Distinct double-tap impact when capturing a piece */
  capture(): boolean {
    return this.pulse([14, 24, 18])
  }

  /** Escalating mechanical detent pulse when locking in target squares */
  lockIn(comboStep = 1): boolean {
    const step = Number.isFinite(comboStep) ? Math.max(1, Math.floor(comboStep)) : 1
    if (step >= 3) {
      return this.pulse([14, 14, 20, 14, 30])
    }
    if (step === 2) {
      return this.pulse([12, 16, 26])
    }
    return this.pulse([10, 18, 22])
  }

  /** Gentle double-nudge for illegal or blocked actions */
  blocked(): boolean {
    return this.pulse([22, 30, 22])
  }

  /** Celebratory triple cadence on blueprint solve */
  victory(): boolean {
    return this.pulse([16, 40, 22, 40, 32])
  }

  /** Tactile confirmation tap when claiming a quest reward or equipping a title */
  claim(): boolean {
    return this.pulse([10, 24, 18])
  }
}

export const haptics = new HapticsEngine()
