import * as THREE from 'three'
import { getPieceSkin } from '../../config/cosmetics'
import type { PieceSkinId } from '../../types/game'

export interface SkinMaterials {
  white: THREE.MeshPhysicalMaterial
  black: THREE.MeshPhysicalMaterial
  whiteDetail: THREE.MeshPhysicalMaterial
  blackDetail: THREE.MeshPhysicalMaterial
  whitePlinth: THREE.MeshStandardMaterial
  blackPlinth: THREE.MeshStandardMaterial
  ghostWhite: THREE.MeshPhysicalMaterial
  ghostBlack: THREE.MeshPhysicalMaterial
  setEnvIntensity: (intensity: number) => void
  dispose: () => void
}

const WARM_WOOD_IVORY_SKINS = new Set<PieceSkinId>([
  'dubrovnik',
  'ebony-boxwood',
  'carved-ivory',
  'rosewood',
])

function resolvePlinthHex(skinId: PieceSkinId, side: 'w' | 'b'): string {
  if (skinId === 'newspaper-ink') {
    return side === 'w' ? '#111111' : '#f4f4f0'
  }
  if (WARM_WOOD_IVORY_SKINS.has(skinId)) {
    return side === 'w' ? '#1c1410' : '#ece3d0'
  }
  return side === 'w' ? '#18181b' : '#e2e8f0'
}

/**
 * Builds glare-free satin PBR materials supporting independent White & Black player skins
 * (so each player sees their own pieces in their skin and the opponent's pieces in the
 * opponent's chosen skin) with guaranteed luminance separation and contrasting plinth rings.
 */
export function createDualSkinMaterials(
  whiteSkinId: PieceSkinId,
  blackSkinId: PieceSkinId,
  envIntensity = 0.16
): SkinMaterials {
  const whiteSkin = getPieceSkin(whiteSkinId)
  const blackSkin = getPieceSkin(blackSkinId)

  // Matte architectural/print skins damp environment reflections so they never look plasticky
  const whiteEnvScale = whiteSkin.pbrWhite.roughness >= 0.82 ? 0.55 : 1
  const blackEnvScale = blackSkin.pbrBlack.roughness >= 0.8 ? 0.5 : 0.85

  const white = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(whiteSkin.whiteFill),
    roughness: Math.max(0.36, whiteSkin.pbrWhite.roughness),
    metalness: whiteSkin.pbrWhite.metalness,
    clearcoat: Math.min(0.18, whiteSkin.pbrWhite.clearcoat ?? 0),
    emissive: new THREE.Color(whiteSkin.whiteStroke),
    emissiveIntensity: Math.min(0.08, whiteSkin.pbrWhite.emissiveIntensity ?? 0),
    transmission: whiteSkin.pbrWhite.transmission ?? 0,
    thickness: whiteSkin.pbrWhite.thickness ?? 0,
    ior: whiteSkin.pbrWhite.ior ?? 1.45,
    iridescence: whiteSkin.pbrWhite.iridescence ?? 0,
    envMapIntensity: envIntensity * whiteEnvScale,
  })

  const black = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(blackSkin.blackFill),
    roughness: Math.max(0.38, blackSkin.pbrBlack.roughness),
    metalness: Math.min(0.45, blackSkin.pbrBlack.metalness),
    clearcoat: Math.min(0.18, blackSkin.pbrBlack.clearcoat ?? 0),
    emissive: new THREE.Color(blackSkin.blackFill),
    emissiveIntensity: 0.04,
    transmission: Math.min(0.18, blackSkin.pbrBlack.transmission ?? 0),
    thickness: blackSkin.pbrBlack.thickness ?? 0,
    ior: blackSkin.pbrBlack.ior ?? 1.45,
    iridescence: blackSkin.pbrBlack.iridescence ?? 0,
    envMapIntensity: envIntensity * blackEnvScale,
  })

  const whiteDetail = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(
      whiteSkinId === 'bauhaus' ? whiteSkin.whiteDetail : whiteSkin.whiteStroke
    ),
    roughness: whiteSkin.pbrWhite.roughness >= 0.82 ? 0.72 : 0.45,
    metalness: Math.min(0.5, whiteSkin.pbrWhite.metalness),
    clearcoat: whiteSkin.pbrWhite.roughness >= 0.82 ? 0 : 0.1,
    envMapIntensity: envIntensity * whiteEnvScale,
  })

  const blackDetail = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(
      blackSkinId === 'bauhaus' ? blackSkin.blackDetail : blackSkin.blackStroke
    ),
    roughness: blackSkin.pbrBlack.roughness >= 0.8 ? 0.7 : 0.42,
    metalness: Math.min(0.5, blackSkin.pbrBlack.metalness),
    clearcoat: blackSkin.pbrBlack.roughness >= 0.8 ? 0 : 0.1,
    emissive: new THREE.Color(
      blackSkinId === 'bauhaus' ? blackSkin.blackDetail : blackSkin.blackStroke
    ),
    emissiveIntensity: blackSkin.pbrBlack.roughness >= 0.8 ? 0.08 : 0.12,
    envMapIntensity: envIntensity * blackEnvScale,
  })

  // Dark base ring under White pieces so White pops cleanly off bright/light squares
  const whitePlinth = new THREE.MeshStandardMaterial({
    color: new THREE.Color(resolvePlinthHex(whiteSkinId, 'w')),
    roughness: 0.9,
    metalness: 0.05,
  })

  // Light ivory/silver base ring under Black pieces so Black pops cleanly off dark squares
  const blackPlinth = new THREE.MeshStandardMaterial({
    color: new THREE.Color(resolvePlinthHex(blackSkinId, 'b')),
    roughness: 0.65,
    metalness: 0.08,
  })

  const ghostWhite = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#7dd3fc'),
    transparent: true,
    opacity: 0.62,
    emissive: new THREE.Color('#0284c7'),
    emissiveIntensity: 0.36,
    depthWrite: false,
    roughness: 0.35,
  })

  const ghostBlack = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f9a8d4'),
    transparent: true,
    opacity: 0.62,
    emissive: new THREE.Color('#db2777'),
    emissiveIntensity: 0.36,
    depthWrite: false,
    roughness: 0.35,
  })

  return {
    white,
    black,
    whiteDetail,
    blackDetail,
    whitePlinth,
    blackPlinth,
    ghostWhite,
    ghostBlack,
    setEnvIntensity: (intensity: number) => {
      white.envMapIntensity = intensity * whiteEnvScale
      black.envMapIntensity = intensity * blackEnvScale
      whiteDetail.envMapIntensity = intensity * whiteEnvScale
      blackDetail.envMapIntensity = intensity * blackEnvScale
    },
    dispose: () => {
      white.dispose()
      black.dispose()
      whiteDetail.dispose()
      blackDetail.dispose()
      whitePlinth.dispose()
      blackPlinth.dispose()
      ghostWhite.dispose()
      ghostBlack.dispose()
    },
  }
}

export function createSkinMaterials(
  skinId: PieceSkinId,
  envIntensity = 0.16
): SkinMaterials {
  return createDualSkinMaterials(skinId, skinId, envIntensity)
}
