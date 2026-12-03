import { Component, lazy, Suspense, type ReactNode } from 'react'
import {
  BrowserRouter,
  Outlet,
  Route,
  Routes,
  useLocation,
  useOutletContext,
} from 'react-router-dom'
import { AppLayout } from '@/components/app-layout'
import { AppUpdateNotice } from '@/components/app-update-notice'
import { RequireConnection, SetupPage } from '@/pages/setup'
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

export default function App() {
  const runs = useRunController()
  return (
    <RunsContext value={runs}>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AppUpdateNotice />
        <Routes>
          <Route path="setup" element={<SetupPage />} />
          <Route element={<RequireConnection />}>
            <Route element={<AppLayout />}>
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
          </Route>
        </Routes>
      </BrowserRouter>
    </RunsContext>
  )
}
