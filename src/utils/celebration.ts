import confetti from 'canvas-confetti'

const CONFETTI_CANVAS_ATTR = 'data-rechess-confetti'

let confettiCanvas: HTMLCanvasElement | null = null
let mainThreadCannon: ReturnType<typeof confetti.create> | null = null
let clearTimer: number | null = null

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

function getCannon() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null
  if (!confettiCanvas || !document.body.contains(confettiCanvas)) {
    try {
      const canvas = document.createElement('canvas')
      canvas.setAttribute(CONFETTI_CANVAS_ATTR, 'true')
      canvas.setAttribute('aria-hidden', 'true')
      canvas.style.position = 'fixed'
      canvas.style.top = '0'
      canvas.style.left = '0'
      canvas.style.width = '100%'
      canvas.style.height = '100%'
      canvas.style.pointerEvents = 'none'
      canvas.style.zIndex = '100'
      document.body.appendChild(canvas)
      confettiCanvas = canvas
      // Disable OffscreenCanvas worker so embedded webviews always clean up reliably
      mainThreadCannon = confetti.create(canvas, {
        resize: true,
        useWorker: false,
        disableForReducedMotion: true,
      })
    } catch {
      confettiCanvas?.remove()
      confettiCanvas = null
      mainThreadCannon = null
      return null
    }
  }
  return mainThreadCannon
}

/**
 * Removes Re:Chess canvas-confetti overlays from the DOM and resets active particle frames
 * without disturbing unrelated fixed canvases belonging to the app or third-party widgets.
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
  mainThreadCannon = null
  if (confettiCanvas) {
    confettiCanvas.remove()
    confettiCanvas = null
  }
  if (typeof document !== 'undefined') {
    const owned = document.body.querySelectorAll(`canvas[${CONFETTI_CANVAS_ATTR}="true"]`)
    for (const c of Array.from(owned)) {
      c.remove()
    }
    // Also clean up any bare untagged canvas-confetti fallback overlays (no id, class, or data-*)
    const orphanConfettiCanvases = Array.from(document.body.children).filter(
      (el): el is HTMLCanvasElement =>
        el.tagName === 'CANVAS' &&
        (el as HTMLElement).style.position === 'fixed' &&
        (el as HTMLElement).style.pointerEvents === 'none' &&
        !el.id &&
        !el.className &&
        Object.keys((el as HTMLElement).dataset).length === 0
    )
    for (const c of orphanConfettiCanvases) {
      c.remove()
    }
  }
}

/**
 * Fires a crisp main-thread celebration burst that strictly auto-clears after 1.6s
 * and respects `prefers-reduced-motion`.
 */
export function fireConfetti(options?: { particleCount?: number; spread?: number; y?: number }) {
  clearConfetti()
  if (prefersReducedMotion()) return
  const cannon = getCannon()
  if (!cannon) return

  try {
    void cannon({
      particleCount: options?.particleCount ?? 60,
      spread: options?.spread ?? 70,
      ticks: 90,
      gravity: 1.3,
      decay: 0.9,
      disableForReducedMotion: true,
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
