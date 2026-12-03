import { create } from 'zustand'
import type { ModelSelection } from '@/api/models'

const defaultSlot = ''

type ModelState = {
  selections: Partial<Record<string, ModelSelection>>
  select: (selection: ModelSelection, sessionId?: string) => void
}

export const useModelSelection = create<ModelState>((set) => ({
  selections: {},
  select: (selection, sessionId) =>
    set((state) => ({
      selections: { ...state.selections, [sessionId ?? defaultSlot]: selection },
    })),
}))

export function useSelectedModel(sessionId?: string) {
  return useModelSelection(
    (state) => state.selections[sessionId ?? defaultSlot] ?? state.selections[defaultSlot],
  )
}
