import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'
import type { AmbientMoodId } from '../types/game'

export interface AmbientAtmosphereCanvasProps {
  mood: AmbientMoodId
  enabled?: boolean
  themeMode?: 'dark' | 'light'
}

type ActiveMoodId = Exclude<AmbientMoodId, 'off'>

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  len: number
  alpha: number
  phase: number
  rot: number
  vRot: number
  variant: number
}

interface RippleRing {
  x: number
  y: number
  r: number
  maxR: number
  alpha: number
}

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function readDocumentThemeMode(): 'dark' | 'light' {
  if (typeof document === 'undefined') return 'dark'
  return document.documentElement.dataset.themeMode === 'light' ? 'light' : 'dark'
}

/**
 * Pre-bakes a soft radial-glow 32×32 offscreen canvas sprite so particles draw via
 * fast GPU `drawImage` blits instead of expensive per-frame `ctx.shadowBlur`.
 */
function createGlowSprite(
  r: number,
  g: number,
  b: number,
  coreAlpha = 0.95
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 32
  c.height = 32
  const gCtx = c.getContext('2d')
  if (!gCtx) return null
  const grad = gCtx.createRadialGradient(16, 16, 0.5, 16, 16, 15.5)
  grad.addColorStop(0, `rgba(${r},${g},${b},${coreAlpha})`)
  grad.addColorStop(0.38, `rgba(${r},${g},${b},${coreAlpha * 0.45})`)
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
  gCtx.fillStyle = grad
  gCtx.fillRect(0, 0, 32, 32)
  return c
}

function getMoodBackdropStyle(
  mood: ActiveMoodId,
  themeMode: 'dark' | 'light'
): CSSProperties | null {
  const isLight = themeMode === 'light'
  switch (mood) {
    case 'cozy-fireplace':
      return {
        backgroundImage: isLight
          ? 'radial-gradient(ellipse 75% 42% at 50% 104%, rgba(217, 119, 6, 0.11), transparent 72%)'
          : 'radial-gradient(ellipse 75% 42% at 50% 104%, rgba(234, 88, 12, 0.12), transparent 72%)',
      }
    case 'quiet-cafe':
      return {
        backgroundImage: isLight
          ? 'linear-gradient(128deg, transparent 10%, rgba(217, 158, 76, 0.07) 24%, transparent 38%, transparent 58%, rgba(217, 158, 76, 0.055) 70%, transparent 84%)'
          : 'linear-gradient(128deg, transparent 10%, rgba(254, 243, 199, 0.05) 24%, transparent 38%, transparent 58%, rgba(254, 243, 199, 0.038) 70%, transparent 84%)',
      }
    case 'library-study':
      return {
        backgroundImage: isLight
          ? 'radial-gradient(circle at 14% 12%, rgba(217, 158, 66, 0.09), transparent 46%)'
          : 'radial-gradient(circle at 14% 12%, rgba(251, 191, 36, 0.065), transparent 46%)',
      }
    case 'ocean-shore':
      return {
        backgroundImage: isLight
          ? 'linear-gradient(to top, rgba(14, 116, 144, 0.085) 0%, rgba(56, 189, 248, 0.035) 24%, transparent 45%)'
          : 'linear-gradient(to top, rgba(56, 189, 248, 0.075) 0%, rgba(14, 165, 233, 0.028) 24%, transparent 45%)',
      }
    case 'open-meadow':
      return {
        backgroundImage: isLight
          ? 'radial-gradient(ellipse 80% 45% at 82% 8%, rgba(234, 179, 8, 0.085), transparent 64%)'
          : 'radial-gradient(ellipse 80% 45% at 82% 8%, rgba(253, 230, 138, 0.055), transparent 64%)',
      }
    case 'rainy-window':
    case 'soft-thunderstorm':
      return {
        backgroundImage: isLight
          ? 'linear-gradient(to bottom, rgba(71, 85, 105, 0.06) 0%, transparent 38%)'
          : 'linear-gradient(to bottom, rgba(148, 163, 184, 0.055) 0%, transparent 38%)',
      }
    default:
      return null
  }
}

function getParticleCount(mood: ActiveMoodId, isMobile: boolean): number {
  switch (mood) {
    case 'rainy-window':
      return isMobile ? 22 : 42
    case 'soft-thunderstorm':
      return isMobile ? 26 : 52
    case 'open-meadow':
      return isMobile ? 15 : 28
    case 'cozy-fireplace':
      return isMobile ? 16 : 30
    case 'night-forest':
      return isMobile ? 12 : 24
    case 'ocean-shore':
      return isMobile ? 10 : 16
    case 'mountain-wind':
      return isMobile ? 18 : 36
    case 'zen-fountain':
      return isMobile ? 11 : 20
    case 'quiet-cafe':
      return isMobile ? 12 : 22
    case 'library-study':
      return isMobile ? 10 : 18
    case 'cozy-train':
      return isMobile ? 18 : 32
  }
}

function seedParticle(
  p: Particle,
  mood: ActiveMoodId,
  w: number,
  h: number,
  idx: number,
  total: number
) {
  p.phase = Math.random() * Math.PI * 2
  p.rot = Math.random() * Math.PI * 2
  p.vRot = (Math.random() - 0.5) * 0.9
  p.variant = idx % 2

  switch (mood) {
    case 'rainy-window': {
      // Reserve first 6 indices for slow edge glass droplets
      if (idx < Math.min(6, Math.floor(total * 0.25))) {
        p.variant = 2
        const onLeft = idx % 2 === 0
        p.x = onLeft ? Math.random() * w * 0.18 : w * (0.82 + Math.random() * 0.18)
        p.y = Math.random() * h
        p.vx = 0
        p.vy = 14 + Math.random() * 18
        p.size = 1.6 + Math.random() * 1.4
        p.len = 0
        p.alpha = 0.16 + Math.random() * 0.12
      } else {
        p.variant = 0
        p.x = Math.random() * (w + 160) - 80
        p.y = Math.random() * h
        const speed = 340 + Math.random() * 180
        p.vx = -speed * 0.194 // ~11 deg slant
        p.vy = speed
        p.size = 1
        p.len = 14 + Math.random() * 14
        p.alpha = 0.14 + Math.random() * 0.14
      }
      break
    }
    case 'soft-thunderstorm': {
      p.x = Math.random() * (w + 220) - 110
      p.y = Math.random() * h
      const speed = 440 + Math.random() * 180
      p.vx = -speed * 0.268 // ~15 deg slant
      p.vy = speed
      p.size = 1.1
      p.len = 18 + Math.random() * 16
      p.alpha = 0.16 + Math.random() * 0.15
      break
    }
    case 'open-meadow': {
      p.x = Math.random() * w
      p.y = Math.random() * h
      p.vx = -(14 + Math.random() * 18)
      p.vy = (Math.random() - 0.5) * 6
      p.size = 1.8 + Math.random() * 2.2
      p.len = 0
      p.alpha = 0.2 + Math.random() * 0.2
      break
    }
    case 'cozy-fireplace': {
      p.x = Math.random() * w
      p.y = h * (0.4 + Math.random() * 0.65)
      p.vx = (Math.random() - 0.5) * 12
      p.vy = -(22 + Math.random() * 26)
      p.size = 2 + Math.random() * 2.6
      p.len = 0
      p.alpha = 0.25 + Math.random() * 0.28
      break
    }
    case 'night-forest': {
      p.x = Math.random() * w
      p.y = Math.random() * h
      p.vx = (Math.random() - 0.5) * 14
      p.vy = (Math.random() - 0.5) * 10
      p.size = 2.6 + Math.random() * 2.4
      p.len = 0
      p.alpha = 0.35 + Math.random() * 0.25
      break
    }
    case 'ocean-shore': {
      p.x = Math.random() * w
      p.y = h * (0.64 + Math.random() * 0.36)
      p.vx = 10 + Math.random() * 14
      p.vy = (Math.random() - 0.5) * 4
      p.size = 2.2 + Math.random() * 2.5
      p.len = 0
      p.alpha = 0.16 + Math.random() * 0.16
      break
    }
    case 'mountain-wind': {
      p.x = Math.random() * w
      p.y = Math.random() * h
      p.vx = 25 + Math.random() * 30
      p.vy = 20 + Math.random() * 25
      p.size = 1.2 + Math.random() * 1.8
      p.len = 0
      p.alpha = 0.22 + Math.random() * 0.24
      break
    }
    case 'zen-fountain': {
      p.x = Math.random() * w
      p.y = Math.random() * h
      p.vx = -(12 + Math.random() * 14)
      p.vy = 16 + Math.random() * 16
      p.size = 3.2 + Math.random() * 2.4
      p.len = 0
      p.alpha = 0.22 + Math.random() * 0.2
      break
    }
    case 'quiet-cafe': {
      p.x = Math.random() * w
      p.y = Math.random() * h
      p.vx = 4 + Math.random() * 8
      p.vy = 4 + Math.random() * 8
      p.size = 1.5 + Math.random() * 1.8
      p.len = 0
      p.alpha = 0.16 + Math.random() * 0.18
      break
    }
    case 'library-study': {
      p.x = Math.random() * w
      p.y = Math.random() * h
      p.vx = (Math.random() - 0.35) * 6
      p.vy = 3 + Math.random() * 6
      p.size = 1.4 + Math.random() * 1.6
      p.len = 0
      p.alpha = 0.15 + Math.random() * 0.16
      break
    }
    case 'cozy-train': {
      // Split roughly half passing bokeh lights, half subtle window rain ticks
      const bokehCount = Math.floor(total * 0.44)
      if (idx < bokehCount) {
        p.variant = 0
        p.x = Math.random() * w
        // Keep bokeh mainly in upper/lower/outer frame bands
        p.y =
          idx % 2 === 0
            ? Math.random() * h * 0.3
            : h * (0.72 + Math.random() * 0.26)
        p.vx = -(180 + Math.random() * 160)
        p.vy = 0
        p.size = 3.2 + Math.random() * 2
        p.len = 22 + Math.random() * 26
        p.alpha = 0.09 + Math.random() * 0.11
      } else {
        p.variant = 1
        p.x = Math.random() * w
        p.y = Math.random() * h
        p.vx = -(65 + Math.random() * 45)
        p.vy = 260 + Math.random() * 140
        p.size = 0.9
        p.len = 9 + Math.random() * 7
        p.alpha = 0.11 + Math.random() * 0.1
      }
      break
    }
  }
}

/**
 * Feather-light, pointer-events-none living atmosphere canvas synchronized to the active
 * AmbientMoodId. Sits at z-[5] behind interactive cards & boards (never portaled to document.body)
 * so chess pieces remain 100% crisp and clearConfetti() never touches it.
 */
export function AmbientAtmosphereCanvas({
  mood,
  enabled = true,
  themeMode,
}: AmbientAtmosphereCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion)
  const [observedThemeMode, setObservedThemeMode] = useState<'dark' | 'light'>(
    () => themeMode ?? readDocumentThemeMode()
  )

  const resolvedThemeMode = themeMode ?? observedThemeMode

  // Track OS prefers-reduced-motion changes dynamically
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches)
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    return undefined
  }, [])

  // Observe document theme mode when themeMode prop is not explicitly supplied
  useEffect(() => {
    if (themeMode || typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return
    }
    setObservedThemeMode(readDocumentThemeMode())
    const obs = new MutationObserver(() => {
      setObservedThemeMode(readDocumentThemeMode())
    })
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme-mode'],
    })
    return () => obs.disconnect()
  }, [themeMode])

  const isActive = enabled && mood !== 'off' && !reducedMotion

  const backdropStyle = useMemo(
    () => (isActive ? getMoodBackdropStyle(mood as ActiveMoodId, resolvedThemeMode) : null),
    [isActive, mood, resolvedThemeMode]
  )

  useEffect(() => {
    if (!isActive) return
    const canvas = canvasRef.current
    if (!canvas) return
    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas.getContext('2d')
    } catch {
      return
    }
    if (!ctx) return

    const activeMood = mood as ActiveMoodId
    const isLight = resolvedThemeMode === 'light'

    let width = Math.max(window.innerWidth || 800, 320)
    let height = Math.max(window.innerHeight || 600, 320)
    let isMobile =
      width < 768 ||
      (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4)
    let minFrameMs = isMobile ? 33 : 16

    const syncSize = () => {
      width = Math.max(window.innerWidth || 800, 320)
      height = Math.max(window.innerHeight || 600, 320)
      isMobile =
        width < 768 ||
        (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4)
      minFrameMs = isMobile ? 33 : 16
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    syncSize()

    // Pre-allocate flat particle pool once per mood (zero per-frame allocations)
    const count = getParticleCount(activeMood, isMobile)
    const pool: Particle[] = Array.from({ length: count }, () => ({
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 1,
      len: 0,
      alpha: 0.2,
      phase: 0,
      rot: 0,
      vRot: 0,
      variant: 0,
    }))
    for (let i = 0; i < count; i++) {
      seedParticle(pool[i], activeMood, width, height, i, count)
    }

    // Pre-bake soft radial glow sprites (zero ctx.shadowBlur usage)
    const primarySprite = (() => {
      switch (activeMood) {
        case 'cozy-fireplace':
          return isLight
            ? createGlowSprite(217, 100, 18, 0.9)
            : createGlowSprite(251, 146, 60, 0.95)
        case 'night-forest':
          return isLight
            ? createGlowSprite(101, 163, 13, 0.85)
            : createGlowSprite(217, 249, 157, 0.95)
        case 'open-meadow':
        case 'quiet-cafe':
        case 'library-study':
          return isLight
            ? createGlowSprite(180, 118, 30, 0.8)
            : createGlowSprite(253, 230, 138, 0.92)
        case 'ocean-shore':
          return isLight
            ? createGlowSprite(14, 116, 144, 0.72)
            : createGlowSprite(186, 230, 253, 0.85)
        case 'cozy-train':
          return isLight
            ? createGlowSprite(194, 120, 32, 0.8)
            : createGlowSprite(252, 211, 77, 0.9)
        default:
          return null
      }
    })()

    const secondarySprite =
      activeMood === 'cozy-fireplace'
        ? createGlowSprite(245, 158, 11, 0.9)
        : activeMood === 'cozy-train'
          ? isLight
            ? createGlowSprite(100, 116, 139, 0.7)
            : createGlowSprite(226, 232, 240, 0.85)
          : null

    // Distant storm soft sheet-shimmer state (calm, max 0.08 alpha)
    let nextShimmerMs = performance.now() + 7000 + Math.random() * 9000
    let shimmerAlpha = 0
    let shimmerPhase: 'idle' | 'rise' | 'decay' = 'idle'
    let shimmerX = 0.5

    // Zen courtyard subtle lower-corner water ripples (max 2 active)
    const ripples: RippleRing[] = [
      { x: width * 0.14, y: height * 0.84, r: 6, maxR: 46, alpha: 0 },
      { x: width * 0.86, y: height * 0.8, r: 6, maxR: 42, alpha: 0 },
    ]
    let nextRippleMs = performance.now() + 2600
    let rippleCursor = 0

    let rafId = 0
    let lastDrawMs = performance.now()
    let paused = typeof document !== 'undefined' && document.hidden

    const drawFrame = (nowMs: number) => {
      if (paused) return
      rafId = window.requestAnimationFrame(drawFrame)

      const elapsed = nowMs - lastDrawMs
      if (elapsed < minFrameMs) return
      lastDrawMs = nowMs
      const dt = Math.min(0.05, Math.max(0.001, elapsed * 0.001))
      const sec = nowMs * 0.001

      ctx!.clearRect(0, 0, width, height)

      if (activeMood === 'rainy-window' || activeMood === 'soft-thunderstorm') {
        // Optional gentle distant storm horizon shimmer
        if (activeMood === 'soft-thunderstorm') {
          if (shimmerPhase === 'idle' && nowMs >= nextShimmerMs) {
            shimmerPhase = 'rise'
            shimmerX = 0.2 + Math.random() * 0.6
          } else if (shimmerPhase === 'rise') {
            shimmerAlpha += dt * 0.68
            if (shimmerAlpha >= 0.08) {
              shimmerAlpha = 0.08
              shimmerPhase = 'decay'
            }
          } else if (shimmerPhase === 'decay') {
            shimmerAlpha -= dt * 0.125
            if (shimmerAlpha <= 0) {
              shimmerAlpha = 0
              shimmerPhase = 'idle'
              nextShimmerMs = nowMs + 11000 + Math.random() * 8000
            }
          }

          if (shimmerAlpha > 0.001) {
            const grad = ctx!.createRadialGradient(
              width * shimmerX,
              0,
              10,
              width * shimmerX,
              height * 0.12,
              width * 0.55
            )
            const rgb = isLight ? '96, 125, 168' : '191, 219, 254'
            grad.addColorStop(0, `rgba(${rgb},${shimmerAlpha})`)
            grad.addColorStop(1, `rgba(${rgb},0)`)
            ctx!.fillStyle = grad
            ctx!.fillRect(0, 0, width, height * 0.55)
          }
        }

        const streakRgb = isLight ? '71, 98, 130' : '186, 214, 242'
        ctx!.lineCap = 'round'

        for (let i = 0; i < count; i++) {
          const p = pool[i]
          p.x += p.vx * dt
          p.y += p.vy * dt

          if (p.variant === 2) {
            // Slow glass condensation droplet along outer viewport edges
            if (p.y > height + 10) {
              p.y = -10
              p.x = i % 2 === 0 ? Math.random() * width * 0.18 : width * (0.82 + Math.random() * 0.18)
            }
            ctx!.fillStyle = `rgba(${streakRgb},${p.alpha})`
            ctx!.beginPath()
            ctx!.ellipse(p.x, p.y, p.size * 0.72, p.size * 1.15, 0, 0, Math.PI * 2)
            ctx!.fill()
          } else {
            if (p.y > height + 30 || p.x < -60) {
              p.x = Math.random() * (width + 180) - 40
              p.y = -24 - Math.random() * 40
            }
            const dx = (p.vx / p.vy) * p.len
            ctx!.strokeStyle = `rgba(${streakRgb},${p.alpha})`
            ctx!.lineWidth = p.size
            ctx!.beginPath()
            ctx!.moveTo(p.x, p.y)
            ctx!.lineTo(p.x + dx, p.y + p.len)
            ctx!.stroke()
          }
        }
      } else if (activeMood === 'cozy-fireplace') {
        for (let i = 0; i < count; i++) {
          const p = pool[i]
          p.x += (p.vx + Math.sin(sec * 1.6 + p.phase) * 14) * dt
          p.y += p.vy * dt
          if (p.y < height * 0.3 || p.x < -20 || p.x > width + 20) {
            p.x = Math.random() * width
            p.y = height + 8 + Math.random() * 24
          }
          const heightFade = Math.max(0, Math.min(1, (p.y - height * 0.3) / (height * 0.45)))
          const flicker = 0.7 + 0.3 * Math.sin(sec * 4.2 + p.phase)
          const alpha = p.alpha * heightFade * flicker
          const sprite = p.variant === 0 ? primarySprite : secondarySprite ?? primarySprite
          if (sprite && alpha > 0.01) {
            const drawR = p.size * 4.2
            ctx!.globalAlpha = alpha
            ctx!.drawImage(sprite, p.x - drawR, p.y - drawR, drawR * 2, drawR * 2)
          }
        }
        ctx!.globalAlpha = 1
      } else if (activeMood === 'night-forest') {
        for (let i = 0; i < count; i++) {
          const p = pool[i]
          p.x += (p.vx + Math.sin(sec * 0.65 + p.phase) * 9) * dt
          p.y += (p.vy + Math.cos(sec * 0.55 + p.phase * 1.3) * 7) * dt
          if (p.x < -24) p.x = width + 24
          if (p.x > width + 24) p.x = -24
          if (p.y < -24) p.y = height + 24
          if (p.y > height + 24) p.y = -24

          const wave = 0.5 + 0.5 * Math.sin(sec * 1.1 + p.phase)
          const pulseAlpha = 0.06 + p.alpha * wave * wave
          if (primarySprite) {
            const drawR = p.size * 4.4
            ctx!.globalAlpha = pulseAlpha
            ctx!.drawImage(primarySprite, p.x - drawR, p.y - drawR, drawR * 2, drawR * 2)
          }
        }
        ctx!.globalAlpha = 1
      } else if (activeMood === 'ocean-shore') {
        // Two slow breathing translucent sea-mist bands synced to ocean rhythm (~9s & ~13s)
        const mistRgb = isLight ? '14, 116, 144' : '186, 230, 253'
        for (let band = 0; band < 2; band++) {
          const swell = Math.sin(sec * (band === 0 ? 0.65 : 0.48) + band * 1.8)
          const baseY = height * (band === 0 ? 0.82 : 0.9) + swell * 14
          const bandAlpha = (band === 0 ? 0.075 : 0.06) + (swell + 1) * 0.015
          const grad = ctx!.createLinearGradient(0, baseY - 46, 0, height)
          grad.addColorStop(0, `rgba(${mistRgb},0)`)
          grad.addColorStop(0.5, `rgba(${mistRgb},${bandAlpha})`)
          grad.addColorStop(1, `rgba(${mistRgb},${bandAlpha * 0.4})`)
          ctx!.fillStyle = grad
          ctx!.beginPath()
          ctx!.moveTo(0, height)
          for (let x = 0; x <= width; x += Math.max(64, width / 10)) {
            const yWave =
              baseY + Math.sin(x * 0.0045 + sec * (0.45 + band * 0.2) + band) * 10
            ctx!.lineTo(x, yWave)
          }
          ctx!.lineTo(width, height)
          ctx!.closePath()
          ctx!.fill()
        }

        // Gentle drifting sea-spray specks
        for (let i = 0; i < count; i++) {
          const p = pool[i]
          p.x += p.vx * dt
          p.y += (p.vy + Math.sin(sec * 0.8 + p.phase) * 5) * dt
          if (p.x > width + 20) {
            p.x = -20
            p.y = height * (0.64 + Math.random() * 0.34)
          }
          if (primarySprite) {
            const drawR = p.size * 3.4
            ctx!.globalAlpha = p.alpha
            ctx!.drawImage(primarySprite, p.x - drawR, p.y - drawR, drawR * 2, drawR * 2)
          }
        }
        ctx!.globalAlpha = 1
      } else if (activeMood === 'mountain-wind') {
        const snowRgb = isLight ? '100, 116, 139' : '240, 249, 255'
        for (let i = 0; i < count; i++) {
          const p = pool[i]
          p.x += (p.vx + Math.sin(sec * 1.3 + p.phase) * 12) * dt
          p.y += (p.vy + Math.cos(sec * 1.1 + p.phase) * 6) * dt
          if (p.x > width + 16) p.x = -16
          if (p.y > height + 16) {
            p.y = -16
            p.x = Math.random() * width
          }
          ctx!.fillStyle = `rgba(${snowRgb},${p.alpha})`
          ctx!.beginPath()
          ctx!.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx!.fill()
        }
      } else if (activeMood === 'zen-fountain') {
        // Subtle lower-corner courtyard water ripples
        if (nowMs >= nextRippleMs) {
          const rObj = ripples[rippleCursor % ripples.length]
          rippleCursor++
          const onLeft = rippleCursor % 2 === 0
          rObj.x = onLeft
            ? width * (0.06 + Math.random() * 0.14)
            : width * (0.8 + Math.random() * 0.14)
          rObj.y = height * (0.76 + Math.random() * 0.18)
          rObj.r = 5
          rObj.maxR = 36 + Math.random() * 24
          rObj.alpha = 0.24
          nextRippleMs = nowMs + 3400 + Math.random() * 2800
        }

        const rippleRgb = isLight ? '71, 130, 125' : '167, 243, 208'
        for (let i = 0; i < ripples.length; i++) {
          const rp = ripples[i]
          if (rp.alpha <= 0.005) continue
          rp.r += dt * 16
          rp.alpha = Math.max(0, 0.24 * (1 - rp.r / rp.maxR))
          ctx!.strokeStyle = `rgba(${rippleRgb},${rp.alpha})`
          ctx!.lineWidth = 1.1
          ctx!.beginPath()
          ctx!.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2)
          ctx!.stroke()
        }

        // Drifting sakura / courtyard petals
        const petalRgb = isLight ? '219, 108, 146' : '251, 207, 232'
        for (let i = 0; i < count; i++) {
          const p = pool[i]
          p.x += (p.vx + Math.sin(sec * 1.1 + p.phase) * 14) * dt
          p.y += p.vy * dt
          p.rot += p.vRot * dt
          if (p.y > height + 18 || p.x < -24) {
            p.x = Math.random() * (width + 120)
            p.y = -18
          }
          ctx!.save()
          ctx!.translate(p.x, p.y)
          ctx!.rotate(p.rot)
          ctx!.fillStyle = `rgba(${petalRgb},${p.alpha})`
          ctx!.beginPath()
          ctx!.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2)
          ctx!.fill()
          ctx!.restore()
        }
      } else if (activeMood === 'cozy-train') {
        const rainRgb = isLight ? '71, 98, 130' : '203, 213, 225'
        for (let i = 0; i < count; i++) {
          const p = pool[i]
          p.x += p.vx * dt
          p.y += p.vy * dt
          if (p.variant === 0) {
            // Elongated warm/ivory passing night bokeh pill
            if (p.x + p.len < -40) {
              p.x = width + 40 + Math.random() * 140
              p.y =
                i % 2 === 0
                  ? Math.random() * height * 0.3
                  : height * (0.72 + Math.random() * 0.26)
            }
            const sprite = i % 3 === 0 && secondarySprite ? secondarySprite : primarySprite
            if (sprite) {
              ctx!.globalAlpha = p.alpha
              ctx!.drawImage(sprite, p.x, p.y - p.size, p.len, p.size * 2.2)
            }
          } else {
            // Subtle window rain tick
            if (p.y > height + 20 || p.x < -30) {
              p.x = Math.random() * (width + 80)
              p.y = -15
            }
            ctx!.globalAlpha = 1
            ctx!.strokeStyle = `rgba(${rainRgb},${p.alpha})`
            ctx!.lineWidth = p.size
            ctx!.beginPath()
            ctx!.moveTo(p.x, p.y)
            ctx!.lineTo(p.x - 2.4, p.y + p.len)
            ctx!.stroke()
          }
        }
        ctx!.globalAlpha = 1
      } else {
        // open-meadow, quiet-cafe, library-study: warm golden sunbeam & breeze motes
        for (let i = 0; i < count; i++) {
          const p = pool[i]
          const swayX =
            activeMood === 'open-meadow'
              ? Math.cos(sec * 0.6 + p.phase) * 7
              : Math.sin(sec * 0.45 + p.phase) * 4
          const swayY =
            activeMood === 'open-meadow'
              ? Math.sin(sec * 0.8 + p.phase) * 12
              : Math.cos(sec * 0.4 + p.phase) * 4
          p.x += (p.vx + swayX) * dt
          p.y += (p.vy + swayY) * dt

          if (p.x < -20) p.x = width + 20
          if (p.x > width + 20) p.x = -20
          if (p.y < -20) p.y = height + 20
          if (p.y > height + 20) p.y = -20

          const breathe = 0.68 + 0.32 * Math.sin(sec * 0.9 + p.phase)
          if (primarySprite) {
            const drawR = p.size * 3.6
            ctx!.globalAlpha = p.alpha * breathe
            ctx!.drawImage(primarySprite, p.x - drawR, p.y - drawR, drawR * 2, drawR * 2)
          }
        }
        ctx!.globalAlpha = 1
      }
    }

    const onVisibility = () => {
      const nextPaused = document.hidden
      if (nextPaused === paused) return
      paused = nextPaused
      window.cancelAnimationFrame(rafId)
      if (!paused) {
        lastDrawMs = performance.now()
        rafId = window.requestAnimationFrame(drawFrame)
      }
    }

    let resizeTimerId: number | null = null
    const isCoarsePointer = () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches

    const onResize = () => {
      if (resizeTimerId !== null) window.clearTimeout(resizeTimerId)
      resizeTimerId = window.setTimeout(() => {
        resizeTimerId = null
        const nextW = Math.max(window.innerWidth || 800, 320)
        const nextH = Math.max(window.innerHeight || 600, 320)
        const dw = Math.abs(nextW - width)
        const dh = Math.abs(nextH - height)
        if (dw < 2 && dh < 2) return
        if ((isMobile || isCoarsePointer()) && dw < 2 && dh < 90) return
        syncSize()
      }, 150)
    }

    window.addEventListener('resize', onResize, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)

    if (!paused) {
      rafId = window.requestAnimationFrame(drawFrame)
    }

    return () => {
      paused = true
      window.cancelAnimationFrame(rafId)
      if (resizeTimerId !== null) window.clearTimeout(resizeTimerId)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [isActive, mood, resolvedThemeMode])

  if (!isActive) return null

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-atmosphere-layer"
      data-ambient-mood={mood}
      className="fixed inset-0 pointer-events-none -z-10 overflow-hidden transition-opacity duration-500"
    >
      {backdropStyle && <div style={backdropStyle} className="absolute inset-0" />}
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  )
}
