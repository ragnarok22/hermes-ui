import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useOutletContext,
  useParams,
} from 'react-router-dom'
import { ProfileContext, profileHome } from '@/api/profile-context'
import { setupStatusKey, useSetupStatus, type ConnectedProfiles } from '@/api/setup'
import { AppLayout } from '@/components/app-layout'
import { AppUpdateNotice } from '@/components/app-update-notice'
import { SetupPage } from '@/pages/setup'
import { EmptyPage } from '@/components/page-content'
import { RequestState } from '@/components/request-state'
import { Button } from '@/components/ui/button'
import { RunsContext, useRunController } from '@/hooks/use-hermes-runs'
import { appUpdates, isDeferredAssetError } from '@/lib/app-updates'
import { Conversation, NewChat } from '@/lib/deferred-chat'

const DiagnosticsPage = lazy(() =>
  import('@/pages/diagnostics').then(({ DiagnosticsPage }) => ({ default: DiagnosticsPage })),
)
const MemoryPage = lazy(() =>
  import('@/pages/memory').then(({ MemoryPage }) => ({ default: MemoryPage })),
)
const SkillsPage = lazy(() =>
  import('@/pages/skills').then(({ SkillsPage }) => ({ default: SkillsPage })),
)
const TasksPage = lazy(() =>
  import('@/pages/tasks').then(({ TasksPage }) => ({ default: TasksPage })),
)

class DeferredPageBoundary extends Component<
  { children: ReactNode },
  { failed: boolean; assetFailed: boolean }
> {
  state = { failed: false, assetFailed: false }

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, assetFailed: isDeferredAssetError(error) }
  }

  componentDidCatch(error: unknown) {
    appUpdates.reportDeferredAssetError(error)
  }

  render() {
    const { failed, assetFailed } = this.state
    const fallback = (
      <div className="mx-auto mt-14 w-full max-w-3xl px-4 pt-4 sm:px-6">
        <RequestState
          loading={!failed}
          error={failed ? new Error('Could not load this page.') : null}
        />
        {assetFailed && (
          <Button type="button" variant="outline" size="sm" onClick={appUpdates.showNotice}>
            Show recovery options
          </Button>
        )}
      </div>
    )

    return failed ? fallback : <Suspense fallback={fallback}>{this.props.children}</Suspense>
  }
}

function DeferredPages() {
  const { pathname } = useLocation()
  const context = useOutletContext()

  return (
    <DeferredPageBoundary key={pathname}>
      <Outlet context={context} />
    </DeferredPageBoundary>
  )
}

const profilePreference = 'hermes-ui:last-profile'

function lastProfile(profiles: string[]) {
  try {
    const id = localStorage.getItem(profilePreference)
    if (id && profiles.includes(id)) return id
  } catch {
    // A blocked preference must not prevent access to a profile.
  }
}

function ProfileRuns() {
  const runs = useRunController()
  return (
    <RunsContext value={runs}>
      <AppLayout />
    </RunsContext>
  )
}

function ProfileWorkspace({
  id,
  prefix,
  status,
}: {
  id: string
  prefix: string
  status: ConnectedProfiles
}) {
  const appQuery = useQueryClient()
  const [profileQuery] = useState(
    () => new QueryClient({ defaultOptions: appQuery.getDefaultOptions() }),
  )

  useEffect(() => {
    try {
      localStorage.setItem(profilePreference, id)
    } catch {
      // The current profile is still represented by the route.
    }
  }, [id])

  return (
    <ProfileContext
      value={{
        id,
        prefix,
        profiles: status.profiles,
        storageScope: id === status.legacyProfile ? undefined : id,
        onConnected: (connected) => appQuery.setQueryData(setupStatusKey, connected),
      }}
    >
      <QueryClientProvider client={profileQuery}>
        <ProfileRuns />
      </QueryClientProvider>
    </ProfileContext>
  )
}

function ProfileRoute() {
  const { profile } = useParams()
  const location = useLocation()
  const status = useSetupStatus()
  if (!status.data?.configured) return <SetupPage redirect />

  const { profiles, legacyProfile } = status.data
  const atHome = location.pathname === '/'
  const id = profile ?? (atHome ? (lastProfile(profiles) ?? profiles[0]) : legacyProfile)
  if (!id || !profiles.includes(id)) return <EmptyPage title="Profile not connected" />

  const prefix = profile ? profileHome(id) : ''
  if (!profile && (profiles.length > 1 || id !== legacyProfile)) {
    return (
      <Navigate
        to={`${profileHome(id)}${atHome ? '' : location.pathname}${location.search}${location.hash}`}
        state={location.state}
        replace
      />
    )
  }
  return <ProfileWorkspace key={id} id={id} prefix={prefix} status={status.data} />
}

function profileRoutes(path?: string) {
  return (
    <Route path={path} element={<ProfileRoute />}>
      <Route element={<DeferredPages />}>
        <Route index element={<NewChat />} />
        <Route path="c/:id" element={<Conversation />} />
        <Route path="skills" element={<SkillsPage />} />
        <Route path="memory" element={<MemoryPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="diagnostics" element={<DiagnosticsPage />} />
      </Route>
      <Route path="*" element={<EmptyPage title="Page not found" />} />
    </Route>
  )
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AppUpdateNotice />
      <Routes>
        <Route path="setup" element={<SetupPage />} />
        {profileRoutes()}
        {profileRoutes('p/:profile')}
      </Routes>
    </BrowserRouter>
  )
}
