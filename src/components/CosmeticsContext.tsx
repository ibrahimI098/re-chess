import { createContext, useContext } from 'react'
import type { AmbientMoodId, EnvironmentId } from '../types/game'

export interface CosmeticsContextValue {
  environmentId: EnvironmentId
  ambientMood?: AmbientMoodId
  ambientVisualsEnabled?: boolean
  hasClubPass?: boolean
}

export const CosmeticsContext = createContext<CosmeticsContextValue>({
  environmentId: 'studio',
  ambientMood: 'off',
  ambientVisualsEnabled: true,
  hasClubPass: false,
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
