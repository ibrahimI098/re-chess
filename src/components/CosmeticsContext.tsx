import { createContext, useContext } from 'react'
import type { AmbientMoodId, EnvironmentId } from '../types/game'

export interface CosmeticsContextValue {
  environmentId: EnvironmentId
  ambientMood?: AmbientMoodId
  ambientVisualsEnabled?: boolean
  hasClubPass?: boolean
  premovesEnabled?: boolean
  onSetPremovesEnabled?: (enabled: boolean) => void
}

export const CosmeticsContext = createContext<CosmeticsContextValue>({
  environmentId: 'studio',
  ambientMood: 'off',
  ambientVisualsEnabled: true,
  hasClubPass: false,
  premovesEnabled: true,
})

export function useCosmeticsEnvironment(): EnvironmentId {
  return useContext(CosmeticsContext).environmentId
}

export function useCosmeticsAmbientMood(): AmbientMoodId {
  return useContext(CosmeticsContext).ambientMood ?? 'off'
}

export function useCosmeticsAmbientVisuals(): boolean {
  return useContext(CosmeticsContext).ambientVisualsEnabled ?? true
}

export function useHasClubPass(): boolean {
  return useContext(CosmeticsContext).hasClubPass ?? false
}

export function usePremovesEnabled(): boolean {
  return useContext(CosmeticsContext).premovesEnabled ?? true
}

export function useSetPremovesEnabled(): ((enabled: boolean) => void) | undefined {
  return useContext(CosmeticsContext).onSetPremovesEnabled
}
