import type { Color, PieceSymbol } from 'chess.js'
import * as THREE from 'three'
import type { SkinMaterials } from './materials'

/**
 * FIDE / Staunton tournament base radii relative to a 1.0 x 1.0 board square.
 * Keeping bases between 51% (Pawn) and 67% (King) of square width gives every cell
 * generous breathing room while maintaining unmistakable piece hierarchy.
 */
const PIECE_BASE_RADIUS: Record<PieceSymbol, number> = {
  p: 0.255,
  r: 0.295,
  n: 0.295,
  b: 0.29,
  q: 0.32,
  k: 0.335,
}

interface ProfileNode {
  r: number
  y: number
  sharp?: boolean
}

function buildStauntonPedestal(baseR: number, topY: number): ProfileNode[] {
  return [
    { r: 0, y: 0, sharp: true },
    { r: baseR, y: 0, sharp: true },
    // Lower foot torus
    { r: baseR * 1.01, y: topY * 0.16 },
    { r: baseR * 0.96, y: topY * 0.32, sharp: true },
    // Recessed scotia cove
    { r: baseR * 0.86, y: topY * 0.46 },
    { r: baseR * 0.89, y: topY * 0.6, sharp: true },
    // Upper cushion torus
    { r: baseR * 0.84, y: topY * 0.78 },
    // Crisp architectural fillet step before the stem
    { r: baseR * 0.73, y: topY * 0.84, sharp: true },
    { r: baseR * 0.73, y: topY, sharp: true },
  ]
}

const ARCHITECTURAL_PROFILES: Record<PieceSymbol, ProfileNode[]> = {
  p: [
    ...buildStauntonPedestal(PIECE_BASE_RADIUS.p, 0.14),
    { r: 0.16, y: 0.19 },
    { r: 0.115, y: 0.29 },
    { r: 0.092, y: 0.39 },
    { r: 0.098, y: 0.44, sharp: true },
    // Crisp projecting Staunton pawn collar disc
    { r: 0.162, y: 0.46, sharp: true },
    { r: 0.162, y: 0.482, sharp: true },
    { r: 0.105, y: 0.502, sharp: true },
    { r: 0.095, y: 0.535, sharp: true },
    { r: 0, y: 0.535, sharp: true },
  ],
  r: [
    ...buildStauntonPedestal(PIECE_BASE_RADIUS.r, 0.16),
    { r: 0.205, y: 0.2 },
    { r: 0.182, y: 0.34 },
    { r: 0.168, y: 0.5 },
    // Corbelled turret throat & upper flare
    { r: 0.19, y: 0.54, sharp: true },
    { r: 0.19, y: 0.565, sharp: true },
    { r: 0.172, y: 0.58, sharp: true },
    { r: 0.222, y: 0.635, sharp: true },
    // Solid tower parapet wall & recessed inner turret floor
    { r: 0.226, y: 0.71, sharp: true },
    { r: 0.155, y: 0.71, sharp: true },
    { r: 0.155, y: 0.66, sharp: true },
    { r: 0, y: 0.66, sharp: true },
  ],
  n: [
    ...buildStauntonPedestal(PIECE_BASE_RADIUS.n, 0.17),
    { r: 0.205, y: 0.21 },
    { r: 0.19, y: 0.25, sharp: true },
    { r: 0.21, y: 0.268, sharp: true },
    { r: 0.185, y: 0.285, sharp: true },
    { r: 0, y: 0.285, sharp: true },
  ],
  b: [
    ...buildStauntonPedestal(PIECE_BASE_RADIUS.b, 0.16),
    { r: 0.185, y: 0.21 },
    { r: 0.13, y: 0.34 },
    { r: 0.102, y: 0.48 },
    { r: 0.112, y: 0.53, sharp: true },
    // Double Staunton bishop collar (astragal + wide ring)
    { r: 0.182, y: 0.552, sharp: true },
    { r: 0.182, y: 0.576, sharp: true },
    { r: 0.135, y: 0.595, sharp: true },
    { r: 0.158, y: 0.612, sharp: true },
    { r: 0.125, y: 0.63, sharp: true },
    { r: 0, y: 0.63, sharp: true },
  ],
  q: [
    ...buildStauntonPedestal(PIECE_BASE_RADIUS.q, 0.18),
    { r: 0.21, y: 0.23 },
    { r: 0.145, y: 0.39 },
    { r: 0.114, y: 0.58 },
    { r: 0.125, y: 0.65, sharp: true },
    // Ornate double-knop Queen collar
    { r: 0.205, y: 0.675, sharp: true },
    { r: 0.205, y: 0.702, sharp: true },
    { r: 0.145, y: 0.722, sharp: true },
    { r: 0.178, y: 0.742, sharp: true },
    { r: 0.138, y: 0.765, sharp: true },
    // Flared royal coronet goblet
    { r: 0.165, y: 0.85 },
    { r: 0.212, y: 0.955, sharp: true },
    { r: 0.165, y: 0.955, sharp: true },
    { r: 0.15, y: 0.91, sharp: true },
    { r: 0, y: 0.91, sharp: true },
  ],
  k: [
    ...buildStauntonPedestal(PIECE_BASE_RADIUS.k, 0.19),
    { r: 0.225, y: 0.25 },
    { r: 0.155, y: 0.42 },
    { r: 0.122, y: 0.63 },
    { r: 0.135, y: 0.7, sharp: true },
    // Triple-moulded Imperial King collar
    { r: 0.222, y: 0.728, sharp: true },
    { r: 0.222, y: 0.756, sharp: true },
    { r: 0.155, y: 0.778, sharp: true },
    { r: 0.192, y: 0.798, sharp: true },
    { r: 0.148, y: 0.82, sharp: true },
    // Tall flared Imperial King crown
    { r: 0.175, y: 0.92 },
    { r: 0.226, y: 1.04, sharp: true },
    { r: 0.195, y: 1.055, sharp: true },
    { r: 0, y: 1.055, sharp: true },
  ],
}

const latheCache = new Map<string, THREE.LatheGeometry>()

/**
 * Piecewise lathe builder that preserves crisp Staunton fillets at `sharp` nodes
 * while smoothly interpolating curved balusters/coves between non-sharp nodes.
 */
function getOrCreateArchitecturalLathe(
  key: string,
  nodes: ReadonlyArray<ProfileNode>
): THREE.LatheGeometry {
  const cached = latheCache.get(key)
  if (cached) return cached

  const pts: THREE.Vector2[] = []
  let i = 0
  while (i < nodes.length) {
    const cur = nodes[i]
    if (cur.sharp || i === nodes.length - 1) {
      pts.push(new THREE.Vector2(Math.max(0, cur.r), cur.y))
      i++
      continue
    }
    // Collect smooth span from previous node through consecutive smooth nodes to next sharp/end node
    const startIdx = Math.max(0, i - 1)
    let endIdx = i + 1
    while (endIdx < nodes.length - 1 && !nodes[endIdx].sharp) {
      endIdx++
    }
    const spanNodes = nodes.slice(startIdx, endIdx + 1)
    const curve = new THREE.SplineCurve(
      spanNodes.map((n) => new THREE.Vector2(n.r, n.y))
    )
    const sampled = curve.getPoints(14)
    // Skip index 0 if already pushed from startIdx
    const startSample = pts.length > 0 ? 1 : 0
    for (let s = startSample; s < sampled.length; s++) {
      pts.push(
        new THREE.Vector2(Math.max(0, sampled[s].x), Math.max(0, sampled[s].y))
      )
    }
    i = endIdx + 1
  }

  const geo = new THREE.LatheGeometry(pts, 72)
  geo.computeVertexNormals()
  latheCache.set(key, geo)
  return geo
}

/**
 * Builds a Bishop mitre with the authentic diagonal Staunton mitre slot (notch)
 * carved directly into the 3D surface so the silhouette is unmistakable from close-up.
 */
function buildSlottedBishopMitre(): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [
    [0, 0.63],
    [0.125, 0.63],
    [0.168, 0.68],
    [0.184, 0.75],
    [0.166, 0.83],
    [0.122, 0.9],
    [0.062, 0.945],
    [0, 0.96],
  ]
  const curve = new THREE.SplineCurve(
    profile.map(([r, y]) => new THREE.Vector2(r, y))
  )
  const pts = curve.getPoints(36)
  const geo = new THREE.LatheGeometry(pts, 72)

  // Carve the iconic diagonal Staunton mitre cleft on the +X / +Y side
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (x > 0.02 && y > 0.72 && y < 0.91) {
      // Diagonal plane: y_plane = 0.77 + 0.45 * x
      const distFromCut = Math.abs(y - (0.765 + 0.42 * x))
      const slotHalfWidth = 0.022
      if (distFromCut < slotHalfWidth) {
        const depthFactor = 1 - Math.pow(distFromCut / slotHalfWidth, 2)
        const pull = 1 - 0.36 * depthFactor
        pos.setX(i, x * pull)
        pos.setZ(i, z * (1 - 0.14 * depthFactor))
      }
    }
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a curved 3D castle turret merlon (crenelation arc) for the Rook's parapet.
 */
function buildCurvedRookMerlon(): THREE.BufferGeometry {
  const outerR = 0.226
  const innerR = 0.158
  const height = 0.082
  const arc = Math.PI * 0.19
  const radialSegs = 12

  const shape = new THREE.Shape()
  for (let i = 0; i <= radialSegs; i++) {
    const a = -arc / 2 + (arc * i) / radialSegs
    const x = Math.cos(a) * outerR
    const y = Math.sin(a) * outerR
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  for (let i = radialSegs; i >= 0; i--) {
    const a = -arc / 2 + (arc * i) / radialSegs
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR)
  }
  shape.closePath()

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSize: 0.006,
    bevelThickness: 0.008,
    bevelSegments: 2,
  })
  geo.rotateX(-Math.PI / 2)
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a true 3D organic Championship Staunton Knight head & arched muscular neck
 * via multi-slice anatomical lofting (chest -> arched neck -> poll/brow -> cheekbones -> tapered muzzle),
 * eliminating the flat 2D extruded slab look.
 */
function buildSculptedKnightHead(): THREE.BufferGeometry {
  interface SliceSpec {
    cx: number
    cy: number
    tilt: number
    rx: number
    rz: number
    jawPinch?: number
  }

  // Spine goes from pedestal top (y=0) up the arched neck, curving forward (+X) into the downward-angled horse muzzle
  const slices: SliceSpec[] = [
    { cx: 0.0, cy: 0.0, tilt: 0.0, rx: 0.182, rz: 0.178 },
    { cx: -0.015, cy: 0.07, tilt: -0.08, rx: 0.168, rz: 0.155 },
    { cx: -0.032, cy: 0.15, tilt: -0.14, rx: 0.155, rz: 0.138 },
    { cx: -0.038, cy: 0.24, tilt: -0.1, rx: 0.148, rz: 0.128 },
    { cx: -0.025, cy: 0.33, tilt: 0.08, rx: 0.146, rz: 0.124 },
    { cx: 0.005, cy: 0.41, tilt: 0.35, rx: 0.142, rz: 0.122 },
    // Poll & broad forehead / cheekbones
    { cx: 0.045, cy: 0.47, tilt: 0.72, rx: 0.132, rz: 0.126 },
    { cx: 0.095, cy: 0.495, tilt: 1.15, rx: 0.122, rz: 0.118 },
    // Bridge of nose & jawline taper forward (+X) and slightly down
    { cx: 0.15, cy: 0.475, tilt: 1.65, rx: 0.104, rz: 0.096, jawPinch: 0.18 },
    { cx: 0.205, cy: 0.435, tilt: 1.92, rx: 0.086, rz: 0.078, jawPinch: 0.25 },
    // Flared Staunton nostrils & muzzle tip
    { cx: 0.248, cy: 0.395, tilt: 2.04, rx: 0.078, rz: 0.074, jawPinch: 0.15 },
    { cx: 0.268, cy: 0.372, tilt: 2.08, rx: 0.048, rz: 0.046 },
    { cx: 0.276, cy: 0.362, tilt: 2.08, rx: 0.004, rz: 0.004 },
  ]

  const ringSegs = 32
  const positions: number[] = []
  const indices: number[] = []

  for (let s = 0; s < slices.length; s++) {
    const sl = slices[s]
    const cosT = Math.cos(sl.tilt)
    const sinT = Math.sin(sl.tilt)

    for (let j = 0; j <= ringSegs; j++) {
      const theta = (j / ringSegs) * Math.PI * 2
      const cosA = Math.cos(theta)
      const sinA = Math.sin(theta)

      // Anatomical sculpting: slightly narrower under-jaw, muscular cheek swell on sides
      let localX = cosA * sl.rx
      let localZ = sinA * sl.rz
      if (sl.jawPinch && cosA < 0) {
        localZ *= 1 - sl.jawPinch * Math.abs(cosA)
      }
      // Subtle cheek definition around slices 5..7
      if (s >= 5 && s <= 7) {
        localZ *= 1 + 0.08 * Math.pow(Math.abs(sinA), 2)
      }

      const wx = sl.cx + localX * cosT
      const wy = sl.cy - localX * sinT
      const wz = localZ
      positions.push(wx, wy, wz)
    }
  }

  const stride = ringSegs + 1
  for (let s = 0; s < slices.length - 1; s++) {
    for (let j = 0; j < ringSegs; j++) {
      const a = s * stride + j
      const b = (s + 1) * stride + j
      const c = (s + 1) * stride + (j + 1)
      const d = s * stride + (j + 1)
      indices.push(a, b, d)
      indices.push(b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a flared Maltese / Formée cross for the King's finial.
 */
function buildMalteseCross(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  const wInner = 0.022
  const wOuter = 0.044
  const armH = 0.105
  const armW = 0.088

  shape.moveTo(-wInner, wInner)
  // Top arm
  shape.lineTo(-wOuter, armH)
  shape.lineTo(wOuter, armH)
  shape.lineTo(wInner, wInner)
  // Right arm
  shape.lineTo(armW, wOuter)
  shape.lineTo(armW, -wOuter)
  shape.lineTo(wInner, -wInner)
  // Bottom stem
  shape.lineTo(wOuter * 0.95, -armH * 1.05)
  shape.lineTo(-wOuter * 0.95, -armH * 1.05)
  shape.lineTo(-wInner, -wInner)
  // Left arm
  shape.lineTo(-armW, -wOuter)
  shape.lineTo(-armW, wOuter)
  shape.closePath()

  const depth = 0.036
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.006,
    bevelThickness: 0.008,
    bevelSegments: 3,
  })
  geo.translate(0, 0, -depth / 2)
  geo.computeVertexNormals()
  return geo
}

interface SharedPieceGeos {
  plinthPads: Record<PieceSymbol, THREE.CylinderGeometry>
  lowerRings: Record<PieceSymbol, THREE.TorusGeometry>
  collarRings: Record<PieceSymbol, THREE.TorusGeometry>
  pawnHead: THREE.SphereGeometry
  rookMerlon: THREE.BufferGeometry
  rookMasonryRing: THREE.TorusGeometry
  bishopMitre: THREE.BufferGeometry
  bishopFinialNeck: THREE.TorusGeometry
  bishopTip: THREE.SphereGeometry
  queenDome: THREE.SphereGeometry
  queenSpire: THREE.ConeGeometry
  queenCrownPearl: THREE.SphereGeometry
  queenTopBall: THREE.SphereGeometry
  kingDome: THREE.SphereGeometry
  kingRimBead: THREE.SphereGeometry
  kingCross: THREE.BufferGeometry
  kingBoss: THREE.SphereGeometry
  knightHead: THREE.BufferGeometry
  knightEar: THREE.ConeGeometry
  knightManeLock: THREE.SphereGeometry
  knightEye: THREE.SphereGeometry
  knightNostril: THREE.SphereGeometry
}

let cachedGeos: SharedPieceGeos | null = null

function getSharedGeos(): SharedPieceGeos {
  if (cachedGeos) return cachedGeos

  const pieces: PieceSymbol[] = ['p', 'r', 'n', 'b', 'q', 'k']
  const plinthPads = {} as Record<PieceSymbol, THREE.CylinderGeometry>
  const lowerRings = {} as Record<PieceSymbol, THREE.TorusGeometry>
  const collarRings = {} as Record<PieceSymbol, THREE.TorusGeometry>

  const collarRadii: Record<PieceSymbol, number> = {
    p: 0.162,
    r: 0.19,
    n: 0.208,
    b: 0.182,
    q: 0.205,
    k: 0.222,
  }

  for (const p of pieces) {
    const r = PIECE_BASE_RADIUS[p]
    plinthPads[p] = new THREE.CylinderGeometry(r + 0.014, r + 0.022, 0.024, 48)
    lowerRings[p] = new THREE.TorusGeometry(r * 0.85, 0.011, 14, 48)
    collarRings[p] = new THREE.TorusGeometry(collarRadii[p], 0.013, 14, 48)
  }

  const knightEar = new THREE.ConeGeometry(0.036, 0.125, 16)
  knightEar.scale(1.0, 1.0, 0.62)

  const knightManeLock = new THREE.SphereGeometry(0.044, 14, 12)
  knightManeLock.scale(1.25, 0.72, 0.52)

  cachedGeos = {
    plinthPads,
    lowerRings,
    collarRings,
    pawnHead: new THREE.SphereGeometry(0.142, 36, 28),
    rookMerlon: buildCurvedRookMerlon(),
    rookMasonryRing: new THREE.TorusGeometry(0.176, 0.008, 12, 44),
    bishopMitre: buildSlottedBishopMitre(),
    bishopFinialNeck: new THREE.TorusGeometry(0.036, 0.01, 12, 32),
    bishopTip: new THREE.SphereGeometry(0.046, 22, 18),
    queenDome: new THREE.SphereGeometry(0.148, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.55),
    queenSpire: new THREE.ConeGeometry(0.026, 0.095, 14),
    queenCrownPearl: new THREE.SphereGeometry(0.022, 16, 14),
    queenTopBall: new THREE.SphereGeometry(0.046, 22, 18),
    kingDome: new THREE.SphereGeometry(0.172, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.48),
    kingRimBead: new THREE.SphereGeometry(0.019, 12, 10),
    kingCross: buildMalteseCross(),
    kingBoss: new THREE.SphereGeometry(0.026, 16, 14),
    knightHead: buildSculptedKnightHead(),
    knightEar,
    knightManeLock,
    knightEye: new THREE.SphereGeometry(0.02, 14, 12),
    knightNostril: new THREE.SphereGeometry(0.014, 12, 10),
  }
  return cachedGeos
}

function makePieceMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  ghost: boolean
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = !ghost
  mesh.receiveShadow = !ghost
  return mesh
}

/**
 * Constructs a high-detail Championship Staunton 3D chess piece with FIDE square-to-base
 * proportions, crisp architectural mouldings, slotted Bishop mitre, 6 curved Rook merlons,
 * 10-spire Queen coronet, Maltese King cross, and a true 3D sculpted Knight head & mane.
 */
export function buildPieceGroup(
  type: PieceSymbol,
  color: Color,
  materials: SkinMaterials,
  options?: { ghost?: boolean }
): THREE.Group {
  const ghost = Boolean(options?.ghost)
  const mainMat = ghost
    ? color === 'w'
      ? materials.ghostWhite
      : materials.ghostBlack
    : color === 'w'
      ? materials.white
      : materials.black
  const detailMat = ghost
    ? mainMat
    : color === 'w'
      ? materials.whiteDetail
      : materials.blackDetail

  const geos = getSharedGeos()
  const group = new THREE.Group()

  // Proportioned high-contrast base plinth ring (tailored per piece type so cells breathe)
  if (!ghost) {
    const plinthMat =
      color === 'w' ? materials.whitePlinth : materials.blackPlinth
    const pad = makePieceMesh(geos.plinthPads[type], plinthMat, false)
    pad.position.y = 0.012
    group.add(pad)
  }

  const baseLift = ghost ? 0 : 0.022

  // Crisp turned architectural pedestal & body
  const bodyGeo = getOrCreateArchitecturalLathe(
    `staunton-${type}`,
    ARCHITECTURAL_PROFILES[type]
  )
  const bodyMesh = makePieceMesh(bodyGeo, mainMat, ghost)
  bodyMesh.position.y = baseLift
  group.add(bodyMesh)

  // Pedestal accent moulding ring
  const lowerRingY: Record<PieceSymbol, number> = {
    p: 0.085,
    r: 0.098,
    n: 0.104,
    b: 0.098,
    q: 0.11,
    k: 0.116,
  }
  const lowerRing = makePieceMesh(geos.lowerRings[type], detailMat, ghost)
  lowerRing.rotation.x = Math.PI / 2
  lowerRing.position.y = baseLift + lowerRingY[type]
  group.add(lowerRing)

  // Upper collar accent ring
  const upperCollarY: Record<PieceSymbol, number> = {
    p: 0.471,
    r: 0.552,
    n: 0.268,
    b: 0.564,
    q: 0.688,
    k: 0.742,
  }
  const upperRing = makePieceMesh(geos.collarRings[type], detailMat, ghost)
  upperRing.rotation.x = Math.PI / 2
  upperRing.position.y = baseLift + upperCollarY[type]
  group.add(upperRing)

  if (type === 'p') {
    const head = makePieceMesh(geos.pawnHead, mainMat, ghost)
    head.position.y = baseLift + 0.645
    group.add(head)
  } else if (type === 'r') {
    // Mid-tower masonry ring
    const masonry = makePieceMesh(geos.rookMasonryRing, detailMat, ghost)
    masonry.rotation.x = Math.PI / 2
    masonry.position.y = baseLift + 0.39
    group.add(masonry)

    // 6 curved cylindrical battlements around the circular turret
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI * 2) / 6
      const merlon = makePieceMesh(geos.rookMerlon, mainMat, ghost)
      merlon.position.y = baseLift + 0.705
      merlon.rotation.y = angle
      group.add(merlon)
    }
  } else if (type === 'b') {
    const mitre = makePieceMesh(geos.bishopMitre, mainMat, ghost)
    mitre.position.y = baseLift
    // Orient diagonal mitre cleft at classic 35-degree angle for rich close-up silhouette
    mitre.rotation.y = color === 'w' ? Math.PI * 0.22 : -Math.PI * 0.78
    group.add(mitre)

    const finialNeck = makePieceMesh(geos.bishopFinialNeck, detailMat, ghost)
    finialNeck.rotation.x = Math.PI / 2
    finialNeck.position.y = baseLift + 0.96
    group.add(finialNeck)

    const tip = makePieceMesh(geos.bishopTip, detailMat, ghost)
    tip.position.y = baseLift + 1.0
    group.add(tip)
  } else if (type === 'q') {
    // Contrasting inner royal coronet dome
    const dome = makePieceMesh(geos.queenDome, detailMat, ghost)
    dome.position.y = baseLift + 0.91
    group.add(dome)

    // 10 sculpted flared crown spires tipped with pearls
    const spireCount = 10
    for (let i = 0; i < spireCount; i++) {
      const angle = (i * Math.PI * 2) / spireCount
      const cosA = Math.cos(angle)
      const sinA = Math.sin(angle)

      const spire = makePieceMesh(geos.queenSpire, mainMat, ghost)
      spire.position.set(cosA * 0.196, baseLift + 0.985, sinA * 0.196)
      // Flare each spire slightly outward from the center
      spire.rotation.z = -cosA * 0.22
      spire.rotation.x = sinA * 0.22
      group.add(spire)

      const pearl = makePieceMesh(geos.queenCrownPearl, detailMat, ghost)
      pearl.position.set(cosA * 0.208, baseLift + 1.035, sinA * 0.208)
      group.add(pearl)
    }

    const topOrb = makePieceMesh(geos.queenTopBall, mainMat, ghost)
    topOrb.position.y = baseLift + 1.088
    group.add(topOrb)
  } else if (type === 'k') {
    // Contrasting imperial cushion dome inside the crown rim
    const dome = makePieceMesh(geos.kingDome, detailMat, ghost)
    dome.position.y = baseLift + 1.01
    group.add(dome)

    // 12 imperial crown rim beads
    const beadCount = 12
    for (let i = 0; i < beadCount; i++) {
      const angle = (i * Math.PI * 2) / beadCount
      const bead = makePieceMesh(geos.kingRimBead, detailMat, ghost)
      bead.position.set(
        Math.cos(angle) * 0.212,
        baseLift + 1.055,
        Math.sin(angle) * 0.212
      )
      group.add(bead)
    }

    // Flared Maltese Cross finial + central boss medallion
    const cross = makePieceMesh(geos.kingCross, detailMat, ghost)
    cross.position.y = baseLift + 1.255
    group.add(cross)

    const boss = makePieceMesh(geos.kingBoss, mainMat, ghost)
    boss.position.y = baseLift + 1.255
    group.add(boss)
  } else if (type === 'n') {
    const headBaseY = baseLift + 0.275
    const head = makePieceMesh(geos.knightHead, mainMat, ghost)
    head.position.y = headBaseY
    group.add(head)

    // Paired 3D sculpted pointed horse ears angled forward on the poll
    for (const side of [-1, 1] as const) {
      const ear = makePieceMesh(geos.knightEar, mainMat, ghost)
      ear.position.set(0.035, headBaseY + 0.565, side * 0.068)
      ear.rotation.z = -0.28
      ear.rotation.x = side * 0.16
      group.add(ear)

      // Gleaming recessed eyes on left & right temples
      const eye = makePieceMesh(geos.knightEye, detailMat, ghost)
      eye.position.set(0.108, headBaseY + 0.468, side * 0.104)
      group.add(eye)

      // Sculpted nostril accents at the flared muzzle
      const nostril = makePieceMesh(geos.knightNostril, detailMat, ghost)
      nostril.position.set(0.246, headBaseY + 0.398, side * 0.056)
      group.add(nostril)
    }

    // Carved 3D scalloped flowing mane (7 overlapping crest locks down the arched neck spine)
    const maneSpine: ReadonlyArray<[number, number, number]> = [
      [-0.01, 0.525, 0.85],
      [-0.075, 0.495, 0.95],
      [-0.128, 0.44, 1.04],
      [-0.162, 0.365, 1.08],
      [-0.175, 0.28, 1.05],
      [-0.172, 0.195, 0.98],
      [-0.162, 0.115, 0.88],
    ]
    for (let i = 0; i < maneSpine.length; i++) {
      const [mx, my, mScale] = maneSpine[i]
      const lock = makePieceMesh(geos.knightManeLock, detailMat, ghost)
      lock.position.set(mx, headBaseY + my, 0)
      lock.rotation.z = 0.45 - i * 0.11
      lock.scale.setScalar(mScale)
      group.add(lock)
    }

    group.rotation.y = color === 'w' ? Math.PI / 2 : -Math.PI / 2
  }

  return group
}
