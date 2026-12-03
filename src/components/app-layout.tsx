import {
  Bookmark,
  Clock,
  Menu,
  Moon,
  PanelLeft,
  Search,
  Sparkles,
  SquarePen,
  Sun,
} from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMocks } from '@/api/client'
import { useJobs } from '@/api/jobs'
import { getServerStatus, useServerHealth } from '@/api/server-health'
import { useSessions, type HermesSession } from '@/api/sessions'
import { RequestState } from '@/components/request-state'
import { SessionActions } from '@/components/session-actions'
import { StatusLabel } from '@/components/server-status'
import { Button } from '@/components/ui/button'
import { useRuns } from '@/hooks/use-hermes-runs'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { mockupData } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

const desktop = '(min-width: 768px)'
const systemTheme = '(prefers-color-scheme: dark)'
const navClasses =
  'flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-accent focus-visible:z-10'
const activeNav = ({ isActive }: { isActive: boolean }) =>
  cn(navClasses, isActive && 'bg-accent font-medium')
const groups = [
  { id: 'today', label: 'Today' },
  { id: 'recent', label: 'Last 7 days' },
]

function subscribeToTheme(change: () => void) {
  const media = window.matchMedia(systemTheme)
  media.addEventListener('change', change)
  return () => media.removeEventListener('change', change)
}

function groupSession(session: HermesSession) {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const recent = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime()
  const time = (session.last_active ?? session.started_at) * 1000
  return {
    id: session.id,
    title: session.title || session.preview || 'Conversation',
    group: time >= today ? 'today' : time >= recent ? 'recent' : undefined,
    preview: session.preview,
  }
}

function useSidebarSessions() {
  const demo = useDemo((state) => state.sessions)
  const query = useSessions()
  const sessions = useMocks
    ? demo.map((session) => ({
        ...session,
        preview: session.messages.map(({ text }) => text).join(' '),
      }))
    : (query.data ?? []).map(groupSession)
  return {
    sessions,
    loading: query.isLoading,
    error: query.error,
    retry: () => {
      void query.refetch()
    },
  }
}

function Sidebar({
  onClose,
  onSearch,
  onNavigate,
  health,
}: {
  onClose: () => void
  onSearch: (trigger: HTMLButtonElement) => void
  onNavigate?: () => void
  health: ReturnType<typeof useServerHealth>
}) {
  const { sessions, loading, error, retry } = useSidebarSessions()
  const demoJobs = useDemo((state) => state.jobs)
  const jobs = useJobs()
  const activeJobs = (useMocks ? demoJobs : (jobs.data ?? [])).filter(
    ({ enabled }) => enabled,
  ).length
  const { turns } = useRuns()
  const theme = useDemo((state) => state.theme)
  const toggleTheme = useDemo((state) => state.toggleTheme)
  const systemDark = useSyncExternalStore(
    subscribeToTheme,
    () => window.matchMedia(systemTheme).matches,
  )
  const dark = theme ? theme === 'dark' : systemDark
  const name = useMocks ? mockupData.profile.name : 'Hermes'
  const status = getServerStatus(health.data, health.error)

  return (
    <div className="flex h-full w-full flex-col border-r border-sidebar-border bg-sidebar px-2 pt-[max(10px,env(safe-area-inset-top))] pb-[max(10px,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between px-1.5 pb-2.5 pt-1">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 rounded-lg">
          <span
            aria-hidden="true"
            className="grid size-7 place-items-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
          >
            H
          </span>
          <span className="text-base font-semibold">Hermes</span>
        </Link>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label="Close sidebar"
          onClick={onClose}
          className="text-muted-foreground"
        >
          <PanelLeft className="size-5" />
        </Button>
      </div>

      <nav aria-label="Main navigation" className="flex flex-col gap-0.5">
        <NavLink end to="/" onClick={onNavigate} className={activeNav}>
          <SquarePen size={18} />
          New chat
        </NavLink>
        <button
          type="button"
          onClick={(event) => onSearch(event.currentTarget)}
          className={cn(navClasses, 'text-left')}
        >
          <Search size={18} />
          Search chats
        </button>
        <NavLink to="/skills" onClick={onNavigate} className={activeNav}>
          <Sparkles size={18} />
          Skills
        </NavLink>
        <NavLink to="/memory" onClick={onNavigate} className={activeNav}>
          <Bookmark size={18} />
          Memory
        </NavLink>
        <NavLink to="/tasks" onClick={onNavigate} className={activeNav}>
          <Clock size={18} />
          <span className="flex-1">Scheduled tasks</span>
          <span className="text-xs text-muted-foreground">{activeJobs}</span>
        </NavLink>
      </nav>

      <nav
        aria-label="Chat history"
        className="mt-4 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-0.5"
      >
        <RequestState
          loading={loading}
          error={error}
          retry={retry}
          empty={sessions.length === 0 ? 'No chats yet.' : undefined}
        />
        {groups.map(({ id, label }) => {
          const entries = sessions.filter(({ group }) => group === id)
          return (
            entries.length > 0 && (
              <div key={id}>
                <h2 className="px-2.5 pb-1.5 pt-3 text-xs font-medium text-muted-foreground">
                  {label}
                </h2>
                {entries.map((session) => (
                  <div className="flex items-center gap-0.5" key={session.id}>
                    <NavLink
                      to={'/c/' + encodeURIComponent(session.id)}
                      onClick={onNavigate}
                      className={(props) => cn(activeNav(props), 'min-w-0 flex-1')}
                      title={session.title}
                    >
                      <span className="truncate">{session.title}</span>
                    </NavLink>
                    {!useMocks && (
                      <SessionActions
                        id={session.id}
                        title={session.title}
                        disabled={turns[session.id]?.running}
                      />
                    )}
                  </div>
                ))}
              </div>
            )
          )
        })}
      </nav>

      <div className="flex items-center gap-1 pt-2 pr-2.5">
        <NavLink
          to="/diagnostics"
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-accent',
              isActive && 'bg-accent',
            )
          }
          aria-label={`Server diagnostics, ${status.label}`}
        >
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-semibold"
          >
            {name[0]}
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{name}</div>
            <div className="flex text-xs text-muted-foreground">
              <StatusLabel {...status} />
            </div>
          </div>
        </NavLink>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={() => toggleTheme(!dark)}
          className="text-muted-foreground"
        >
          {dark ? <Sun /> : <Moon />}
        </Button>
      </div>
    </div>
  )
}

export function AppLayout() {
  const health = useServerHealth()
  const theme = useDemo((state) => state.theme)
  const desktopOpen = useDemo((state) => state.sidebarOpen)
  const setDesktopOpen = useDemo((state) => state.setSidebarOpen)
  const systemDark = useSyncExternalStore(
    subscribeToTheme,
    () => window.matchMedia(systemTheme).matches,
  )
  const [drawerRoute, setDrawerRoute] = useState<string>()
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const location = useLocation()
  const mobileTrigger = useRef<HTMLButtonElement>(null)
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const { sessions, loading, error, retry } = useSidebarSessions()
  const drawerOpen = drawerRoute === location.key
  const results = sessions.filter((session) =>
    [session.title, session.preview ?? ''].some((text) =>
      text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    ),
  )

  useEffect(() => {
    const dark = theme ? theme === 'dark' : systemDark
    document.documentElement.classList.toggle('dark', dark)
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#212121' : '#ffffff')
  }, [systemDark, theme])

  useEffect(() => {
    const media = window.matchMedia(desktop)
    const closeOnDesktop = () => {
      if (media.matches) setDrawerRoute(undefined)
    }
    media.addEventListener('change', closeOnDesktop)
    return () => media.removeEventListener('change', closeOnDesktop)
  }, [])

  function openSearch(trigger: HTMLButtonElement) {
    searchTrigger.current = drawerOpen ? mobileTrigger.current : trigger
    setDrawerRoute(undefined)
    setQuery('')
    setSearchOpen(true)
  }

  const closeDrawer = () => setDrawerRoute(undefined)

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-[15px]">
      {desktopOpen && (
        <aside className="hidden w-[260px] shrink-0 md:flex">
          <Sidebar onClose={() => setDesktopOpen(false)} onSearch={openSearch} health={health} />
        </aside>
      )}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent
          className="sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            searchTrigger.current?.focus()
          }}
        >
          <DialogTitle>Search chats</DialogTitle>
          <DialogDescription className="sr-only">
            Search by chat title or message text.
          </DialogDescription>
          <label className="flex h-10 items-center gap-2 rounded-xl border px-3">
            <Search size={17} className="text-muted-foreground" />
            <span className="sr-only">Search by title or message</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by title or message"
              className="w-full bg-transparent outline-none focus-visible:outline-none"
            />
          </label>
          <ul className="max-h-[45dvh] overflow-y-auto">
            {results.map((session) => (
              <li key={session.id}>
                <Link
                  to={'/c/' + encodeURIComponent(session.id)}
                  onClick={() => setSearchOpen(false)}
                  className={navClasses}
                >
                  <span className="truncate">{session.title}</span>
                </Link>
              </li>
            ))}
            {(!results.length || loading || error) && (
              <li>
                <RequestState
                  loading={loading}
                  error={error}
                  retry={retry}
                  empty="No chats found."
                />
              </li>
            )}
          </ul>
        </DialogContent>
      </Dialog>

      <main className="relative flex min-w-0 flex-1 flex-col pt-[env(safe-area-inset-top)]">
        <div className="absolute left-2 top-[env(safe-area-inset-top)] z-10 flex h-14 items-center md:left-3">
          <Sheet
            open={drawerOpen}
            onOpenChange={(open) => setDrawerRoute(open ? location.key : undefined)}
          >
            <SheetTrigger asChild>
              <Button
                ref={mobileTrigger}
                variant="ghost"
                size="icon-lg"
                className="size-11 md:hidden"
                aria-label="Open menu"
              >
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="left"
              showCloseButton={false}
              aria-describedby={undefined}
              onCloseAutoFocus={(event) => {
                if (searchOpen) event.preventDefault()
              }}
              className="gap-0 md:hidden data-[side=left]:h-dvh data-[side=left]:w-[280px] data-[side=left]:max-w-[85vw] data-[side=left]:border-0"
            >
              <SheetTitle className="sr-only">Hermes menu</SheetTitle>
              <Sidebar
                onClose={closeDrawer}
                onNavigate={closeDrawer}
                onSearch={openSearch}
                health={health}
              />
            </SheetContent>
          </Sheet>
          {!desktopOpen && (
            <Button
              variant="ghost"
              size="icon-lg"
              className="hidden md:inline-flex"
              aria-label="Open sidebar"
              onClick={() => setDesktopOpen(true)}
            >
              <PanelLeft className="size-5" />
            </Button>
          )}
        </div>
        <Outlet context={health} />
      </main>
    </div>
  )
}

export function TopBar({ children, action }: { children?: ReactNode; action?: ReactNode }) {
  const desktopOpen = useDemo((state) => state.sidebarOpen)
  return (
    <header
      className={cn(
        'flex h-14 shrink-0 items-center justify-between gap-1 pl-14 pr-3',
        desktopOpen ? 'md:pl-3' : 'md:pl-13',
      )}
    >
      <div className="min-w-0">{children}</div>
      {action}
    </header>
  )
}
