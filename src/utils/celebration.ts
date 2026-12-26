import confetti from 'canvas-confetti'

let mainThreadCannon: ReturnType<typeof confetti.create> | null = null
let clearTimer: number | null = null

function getCannon() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null
  if (!mainThreadCannon) {
    try {
      // Disable OffscreenCanvas worker so embedded webviews always clean up reliably
      mainThreadCannon = confetti.create(undefined, {
        resize: true,
        useWorker: false,
      })
    } catch {
      return null
    }
  }
  return mainThreadCannon
}

/**
 * Removes any canvas-confetti overlays from the DOM and resets active particle frames.
 */
export function clearConfetti() {
  if (clearTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(clearTimer)
    clearTimer = null
  }
  try {
    mainThreadCannon?.reset()
  } catch {
    // Ignore in non-canvas environments
  }
  if (typeof document !== 'undefined') {
    const bodyCanvases = Array.from(document.body.children).filter(
      (el): el is HTMLCanvasElement =>
        el.tagName === 'CANVAS' &&
        (el as HTMLElement).style.position === 'fixed' &&
        (el as HTMLElement).style.pointerEvents === 'none'
    )
    for (const c of bodyCanvases) {
      c.remove()
    }
  }
}

/**
 * Fires a crisp main-thread celebration burst that strictly auto-clears after 1.6s.
 */
export function fireConfetti(options?: { particleCount?: number; spread?: number; y?: number }) {
  clearConfetti()
  const cannon = getCannon()
  if (!cannon) return

  try {
    void cannon({
      particleCount: options?.particleCount ?? 60,
      spread: options?.spread ?? 70,
      ticks: 90,
      gravity: 1.3,
      decay: 0.9,
      origin: { y: options?.y ?? 0.6 },
    })
  } catch {
    // Ignore in jsdom or unsupported canvas contexts
  }

  if (typeof window !== 'undefined') {
    clearTimer = window.setTimeout(() => {
      clearConfetti()
    }, 1600)
  }
}
