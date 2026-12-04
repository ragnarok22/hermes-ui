import { create } from 'zustand'
import type { ModelSelection } from '@/api/models'
import { useProfile } from '@/api/profile-context'

const slot = (profile?: string, sessionId?: string) => `${profile ?? ''}:${sessionId ?? ''}`

type ModelState = {
  selections: Partial<Record<string, ModelSelection>>
  select: (selection: ModelSelection, sessionId?: string, profile?: string) => void
}

export const useModelSelection = create<ModelState>((set) => ({
  selections: {},
  select: (selection, sessionId, profile) =>
    set((state) => ({
      selections: { ...state.selections, [slot(profile, sessionId)]: selection },
    })),
}))

export function useSelectedModel(sessionId?: string) {
  const profile = useProfile()?.id
  return useModelSelection(
    (state) => state.selections[slot(profile, sessionId)] ?? state.selections[slot(profile)],
  )
}

export function useSelectModel() {
  const profile = useProfile()?.id
  const select = useModelSelection((state) => state.select)
  return (selection: ModelSelection, sessionId?: string) => select(selection, sessionId, profile)
}
