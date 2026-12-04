import { createContext, useContext } from 'react'
import type { ConnectedProfiles } from './setup'

export const ProfileContext = createContext<{
  id: string
  storageScope?: string
  prefix: string
  profiles: string[]
  onConnected: (status: ConnectedProfiles) => void
} | null>(null)

export function useProfile() {
  return useContext(ProfileContext)
}

export function useProfilePath() {
  const prefix = useProfile()?.prefix ?? ''
  return (path: string) => (path === '/' && prefix ? prefix : `${prefix}${path}`)
}

export function profileHome(id: string) {
  return `/p/${encodeURIComponent(id)}` as const
}

export function profileLabel(id: string) {
  return id === 'default'
    ? 'Default'
    : id.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
}
