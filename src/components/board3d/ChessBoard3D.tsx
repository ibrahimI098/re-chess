import type { Color, PieceSymbol, Square } from 'chess.js'
import { Compass, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { soundEffects } from '../../audio/soundEffects'
import {
  getBoardTheme,
  getEnvironment,
  getVfxConfig,
} from '../../config/cosmetics'
import type { AmbientMoodId, BoardSurface } from '../../types/game'
import {
  MOVE_INDICATOR_PALETTE,
  relativeLuminance,
} from '../../utils/boardContrast'
import {
  ChessBoardView,
  MAX_PREMOVES,
  computeVirtualPremoveBoard,
  getPremoveTargets,
  type ChessBoardViewProps,
} from '../ChessBoardView'
import {
  useCosmeticsAmbientMood,
  useCosmeticsAmbientVisuals,
  useCosmeticsEnvironment,
  usePremovesEnabled,
  useSetPremovesEnabled,
} from '../CosmeticsContext'
import { PromotionPicker } from '../PromotionPicker'
import { useBoardInteraction } from '../useBoardInteraction'
import {
  BOARD_FILES,
  BOARD_RANKS,
  isLightSquare,
  squareToWorld,
} from './coords'
import { buildPieceGroup } from './geometry'
import { createDualSkinMaterials, type SkinMaterials } from './materials'
import { createSurfaceTexture } from './surfaces'

interface ActiveTween {
  group: THREE.Group
  fromX: number
  fromZ: number
  toX: number
  toZ: number
  baseRotY: number
  startMs: number
  durationMs: number
}

interface CaptureEffect {
  kind: 'capture'
  group: THREE.Group
  mats: THREE.Material[]
  startMs: number
  durationMs: number
}

interface LockBurstEffect {
  kind: 'burst'
  group: THREE.Group
  ringMesh: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  sparkMat: THREE.MeshBasicMaterial
  sparks: Array<{
    mesh: THREE.Mesh
    vx: number
    vy: number
    vz: number
  }>
  startMs: number
  durationMs: number
}

type TransientEffect = CaptureEffect | LockBurstEffect

interface PulseTarget {
  mesh: THREE.Object3D
  baseScale: number
  kind: 'bob' | 'pulse'
}

interface CameraOrbitState {
  yawOffset: number
  polar: number
  zoom: number
}

const DEFAULT_ORBIT: CameraOrbitState = {
  yawOffset: 0,
  polar: 0.74,
  zoom: 1,
}

const INTRO_START_ORBIT: CameraOrbitState = {
  yawOffset: -0.22,
  polar: 0.56,
  zoom: 0.88,
}

interface MoodParticlesHandle {
  points: THREE.Points
  geo: THREE.BufferGeometry
  mat: THREE.PointsMaterial
  velocities: Float32Array
  phases: Float32Array
  mood: Exclude<AmbientMoodId, 'off'>
  baseOpacity: number
}

interface PremoveOverlayAssets {
  planeGeo: THREE.PlaneGeometry
  outerFrameRingGeo: THREE.RingGeometry
  innerFrameRingGeo: THREE.RingGeometry
  selectedRingGeo: THREE.RingGeometry
  targetOuterRingGeo: THREE.RingGeometry
  targetBorderRingGeo: THREE.RingGeometry
  targetCoreDiscGeo: THREE.CircleGeometry
  fromFillMat: THREE.MeshBasicMaterial
  fromRingMat: THREE.MeshBasicMaterial
  toFillMat: THREE.MeshBasicMaterial
  toRingMat: THREE.MeshBasicMaterial
  selectedFillMat: THREE.MeshBasicMaterial
  selectedRingMat: THREE.MeshBasicMaterial
  darkOutlineMat: THREE.MeshBasicMaterial
  targetBorderMat: THREE.MeshBasicMaterial
  targetCoreMat: THREE.MeshBasicMaterial
}

interface SceneHandles {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  envRenderTarget: THREE.WebGLRenderTarget
  hemiLight: THREE.HemisphereLight
  keyLight: THREE.DirectionalLight
  fillLight: THREE.DirectionalLight
  selectionRimLight: THREE.PointLight
  pieceHaloMesh: THREE.Mesh
  pieceHaloMat: THREE.MeshBasicMaterial
  starsPoints: THREE.Points | null
  particleSpriteTex: THREE.CanvasTexture | null
  moodParticles: MoodParticlesHandle | null
  frameMat: THREE.MeshStandardMaterial
  frameTexture: THREE.Texture | null
  inlayMat: THREE.MeshStandardMaterial
  aoShadowTex: THREE.CanvasTexture | null
  tiles: Array<{ mesh: THREE.Mesh; light: boolean; variant: 0 | 1 }>
  tileMats: {
    l0: THREE.Material
    l1: THREE.Material
    d0: THREE.Material
    d1: THREE.Material
  } | null
  tileTextures: THREE.Texture[]
  coordsGroup: THREE.Group
  coordTextures: THREE.Texture[]
  piecesGroup: THREE.Group
  pieceMap: Map<Square, THREE.Group>
  overlaysGroup: THREE.Group
  effectsGroup: THREE.Group
  hoverMesh: THREE.Mesh
  premoveAssets: PremoveOverlayAssets
  skinMaterials: SkinMaterials
  envIntensity: number
  tweens: ActiveTween[]
  effects: TransientEffect[]
  pulses: PulseTarget[]
  instanceGeos: THREE.BufferGeometry[]
  instanceMats: THREE.Material[]
  requestRender: () => void
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function createSoftParticleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 32
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const grad = ctx.createRadialGradient(16, 16, 0.5, 16, 16, 15.5)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.45, 'rgba(255,255,255,0.5)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 32, 32)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createCabinetAoShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.clearRect(0, 0, 256, 256)
  // Layered soft concentric rounded squares to simulate warm ambient occlusion under the cabinet
  const layers = [
    { pad: 14, r: 28, alpha: 0.08 },
    { pad: 24, r: 24, alpha: 0.14 },
    { pad: 34, r: 20, alpha: 0.22 },
    { pad: 42, r: 16, alpha: 0.34 },
  ]
  for (const l of layers) {
    const x = l.pad
    const y = l.pad
    const s = 256 - l.pad * 2
    ctx.fillStyle = `rgba(6, 5, 4, ${l.alpha})`
    ctx.beginPath()
    ctx.moveTo(x + l.r, y)
    ctx.lineTo(x + s - l.r, y)
    ctx.quadraticCurveTo(x + s, y, x + s, y + l.r)
    ctx.lineTo(x + s, y + s - l.r)
    ctx.quadraticCurveTo(x + s, y + s, x + s - l.r, y + s)
    ctx.lineTo(x + l.r, y + s)
    ctx.quadraticCurveTo(x, y + s, x, y + s - l.r)
    ctx.lineTo(x, y + l.r)
    ctx.quadraticCurveTo(x, y, x + l.r, y)
    ctx.closePath()
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildMoodParticles(
  mood: AmbientMoodId,
  spriteTex: THREE.CanvasTexture | null,
  isMobile: boolean
): MoodParticlesHandle | null {
  if (mood === 'off') return null
  const count = isMobile ? 45 : 90
  const positions = new Float32Array(count * 3)
  const velocities = new Float32Array(count * 3)
  const phases = new Float32Array(count)

  let colorHex = '#fde68a'
  let size = 0.14
  let baseOpacity = 0.38
  let additive = true

  switch (mood) {
    case 'rainy-window':
    case 'soft-thunderstorm':
      colorHex = '#bae6fd'
      size = mood === 'soft-thunderstorm' ? 0.11 : 0.1
      baseOpacity = 0.34
      additive = false
      break
    case 'cozy-fireplace':
      colorHex = '#fb923c'
      size = 0.16
      baseOpacity = 0.5
      additive = true
      break
    case 'night-forest':
      colorHex = '#bef264'
      size = 0.18
      baseOpacity = 0.48
      additive = true
      break
    case 'mountain-wind':
      colorHex = '#f0f9ff'
      size = 0.13
      baseOpacity = 0.44
      additive = false
      break
    case 'zen-fountain':
      colorHex = '#fbcfe8'
      size = 0.16
      baseOpacity = 0.46
      additive = false
      break
    case 'ocean-shore':
      colorHex = '#bae6fd'
      size = 0.19
      baseOpacity = 0.3
      additive = false
      break
    case 'cozy-train':
      colorHex = '#fcd34d'
      size = 0.22
      baseOpacity = 0.38
      additive = true
      break
    default:
      // open-meadow, quiet-cafe, library-study
      colorHex = '#fde68a'
      size = 0.14
      baseOpacity = 0.36
      additive = true
      break
  }

  for (let i = 0; i < count; i++) {
    const i3 = i * 3
    phases[i] = Math.random() * Math.PI * 2

    if (mood === 'cozy-train') {
      // Pass laterally behind the board so pieces stay crisp
      positions[i3] = (Math.random() - 0.5) * 16
      positions[i3 + 1] = 0.4 + Math.random() * 4.8
      positions[i3 + 2] = -4.2 - Math.random() * 4.5
      velocities[i3] = -(2.4 + Math.random() * 2.0)
      velocities[i3 + 1] = 0
      velocities[i3 + 2] = 0
    } else if (mood === 'cozy-fireplace') {
      // Spawn embers around table perimeter so they frame the board warmly
      const angle = Math.random() * Math.PI * 2
      const radius = 3.8 + Math.random() * 3.4
      positions[i3] = Math.cos(angle) * radius
      positions[i3 + 1] = -0.4 + Math.random() * 5.2
      positions[i3 + 2] = Math.sin(angle) * radius
      velocities[i3] = (Math.random() - 0.5) * 0.24
      velocities[i3 + 1] = 0.45 + Math.random() * 0.5
      velocities[i3 + 2] = (Math.random() - 0.5) * 0.24
    } else if (mood === 'rainy-window' || mood === 'soft-thunderstorm') {
      positions[i3] = (Math.random() - 0.5) * 14
      positions[i3 + 1] = -0.3 + Math.random() * 6.2
      positions[i3 + 2] = (Math.random() - 0.5) * 14
      velocities[i3] = mood === 'soft-thunderstorm' ? -0.7 : -0.45
      velocities[i3 + 1] = mood === 'soft-thunderstorm' ? -4.8 : -3.6
      velocities[i3 + 2] = 0.15
    } else if (mood === 'mountain-wind') {
      positions[i3] = (Math.random() - 0.5) * 14
      positions[i3 + 1] = 0.1 + Math.random() * 6.0
      positions[i3 + 2] = (Math.random() - 0.5) * 14
      velocities[i3] = 0.65 + Math.random() * 0.55
      velocities[i3 + 1] = -(0.5 + Math.random() * 0.45)
      velocities[i3 + 2] = (Math.random() - 0.5) * 0.2
    } else if (mood === 'zen-fountain') {
      positions[i3] = (Math.random() - 0.5) * 14
      positions[i3 + 1] = 0.2 + Math.random() * 5.8
      positions[i3 + 2] = (Math.random() - 0.5) * 14
      velocities[i3] = -(0.2 + Math.random() * 0.22)
      velocities[i3 + 1] = -(0.28 + Math.random() * 0.24)
      velocities[i3 + 2] = (Math.random() - 0.5) * 0.15
    } else if (mood === 'ocean-shore') {
      positions[i3] = (Math.random() - 0.5) * 14
      positions[i3 + 1] = 0.1 + Math.random() * 3.8
      positions[i3 + 2] = (Math.random() - 0.5) * 14
      velocities[i3] = 0.22 + Math.random() * 0.2
      velocities[i3 + 1] = (Math.random() - 0.5) * 0.08
      velocities[i3 + 2] = (Math.random() - 0.5) * 0.12
    } else {
      // night-forest, open-meadow, quiet-cafe, library-study
      positions[i3] = (Math.random() - 0.5) * 14
      positions[i3 + 1] = 0.35 + Math.random() * 5.2
      positions[i3 + 2] = (Math.random() - 0.5) * 14
      const speed = mood === 'library-study' ? 0.09 : 0.16
      velocities[i3] = (Math.random() - 0.5) * speed
      velocities[i3 + 1] = (Math.random() - 0.5) * speed * 0.7
      velocities[i3 + 2] = (Math.random() - 0.5) * speed
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const mat = new THREE.PointsMaterial({
    color: new THREE.Color(colorHex),
    size,
    sizeAttenuation: true,
    map: spriteTex ?? undefined,
    alphaTest: 0.01,
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false

  return {
    points,
    geo,
    mat,
    velocities,
    phases,
    mood,
    baseOpacity,
  }
}

function stepMoodParticles(mp: MoodParticlesHandle, dt: number, sec: number): void {
  const posAttr = mp.geo.attributes.position as THREE.BufferAttribute
  const arr = posAttr.array as Float32Array
  const vel = mp.velocities
  const ph = mp.phases
  const count = ph.length

  if (mp.mood === 'night-forest') {
    mp.mat.opacity = mp.baseOpacity * (0.68 + 0.32 * Math.sin(sec * 1.15))
  } else if (mp.mood === 'ocean-shore') {
    mp.mat.opacity = mp.baseOpacity * (0.75 + 0.25 * Math.sin(sec * 0.65))
  }

  for (let i = 0; i < count; i++) {
    const i3 = i * 3
    const phase = ph[i]
    let x = arr[i3] + vel[i3] * dt
    let y = arr[i3 + 1] + vel[i3 + 1] * dt
    let z = arr[i3 + 2] + vel[i3 + 2] * dt

    if (mp.mood === 'cozy-fireplace') {
      x += Math.sin(sec * 1.7 + phase) * 0.22 * dt
      z += Math.cos(sec * 1.4 + phase) * 0.22 * dt
      if (y > 5.4) {
        y = -0.35
        const angle = Math.random() * Math.PI * 2
        const radius = 3.8 + Math.random() * 3.4
        x = Math.cos(angle) * radius
        z = Math.sin(angle) * radius
      }
    } else if (mp.mood === 'rainy-window' || mp.mood === 'soft-thunderstorm') {
      if (y < -0.5) {
        y = 5.8
        x = (Math.random() - 0.5) * 14
        z = (Math.random() - 0.5) * 14
      }
    } else if (mp.mood === 'cozy-train') {
      if (x < -8.2) {
        x = 8.2
        y = 0.4 + Math.random() * 4.8
      }
    } else if (mp.mood === 'mountain-wind' || mp.mood === 'zen-fountain') {
      x += Math.sin(sec * 1.2 + phase) * 0.28 * dt
      z += Math.cos(sec * 0.9 + phase) * 0.16 * dt
      if (y < -0.2) {
        y = 5.8
        x = (Math.random() - 0.5) * 14
        z = (Math.random() - 0.5) * 14
      }
      if (x > 7.5) x = -7.5
      if (x < -7.5) x = 7.5
    } else {
      // Gentle swirling drift (open-meadow, night-forest, ocean-shore, quiet-cafe, library-study)
      x += Math.sin(sec * 0.65 + phase) * 0.14 * dt
      y += Math.cos(sec * 0.55 + phase * 1.2) * 0.1 * dt
      z += Math.sin(sec * 0.5 + phase * 0.8) * 0.12 * dt
      if (x > 7.2) x = -7.2
      if (x < -7.2) x = 7.2
      if (z > 7.2) z = -7.2
      if (z < -7.2) z = 7.2
      if (y > 5.8) y = 0.3
      if (y < 0.2) y = 5.6
    }

    arr[i3] = x
    arr[i3 + 1] = y
    arr[i3 + 2] = z
  }

  posAttr.needsUpdate = true
}

function createCoordMesh(
  label: string,
  colorHex: string,
  rotationX: number,
  rotationZ: number
): {
  mesh: THREE.Mesh
  tex: THREE.CanvasTexture
} {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, 64, 64)
    ctx.font = 'bold 38px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(10, 10, 12, 0.75)'
    ctx.strokeText(label, 32, 34)
    ctx.fillStyle = colorHex
    ctx.fillText(label, 32, 34)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const geo = new THREE.PlaneGeometry(0.46, 0.46)
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = rotationX
  mesh.rotation.z = rotationZ
  return { mesh, tex }
}

function disposeGroupContents(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0]
    group.remove(child)
    child.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh
        if (!mesh.userData.sharedPieceGeo && !mesh.userData.sharedOverlayGeo) {
          mesh.geometry.dispose()
        }
        if (!mesh.userData.sharedSkinMat && !mesh.userData.sharedOverlayMat) {
          if (Array.isArray(mesh.material)) {
            for (const m of mesh.material) m.dispose()
          } else {
            mesh.material.dispose()
          }
        }
      }
    })
  }
}

function disposeEffect(effect: TransientEffect, parent: THREE.Group) {
  parent.remove(effect.group)
  if (effect.kind === 'capture') {
    for (const m of effect.mats) m.dispose()
  } else {
    effect.ringMesh.geometry.dispose()
    effect.ringMat.dispose()
    for (const s of effect.sparks) s.mesh.geometry.dispose()
    effect.sparkMat.dispose()
  }
}

function markPieceTreeShared(group: THREE.Group, sq?: Square) {
  group.traverse((obj) => {
    obj.userData.sharedPieceGeo = true
    obj.userData.sharedSkinMat = true
    if (sq) obj.userData.square = sq
  })
}

const CAMERA_LOOK_TARGET = new THREE.Vector3(0, 0.2, 0)

function applySphericalCamera(
  camera: THREE.PerspectiveCamera,
  orientation: Color,
  orbit: CameraOrbitState
) {
  const fovDeg = 26
  if (camera.fov !== fovDeg) {
    camera.fov = fovDeg
    camera.updateProjectionMatrix()
  }
  const safeAspect = Math.max(0.65, camera.aspect || 1.45)
  const tanV = Math.tan((fovDeg * Math.PI) / 360)
  const tanH = tanV * safeAspect

  const polar = Math.min(1.16, Math.max(0.3, orbit.polar))
  const yawFactor =
    Math.abs(Math.cos(orbit.yawOffset)) + Math.abs(Math.sin(orbit.yawOffset))
  const halfW = 4.88 * (1 + (yawFactor - 1) * 0.85)
  const frontDepth = 4.88 * Math.sin(polar)
  const distForWidth = (halfW * 1.06) / tanH + frontDepth * 0.78

  const halfH = 4.88 * Math.cos(polar) + 0.85 * Math.sin(polar)
  const distForHeight = (halfH * 1.06) / tanV

  const zoom = Math.min(1.85, Math.max(0.75, orbit.zoom))
  const dist = Math.max(distForWidth, distForHeight) / zoom

  const baseAzimuth = orientation === 'b' ? Math.PI : 0
  const azimuth = baseAzimuth + orbit.yawOffset

  const sinP = Math.sin(polar)
  const cosP = Math.cos(polar)
  camera.position.set(
    CAMERA_LOOK_TARGET.x + dist * sinP * Math.sin(azimuth),
    CAMERA_LOOK_TARGET.y + dist * cosP,
    CAMERA_LOOK_TARGET.z + dist * sinP * Math.cos(azimuth)
  )
  camera.lookAt(CAMERA_LOOK_TARGET)
}

function buildSurfaceTileMaterial(
  surface: BoardSurface,
  baseHex: string,
  tex: THREE.CanvasTexture | null,
  envIntensity: number
): THREE.Material {
  const color = tex ? new THREE.Color('#ffffff') : new THREE.Color(baseHex)
  if (surface === 'glass') {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(baseHex),
      roughness: 0.44,
      metalness: 0.02,
      clearcoat: 0.14,
      clearcoatRoughness: 0.35,
      envMapIntensity: envIntensity,
    })
  }
  if (surface === 'marble') {
    return new THREE.MeshPhysicalMaterial({
      color,
      map: tex,
      roughness: 0.58,
      metalness: 0.02,
      clearcoat: 0.08,
      clearcoatRoughness: 0.4,
      envMapIntensity: envIntensity,
    })
  }
  if (surface === 'stone') {
    return new THREE.MeshStandardMaterial({
      color,
      map: tex,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  }
  if (surface === 'metal') {
    return new THREE.MeshStandardMaterial({
      color,
      map: tex,
      roughness: 0.54,
      metalness: 0.32,
      envMapIntensity: envIntensity,
    })
  }
  if (surface === 'wood') {
    return new THREE.MeshStandardMaterial({
      color,
      map: tex,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  }
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHex),
    roughness: 0.8,
    metalness: 0.02,
    envMapIntensity: envIntensity,
  })
}

function createBoardSnapshot(chess: ChessBoardViewProps['chess']): Map<Square, { type: PieceSymbol; color: Color }> {
  const snap = new Map<Square, { type: PieceSymbol; color: Color }>()
  const board = chess.board()
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c]
      if (!cell) continue
      const sq = `${BOARD_FILES[c]}${8 - r}` as Square
      snap.set(sq, { type: cell.type, color: cell.color })
    }
  }
  return snap
}

export default function ChessBoard3D(props: ChessBoardViewProps) {
  const contextEnvId = useCosmeticsEnvironment()
  const activeAmbientMood = useCosmeticsAmbientMood()
  const ambientVisualsEnabled = useCosmeticsAmbientVisuals()
  const contextPremovesEnabled = usePremovesEnabled()
  const contextSetPremoves = useSetPremovesEnabled()
  const {
    chess,
    interactive = true,
    orientation = 'w',
    skinId = 'staunton',
    whiteSkinId,
    blackSkinId,
    boardThemeId = 'emerald-club',
    vfxId = 'emerald-snap',
    environmentId: propEnvironmentId,
    showGhostOverlay = false,
    targetMode = 'spotlight',
    targetSpecs = [],
    matchedSquares = [],
    hintSquares = null,
    lastMove = null,
    highlightSpecsOnly = false,
    onSelectPiece,
    onAttemptMove,
    onNudge,
    sizeClass = 'w-full max-w-[460px]',
    premoves = [],
    premoveColor = null,
    onQueuePremove,
    onClearPremoves,
    lastMoveAnnotation = null,
  } = props

  const [localPremovesEnabled, setLocalPremovesEnabled] = useState(true)
  const premovesEnabled = contextSetPremoves
    ? contextPremovesEnabled
    : localPremovesEnabled
  const canConfigurePremoves = Boolean(
    interactive && premoveColor && onQueuePremove
  )

  const fen = chess.fen()
  const turn: Color = chess.turn()
  const inCheck = chess.inCheck()
  const isPremoveMode = Boolean(
    premovesEnabled &&
      interactive &&
      premoveColor &&
      turn !== premoveColor &&
      onQueuePremove
  )

  const resolvedWhiteSkin = whiteSkinId ?? skinId
  const resolvedBlackSkin = blackSkinId ?? skinId
  const activeEnvId = propEnvironmentId ?? contextEnvId
  const activeEnvCfg = getEnvironment(activeEnvId)

  const [webglUnsupported, setWebglUnsupported] = useState(false)
  const [orbitPreset, setOrbitPreset] = useState<'classic' | 'top' | 'angled' | 'custom'>('classic')
  const [orbitUi, setOrbitUi] = useState<CameraOrbitState>({ ...DEFAULT_ORBIT })
  const [isDraggingPad, setIsDraggingPad] = useState(false)

  const mountRef = useRef<HTMLDivElement | null>(null)
  const sceneRef = useRef<SceneHandles | null>(null)
  const orbitTargetRef = useRef<CameraOrbitState>({ ...DEFAULT_ORBIT })
  const orbitCurrentRef = useRef<CameraOrbitState>(
    prefersReducedMotion() ? { ...DEFAULT_ORBIT } : { ...INTRO_START_ORBIT }
  )
  const introUntilMsRef = useRef<number>(
    prefersReducedMotion() ? 0 : performance.now() + 850
  )
  const padDragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startYaw: number
    startPolar: number
  } | null>(null)

  const prevBoardRef = useRef<Map<Square, { type: PieceSymbol; color: Color }>>(
    createBoardSnapshot(chess)
  )
  const prevMatchedRef = useRef<Set<Square>>(new Set(matchedSquares))
  const prevAnimatedMoveSigRef = useRef<string>(
    lastMove ? `${fen}|${lastMove.from}|${lastMove.to}` : ''
  )

  const interaction = useBoardInteraction({
    chess,
    interactive: interactive && !isPremoveMode,
    onSelectPiece,
    onAttemptMove,
    onNudge,
  })
  const {
    selectedSquare,
    legalTargets,
    pendingPromotion,
    handleSquareClick,
    finishPromotion,
    clearSelection,
  } = interaction

  // Premove selection state & virtual board tracking during opponent's turn
  const [premoveSelectedSq, setPremoveSelectedSq] = useState<Square | null>(null)
  const virtualBoard = useMemo(
    () => (isPremoveMode ? computeVirtualPremoveBoard(chess, premoves) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isPremoveMode, fen, premoves]
  )
  const premoveTargets = useMemo(() => {
    if (!isPremoveMode || !premoveSelectedSq || !virtualBoard) {
      return new Set<Square>()
    }
    const vPiece = virtualBoard.get(premoveSelectedSq)
    if (!vPiece || vPiece.color !== premoveColor) return new Set<Square>()
    return getPremoveTargets(premoveSelectedSq, vPiece.type, vPiece.color)
  }, [isPremoveMode, premoveSelectedSq, virtualBoard, premoveColor])

  const handleTogglePremoves = useCallback(() => {
    const next = !premovesEnabled
    soundEffects.playUiClick()
    if (!next) {
      setPremoveSelectedSq(null)
      onClearPremoves?.()
    }
    if (contextSetPremoves) {
      contextSetPremoves(next)
    } else {
      setLocalPremovesEnabled(next)
    }
  }, [premovesEnabled, contextSetPremoves, onClearPremoves])

  useEffect(() => {
    setPremoveSelectedSq(null)
  }, [fen])

  useEffect(() => {
    if (!isPremoveMode || !interactive) {
      setPremoveSelectedSq(null)
    }
  }, [isPremoveMode, interactive])

  useEffect(() => {
    if (!premovesEnabled) {
      setPremoveSelectedSq(null)
      if (premoves.length > 0) {
        onClearPremoves?.()
      }
    }
  }, [premovesEnabled, premoves.length, onClearPremoves])

  const prevPremovesLenRef = useRef(premoves.length)
  useEffect(() => {
    if (prevPremovesLenRef.current > 0 && premoves.length === 0) {
      setPremoveSelectedSq(null)
    }
    prevPremovesLenRef.current = premoves.length
  }, [premoves.length])

  // Escape key clears queued premoves or active premove selection in 3D mode
  useEffect(() => {
    if (webglUnsupported) return
    if (premoves.length === 0 && premoveSelectedSq === null) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setPremoveSelectedSq(null)
      soundEffects.playUiClick()
      onClearPremoves?.()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [webglUnsupported, premoves.length, premoveSelectedSq, onClearPremoves])

  const handleBoardSquareClick = (sq: Square) => {
    if (!interactive) return
    if (isPremoveMode && virtualBoard && premoveColor) {
      if (premoveSelectedSq && premoveTargets.has(sq)) {
        if (premoves.length < MAX_PREMOVES) {
          const moving = virtualBoard.get(premoveSelectedSq)
          const promotion: PieceSymbol | undefined =
            moving?.type === 'p' && (sq[1] === '8' || sq[1] === '1')
              ? 'q'
              : undefined
          onQueuePremove?.(premoveSelectedSq, sq, promotion)
          soundEffects.playSelect()
        }
        setPremoveSelectedSq(null)
        return
      }
      const vPiece = virtualBoard.get(sq)
      if (vPiece && vPiece.color === premoveColor) {
        if (premoveSelectedSq === sq) {
          setPremoveSelectedSq(null)
        } else if (premoves.length < MAX_PREMOVES) {
          setPremoveSelectedSq(sq)
          soundEffects.playSelect()
        }
        return
      }
      setPremoveSelectedSq(null)
      return
    }
    handleSquareClick(sq)
  }

  const [dismissedPromotion, setDismissedPromotion] = useState<{
    from: Square
    to: Square
  } | null>(null)

  const handleCancelPromotion = () => {
    setDismissedPromotion(pendingPromotion)
    const maybeCancel = (interaction as { cancelPromotion?: () => void })
      .cancelPromotion
    if (typeof maybeCancel === 'function') {
      maybeCancel()
    } else {
      clearSelection()
    }
  }

  const activePendingPromotion =
    pendingPromotion && pendingPromotion !== dismissedPromotion
      ? pendingPromotion
      : null

  const activeSelectedSquare = isPremoveMode ? premoveSelectedSq : selectedSquare
  const activeInteractiveColor: Color | null = !interactive
    ? null
    : isPremoveMode
      ? premoves.length < MAX_PREMOVES
        ? premoveColor
        : null
      : turn

  const handleClickRef = useRef(handleBoardSquareClick)
  handleClickRef.current = handleBoardSquareClick
  const orientationRef = useRef<Color>(orientation)
  orientationRef.current = orientation
  const selectedSquareRef = useRef<Square | null>(activeSelectedSquare)
  selectedSquareRef.current = activeSelectedSquare
  const isPremoveModeRef = useRef<boolean>(isPremoveMode)
  isPremoveModeRef.current = isPremoveMode
  const interactiveRef = useRef<boolean>(interactive)
  interactiveRef.current = interactive
  const interactiveColorRef = useRef<Color | null>(activeInteractiveColor)
  interactiveColorRef.current = activeInteractiveColor
  const pieceOwnersRef = useRef<Map<Square, Color>>(new Map())

  useEffect(() => {
    const owners = new Map<Square, Color>()
    if (isPremoveMode && virtualBoard) {
      for (const [sq, val] of virtualBoard.entries()) {
        owners.set(sq, val.color)
      }
    } else {
      const snap = createBoardSnapshot(chess)
      for (const [sq, val] of snap.entries()) {
        owners.set(sq, val.color)
      }
    }
    pieceOwnersRef.current = owners
  }, [fen, isPremoveMode, virtualBoard, chess])

  // Mount Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      setWebglUnsupported(true)
      return
    }

    const width = Math.max(container.clientWidth || 560, 200)
    const height = Math.max(container.clientHeight || 385, 200)
    const isMobileDevice =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileDevice ? 1.5 : 2))
    renderer.setSize(width, height)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.96
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.touchAction = 'manipulation'
    container.replaceChildren(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = null

    const pmrem = new THREE.PMREMGenerator(renderer)
    const roomEnv = new RoomEnvironment()
    const envRenderTarget = pmrem.fromScene(roomEnv, 0.04)
    scene.environment = envRenderTarget.texture
    roomEnv.dispose()
    pmrem.dispose()

    const reduceMotion = prefersReducedMotion()
    if (!reduceMotion) {
      orbitCurrentRef.current = { ...INTRO_START_ORBIT }
      introUntilMsRef.current = performance.now() + 850
    } else {
      orbitCurrentRef.current = { ...DEFAULT_ORBIT }
      introUntilMsRef.current = 0
    }

    const camera = new THREE.PerspectiveCamera(26, width / height, 0.1, 120)
    applySphericalCamera(camera, orientationRef.current, orbitCurrentRef.current)

    const envCfg = getEnvironment(activeEnvId)
    const hemiLight = new THREE.HemisphereLight(
      envCfg.skyHex,
      envCfg.groundHex,
      0.86
    )
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(envCfg.keyHex, envCfg.keyIntensity)
    keyLight.position.set(4.5, 11.5, 6.5)
    keyLight.castShadow = true
    const shadowMapSize =
      typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048
    keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize)
    keyLight.shadow.camera.left = -6.2
    keyLight.shadow.camera.right = 6.2
    keyLight.shadow.camera.top = 6.2
    keyLight.shadow.camera.bottom = -6.2
    keyLight.shadow.camera.near = 1
    keyLight.shadow.camera.far = 30
    keyLight.shadow.bias = -0.0004
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(
      envCfg.fillHex,
      envCfg.fillIntensity
    )
    fillLight.position.set(-5.5, 6.5, -5.5)
    scene.add(fillLight)

    // Subtle warm rim PointLight for selected & hovered interactive pieces (zero material clones)
    const selectionRimLight = new THREE.PointLight('#fde68a', 0, 3.4, 2)
    selectionRimLight.castShadow = false
    selectionRimLight.position.set(0, 1.35, 0)
    scene.add(selectionRimLight)

    const instanceGeos: THREE.BufferGeometry[] = []
    const instanceMats: THREE.Material[] = []

    const theme = getBoardTheme(boardThemeId)
    const frameMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.frameHex),
      roughness: 0.64,
      metalness: 0.08,
      envMapIntensity: envCfg.envIntensity,
    })
    instanceMats.push(frameMat)

    // Two-tier stepped luxury tournament cabinet surround
    const lowerCabinetGeo = new RoundedBoxGeometry(9.8, 0.24, 9.8, 4, 0.1)
    const lowerCabinetMesh = new THREE.Mesh(lowerCabinetGeo, frameMat)
    lowerCabinetMesh.position.y = -0.29
    lowerCabinetMesh.receiveShadow = true
    scene.add(lowerCabinetMesh)

    const upperFrameGeo = new RoundedBoxGeometry(9.46, 0.22, 9.46, 4, 0.09)
    const upperFrameMesh = new THREE.Mesh(upperFrameGeo, frameMat)
    upperFrameMesh.position.y = -0.175
    upperFrameMesh.receiveShadow = true
    scene.add(upperFrameMesh)
    instanceGeos.push(lowerCabinetGeo, upperFrameGeo)

    // Recessed dark ebony inlay well underneath the 64 beveled squares so every cell seam breathes
    const groutBedGeo = new THREE.BoxGeometry(8.14, 0.09, 8.14)
    const groutBedMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#0c0b0a'),
      roughness: 0.92,
      metalness: 0.02,
    })
    const groutBedMesh = new THREE.Mesh(groutBedGeo, groutBedMat)
    groutBedMesh.position.y = -0.062
    groutBedMesh.receiveShadow = true
    scene.add(groutBedMesh)
    instanceGeos.push(groutBedGeo)
    instanceMats.push(groutBedMat)

    const defaultInlay = new THREE.Color(theme.frameHex).lerp(
      new THREE.Color('#ffffff'),
      0.26
    )
    const inlayMat = new THREE.MeshStandardMaterial({
      color: theme.inlayHex ? new THREE.Color(theme.inlayHex) : defaultInlay,
      roughness: 0.34,
      metalness: 0.55,
      envMapIntensity: envCfg.envIntensity * 1.35,
    })
    instanceMats.push(inlayMat)

    // Flush metallic inner inlay border around the 8×8 playing field
    const barNSGeo = new THREE.BoxGeometry(8.3, 0.028, 0.048)
    const barEWGeo = new THREE.BoxGeometry(0.048, 0.028, 8.2)
    const cornerStudGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.032, 20)
    // Crisp outer shoulder bevel fillet framing the stepped cabinet top
    const outerFilletNSGeo = new THREE.BoxGeometry(9.38, 0.022, 0.028)
    const outerFilletEWGeo = new THREE.BoxGeometry(0.028, 0.022, 9.38)
    instanceGeos.push(
      barNSGeo,
      barEWGeo,
      cornerStudGeo,
      outerFilletNSGeo,
      outerFilletEWGeo
    )
    for (const zPos of [4.13, -4.13]) {
      const m = new THREE.Mesh(barNSGeo, inlayMat)
      m.position.set(0, -0.014, zPos)
      scene.add(m)
    }
    for (const xPos of [4.13, -4.13]) {
      const m = new THREE.Mesh(barEWGeo, inlayMat)
      m.position.set(xPos, -0.014, 0)
      scene.add(m)
    }
    for (const xPos of [4.13, -4.13]) {
      for (const zPos of [4.13, -4.13]) {
        const stud = new THREE.Mesh(cornerStudGeo, inlayMat)
        stud.position.set(xPos, -0.012, zPos)
        scene.add(stud)
      }
    }
    for (const zPos of [4.68, -4.68]) {
      const f = new THREE.Mesh(outerFilletNSGeo, inlayMat)
      f.position.set(0, -0.068, zPos)
      scene.add(f)
    }
    for (const xPos of [4.68, -4.68]) {
      const f = new THREE.Mesh(outerFilletEWGeo, inlayMat)
      f.position.set(xPos, -0.068, 0)
      scene.add(f)
    }

    // Grounded ambient-occlusion contact shadow directly under the lower cabinet
    const aoShadowTex = createCabinetAoShadowTexture()
    if (aoShadowTex) {
      const aoGeo = new THREE.PlaneGeometry(11.4, 11.4)
      const aoMat = new THREE.MeshBasicMaterial({
        map: aoShadowTex,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      })
      const aoPlane = new THREE.Mesh(aoGeo, aoMat)
      aoPlane.rotation.x = -Math.PI / 2
      aoPlane.position.y = -0.415
      scene.add(aoPlane)
      instanceGeos.push(aoGeo)
      instanceMats.push(aoMat)
    }

    const shadowGeo = new THREE.PlaneGeometry(22, 22)
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.36 })
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat)
    shadowPlane.rotation.x = -Math.PI / 2
    shadowPlane.position.y = -0.42
    shadowPlane.receiveShadow = true
    scene.add(shadowPlane)
    instanceGeos.push(shadowGeo)
    instanceMats.push(shadowMat)

    // Individually chamfered/beveled 3D tiles (0.962 inside 1.0 pitch -> crisp 0.038 breathing seam between squares)
    const tileGeo = new RoundedBoxGeometry(0.962, 0.1, 0.962, 3, 0.016)
    instanceGeos.push(tileGeo)

    const placeholderMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.lightSquare),
    })
    instanceMats.push(placeholderMat)

    const tiles: SceneHandles['tiles'] = []
    for (const rank of BOARD_RANKS) {
      for (const file of BOARD_FILES) {
        const sq = `${file}${rank}` as Square
        const fileIdx = BOARD_FILES.indexOf(file)
        const variant = ((fileIdx * 7 + Number(rank) * 3) % 2) as 0 | 1
        const { x, z } = squareToWorld(sq)
        const tile = new THREE.Mesh(tileGeo, placeholderMat)
        tile.position.set(x, -0.05, z)
        tile.receiveShadow = true
        tile.userData.square = sq
        scene.add(tile)
        tiles.push({ mesh: tile, light: isLightSquare(sq), variant })
      }
    }

    const coordsGroup = new THREE.Group()
    const piecesGroup = new THREE.Group()
    const overlaysGroup = new THREE.Group()
    const effectsGroup = new THREE.Group()
    scene.add(coordsGroup, piecesGroup, overlaysGroup, effectsGroup)

    const hoverGeo = new THREE.PlaneGeometry(0.96, 0.96)
    const hoverMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffffff'),
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    })
    const hoverMesh = new THREE.Mesh(hoverGeo, hoverMat)
    hoverMesh.rotation.x = -Math.PI / 2
    hoverMesh.position.y = 0.0055
    hoverMesh.visible = false
    scene.add(hoverMesh)
    instanceGeos.push(hoverGeo)
    instanceMats.push(hoverMat)

    // Subtle warm-gold pedestal halo ring sliding beneath selected/hovered interactive piece
    const pieceHaloGeo = new THREE.RingGeometry(0.32, 0.39, 32)
    const pieceHaloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fde68a'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const pieceHaloMesh = new THREE.Mesh(pieceHaloGeo, pieceHaloMat)
    pieceHaloMesh.rotation.x = -Math.PI / 2
    pieceHaloMesh.position.y = 0.016
    pieceHaloMesh.visible = false
    scene.add(pieceHaloMesh)
    instanceGeos.push(pieceHaloGeo)
    instanceMats.push(pieceHaloMat)

    // Shared zero-leak 3D premove crimson-rose overlay geometries & materials
    const premoveAssets: PremoveOverlayAssets = {
      planeGeo: new THREE.PlaneGeometry(0.95, 0.95),
      outerFrameRingGeo: new THREE.RingGeometry(0.436, 0.476, 32),
      innerFrameRingGeo: new THREE.RingGeometry(0.398, 0.438, 32),
      selectedRingGeo: new THREE.RingGeometry(0.392, 0.44, 32),
      targetOuterRingGeo: new THREE.RingGeometry(0.158, 0.198, 28),
      targetBorderRingGeo: new THREE.RingGeometry(0.124, 0.16, 28),
      targetCoreDiscGeo: new THREE.CircleGeometry(0.126, 28),
      fromFillMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#f43f5e'),
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
      fromRingMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fb7185'),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
      toFillMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#e11d48'),
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      }),
      toRingMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fda4af'),
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      }),
      selectedFillMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#f43f5e'),
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
      selectedRingMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fecdd3'),
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
      }),
      darkOutlineMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#09090b'),
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      }),
      targetBorderMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffe4e6'),
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      }),
      targetCoreMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fb7185'),
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      }),
    }
    instanceGeos.push(
      premoveAssets.planeGeo,
      premoveAssets.outerFrameRingGeo,
      premoveAssets.innerFrameRingGeo,
      premoveAssets.selectedRingGeo,
      premoveAssets.targetOuterRingGeo,
      premoveAssets.targetBorderRingGeo,
      premoveAssets.targetCoreDiscGeo
    )
    instanceMats.push(
      premoveAssets.fromFillMat,
      premoveAssets.fromRingMat,
      premoveAssets.toFillMat,
      premoveAssets.toRingMat,
      premoveAssets.selectedFillMat,
      premoveAssets.selectedRingMat,
      premoveAssets.darkOutlineMat,
      premoveAssets.targetBorderMat,
      premoveAssets.targetCoreMat
    )

    const particleSpriteTex = createSoftParticleTexture()

    const skinMaterials = createDualSkinMaterials(
      resolvedWhiteSkin,
      resolvedBlackSkin,
      envCfg.envIntensity
    )

    const handles: SceneHandles = {
      renderer,
      scene,
      camera,
      envRenderTarget,
      hemiLight,
      keyLight,
      fillLight,
      selectionRimLight,
      pieceHaloMesh,
      pieceHaloMat,
      starsPoints: null,
      particleSpriteTex,
      moodParticles: null,
      frameMat,
      frameTexture: null,
      inlayMat,
      aoShadowTex,
      tiles,
      tileMats: null,
      tileTextures: [],
      coordsGroup,
      coordTextures: [],
      piecesGroup,
      pieceMap: new Map(),
      overlaysGroup,
      effectsGroup,
      hoverMesh,
      premoveAssets,
      skinMaterials,
      envIntensity: envCfg.envIntensity,
      tweens: [],
      effects: [],
      pulses: [],
      instanceGeos,
      instanceMats,
      requestRender: () => {},
    }
    sceneRef.current = handles

    // Pointer raycasting ONLY for piece selection & movement (board canvas never rotates camera!)
    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()
    const pickables: THREE.Object3D[] = []
    const activeTweenSquares = new Set<THREE.Group>()
    let hoverDirty = false
    let hoveredInteractiveSq: Square | null = null
    let downX = 0
    let downY = 0
    let activePointerId: number | null = null
    let pointerActive = false

    let rafId = 0
    let contextLost = false
    let prevFrameMs = performance.now()
    let lastObservedWidth = width
    let lastObservedHeight = height
    let resizeTimerId: number | null = null
    const rimColorSelected = new THREE.Color('#fde68a')
    const rimColorHover = new THREE.Color('#fff4d6')
    const rimColorPremove = new THREE.Color('#fb7185')

    const requestRender = () => {
      if (contextLost || rafId !== 0) return
      if (typeof document !== 'undefined' && document.hidden) return
      prevFrameMs = performance.now()
      rafId = window.requestAnimationFrame(renderFrame)
    }
    handles.requestRender = requestRender

    const updateNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return false
      pointerNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      )
      return true
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || activePointerId !== null) return
      activePointerId = e.pointerId
      downX = e.clientX
      downY = e.clientY
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!updateNdc(e)) return
      pointerActive = true
      hoverDirty = true
      requestRender()
    }

    const onPointerLeave = () => {
      pointerActive = false
      hoverDirty = false
      activePointerId = null
      hoveredInteractiveSq = null
      hoverMesh.visible = false
      renderer.domElement.style.cursor = 'default'
      requestRender()
    }

    const onPointerCancel = (e: PointerEvent) => {
      if (activePointerId === e.pointerId) {
        activePointerId = null
      }
    }

    const pickSquare = (): Square | null => {
      raycaster.setFromCamera(pointerNdc, camera)
      pickables.length = 0
      for (let i = 0; i < tiles.length; i++) {
        pickables.push(tiles[i].mesh)
      }
      const pieceChildren = piecesGroup.children
      for (let i = 0; i < pieceChildren.length; i++) {
        pickables.push(pieceChildren[i])
      }
      const hits = raycaster.intersectObjects(pickables, true)
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object
        while (obj) {
          if (obj.userData.square) return obj.userData.square as Square
          obj = obj.parent
        }
      }
      return null
    }

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || activePointerId === null || e.pointerId !== activePointerId) {
        return
      }
      activePointerId = null
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 14) return
      if (!updateNdc(e)) return
      const sq = pickSquare()
      if (sq) {
        handleClickRef.current(sq)
        requestRender()
      }
    }

    const onContextLost = (e: Event) => {
      e.preventDefault()
      contextLost = true
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      setWebglUnsupported(true)
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId)
          rafId = 0
        }
      } else {
        requestRender()
      }
    }

    renderer.domElement.style.cursor = 'default'
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerleave', onPointerLeave)
    renderer.domElement.addEventListener('pointercancel', onPointerCancel)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false)
    document.addEventListener('visibilitychange', onVisibilityChange)

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0]
            if (!entry) return
            const w = Math.max(entry.contentRect.width, 200)
            const h = Math.max(entry.contentRect.height, 200)
            if (Math.abs(w - lastObservedWidth) < 1 && Math.abs(h - lastObservedHeight) < 1) {
              return
            }
            if (resizeTimerId !== null) window.clearTimeout(resizeTimerId)
            resizeTimerId = window.setTimeout(() => {
              resizeTimerId = null
              if (contextLost) return
              lastObservedWidth = w
              lastObservedHeight = h
              camera.aspect = w / h
              camera.updateProjectionMatrix()
              applySphericalCamera(
                camera,
                orientationRef.current,
                orbitCurrentRef.current
              )
              renderer.setSize(w, h)
              requestRender()
            }, 80)
          })
        : null
    resizeObserver?.observe(container)

    const EPS = 1e-3

    const renderFrame = (nowMs: number) => {
      rafId = 0
      if (contextLost || (typeof document !== 'undefined' && document.hidden)) return

      const frameDt = Math.min(0.05, Math.max(0.001, (nowMs - prevFrameMs) * 0.001))
      prevFrameMs = nowMs
      let keepAnimating = false

      // Smooth spherical camera update (gentle 850ms mount intro glide, then crisp interactive lerp)
      const cur = orbitCurrentRef.current
      const tgt = orbitTargetRef.current
      const dYaw = tgt.yawOffset - cur.yawOffset
      const dPolar = tgt.polar - cur.polar
      const dZoom = tgt.zoom - cur.zoom
      const orbitMoving =
        Math.abs(dYaw) > EPS || Math.abs(dPolar) > EPS || Math.abs(dZoom) > EPS
      if (reduceMotion || !orbitMoving) {
        cur.yawOffset = tgt.yawOffset
        cur.polar = tgt.polar
        cur.zoom = tgt.zoom
      } else {
        const lerpAmt = nowMs < introUntilMsRef.current ? 0.085 : 0.22
        cur.yawOffset += dYaw * lerpAmt
        cur.polar += dPolar * lerpAmt
        cur.zoom += dZoom * lerpAmt
        keepAnimating = true
      }
      applySphericalCamera(camera, orientationRef.current, cur)

      // Frame-throttled hover detection with luminance-adaptive highlight (interactive boards only)
      if (!interactiveRef.current) {
        if (hoverMesh.visible || hoveredInteractiveSq !== null) {
          hoverDirty = false
          hoveredInteractiveSq = null
          hoverMesh.visible = false
          renderer.domElement.style.cursor = 'default'
        }
      } else if (hoverDirty && pointerActive) {
        hoverDirty = false
        const hoveredSq = pickSquare()
        if (hoveredSq) {
          const { x, z } = squareToWorld(hoveredSq)
          hoverMesh.position.set(x, 0.0055, z)
          hoverMat.color.set(isLightSquare(hoveredSq) ? '#0284c7' : '#ffffff')
          hoverMat.opacity = 0.22
          hoverMesh.visible = true
          const owner = pieceOwnersRef.current.get(hoveredSq)
          const hasSelected = Boolean(selectedSquareRef.current)
          const activeColor = interactiveColorRef.current
          const isOwnPiece = activeColor !== null && owner === activeColor
          hoveredInteractiveSq = isOwnPiece ? hoveredSq : null
          renderer.domElement.style.cursor =
            isOwnPiece || hasSelected ? 'pointer' : 'default'
        } else {
          hoveredInteractiveSq = null
          hoverMesh.visible = false
          renderer.domElement.style.cursor = 'default'
        }
      }

      // Warm rim light & pedestal halo smoothly tracking selected or hovered interactive piece
      const activeAccentSq = selectedSquareRef.current ?? hoveredInteractiveSq
      const isSelectedAccent = Boolean(selectedSquareRef.current)
      if (activeAccentSq) {
        const { x, z } = squareToWorld(activeAccentSq)
        const targetIntensity = isSelectedAccent ? 2.2 : 1.1
        const targetHaloOpacity = isSelectedAccent ? 0.56 : 0.34
        const lightLerp = reduceMotion ? 1 : 0.24
        const usePremoveAccent = isPremoveModeRef.current
        selectionRimLight.color.copy(
          usePremoveAccent
            ? rimColorPremove
            : isSelectedAccent
              ? rimColorSelected
              : rimColorHover
        )
        pieceHaloMat.color.copy(
          usePremoveAccent ? rimColorPremove : rimColorSelected
        )

        const rDx = x - selectionRimLight.position.x
        const rDy = 1.35 - selectionRimLight.position.y
        const rDz = z + 0.45 - selectionRimLight.position.z
        const rDi = targetIntensity - selectionRimLight.intensity
        const hDx = x - pieceHaloMesh.position.x
        const hDz = z - pieceHaloMesh.position.z
        const hDo = targetHaloOpacity - pieceHaloMat.opacity

        pieceHaloMesh.visible = true
        if (
          reduceMotion ||
          (Math.abs(rDx) <= EPS &&
            Math.abs(rDy) <= EPS &&
            Math.abs(rDz) <= EPS &&
            Math.abs(rDi) <= EPS &&
            Math.abs(hDx) <= EPS &&
            Math.abs(hDz) <= EPS &&
            Math.abs(hDo) <= EPS)
        ) {
          selectionRimLight.position.set(x, 1.35, z + 0.45)
          selectionRimLight.intensity = targetIntensity
          pieceHaloMesh.position.x = x
          pieceHaloMesh.position.z = z
          pieceHaloMat.opacity = targetHaloOpacity
        } else {
          selectionRimLight.position.x += rDx * lightLerp
          selectionRimLight.position.y += rDy * lightLerp
          selectionRimLight.position.z += rDz * lightLerp
          selectionRimLight.intensity += rDi * lightLerp
          pieceHaloMesh.position.x += hDx * lightLerp
          pieceHaloMesh.position.z += hDz * lightLerp
          pieceHaloMat.opacity += hDo * lightLerp
          keepAnimating = true
        }
      } else if (selectionRimLight.intensity > 0 || pieceHaloMat.opacity > 0 || pieceHaloMesh.visible) {
        const decayLerp = reduceMotion ? 1 : 0.2
        selectionRimLight.intensity += (0 - selectionRimLight.intensity) * decayLerp
        pieceHaloMat.opacity += (0 - pieceHaloMat.opacity) * decayLerp
        if (selectionRimLight.intensity < 0.01) {
          selectionRimLight.intensity = 0
        }
        if (pieceHaloMat.opacity < 0.01) {
          pieceHaloMat.opacity = 0
          pieceHaloMesh.visible = false
        }
        if (selectionRimLight.intensity > 0 || pieceHaloMat.opacity > 0) {
          keepAnimating = true
        }
      }

      // Active piece move arc tweens with physical ease-out landing bounce & subtle glide tilt
      activeTweenSquares.clear()
      if (handles.tweens.length > 0) {
        const remaining: ActiveTween[] = []
        const arcFrac = 0.76
        for (const tw of handles.tweens) {
          const raw = (nowMs - tw.startMs) / tw.durationMs
          if (raw >= 1) {
            tw.group.position.set(tw.toX, 0, tw.toZ)
            tw.group.rotation.set(0, tw.baseRotY, 0)
            tw.group.scale.set(1, 1, 1)
          } else if (raw < arcFrac) {
            const u = Math.max(0, raw / arcFrac)
            const t = 1 - Math.pow(1 - u, 3)
            const dx = tw.toX - tw.fromX
            const dz = tw.toZ - tw.fromZ
            const dist = Math.hypot(dx, dz)
            const arcH = Math.min(0.55, 0.28 + dist * 0.045)
            const sinArc = Math.sin(u * Math.PI)
            tw.group.position.set(
              tw.fromX + dx * t,
              sinArc * arcH,
              tw.fromZ + dz * t
            )
            const tiltZ = -sinArc * Math.max(-0.09, Math.min(0.09, dx * 0.035))
            const tiltX = sinArc * Math.max(-0.09, Math.min(0.09, dz * 0.035))
            tw.group.rotation.set(tiltX, tw.baseRotY, tiltZ)
            tw.group.scale.set(1, 1, 1)
            activeTweenSquares.add(tw.group)
            remaining.push(tw)
          } else {
            const b = (raw - arcFrac) / (1 - arcFrac)
            const bounceWave = Math.sin(b * Math.PI)
            const damp = 1 - b
            const bounceY = Math.abs(bounceWave) * 0.038 * damp
            const scaleY = 1 - bounceWave * 0.045 * damp
            const scaleXZ = 1 + bounceWave * 0.022 * damp
            tw.group.position.set(tw.toX, bounceY, tw.toZ)
            tw.group.rotation.set(0, tw.baseRotY, 0)
            tw.group.scale.set(scaleXZ, scaleY, scaleXZ)
            activeTweenSquares.add(tw.group)
            remaining.push(tw)
          }
        }
        handles.tweens = remaining
        if (handles.tweens.length > 0) {
          keepAnimating = true
        }
      }

      // Selected piece vertical lift (+0.14)
      for (const [sq, grp] of handles.pieceMap.entries()) {
        if (activeTweenSquares.has(grp)) continue
        const targetY = sq === selectedSquareRef.current ? 0.14 : 0
        const dy = targetY - grp.position.y
        if (reduceMotion || Math.abs(dy) <= EPS) {
          grp.position.y = targetY
        } else {
          grp.position.y += dy * 0.25
          keepAnimating = true
        }
      }

      // Capture & Lock-In burst effects (uses true frameDt for 120Hz ProMotion parity)
      if (handles.effects.length > 0) {
        const remainingFx: TransientEffect[] = []
        for (const fx of handles.effects) {
          const raw = (nowMs - fx.startMs) / fx.durationMs
          if (raw >= 1) {
            disposeEffect(fx, handles.effectsGroup)
            continue
          }
          if (fx.kind === 'capture') {
            const s = 1 - 0.85 * raw
            fx.group.scale.set(s, s, s)
            for (const m of fx.mats) {
              ;(m as THREE.Material & { opacity: number }).opacity = 1 - raw
            }
          } else {
            const ease = 1 - Math.pow(1 - raw, 2)
            const ringScale = 1 + ease * 1.2
            fx.ringMesh.scale.set(ringScale, ringScale, ringScale)
            fx.ringMat.opacity = 0.9 * (1 - raw)
            fx.sparkMat.opacity = 1 - raw
            for (const sp of fx.sparks) {
              sp.vy -= 5.5 * frameDt
              sp.mesh.position.x += sp.vx * frameDt
              sp.mesh.position.y = Math.max(0.02, sp.mesh.position.y + sp.vy * frameDt)
              sp.mesh.position.z += sp.vz * frameDt
              const ss = 1 - raw * 0.7
              sp.mesh.scale.set(ss, ss, ss)
            }
          }
          remainingFx.push(fx)
        }
        handles.effects = remainingFx
        if (handles.effects.length > 0) {
          keepAnimating = true
        }
      }

      // Ambient ghost bobbing, VFX pulses, cosmic star dome rotation & 3D mood particles
      if (!reduceMotion) {
        const sec = nowMs * 0.001
        if (handles.pulses.length > 0) {
          for (const p of handles.pulses) {
            if (p.kind === 'bob') {
              p.mesh.position.y = 0.05 + Math.sin(sec * 2.5) * 0.04
            } else {
              const s = p.baseScale * (1 + Math.sin(sec * 4) * 0.06)
              p.mesh.scale.set(s, s, s)
            }
          }
          keepAnimating = true
        }
        if (handles.starsPoints) {
          handles.starsPoints.rotation.y += 0.011 * frameDt
          keepAnimating = true
        }
        if (handles.moodParticles) {
          stepMoodParticles(handles.moodParticles, frameDt, sec)
          keepAnimating = true
        }
      }

      renderer.render(scene, camera)

      if (keepAnimating && !contextLost && !(typeof document !== 'undefined' && document.hidden)) {
        rafId = window.requestAnimationFrame(renderFrame)
      }
    }
    requestRender()

    return () => {
      contextLost = true
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      if (resizeTimerId !== null) {
        window.clearTimeout(resizeTimerId)
        resizeTimerId = null
      }
      resizeObserver?.disconnect()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave)
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false)

      disposeGroupContents(coordsGroup)
      disposeGroupContents(piecesGroup)
      disposeGroupContents(overlaysGroup)
      for (const fx of handles.effects) {
        disposeEffect(fx, effectsGroup)
      }
      handles.effects = []
      handles.skinMaterials.dispose()

      if (handles.tileMats) {
        handles.tileMats.l0.dispose()
        handles.tileMats.l1.dispose()
        handles.tileMats.d0.dispose()
        handles.tileMats.d1.dispose()
      }
      for (const tex of handles.tileTextures) tex.dispose()
      for (const tex of handles.coordTextures) tex.dispose()
      if (handles.frameTexture) {
        handles.frameTexture.dispose()
        handles.frameTexture = null
      }
      if (handles.aoShadowTex) {
        handles.aoShadowTex.dispose()
        handles.aoShadowTex = null
      }
      if (handles.particleSpriteTex) {
        handles.particleSpriteTex.dispose()
        handles.particleSpriteTex = null
      }
      if (handles.moodParticles) {
        scene.remove(handles.moodParticles.points)
        handles.moodParticles.geo.dispose()
        handles.moodParticles.mat.dispose()
        handles.moodParticles = null
      }

      if (handles.starsPoints) {
        scene.remove(handles.starsPoints)
        handles.starsPoints.geometry.dispose()
        ;(handles.starsPoints.material as THREE.Material).dispose()
      }

      for (const geo of instanceGeos) geo.dispose()
      for (const mat of instanceMats) mat.dispose()
      hemiLight.dispose()
      keyLight.dispose()
      fillLight.dispose()
      selectionRimLight.dispose()
      envRenderTarget.dispose()

      renderer.dispose()
      try {
        renderer.forceContextLoss()
      } catch {
        // Ignore if context already lost
      }
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement)
      }
      sceneRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglUnsupported])

  // Update environment lighting, PMREM intensity & Deep Cosmos star dome live
  useEffect(() => {
    const handles = sceneRef.current
    if (!handles) return

    const env = getEnvironment(activeEnvId)
    handles.envIntensity = env.envIntensity
    handles.hemiLight.color.set(env.skyHex)
    handles.hemiLight.groundColor.set(env.groundHex)
    handles.keyLight.color.set(env.keyHex)
    handles.keyLight.intensity = env.keyIntensity
    handles.fillLight.color.set(env.fillHex)
    handles.fillLight.intensity = env.fillIntensity

    handles.skinMaterials.setEnvIntensity(env.envIntensity)
    handles.frameMat.envMapIntensity = env.envIntensity
    handles.inlayMat.envMapIntensity = env.envIntensity
    if (handles.tileMats) {
      for (const m of [
        handles.tileMats.l0,
        handles.tileMats.l1,
        handles.tileMats.d0,
        handles.tileMats.d1,
      ]) {
        ;(m as THREE.MeshStandardMaterial).envMapIntensity = env.envIntensity
      }
    }

    if (handles.starsPoints) {
      handles.scene.remove(handles.starsPoints)
      handles.starsPoints.geometry.dispose()
      ;(handles.starsPoints.material as THREE.Material).dispose()
      handles.starsPoints = null
    }

    if (env.stars) {
      const starGeo = new THREE.BufferGeometry()
      const positions = new Float32Array(600 * 3)
      for (let i = 0; i < 600; i++) {
        const u = Math.random()
        const v = Math.random()
        const theta = 2 * Math.PI * u
        const phi = Math.acos(2 * v - 1)
        const r = 30 + Math.random() * 15
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
        positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.8 + 4
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const starMat = new THREE.PointsMaterial({
        size: 0.08,
        sizeAttenuation: true,
        color: new THREE.Color('#ffffff'),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
      const pts = new THREE.Points(starGeo, starMat)
      handles.scene.add(pts)
      handles.starsPoints = pts
    }
    handles.requestRender()
  }, [activeEnvId])

  // Sync single-draw-call 3D floating mood particles with active ambient mood & visuals toggle
  useEffect(() => {
    const handles = sceneRef.current
    if (!handles) return

    if (handles.moodParticles) {
      handles.scene.remove(handles.moodParticles.points)
      handles.moodParticles.geo.dispose()
      handles.moodParticles.mat.dispose()
      handles.moodParticles = null
    }

    if (
      !ambientVisualsEnabled ||
      activeAmbientMood === 'off' ||
      prefersReducedMotion()
    ) {
      handles.requestRender()
      return
    }

    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4)
    const nextParticles = buildMoodParticles(
      activeAmbientMood,
      handles.particleSpriteTex,
      isMobile
    )
    if (nextParticles) {
      handles.scene.add(nextParticles.points)
      handles.moodParticles = nextParticles
    }
    handles.requestRender()
  }, [activeAmbientMood, ambientVisualsEnabled, webglUnsupported])

  // Update board theme surfaces, frame/inlay colors, coordinates, and camera fit live
  useEffect(() => {
    const handles = sceneRef.current
    if (!handles) return

    const theme = getBoardTheme(boardThemeId)
    if (handles.frameTexture) {
      handles.frameTexture.dispose()
      handles.frameTexture = null
    }
    const nextFrameTex = createSurfaceTexture(theme.surface, theme.frameHex, 7)
    if (nextFrameTex) {
      handles.frameTexture = nextFrameTex
      handles.frameMat.map = nextFrameTex
      handles.frameMat.color.set('#ffffff')
    } else {
      handles.frameMat.map = null
      handles.frameMat.color.set(theme.frameHex)
    }
    handles.frameMat.needsUpdate = true

    const fallbackInlay = new THREE.Color(theme.frameHex).lerp(
      new THREE.Color('#ffffff'),
      0.26
    )
    handles.inlayMat.color.copy(
      theme.inlayHex ? new THREE.Color(theme.inlayHex) : fallbackInlay
    )
    handles.inlayMat.envMapIntensity = handles.envIntensity * 1.35

    // Rebuild dual-variant surface textures & tile materials cleanly
    if (handles.tileMats) {
      handles.tileMats.l0.dispose()
      handles.tileMats.l1.dispose()
      handles.tileMats.d0.dispose()
      handles.tileMats.d1.dispose()
    }
    for (const tex of handles.tileTextures) tex.dispose()
    handles.tileTextures = []

    const texL0 = createSurfaceTexture(theme.surface, theme.lightSquare, 0)
    const texL1 = createSurfaceTexture(theme.surface, theme.lightSquare, 1)
    const texD0 = createSurfaceTexture(theme.surface, theme.darkSquare, 2)
    const texD1 = createSurfaceTexture(theme.surface, theme.darkSquare, 3)
    for (const tex of [texL0, texL1, texD0, texD1]) {
      if (tex) handles.tileTextures.push(tex)
    }

    const l0 = buildSurfaceTileMaterial(
      theme.surface,
      theme.lightSquare,
      texL0,
      handles.envIntensity
    )
    const l1 = buildSurfaceTileMaterial(
      theme.surface,
      theme.lightSquare,
      texL1,
      handles.envIntensity
    )
    const d0 = buildSurfaceTileMaterial(
      theme.surface,
      theme.darkSquare,
      texD0,
      handles.envIntensity
    )
    const d1 = buildSurfaceTileMaterial(
      theme.surface,
      theme.darkSquare,
      texD1,
      handles.envIntensity
    )
    handles.tileMats = { l0, l1, d0, d1 }

    for (const t of handles.tiles) {
      t.mesh.material = t.light
        ? t.variant === 0
          ? l0
          : l1
        : t.variant === 0
          ? d0
          : d1
    }

    // Rebuild rim coordinate decals along frame edge
    disposeGroupContents(handles.coordsGroup)
    for (const tex of handles.coordTextures) tex.dispose()
    handles.coordTextures = []

    const coordColor =
      relativeLuminance(theme.frameHex) >= 0.3 ? '#18181b' : '#f5f5f4'
    const rotX = -Math.PI / 2
    const rotZ = orientation === 'b' ? Math.PI : 0

    for (let i = 0; i < 8; i++) {
      const fileLabel = BOARD_FILES[i]
      const { mesh: fileMesh, tex: fileTex } = createCoordMesh(
        fileLabel,
        coordColor,
        rotX,
        rotZ
      )
      fileMesh.position.set(i - 3.5, -0.055, orientation === 'b' ? -4.46 : 4.46)
      handles.coordsGroup.add(fileMesh)
      handles.coordTextures.push(fileTex)

      const rankNum = 8 - i
      const { mesh: rankMesh, tex: rankTex } = createCoordMesh(
        String(rankNum),
        coordColor,
        rotX,
        rotZ
      )
      rankMesh.position.set(
        orientation === 'b' ? 4.46 : -4.46,
        -0.055,
        3.5 - (rankNum - 1)
      )
      handles.coordsGroup.add(rankMesh)
      handles.coordTextures.push(rankTex)
    }

    applySphericalCamera(handles.camera, orientation, orbitCurrentRef.current)
    handles.requestRender()
  }, [boardThemeId, orientation])

  // Rebuild piece materials whenever player or opponent piece skin changes
  useEffect(() => {
    const handles = sceneRef.current
    if (!handles) return
    const prev = handles.skinMaterials
    handles.skinMaterials = createDualSkinMaterials(
      resolvedWhiteSkin,
      resolvedBlackSkin,
      handles.envIntensity
    )
    prev.dispose()
    handles.requestRender()
  }, [resolvedWhiteSkin, resolvedBlackSkin])

  // Rebuild 3D pieces on board position / skin change + animate move & captures
  useEffect(() => {
    const handles = sceneRef.current
    const moveSig = lastMove ? `${fen}|${lastMove.from}|${lastMove.to}` : ''
    if (!handles) {
      prevBoardRef.current = createBoardSnapshot(chess)
      prevAnimatedMoveSigRef.current = moveSig
      return
    }

    const prevSnap = prevBoardRef.current
    const currentSnap = createBoardSnapshot(chess)
    prevBoardRef.current = currentSnap

    const isFreshMove = Boolean(moveSig && moveSig !== prevAnimatedMoveSigRef.current)
    prevAnimatedMoveSigRef.current = moveSig

    if (!isPremoveModeRef.current) {
      const newOwners = new Map<Square, Color>()
      for (const [sq, val] of currentSnap.entries()) {
        newOwners.set(sq, val.color)
      }
      pieceOwnersRef.current = newOwners
    }

    const reduceMotion = prefersReducedMotion()
    const now = performance.now()

    // Spawn capture shrink+fade effect if opposing piece was just captured on a fresh move
    if (lastMove && isFreshMove && !reduceMotion) {
      const prevTarget = prevSnap.get(lastMove.to)
      const nowTarget = currentSnap.get(lastMove.to)
      if (prevTarget && nowTarget && prevTarget.color !== nowTarget.color) {
        const capGroup = buildPieceGroup(
          prevTarget.type,
          prevTarget.color,
          handles.skinMaterials
        )
        const clonedMats: THREE.Material[] = []
        capGroup.traverse((obj) => {
          obj.userData.sharedPieceGeo = true
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh
            const clone = (mesh.material as THREE.Material).clone() as THREE.Material & {
              transparent: boolean
              opacity: number
            }
            clone.transparent = true
            clone.opacity = 1
            mesh.material = clone
            obj.userData.sharedSkinMat = false
            clonedMats.push(clone)
          }
        })
        const { x, z } = squareToWorld(lastMove.to)
        capGroup.position.set(x, 0, z)
        handles.effectsGroup.add(capGroup)
        handles.effects.push({
          kind: 'capture',
          group: capGroup,
          mats: clonedMats,
          startMs: now,
          durationMs: 260,
        })
      }
    }

    handles.tweens = []
    handles.pieceMap.clear()
    disposeGroupContents(handles.piecesGroup)

    for (const [sq, cell] of currentSnap.entries()) {
      const group = buildPieceGroup(cell.type, cell.color, handles.skinMaterials)
      markPieceTreeShared(group, sq)
      const { x, z } = squareToWorld(sq)

      if (lastMove && isFreshMove && lastMove.to === sq && !reduceMotion) {
        const fromPos = squareToWorld(lastMove.from)
        group.position.set(fromPos.x, 0, fromPos.z)
        handles.tweens.push({
          group,
          fromX: fromPos.x,
          fromZ: fromPos.z,
          toX: x,
          toZ: z,
          baseRotY: group.rotation.y,
          startMs: now,
          durationMs: 280,
        })
      } else {
        group.position.set(x, 0, z)
      }

      handles.pieceMap.set(sq, group)
      handles.piecesGroup.add(group)
    }
    handles.requestRender()
  }, [fen, resolvedWhiteSkin, resolvedBlackSkin, lastMove?.from, lastMove?.to, chess])

  // Spawn lock-in burst VFX when new squares match & rebuild square overlays
  useEffect(() => {
    const handles = sceneRef.current
    const matchedSet = new Set<Square>(matchedSquares)
    const prevMatched = prevMatchedRef.current
    prevMatchedRef.current = matchedSet

    if (!handles) return

    const vfx = getVfxConfig(vfxId)
    const reduceMotion = prefersReducedMotion()
    const now = performance.now()

    if ((showGhostOverlay || highlightSpecsOnly) && !reduceMotion) {
      for (const sq of matchedSquares) {
        if (prevMatched.has(sq)) continue
        const { x, z } = squareToWorld(sq)
        const burstGroup = new THREE.Group()
        burstGroup.position.set(x, 0, z)

        const ringGeo = new THREE.RingGeometry(0.3, 0.38, 32)
        const ringMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(vfx.hex),
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
        const ringMesh = new THREE.Mesh(ringGeo, ringMat)
        ringMesh.rotation.x = -Math.PI / 2
        ringMesh.position.y = 0.025
        burstGroup.add(ringMesh)

        const sparkMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(vfx.hex),
          transparent: true,
          opacity: 1,
        })
        const sparks: LockBurstEffect['sparks'] = []
        for (let i = 0; i < 12; i++) {
          const angle = (i * Math.PI * 2) / 12 + (Math.random() - 0.5) * 0.25
          const speed = 1.1 + Math.random() * 1.1
          const sparkGeo = new THREE.SphereGeometry(0.035, 8, 8)
          const sm = new THREE.Mesh(sparkGeo, sparkMat)
          sm.position.set(Math.cos(angle) * 0.15, 0.14, Math.sin(angle) * 0.15)
          burstGroup.add(sm)
          sparks.push({
            mesh: sm,
            vx: Math.cos(angle) * speed,
            vy: 1.5 + Math.random() * 1.3,
            vz: Math.sin(angle) * speed,
          })
        }

        handles.effectsGroup.add(burstGroup)
        handles.effects.push({
          kind: 'burst',
          group: burstGroup,
          ringMesh,
          ringMat,
          sparkMat,
          sparks,
          startMs: now,
          durationMs: 600,
        })
      }
    }

    handles.pulses = []
    disposeGroupContents(handles.overlaysGroup)

    const overlayGroup = handles.overlaysGroup

    const addFlatPlane = (
      sq: Square,
      colorHex: string,
      opacity: number,
      y: number,
      size = 0.96,
      pulse = false
    ) => {
      const geo = new THREE.PlaneGeometry(size, size)
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(geo, mat)
      const { x, z } = squareToWorld(sq)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(x, y, z)
      overlayGroup.add(mesh)
      if (pulse) {
        handles.pulses.push({ mesh, baseScale: 1, kind: 'pulse' })
      }
    }

    const addRing = (
      sq: Square,
      innerR: number,
      outerR: number,
      colorHex: string,
      opacity: number,
      y: number,
      pulse = false
    ) => {
      const geo = new THREE.RingGeometry(innerR, outerR, 32)
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(geo, mat)
      const { x, z } = squareToWorld(sq)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(x, y, z)
      overlayGroup.add(mesh)
      if (pulse) {
        handles.pulses.push({ mesh, baseScale: 1, kind: 'pulse' })
      }
    }

    const addSharedOverlayMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      sq: Square,
      y: number,
      pulse = false
    ) => {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.userData.sharedOverlayGeo = true
      mesh.userData.sharedOverlayMat = true
      const { x, z } = squareToWorld(sq)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(x, y, z)
      overlayGroup.add(mesh)
      if (pulse) {
        handles.pulses.push({ mesh, baseScale: 1, kind: 'pulse' })
      }
    }

    const premoveFromSet = new Set<Square>()
    const premoveToSet = new Set<Square>()
    if (premovesEnabled) {
      for (const pm of premoves) {
        premoveFromSet.add(pm.from)
        premoveToSet.add(pm.to)
      }
    }

    if (lastMove) {
      for (const lmSq of [lastMove.from, lastMove.to]) {
        if (
          lmSq === selectedSquare ||
          (isPremoveMode && lmSq === premoveSelectedSq) ||
          premoveFromSet.has(lmSq) ||
          premoveToSet.has(lmSq)
        ) {
          continue
        }
        addFlatPlane(lmSq, '#facc15', 0.42, 0.005, 0.95)
        addRing(lmSq, 0.435, 0.472, '#09090b', 0.65, 0.0055)
        addRing(lmSq, 0.405, 0.438, '#fde047', 0.9, 0.006)
      }
    }

    const pa = handles.premoveAssets
    for (const sq of premoveFromSet) {
      if (premoveToSet.has(sq) || (isPremoveMode && sq === premoveSelectedSq)) {
        continue
      }
      addSharedOverlayMesh(pa.planeGeo, pa.fromFillMat, sq, 0.0058)
      addSharedOverlayMesh(pa.outerFrameRingGeo, pa.darkOutlineMat, sq, 0.0062)
      addSharedOverlayMesh(pa.innerFrameRingGeo, pa.fromRingMat, sq, 0.0066)
    }

    for (const sq of premoveToSet) {
      if (isPremoveMode && sq === premoveSelectedSq) continue
      addSharedOverlayMesh(pa.planeGeo, pa.toFillMat, sq, 0.0064)
      addSharedOverlayMesh(pa.outerFrameRingGeo, pa.darkOutlineMat, sq, 0.0068)
      addSharedOverlayMesh(pa.innerFrameRingGeo, pa.toRingMat, sq, 0.0072)
    }

    if (isPremoveMode && premoveSelectedSq) {
      addSharedOverlayMesh(
        pa.planeGeo,
        pa.selectedFillMat,
        premoveSelectedSq,
        0.0074
      )
      addSharedOverlayMesh(
        pa.outerFrameRingGeo,
        pa.darkOutlineMat,
        premoveSelectedSq,
        0.0078
      )
      addSharedOverlayMesh(
        pa.selectedRingGeo,
        pa.selectedRingMat,
        premoveSelectedSq,
        0.0082,
        true
      )

      for (const sq of premoveTargets) {
        addSharedOverlayMesh(pa.targetOuterRingGeo, pa.darkOutlineMat, sq, 0.012)
        addSharedOverlayMesh(pa.targetBorderRingGeo, pa.targetBorderMat, sq, 0.013)
        addSharedOverlayMesh(pa.targetCoreDiscGeo, pa.targetCoreMat, sq, 0.014)
      }
    }

    if (selectedSquare) {
      addFlatPlane(selectedSquare, '#facc15', 0.56, 0.006, 0.95)
      addRing(selectedSquare, 0.438, 0.476, '#09090b', 0.85, 0.0065)
      addRing(selectedSquare, 0.398, 0.44, '#84cc16', 0.96, 0.007)
    }

    for (const [sq, moveObj] of legalTargets.entries()) {
      const isCapture = Boolean(moveObj.captured || chess.get(sq))
      if (isCapture) {
        addFlatPlane(sq, MOVE_INDICATOR_PALETTE.captureCoreHex, 0.2, 0.007, 0.94)
        addRing(
          sq,
          0.436,
          0.478,
          MOVE_INDICATOR_PALETTE.captureOuterHex,
          0.88,
          0.012
        )
        addRing(
          sq,
          0.382,
          0.438,
          MOVE_INDICATOR_PALETTE.captureCoreHex,
          0.97,
          0.013,
          true
        )
        addRing(
          sq,
          0.352,
          0.384,
          MOVE_INDICATOR_PALETTE.captureRingHex,
          0.96,
          0.014
        )
      } else {
        addRing(
          sq,
          0.168,
          0.212,
          MOVE_INDICATOR_PALETTE.moveOuterHex,
          0.88,
          0.012
        )
        addRing(
          sq,
          0.132,
          0.17,
          MOVE_INDICATOR_PALETTE.moveRingHex,
          0.97,
          0.013
        )
        const geo = new THREE.CircleGeometry(0.134, 28)
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(MOVE_INDICATOR_PALETTE.moveCoreHex),
          transparent: true,
          opacity: 0.97,
          depthWrite: false,
        })
        const disc = new THREE.Mesh(geo, mat)
        const { x, z } = squareToWorld(sq)
        disc.rotation.x = -Math.PI / 2
        disc.position.set(x, 0.014, z)
        overlayGroup.add(disc)
      }
    }

    if (hintSquares) {
      addFlatPlane(hintSquares.from, '#fbbf24', 0.38, 0.009, 0.94, true)
      addRing(hintSquares.from, 0.435, 0.476, '#09090b', 0.88, 0.0095)
      addRing(hintSquares.from, 0.39, 0.436, '#fde047', 0.96, 0.01, true)

      addFlatPlane(hintSquares.to, '#22d3ee', 0.36, 0.009, 0.94, true)
      addRing(hintSquares.to, 0.435, 0.476, '#09090b', 0.88, 0.0095)
      addRing(hintSquares.to, 0.39, 0.436, '#bef264', 0.96, 0.01, true)
    }

    if (inCheck) {
      const board = chess.board()
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = board[r][c]
          if (cell?.type === 'k' && cell.color === turn) {
            const checkSq = `${BOARD_FILES[c]}${8 - r}` as Square
            addFlatPlane(checkSq, '#e11d48', 0.58, 0.007, 0.96, true)
            addRing(checkSq, 0.435, 0.476, '#09090b', 0.85, 0.0075)
            addRing(checkSq, 0.395, 0.436, '#fecdd3', 0.95, 0.008, true)
          }
        }
      }
    }

    if (showGhostOverlay || highlightSpecsOnly) {
      for (const spec of targetSpecs) {
        const isMatched = matchedSet.has(spec.square)
        if (isMatched) {
          addRing(spec.square, 0.382, 0.458, '#09090b', 0.78, 0.015)
          const torusGeo = new THREE.TorusGeometry(0.42, 0.032, 12, 36)
          const torusMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(vfx.hex),
            transparent: true,
            opacity: 0.96,
          })
          const torus = new THREE.Mesh(torusGeo, torusMat)
          const { x, z } = squareToWorld(spec.square)
          torus.rotation.x = Math.PI / 2
          torus.position.set(x, 0.03, z)
          overlayGroup.add(torus)
          handles.pulses.push({ mesh: torus, baseScale: 1, kind: 'pulse' })
        } else if (targetMode === 'lit-cells' || !spec.piece) {
          const accent = spec.color === 'w' ? '#38bdf8' : '#f472b6'
          addFlatPlane(spec.square, accent, 0.22, 0.01, 0.86)
          addRing(spec.square, 0.435, 0.474, '#09090b', 0.85, 0.0105)
          addRing(spec.square, 0.39, 0.438, accent, 0.96, 0.011)
        } else {
          const accent = spec.color === 'w' ? '#38bdf8' : '#f472b6'
          addRing(spec.square, 0.345, 0.388, '#09090b', 0.8, 0.0095)
          addRing(spec.square, 0.31, 0.348, accent, 0.92, 0.01)
          const ghostGroup = buildPieceGroup(
            spec.piece,
            spec.color,
            handles.skinMaterials,
            { ghost: true }
          )
          markPieceTreeShared(ghostGroup)
          const { x, z } = squareToWorld(spec.square)
          ghostGroup.position.set(x, 0.05, z)
          overlayGroup.add(ghostGroup)
          handles.pulses.push({ mesh: ghostGroup, baseScale: 1, kind: 'bob' })
        }
      }
    }
    handles.requestRender()
  }, [
    fen,
    resolvedWhiteSkin,
    resolvedBlackSkin,
    vfxId,
    selectedSquare,
    legalTargets,
    isPremoveMode,
    premovesEnabled,
    premoves,
    premoveSelectedSq,
    premoveTargets,
    hintSquares?.from,
    hintSquares?.to,
    lastMove?.from,
    lastMove?.to,
    inCheck,
    turn,
    interactive,
    showGhostOverlay,
    highlightSpecsOnly,
    targetMode,
    targetSpecs,
    matchedSquares,
    chess,
  ])

  const applyOrbitState = (
    next: CameraOrbitState,
    preset: 'classic' | 'top' | 'angled' | 'custom'
  ) => {
    introUntilMsRef.current = 0
    orbitTargetRef.current = { ...next }
    setOrbitUi({ ...next })
    setOrbitPreset(preset)
    sceneRef.current?.requestRender()
  }

  const handleResetView = () => {
    applyOrbitState({ ...DEFAULT_ORBIT }, 'classic')
  }

  const handlePreset = (preset: 'classic' | 'top' | 'angled') => {
    if (preset === 'classic') {
      applyOrbitState({ ...DEFAULT_ORBIT }, 'classic')
    } else if (preset === 'top') {
      applyOrbitState({ yawOffset: 0, polar: 0.36, zoom: 1.02 }, 'top')
    } else {
      applyOrbitState({ yawOffset: 0.44, polar: 0.80, zoom: 1.0 }, 'angled')
    }
  }

  const handleZoomStep = (delta: number) => {
    const nextZoom = Math.min(
      1.85,
      Math.max(0.75, Number((orbitTargetRef.current.zoom + delta).toFixed(2)))
    )
    applyOrbitState(
      { ...orbitTargetRef.current, zoom: nextZoom },
      orbitPreset === 'custom' ? 'custom' : orbitPreset
    )
  }

  const handlePadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (padDragRef.current) return
    e.preventDefault()
    introUntilMsRef.current = 0
    e.currentTarget.setPointerCapture(e.pointerId)
    padDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startYaw: orbitTargetRef.current.yawOffset,
      startPolar: orbitTargetRef.current.polar,
    }
    setIsDraggingPad(true)
  }

  const handlePadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = padDragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    const nextYaw = Math.max(
      -Math.PI,
      Math.min(Math.PI, drag.startYaw - dx * 0.014)
    )
    const nextPolar = Math.max(
      0.32,
      Math.min(1.14, drag.startPolar - dy * 0.008)
    )
    const next: CameraOrbitState = {
      yawOffset: nextYaw,
      polar: nextPolar,
      zoom: orbitTargetRef.current.zoom,
    }
    orbitTargetRef.current = next
    setOrbitUi(next)
    setOrbitPreset('custom')
    sceneRef.current?.requestRender()
  }

  const handlePadPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = padDragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    padDragRef.current = null
    setIsDraggingPad(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  // Visual puck coordinates inside the dedicated rotate pad
  const puckX = Math.max(-14, Math.min(14, -(orbitUi.yawOffset / 1.2) * 14))
  const puckY = Math.max(
    -8,
    Math.min(8, ((DEFAULT_ORBIT.polar - orbitUi.polar) / 0.42) * 8)
  )

  const displayRanks = orientation === 'b' ? [...BOARD_RANKS].reverse() : BOARD_RANKS
  const displayFiles = orientation === 'b' ? [...BOARD_FILES].reverse() : BOARD_FILES

  const premoveFromSet = new Set<Square>()
  const premoveToBadgeMap = new Map<Square, number>()
  if (premovesEnabled) {
    premoves.forEach((pm, idx) => {
      premoveFromSet.add(pm.from)
      premoveToBadgeMap.set(pm.to, idx + 1)
    })
  }

  const handle3DContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (webglUnsupported || !interactive) return
    e.preventDefault()
    if (premoves.length > 0 || premoveSelectedSq !== null) {
      setPremoveSelectedSq(null)
      soundEffects.playUiClick()
      onClearPremoves?.()
    }
  }

  return (
    <div
      data-board-view="3d"
      data-board-orientation={orientation}
      data-white-skin={resolvedWhiteSkin}
      data-black-skin={resolvedBlackSkin}
      data-board-theme={boardThemeId}
      onContextMenu={handle3DContextMenu}
      className={`relative select-none ${sizeClass}`}
    >
      {webglUnsupported ? (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-400/35 rounded-lg px-2.5 py-1 text-center">
            3D needs WebGL — showing 2D
          </div>
          <ChessBoardView
            {...props}
            viewMode="2d"
            sizeClass="w-full"
          />
        </div>
      ) : (
        <div className="space-y-2">
          {/* Open, wide-angle 3D stage — board & pieces fill the frame cleanly without a cramped black box */}
          <div
            style={{
              background:
                activeEnvId === 'studio'
                  ? 'transparent'
                  : `radial-gradient(ellipse at 50% 54%, ${activeEnvCfg.bgTop}e6 0%, ${activeEnvCfg.bgBottom}40 62%, transparent 100%)`,
            }}
            className="relative aspect-[4/3] sm:aspect-[16/11] w-full rounded-2xl overflow-visible"
          >
            <div ref={mountRef} className="w-full h-full" />

            {lastMoveAnnotation && (
              <div
                data-testid="board3d-move-quality-pill"
                data-move-quality-badge={lastMoveAnnotation.badge}
                data-move-quality-square={lastMoveAnnotation.square}
                className="absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#161513]/90 backdrop-blur-sm border border-white/15 shadow-[0_6px_18px_rgba(0,0,0,0.55)] pointer-events-none"
              >
                <span
                  style={{ backgroundColor: lastMoveAnnotation.color }}
                  className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-black leading-none text-white border border-stone-950 shadow-sm"
                >
                  {lastMoveAnnotation.badge}
                </span>{' '}
                <span className="text-[11px] font-extrabold tracking-wide text-stone-100">
                  {lastMoveAnnotation.square}
                </span>
              </div>
            )}

            {activePendingPromotion && (
              <PromotionPicker
                turn={turn}
                skinId={turn === 'w' ? resolvedWhiteSkin : resolvedBlackSkin}
                onPick={finishPromotion}
                onCancel={handleCancelPromotion}
              />
            )}
          </div>

          {/* Dedicated 3D Camera Control Bar — rotating happens ONLY here so board clicks never shift the view */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-[#1e1d1a]/90 border border-[#3a3834]">
            <div
              data-testid="camera-orbit-pad"
              role="slider"
              aria-label="Drag here to rotate 3D board camera"
              aria-valuemin={-180}
              aria-valuemax={180}
              aria-valuenow={Math.round((orbitUi.yawOffset * 180) / Math.PI)}
              tabIndex={0}
              style={{ touchAction: 'none' }}
              onPointerDown={handlePadPointerDown}
              onPointerMove={handlePadPointerMove}
              onPointerUp={handlePadPointerUp}
              onPointerCancel={handlePadPointerUp}
              onLostPointerCapture={handlePadPointerUp}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault()
                  applyOrbitState(
                    {
                      ...orbitTargetRef.current,
                      yawOffset: Math.min(
                        Math.PI,
                        Math.max(-Math.PI, orbitTargetRef.current.yawOffset + 0.18)
                      ),
                    },
                    'custom'
                  )
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault()
                  applyOrbitState(
                    {
                      ...orbitTargetRef.current,
                      yawOffset: Math.min(
                        Math.PI,
                        Math.max(-Math.PI, orbitTargetRef.current.yawOffset - 0.18)
                      ),
                    },
                    'custom'
                  )
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  applyOrbitState(
                    {
                      ...orbitTargetRef.current,
                      polar: Math.max(0.32, orbitTargetRef.current.polar - 0.1),
                    },
                    'custom'
                  )
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  applyOrbitState(
                    {
                      ...orbitTargetRef.current,
                      polar: Math.min(1.14, orbitTargetRef.current.polar + 0.1),
                    },
                    'custom'
                  )
                }
              }}
              className={`group flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-lg border transition touch-none select-none ${
                isDraggingPad
                  ? 'cursor-grabbing bg-[#81b64c]/20 border-[#a3d160] ring-1 ring-[#a3d160]/50'
                  : 'cursor-grab bg-[#272522] hover:bg-[#312e2a] border-[#4a4742]'
              }`}
            >
              <div className="relative w-10 h-7 rounded-md bg-[#161513] border border-[#4a4742] flex items-center justify-center overflow-hidden shrink-0">
                <div className="absolute inset-x-1 top-1/2 h-px bg-stone-700/60" />
                <div className="absolute inset-y-1 left-1/2 w-px bg-stone-700/60" />
                <span
                  style={{
                    transform: `translate(${puckX}px, ${puckY}px)`,
                  }}
                  className="w-2.5 h-2.5 rounded-full bg-[#a3d160] shadow-[0_0_8px_#a3d160] transition-transform duration-75"
                />
              </div>
              <div className="leading-tight">
                <div className="text-[11px] font-bold text-stone-100 flex items-center gap-1">
                  <Compass className="w-3 h-3 text-[#a3d160]" />
                  Rotate 3D Pad
                </div>
                <div className="text-[10px] text-stone-400">
                  Drag here to turn or tilt view
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {canConfigurePremoves && (
                <button
                  type="button"
                  data-testid="premove-toggle-button"
                  aria-pressed={premovesEnabled}
                  title="Toggle premoves (queue moves ahead during opponent's turn)"
                  onClick={handleTogglePremoves}
                  className={`min-h-[38px] sm:min-h-[32px] px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer touch-manipulation ${
                    premovesEnabled
                      ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/55 text-rose-200'
                      : 'bg-[#272522] hover:bg-[#32302c] border-[#3d3b38] text-stone-400'
                  }`}
                >
                  {premovesEnabled ? 'Premove: ON' : 'Premove: OFF'}
                </button>
              )}

              {(
                [
                  { id: 'classic', label: 'Classic' },
                  { id: 'top', label: 'Top View' },
                  { id: 'angled', label: 'Side Angle' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePreset(preset.id)}
                  className={`min-h-[38px] sm:min-h-[32px] px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer touch-manipulation ${
                    orbitPreset === preset.id
                      ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#b9e07c]'
                      : 'bg-[#272522] hover:bg-[#32302c] border-[#3d3b38] text-stone-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}

              <div className="inline-flex items-center rounded-lg bg-[#272522] border border-[#3d3b38] overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleZoomStep(-0.1)}
                  aria-label="Zoom out 3D board"
                  title="Zoom out"
                  className="min-h-[38px] sm:min-h-[32px] min-w-[38px] sm:min-w-[32px] px-2 flex items-center justify-center text-stone-300 hover:bg-[#32302c] hover:text-white transition cursor-pointer touch-manipulation"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleZoomStep(0.1)}
                  aria-label="Zoom in 3D board"
                  title="Zoom in"
                  className="min-h-[38px] sm:min-h-[32px] min-w-[38px] sm:min-w-[32px] px-2 flex items-center justify-center text-stone-300 hover:bg-[#32302c] hover:text-white border-l border-[#3d3b38] transition cursor-pointer touch-manipulation"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset 3D view"
                title="Reset 3D view"
                className="inline-flex items-center justify-center gap-1 min-h-[38px] sm:min-h-[32px] px-2.5 py-1.5 sm:py-1 rounded-lg bg-[#272522] hover:bg-[#32302c] border border-[#4a4742] text-[11px] font-bold text-stone-200 transition cursor-pointer touch-manipulation"
              >
                <RotateCcw className="w-3 h-3 text-[#a3d160]" />
                Reset View
              </button>
            </div>
          </div>

          <div className="sr-only" aria-label="3D Board Accessible Controls">
            {displayRanks.map((rank) =>
              displayFiles.map((file) => {
                const sq = `${file}${rank}` as Square
                const piece = chess.get(sq)
                const premoveBadgeNum = premoveToBadgeMap.get(sq)
                return (
                  <button
                    key={sq}
                    type="button"
                    data-square={sq}
                    aria-label={`Square ${sq}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''}`}
                    onClick={() => handleBoardSquareClick(sq)}
                  >
                    {premoveFromSet.has(sq) && <span data-premove-from={sq} />}
                    {premoveBadgeNum !== undefined && (
                      <span
                        data-premove-to={sq}
                        data-premove-badge={premoveBadgeNum}
                        data-premove-badge-square={sq}
                      >
                        {premoveBadgeNum}
                      </span>
                    )}
                    {isPremoveMode && premoveSelectedSq === sq && (
                      <span data-premove-selected={sq} />
                    )}
                    {isPremoveMode && premoveTargets.has(sq) && (
                      <span data-premove-target={sq} />
                    )}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
