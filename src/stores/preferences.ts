import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ReasoningMode } from '@/lib/chat-copy'

type Preferences = {
  mode: ReasoningMode
  theme: 'light' | 'dark' | null
  sidebarOpen: boolean
}

type PreferencesState = Preferences & {
  toggleTheme: (dark: boolean) => void
  setSidebarOpen: (open: boolean) => void
  setMode: (mode: ReasoningMode) => void
}

function savedMode(mode: string | undefined): ReasoningMode {
  switch (mode) {
    case 'quick':
    case 'Rápido':
      return 'quick'
    case 'reason':
    case 'Razonar':
      return 'reason'
    default:
      return 'auto'
  }
}

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      mode: 'auto',
      theme: null,
      sidebarOpen: true,
      toggleTheme: (dark) => set({ theme: dark ? 'dark' : 'light' }),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      setMode: (mode) => set({ mode }),
    }),
    {
      name: 'hermes-ui-preferences',
      version: 1,
      migrate: (persisted) => {
        const { mode, ...preferences } = persisted as Partial<Omit<Preferences, 'mode'>> & {
          mode?: string
        }
        return { ...preferences, mode: savedMode(mode) }
      },
      partialize: ({ mode, theme, sidebarOpen }) => ({ mode, theme, sidebarOpen }),
    },
  ),
)
