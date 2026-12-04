import {
  ArrowUpCircle,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Clock,
  History,
  Menu,
  MessageSquare,
  Moon,
  PanelLeft,
  Search,
  Sparkles,
  SquarePen,
  Sun,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useJobs } from '@/api/jobs'
import { profileHome, useProfile, useProfilePath } from '@/api/profile-context'
import { getServerStatus, useServerHealth } from '@/api/server-health'
import {
  sessionPageHasMore,
  useOlderSessions,
  useSessions,
  type HermesSession,
} from '@/api/sessions'
import { uiVersion, useUpdates } from '@/api/updates'
import hermesLogo from '@/assets/hermes-logo.webp'
import { ConnectProfilesForm } from '@/components/connect-profiles-form'
import { ProfileSwitcher } from '@/components/profile-switcher'
import { RequestState } from '@/components/request-state'
import { SessionActions } from '@/components/session-actions'
import { StatusLabel } from '@/components/server-status'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Sidebar } from '@/components/ui/sidebar'
import { useRunState } from '@/hooks/use-hermes-runs'
import { isUpdateAvailable } from '@/lib/update-status'
import { cn } from '@/lib/utils'
import { usePreferences } from '@/stores/preferences'

const desktop = '(min-width: 768px)'
const systemTheme = '(prefers-color-scheme: dark)'
const navClasses =
  'flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-accent focus-visible:z-10'
const sidebarNavClasses = cn(navClasses, 'overflow-hidden [&>svg]:shrink-0')
const sidebarLabelClasses =
  'group-data-[collapsible=icon]/sidebar:opacity-0 motion-safe:transition-opacity motion-safe:duration-150'
const themeIconClasses =
  'col-start-1 row-start-1 motion-safe:transition-[rotate,opacity] motion-safe:duration-200 motion-safe:ease-in-out'
const activeNav = ({ isActive }: { isActive: boolean }) =>
  cn(sidebarNavClasses, isActive && 'bg-accent font-medium')
const groups = [
  { id: 'today', label: 'Today' },
  { id: 'recent', label: 'Last 7 days' },
]
const searchResultsPerPage = 50

function subscribeToTheme(change: () => void) {
  const media = window.matchMedia(systemTheme)
  media.addEventListener('change', change)
  return () => media.removeEventListener('change', change)
}

const sessionTitle = (session: HermesSession, openingPreview?: string) =>
  session.title || session.preview || openingPreview || 'Conversation'
const sessionActivity = (session: HermesSession) => session.last_active ?? session.started_at

function collectSessions(pages: { data: HermesSession[] }[], cutoff = -Infinity) {
  const byId = new Map<string, HermesSession>()
  let reachedCutoff = false
  for (const { data } of pages) {
    for (const session of data) {
      if (sessionActivity(session) >= cutoff) {
        if (!byId.has(session.id)) byId.set(session.id, session)
      } else if (!session.pinned) {
        // The gateway sorts by activity, but it can backfill older pinned chats into any page.
        reachedCutoff = true
      }
    }
    if (reachedCutoff) break
  }
  const rows = [...byId.values()].sort(
    (first, second) =>
      sessionActivity(second) - sessionActivity(first) || second.started_at - first.started_at,
  )
  return { rows, reachedCutoff }
}

function useSessionHistory() {
  const head = useSessions()
  const older = useOlderSessions()
  const hasMore =
    head.data !== undefined && (older.data ? older.hasNextPage : sessionPageHasMore(head.data))
  return { head, older, hasMore }
}

function ChatHistoryRow({
  session,
  onNavigate,
}: {
  session: HermesSession
  onNavigate?: () => void
}) {
  const openingPreview = useRunState((turns) => turns[session.id]?.openingPreview)
  const title = sessionTitle(session, openingPreview)
  const path = useProfilePath()
  return (
    <li className="chat-history-row flex items-center rounded-lg pr-0.5">
      <NavLink
        end
        to={path('/c/' + encodeURIComponent(session.id))}
        onClick={onNavigate}
        className="relative flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-muted-foreground hover:text-sidebar-foreground focus-visible:-outline-offset-2 aria-[current=page]:font-medium aria-[current=page]:text-sidebar-foreground md:min-h-8"
        title={title}
      >
        <MessageSquare aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.6} />
        <span className="truncate">{title}</span>
      </NavLink>
      <SessionActions id={session.id} title={title} />
    </li>
  )
}

function SidebarNavigation({
  collapsed,
  onNavigate,
  onSearch,
}: {
  collapsed?: boolean
  onNavigate?: () => void
  onSearch: (trigger: HTMLButtonElement) => void
}) {
  const jobs = useJobs()
  const path = useProfilePath()
  const activeJobs = jobs.data?.filter(({ enabled }) => enabled).length ?? 0

  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-0.5">
      <NavLink
        end
        to={path('/')}
        onClick={onNavigate}
        className={activeNav}
        title={collapsed ? 'New chat' : undefined}
      >
        <SquarePen aria-hidden="true" size={18} />
        <span className={cn('truncate', sidebarLabelClasses)}>New chat</span>
      </NavLink>
      <button
        type="button"
        onClick={(event) => onSearch(event.currentTarget)}
        className={cn(sidebarNavClasses, 'text-left')}
        title={collapsed ? 'Search chats' : undefined}
      >
        <Search aria-hidden="true" size={18} />
        <span className={cn('truncate', sidebarLabelClasses)}>Search chats</span>
      </button>
      <NavLink
        to={path('/skills')}
        onClick={onNavigate}
        className={activeNav}
        title={collapsed ? 'Skills' : undefined}
      >
        <Sparkles aria-hidden="true" size={18} />
        <span className={cn('truncate', sidebarLabelClasses)}>Skills</span>
      </NavLink>
      <NavLink
        to={path('/memory')}
        onClick={onNavigate}
        className={activeNav}
        title={collapsed ? 'Memory' : undefined}
      >
        <Bookmark aria-hidden="true" size={18} />
        <span className={cn('truncate', sidebarLabelClasses)}>Memory</span>
      </NavLink>
      <NavLink
        to={path('/tasks')}
        onClick={onNavigate}
        className={activeNav}
        title={collapsed ? 'Scheduled tasks' : undefined}
      >
        <Clock aria-hidden="true" size={18} />
        <span className={cn('flex-1 truncate', sidebarLabelClasses)}>Scheduled tasks</span>
        <span className={cn('text-xs text-muted-foreground', sidebarLabelClasses)}>
          {activeJobs}
        </span>
      </NavLink>
    </nav>
  )
}

function SidebarFooter({
  health,
  onNavigate,
  updateAvailable,
}: {
  health: ReturnType<typeof useServerHealth>
  onNavigate?: () => void
  updateAvailable: boolean
}) {
  const path = useProfilePath()
  const theme = usePreferences((state) => state.theme)
  const toggleTheme = usePreferences((state) => state.toggleTheme)
  const systemDark = useSyncExternalStore(
    subscribeToTheme,
    () => window.matchMedia(systemTheme).matches,
  )
  const dark = theme ? theme === 'dark' : systemDark
  const status = getServerStatus(health.data, health.error)
  const themeLabel = dark ? 'Switch to light mode' : 'Switch to dark mode'
  const diagnosticsLabel = `Server diagnostics, ${status.label}`

  return (
    <div className="mt-1 shrink-0 border-t border-sidebar-border pt-2">
      {updateAvailable && (
        <Link
          to={path('/diagnostics#updates')}
          onClick={onNavigate}
          title="Update available"
          className={cn(
            sidebarNavClasses,
            'mb-1.5 min-h-11 gap-2 border border-amber-600/25 bg-amber-500/10 text-xs font-medium text-amber-800 hover:bg-amber-500/20 md:min-h-8 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300 dark:hover:bg-amber-400/20',
            'group-data-[collapsible=icon]/sidebar:min-h-9 group-data-[collapsible=icon]/sidebar:justify-center group-data-[collapsible=icon]/sidebar:px-0',
          )}
        >
          <ArrowUpCircle aria-hidden="true" className="size-4" />
          <span className="flex-1 truncate group-data-[collapsible=icon]/sidebar:sr-only">
            Update available
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-3.5 opacity-70 group-data-[collapsible=icon]/sidebar:hidden"
          />
        </Link>
      )}
      <div className="relative pr-[50px] group-data-[collapsible=icon]/sidebar:pr-0 group-data-[collapsible=icon]/sidebar:pb-10 motion-safe:transition-[padding] motion-safe:duration-200 motion-safe:ease-in-out">
        <NavLink
          to={path('/diagnostics')}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2.5 overflow-hidden rounded-lg px-2.5 py-2 hover:bg-accent group-data-[collapsible=icon]/sidebar:pl-[3px] group-data-[collapsible=icon]/sidebar:pr-1 motion-safe:transition-[padding] motion-safe:duration-200 motion-safe:ease-in-out',
              isActive && 'bg-accent',
            )
          }
          aria-label={diagnosticsLabel}
          title={diagnosticsLabel}
        >
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-semibold"
          >
            H
          </span>
          <div className={cn('min-w-0 whitespace-nowrap', sidebarLabelClasses)}>
            <div className="truncate text-sm font-medium">Hermes</div>
            <div className="flex text-xs text-muted-foreground">
              <StatusLabel {...status} />
            </div>
          </div>
        </NavLink>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={() => toggleTheme(!dark)}
          className="absolute right-2.5 bottom-1.5 text-muted-foreground group-data-[collapsible=icon]/sidebar:right-0.5 motion-safe:transition-[right,background-color,color] motion-safe:duration-200 motion-safe:ease-in-out motion-reduce:transition-none"
        >
          <span aria-hidden="true" className="grid">
            <span
              className={cn(
                themeIconClasses,
                dark ? 'rotate-0 opacity-100' : '-rotate-75 opacity-0',
              )}
            >
              <Sun />
            </span>
            <span
              className={cn(
                themeIconClasses,
                dark ? 'rotate-75 opacity-0' : 'rotate-0 opacity-100',
              )}
            >
              <Moon />
            </span>
          </span>
        </Button>
      </div>
    </div>
  )
}

function SidebarContent({
  collapsed,
  onToggle,
  onSearch,
  onNavigate,
  onAddProfile,
  health,
  updateAvailable,
}: {
  collapsed?: boolean
  onToggle: () => void
  onSearch: (trigger: HTMLButtonElement) => void
  onNavigate?: () => void
  onAddProfile: (trigger: HTMLButtonElement | null) => void
  health: ReturnType<typeof useServerHealth>
  updateAvailable: boolean
}) {
  const path = useProfilePath()
  const { head, older, hasMore } = useSessionHistory()
  const [mountedAt] = useState(Date.now)
  const now = new Date(
    Math.max(mountedAt, head.dataUpdatedAt, health.dataUpdatedAt, health.errorUpdatedAt),
  )
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000
  const recent = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime() / 1000
  const { sessions, reachedCutoff } = useMemo(() => {
    const { rows, reachedCutoff } = collectSessions(
      head.data ? [head.data, ...(older.data?.pages ?? [])] : [],
      recent,
    )
    return {
      sessions: rows.map((session) => ({
        ...session,
        group: sessionActivity(session) >= today ? 'today' : 'recent',
      })),
      reachedCutoff,
    }
  }, [head.data, older.data, recent, today])
  const moreRecent = hasMore && !reachedCutoff
  const loadOlder = () => void older.fetchNextPage({ cancelRefetch: false })
  const toggleRef = useRef<HTMLButtonElement>(null)
  const desktopToggle =
    collapsed === undefined
      ? undefined
      : { 'aria-controls': 'desktop-sidebar', 'aria-expanded': !collapsed }
  const toggleLabel = collapsed
    ? 'Expand sidebar'
    : desktopToggle
      ? 'Collapse sidebar'
      : 'Close sidebar'

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar px-2 pt-[max(10px,env(safe-area-inset-top))] pb-[max(10px,env(safe-area-inset-bottom))] [scrollbar-width:none]">
      <div className="relative flex h-[50px] shrink-0 items-center pt-1 pb-2.5 pl-1.5">
        <Link
          to={path('/')}
          onClick={onNavigate}
          inert={collapsed}
          className={cn(
            'mr-12 flex items-center gap-2.5 overflow-hidden rounded-lg whitespace-nowrap',
            sidebarLabelClasses,
          )}
        >
          <img src={hermesLogo} alt="" width={28} height={28} className="shrink-0 rounded-lg" />
          <span className="text-base font-semibold">Hermes</span>
        </Link>
        <Button
          ref={toggleRef}
          variant="ghost"
          size="icon-lg"
          aria-label={toggleLabel}
          {...desktopToggle}
          title={toggleLabel}
          onClick={onToggle}
          className="absolute top-1 right-1.5 text-muted-foreground group-data-[collapsible=icon]/sidebar:right-0.5 aria-expanded:bg-transparent aria-expanded:text-muted-foreground aria-expanded:hover:bg-muted motion-safe:transition-[right,background-color,color] motion-safe:duration-200 motion-safe:ease-in-out motion-reduce:transition-none"
        >
          <PanelLeft aria-hidden="true" className="size-5" />
        </Button>
      </div>

      <ProfileSwitcher collapsed={collapsed} onAdd={onAddProfile} />
      <SidebarNavigation collapsed={collapsed} onNavigate={onNavigate} onSearch={onSearch} />

      <nav
        aria-label="Chat history"
        className="mt-4 flex min-h-0 flex-1 flex-col border-t border-sidebar-border group-data-[collapsible=icon]/sidebar:min-h-11"
      >
        {collapsed && (
          <button
            type="button"
            className={cn(sidebarNavClasses, 'mt-1.5 shrink-0 text-muted-foreground')}
            aria-label="Show chat history"
            title="Show chat history"
            onClick={() => {
              onToggle()
              toggleRef.current?.focus()
            }}
          >
            <History aria-hidden="true" size={18} />
          </button>
        )}
        <div
          aria-hidden="true"
          className="flex shrink-0 items-center gap-2 overflow-hidden px-2.5 pt-3 pb-1 text-xs font-semibold whitespace-nowrap text-muted-foreground group-data-[collapsible=icon]/sidebar:hidden"
        >
          <History className="size-3.5 shrink-0" />
          Chat history
        </div>
        <div
          inert={collapsed}
          className="chat-history-scroll flex min-h-0 flex-1 scroll-pt-8 flex-col gap-2 overflow-x-hidden overflow-y-auto overscroll-contain pr-1 pb-1 group-data-[collapsible=icon]/sidebar:invisible"
        >
          <div className="px-2.5 empty:hidden">
            <RequestState
              loading={head.isLoading}
              error={head.error}
              retry={() => void head.refetch()}
              empty={
                sessions.length === 0 && !moreRecent
                  ? head.data?.data.length
                    ? 'No recent chats.'
                    : 'No chats yet.'
                  : undefined
              }
            />
          </div>
          {groups.map(({ id, label }) => {
            const entries = sessions.filter(({ group }) => group === id)
            return (
              entries.length > 0 && (
                <div key={id}>
                  <h2 className="sticky top-0 z-10 flex items-center gap-2 bg-sidebar px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground after:h-px after:flex-1 after:bg-sidebar-border">
                    {label}
                  </h2>
                  <ul role="list" className="space-y-px">
                    {entries.map((session) => (
                      <ChatHistoryRow key={session.id} session={session} onNavigate={onNavigate} />
                    ))}
                  </ul>
                </div>
              )
            )
          })}
          {moreRecent && (
            <div className="px-2.5 pt-1">
              <RequestState loading={older.isFetching} error={older.error} retry={loadOlder} />
              {!older.isFetching && !older.error && (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 w-full bg-transparent text-xs text-muted-foreground md:min-h-8"
                  onClick={loadOlder}
                >
                  <ChevronDown aria-hidden="true" />
                  Load more recent chats
                </Button>
              )}
            </div>
          )}
        </div>
      </nav>

      <SidebarFooter health={health} onNavigate={onNavigate} updateAvailable={updateAvailable} />
    </div>
  )
}

function ChatSearch({ onSelect }: { onSelect: () => void }) {
  const path = useProfilePath()
  const [query, setQuery] = useState('')
  const [resultLimit, setResultLimit] = useState(searchResultsPerPage)
  const { head, older, hasMore } = useSessionHistory()
  const needle = query.trim().toLocaleLowerCase()
  const label = 'Search by title or preview'
  const index = useMemo(
    () =>
      collectSessions(head.data ? [head.data, ...(older.data?.pages ?? [])] : []).rows.map(
        (session) => {
          const title = sessionTitle(session)
          return {
            id: session.id,
            title,
            searchTitle: title.toLocaleLowerCase(),
            searchPreview: session.preview?.toLocaleLowerCase() ?? '',
          }
        },
      ),
    [head.data, older.data],
  )
  const results = useMemo(
    () =>
      needle
        ? index.filter(
            ({ searchTitle, searchPreview }) =>
              searchTitle.includes(needle) || searchPreview.includes(needle),
          )
        : index,
    [index, needle],
  )
  const { error, fetchNextPage, isFetching } = older
  const loading = head.isLoading || isFetching
  const requestError = head.error ?? error
  const loadOlder = () => void fetchNextPage({ cancelRefetch: false })
  const empty = hasMore ? 'No matches in the chats loaded so far.' : 'No chats found.'

  return (
    <>
      <DialogTitle>Search chats</DialogTitle>
      <DialogDescription>
        Search loaded chats by title or preview. Load older chats for more results.
      </DialogDescription>
      <label className="flex h-10 items-center gap-2 rounded-xl border px-3">
        <Search size={17} className="text-muted-foreground" />
        <span className="sr-only">{label}</span>
        <input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setResultLimit(searchResultsPerPage)
          }}
          placeholder={label}
          className="w-full bg-transparent outline-none focus-visible:outline-none"
        />
      </label>
      <ul className="max-h-[45dvh] overflow-y-auto">
        {results.slice(0, resultLimit).map(({ id, title }) => (
          <li key={id}>
            <Link
              to={path('/c/' + encodeURIComponent(id))}
              onClick={onSelect}
              className={navClasses}
            >
              <span className="truncate">{title}</span>
            </Link>
          </li>
        ))}
        <li className="empty:hidden">
          <RequestState
            loading={loading}
            error={requestError}
            retry={head.error ? () => void head.refetch() : loadOlder}
            empty={results.length === 0 ? empty : undefined}
          />
          {results.length > resultLimit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setResultLimit((limit) => limit + searchResultsPerPage)}
            >
              Show more results
            </Button>
          )}
          {hasMore && !loading && !requestError && (
            <Button variant="ghost" size="sm" onClick={loadOlder}>
              Load older chats
            </Button>
          )}
        </li>
      </ul>
    </>
  )
}

export type AppLayoutContext = {
  health: ReturnType<typeof useServerHealth>
  updates: ReturnType<typeof useUpdates>
}

export function AppLayout() {
  const profile = useProfile()
  const navigate = useNavigate()
  const health = useServerHealth()
  const updates = useUpdates()
  const releases = updates.isError ? undefined : updates.data
  const updateAvailable =
    isUpdateAvailable(uiVersion, releases?.hermesUi?.version) === true ||
    (!health.isError &&
      isUpdateAvailable(health.data?.version, releases?.hermesAgent?.version) === true)
  const theme = usePreferences((state) => state.theme)
  const desktopOpen = usePreferences((state) => state.sidebarOpen)
  const setDesktopOpen = usePreferences((state) => state.setSidebarOpen)
  const systemDark = useSyncExternalStore(
    subscribeToTheme,
    () => window.matchMedia(systemTheme).matches,
  )
  const [drawerRoute, setDrawerRoute] = useState<string>()
  const [searchOpen, setSearchOpen] = useState(false)
  const [addProfileOpen, setAddProfileOpen] = useState(false)
  const location = useLocation()
  const mobileTrigger = useRef<HTMLButtonElement>(null)
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const addProfileTrigger = useRef<HTMLButtonElement>(null)
  const drawerOpen = drawerRoute === location.key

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
    setSearchOpen(true)
  }

  const closeDrawer = () => setDrawerRoute(undefined)

  function openAddProfile(trigger: HTMLButtonElement | null) {
    addProfileTrigger.current = drawerOpen ? mobileTrigger.current : trigger
    closeDrawer()
    setAddProfileOpen(true)
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-[15px]">
      <Sidebar id="desktop-sidebar" open={desktopOpen}>
        <SidebarContent
          collapsed={!desktopOpen}
          onToggle={() => setDesktopOpen(!desktopOpen)}
          onSearch={openSearch}
          onAddProfile={openAddProfile}
          health={health}
          updateAvailable={updateAvailable}
        />
      </Sidebar>
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent
          className="sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            searchTrigger.current?.focus()
          }}
        >
          {searchOpen && <ChatSearch onSelect={() => setSearchOpen(false)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={addProfileOpen} onOpenChange={setAddProfileOpen}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto overscroll-contain p-5 sm:max-w-[400px] sm:p-6"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            addProfileTrigger.current?.focus()
          }}
        >
          <header className="grid gap-1.5">
            <DialogTitle className="text-lg leading-tight">Connect profile</DialogTitle>
            <DialogDescription>Choose a profile on your current Hermes gateway.</DialogDescription>
          </header>
          {addProfileOpen && (
            <ConnectProfilesForm
              onCancel={() => setAddProfileOpen(false)}
              onConnected={(connected, id) => {
                profile?.onConnected(connected)
                setAddProfileOpen(false)
                void navigate(profileHome(id))
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <main className="relative flex min-w-0 flex-1 flex-col pt-[env(safe-area-inset-top)]">
        <div className="absolute top-[env(safe-area-inset-top)] left-2 z-10 flex h-14 items-center md:hidden">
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
                if (searchOpen || addProfileOpen) event.preventDefault()
              }}
              className="gap-0 md:hidden data-[side=left]:h-dvh data-[side=left]:w-[280px] data-[side=left]:max-w-[85vw] data-[side=left]:border-0"
            >
              <SheetTitle className="sr-only">Hermes menu</SheetTitle>
              <SidebarContent
                onToggle={closeDrawer}
                onNavigate={closeDrawer}
                onSearch={openSearch}
                onAddProfile={openAddProfile}
                health={health}
                updateAvailable={updateAvailable}
              />
            </SheetContent>
          </Sheet>
        </div>
        <Outlet context={{ health, updates } satisfies AppLayoutContext} />
      </main>
    </div>
  )
}

export function TopBar({ children, action }: { children?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-1 pr-3 pl-14 md:pl-3">
      <div className="min-w-0">{children}</div>
      {action}
    </header>
  )
}
