import * as THREE from 'three'
import type { BoardSurface } from '../../types/game'

function seededNoise(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Procedurally synthesizes a 256×256 tileable surface texture for wood, marble,
 * stone, or brushed metal boards. Returns null for glass/solid or in headless DOM without canvas.
 */
export function createSurfaceTexture(
  surface: BoardSurface,
  baseHex: string,
  variant: number
): THREE.CanvasTexture | null {
  if (surface === 'solid' || surface === 'glass') return null
  if (typeof document === 'undefined') return null

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const rng = seededNoise(variant * 9973 + baseHex.charCodeAt(1) * 31)
  ctx.fillStyle = baseHex
  ctx.fillRect(0, 0, 256, 256)

  if (surface === 'wood') {
    const phase = variant * 1.7 + rng() * 2
    for (let y = 0; y < 256; y += 2) {
      const wave =
        Math.sin(y * 0.14 + phase) + Math.sin(y * 0.05 - phase * 0.6) * 0.6
      ctx.fillStyle =
        wave > 0 ? 'rgba(255,255,255,0.05)' : 'rgba(18,10,4,0.08)'
      ctx.beginPath()
      ctx.moveTo(0, y)
      for (let x = 0; x <= 256; x += 32) {
        const dy = Math.sin(x * 0.03 + phase + y * 0.02) * 3.5
        ctx.lineTo(x, y + dy)
      }
      ctx.lineTo(256, y + 2)
      ctx.lineTo(0, y + 2)
      ctx.closePath()
      ctx.fill()
    }
    // Fine open-grain wood pores for maple, walnut, and mahogany realism
    for (let i = 0; i < 360; i++) {
      ctx.fillStyle =
        rng() > 0.45 ? 'rgba(20,10,4,0.075)' : 'rgba(255,250,240,0.04)'
      ctx.fillRect(rng() * 256, rng() * 256, 4 + rng() * 16, 1)
    }
  } else if (surface === 'marble') {
    // Soft mineral clouds under crisp championship marble veining
    for (let c = 0; c < 6; c++) {
      const cx = rng() * 256
      const cy = rng() * 256
      const radius = 36 + rng() * 54
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius)
      grad.addColorStop(
        0,
        c % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)'
      )
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 256, 256)
    }
    for (let v = 0; v < 11; v++) {
      const startY = rng() * 256
      const dir = rng() > 0.5 ? 1 : -1
      const isHighlightVein = v % 2 === 0
      ctx.strokeStyle = isHighlightVein
        ? 'rgba(255,255,255,0.18)'
        : 'rgba(15,23,42,0.12)'
      ctx.lineWidth = isHighlightVein ? 0.7 + rng() * 1.9 : 0.6 + rng() * 1.5
      ctx.beginPath()
      let y = startY
      ctx.moveTo(0, y)
      for (let x = 8; x <= 256; x += 8) {
        y +=
          Math.sin(x * 0.045 + v * 1.3 + variant) * 6 +
          (rng() - 0.5) * 8 +
          dir * 1.4
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
  } else if (surface === 'stone') {
    for (let i = 0; i < 1200; i++) {
      const size = 1 + rng() * 2.4
      ctx.fillStyle =
        rng() > 0.48 ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.07)'
      ctx.fillRect(rng() * 256, rng() * 256, size, size)
    }
  } else if (surface === 'metal') {
    for (let y = 0; y < 256; y += 2) {
      const alpha = 0.02 + rng() * 0.06
      ctx.fillStyle =
        rng() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`
      ctx.fillRect(0, y, 256, 1)
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.needsUpdate = true
  return texture
}
