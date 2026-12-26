import { createContext, useContext } from 'react'
import type { EnvironmentId } from '../types/game'

export const CosmeticsContext = createContext<{ environmentId: EnvironmentId }>({
  environmentId: 'studio',
})

export function useCosmeticsEnvironment(): EnvironmentId {
  return useContext(CosmeticsContext).environmentId
}
