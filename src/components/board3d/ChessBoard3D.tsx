import type { Color, PieceSymbol, Square } from 'chess.js'
import { Compass, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  getBoardTheme,
  getEnvironment,
  getVfxConfig,
} from '../../config/cosmetics'
import type { BoardSurface } from '../../types/game'
import {
  MOVE_INDICATOR_PALETTE,
  relativeLuminance,
} from '../../utils/boardContrast'
import { ChessBoardView, type ChessBoardViewProps } from '../ChessBoardView'
import { useCosmeticsEnvironment } from '../CosmeticsContext'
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

interface SceneHandles {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  envRenderTarget: THREE.WebGLRenderTarget
  hemiLight: THREE.HemisphereLight
  keyLight: THREE.DirectionalLight
  fillLight: THREE.DirectionalLight
  starsPoints: THREE.Points | null
  frameMat: THREE.MeshStandardMaterial
  inlayMat: THREE.MeshStandardMaterial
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
  skinMaterials: SkinMaterials
  envIntensity: number
  tweens: ActiveTween[]
  effects: TransientEffect[]
  pulses: PulseTarget[]
  instanceGeos: THREE.BufferGeometry[]
  instanceMats: THREE.Material[]
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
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
        if (!mesh.userData.sharedPieceGeo) {
          mesh.geometry.dispose()
        }
        if (!mesh.userData.sharedSkinMat) {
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
  } = props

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
  const orbitCurrentRef = useRef<CameraOrbitState>({ ...DEFAULT_ORBIT })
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

  const interaction = useBoardInteraction({
    chess,
    interactive,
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

  const handleClickRef = useRef(handleSquareClick)
  handleClickRef.current = handleSquareClick
  const orientationRef = useRef<Color>(orientation)
  orientationRef.current = orientation
  const selectedSquareRef = useRef<Square | null>(selectedSquare)
  selectedSquareRef.current = selectedSquare
  const interactiveRef = useRef<boolean>(interactive)
  interactiveRef.current = interactive
  const turnRef = useRef<Color>(chess.turn())
  turnRef.current = chess.turn()
  const pieceOwnersRef = useRef<Map<Square, Color>>(new Map())

  const fen = chess.fen()
  const turn: Color = chess.turn()
  const inCheck = chess.inCheck()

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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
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
    container.innerHTML = ''
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = null

    const pmrem = new THREE.PMREMGenerator(renderer)
    const roomEnv = new RoomEnvironment()
    const envRenderTarget = pmrem.fromScene(roomEnv, 0.04)
    scene.environment = envRenderTarget.texture
    roomEnv.dispose()
    pmrem.dispose()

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

    const instanceGeos: THREE.BufferGeometry[] = []
    const instanceMats: THREE.Material[] = []

    const theme = getBoardTheme(boardThemeId)
    const frameMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.frameHex),
      roughness: 0.68,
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
      0.24
    )
    const inlayMat = new THREE.MeshStandardMaterial({
      color: theme.inlayHex ? new THREE.Color(theme.inlayHex) : defaultInlay,
      roughness: 0.45,
      metalness: 0.28,
      envMapIntensity: envCfg.envIntensity,
    })
    instanceMats.push(inlayMat)

    const barNSGeo = new THREE.BoxGeometry(8.3, 0.032, 0.048)
    const barEWGeo = new THREE.BoxGeometry(0.048, 0.032, 8.2)
    const cornerStudGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.038, 20)
    instanceGeos.push(barNSGeo, barEWGeo, cornerStudGeo)
    for (const zPos of [4.13, -4.13]) {
      const m = new THREE.Mesh(barNSGeo, inlayMat)
      m.position.set(0, -0.055, zPos)
      scene.add(m)
    }
    for (const xPos of [4.13, -4.13]) {
      const m = new THREE.Mesh(barEWGeo, inlayMat)
      m.position.set(xPos, -0.055, 0)
      scene.add(m)
    }
    for (const xPos of [4.13, -4.13]) {
      for (const zPos of [4.13, -4.13]) {
        const stud = new THREE.Mesh(cornerStudGeo, inlayMat)
        stud.position.set(xPos, -0.053, zPos)
        scene.add(stud)
      }
    }

    const shadowGeo = new THREE.PlaneGeometry(22, 22)
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.38 })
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
      starsPoints: null,
      frameMat,
      inlayMat,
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
      skinMaterials,
      envIntensity: envCfg.envIntensity,
      tweens: [],
      effects: [],
      pulses: [],
      instanceGeos,
      instanceMats,
    }
    sceneRef.current = handles

    // Pointer raycasting ONLY for piece selection & movement (board canvas never rotates camera!)
    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()
    let hoverDirty = false
    let downX = 0
    let downY = 0
    let pointerActive = false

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
      downX = e.clientX
      downY = e.clientY
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!updateNdc(e)) return
      pointerActive = true
      hoverDirty = true
    }

    const onPointerLeave = () => {
      pointerActive = false
      hoverDirty = false
      hoverMesh.visible = false
      renderer.domElement.style.cursor = 'default'
    }

    const pickSquare = (): Square | null => {
      raycaster.setFromCamera(pointerNdc, camera)
      const pickables: THREE.Object3D[] = [
        ...tiles.map((t) => t.mesh),
        ...piecesGroup.children,
      ]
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
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 14) return
      if (!updateNdc(e)) return
      const sq = pickSquare()
      if (sq) handleClickRef.current(sq)
    }

    renderer.domElement.style.cursor = 'default'
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerleave', onPointerLeave)
    renderer.domElement.addEventListener('pointerup', onPointerUp)

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0]
            if (!entry) return
            const w = Math.max(entry.contentRect.width, 200)
            const h = Math.max(entry.contentRect.height, 200)
            camera.aspect = w / h
            camera.updateProjectionMatrix()
            applySphericalCamera(
              camera,
              orientationRef.current,
              orbitCurrentRef.current
            )
            renderer.setSize(w, h)
          })
        : null
    resizeObserver?.observe(container)

    let rafId = 0
    const reduceMotion = prefersReducedMotion()

    const renderFrame = (nowMs: number) => {
      rafId = window.requestAnimationFrame(renderFrame)
      if (document.hidden) return

      // Smooth spherical camera update driven exclusively by the Dedicated Rotate Pad / Presets
      const cur = orbitCurrentRef.current
      const tgt = orbitTargetRef.current
      const lerpAmt = reduceMotion ? 1 : 0.22
      cur.yawOffset += (tgt.yawOffset - cur.yawOffset) * lerpAmt
      cur.polar += (tgt.polar - cur.polar) * lerpAmt
      cur.zoom += (tgt.zoom - cur.zoom) * lerpAmt
      applySphericalCamera(camera, orientationRef.current, cur)

      // Frame-throttled hover detection with luminance-adaptive highlight
      if (hoverDirty && pointerActive) {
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
          renderer.domElement.style.cursor =
            interactiveRef.current &&
            (owner === turnRef.current || hasSelected)
              ? 'pointer'
              : 'default'
        } else {
          hoverMesh.visible = false
          renderer.domElement.style.cursor = 'default'
        }
      }

      // Active piece move arc tweens
      const activeTweenSquares = new Set<THREE.Group>()
      if (handles.tweens.length > 0) {
        const remaining: ActiveTween[] = []
        for (const tw of handles.tweens) {
          const raw = (nowMs - tw.startMs) / tw.durationMs
          if (raw >= 1) {
            tw.group.position.set(tw.toX, 0, tw.toZ)
          } else {
            const t = 1 - Math.pow(1 - raw, 3)
            tw.group.position.set(
              tw.fromX + (tw.toX - tw.fromX) * t,
              Math.sin(t * Math.PI) * 0.38,
              tw.fromZ + (tw.toZ - tw.fromZ) * t
            )
            activeTweenSquares.add(tw.group)
            remaining.push(tw)
          }
        }
        handles.tweens = remaining
      }

      // Selected piece vertical lift (+0.14)
      for (const [sq, grp] of handles.pieceMap.entries()) {
        if (activeTweenSquares.has(grp)) continue
        const targetY = sq === selectedSquareRef.current ? 0.14 : 0
        if (reduceMotion) {
          grp.position.y = targetY
        } else {
          grp.position.y += (targetY - grp.position.y) * 0.25
        }
      }

      // Capture & Lock-In burst effects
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
            const dt = 0.016
            for (const sp of fx.sparks) {
              sp.vy -= 5.5 * dt
              sp.mesh.position.x += sp.vx * dt
              sp.mesh.position.y = Math.max(0.02, sp.mesh.position.y + sp.vy * dt)
              sp.mesh.position.z += sp.vz * dt
              const ss = 1 - raw * 0.7
              sp.mesh.scale.set(ss, ss, ss)
            }
          }
          remainingFx.push(fx)
        }
        handles.effects = remainingFx
      }

      // Ambient ghost bobbing, VFX pulses, and cosmic star dome rotation
      if (!reduceMotion) {
        const sec = nowMs * 0.001
        for (const p of handles.pulses) {
          if (p.kind === 'bob') {
            p.mesh.position.y = 0.05 + Math.sin(sec * 2.5) * 0.04
          } else {
            const s = p.baseScale * (1 + Math.sin(sec * 4) * 0.06)
            p.mesh.scale.set(s, s, s)
          }
        }
        if (handles.starsPoints) {
          handles.starsPoints.rotation.y += 0.00018
        }
      }

      renderer.render(scene, camera)
    }
    rafId = window.requestAnimationFrame(renderFrame)

    return () => {
      window.cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)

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

      if (handles.starsPoints) {
        scene.remove(handles.starsPoints)
        handles.starsPoints.geometry.dispose()
        ;(handles.starsPoints.material as THREE.Material).dispose()
      }

      for (const geo of instanceGeos) geo.dispose()
      for (const mat of instanceMats) mat.dispose()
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
  }, [activeEnvId])

  // Update board theme surfaces, frame/inlay colors, coordinates, and camera fit live
  useEffect(() => {
    const handles = sceneRef.current
    if (!handles) return

    const theme = getBoardTheme(boardThemeId)
    handles.frameMat.color.set(theme.frameHex)
    const fallbackInlay = new THREE.Color(theme.frameHex).lerp(
      new THREE.Color('#ffffff'),
      0.22
    )
    handles.inlayMat.color.copy(
      theme.inlayHex ? new THREE.Color(theme.inlayHex) : fallbackInlay
    )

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
  }, [resolvedWhiteSkin, resolvedBlackSkin])

  // Rebuild 3D pieces on board position / skin change + animate move & captures
  useEffect(() => {
    const handles = sceneRef.current
    if (!handles) {
      prevBoardRef.current = createBoardSnapshot(chess)
      return
    }

    const prevSnap = prevBoardRef.current
    const currentSnap = createBoardSnapshot(chess)
    prevBoardRef.current = currentSnap

    const newOwners = new Map<Square, Color>()
    for (const [sq, val] of currentSnap.entries()) {
      newOwners.set(sq, val.color)
    }
    pieceOwnersRef.current = newOwners

    const reduceMotion = prefersReducedMotion()
    const now = performance.now()

    // Spawn capture shrink+fade effect if opposing piece was just captured
    if (lastMove && !reduceMotion) {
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

      if (lastMove && lastMove.to === sq && !reduceMotion) {
        const fromPos = squareToWorld(lastMove.from)
        group.position.set(fromPos.x, 0, fromPos.z)
        handles.tweens.push({
          group,
          fromX: fromPos.x,
          fromZ: fromPos.z,
          toX: x,
          toZ: z,
          startMs: now,
          durationMs: 220,
        })
      } else {
        group.position.set(x, 0, z)
      }

      handles.pieceMap.set(sq, group)
      handles.piecesGroup.add(group)
    }
  }, [fen, resolvedWhiteSkin, resolvedBlackSkin, lastMove, chess])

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

    if (lastMove) {
      for (const lmSq of [lastMove.from, lastMove.to]) {
        if (lmSq === selectedSquare) continue
        addFlatPlane(lmSq, '#facc15', 0.42, 0.005, 0.95)
        addRing(lmSq, 0.435, 0.472, '#09090b', 0.65, 0.0055)
        addRing(lmSq, 0.405, 0.438, '#fde047', 0.9, 0.006)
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
  }, [
    fen,
    resolvedWhiteSkin,
    resolvedBlackSkin,
    vfxId,
    selectedSquare,
    legalTargets,
    hintSquares,
    lastMove,
    inCheck,
    turn,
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
    orbitTargetRef.current = { ...next }
    setOrbitUi({ ...next })
    setOrbitPreset(preset)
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
    e.preventDefault()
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

  return (
    <div
      data-board-view="3d"
      data-board-orientation={orientation}
      data-white-skin={resolvedWhiteSkin}
      data-black-skin={resolvedBlackSkin}
      data-board-theme={boardThemeId}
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
              aria-valuenow={Math.round((orbitUi.yawOffset * 180) / Math.PI)}
              tabIndex={0}
              style={{ touchAction: 'none' }}
              onPointerDown={handlePadPointerDown}
              onPointerMove={handlePadPointerMove}
              onPointerUp={handlePadPointerUp}
              onPointerCancel={handlePadPointerUp}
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
                return (
                  <button
                    key={sq}
                    type="button"
                    data-square={sq}
                    aria-label={`Square ${sq}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''}`}
                    onClick={() => handleSquareClick(sq)}
                  />
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
