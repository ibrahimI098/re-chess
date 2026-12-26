import { createContext, useContext } from 'react'
import type { AmbientMoodId, EnvironmentId } from '../types/game'

export interface CosmeticsContextValue {
  environmentId: EnvironmentId
  ambientMood?: AmbientMoodId
  ambientVisualsEnabled?: boolean
}

export const CosmeticsContext = createContext<CosmeticsContextValue>({
  environmentId: 'studio',
  ambientMood: 'off',
  ambientVisualsEnabled: true,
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
