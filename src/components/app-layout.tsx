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
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMocks } from '@/api/client'
import { useJobs } from '@/api/jobs'
import { getServerStatus, useServerHealth } from '@/api/server-health'
import {
  sessionPageHasMore,
  useOlderSessions,
  useSessions,
  type HermesSession,
} from '@/api/sessions'
import { uiVersion, useUpdates } from '@/api/updates'
import hermesLogo from '@/assets/hermes-logo.webp'
import { RequestState } from '@/components/request-state'
import { SessionActions } from '@/components/session-actions'
import { StatusLabel } from '@/components/server-status'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Sidebar } from '@/components/ui/sidebar'
import { isUpdateAvailable } from '@/lib/update-status'
import { cn } from '@/lib/utils'
import { mockupData } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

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

function subscribeToTheme(change: () => void) {
  const media = window.matchMedia(systemTheme)
  media.addEventListener('change', change)
  return () => media.removeEventListener('change', change)
}

const sessionTitle = (session: HermesSession) => session.title || session.preview || 'Conversation'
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

function SidebarNavigation({
  collapsed,
  onNavigate,
  onSearch,
}: {
  collapsed?: boolean
  onNavigate?: () => void
  onSearch: (trigger: HTMLButtonElement) => void
}) {
  const demoJobs = useDemo((state) => state.jobs)
  const jobs = useJobs()
  const activeJobs = (useMocks ? demoJobs : (jobs.data ?? [])).filter(
    ({ enabled }) => enabled,
  ).length

  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-0.5">
      <NavLink
        end
        to="/"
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
        to="/skills"
        onClick={onNavigate}
        className={activeNav}
        title={collapsed ? 'Skills' : undefined}
      >
        <Sparkles aria-hidden="true" size={18} />
        <span className={cn('truncate', sidebarLabelClasses)}>Skills</span>
      </NavLink>
      <NavLink
        to="/memory"
        onClick={onNavigate}
        className={activeNav}
        title={collapsed ? 'Memory' : undefined}
      >
        <Bookmark aria-hidden="true" size={18} />
        <span className={cn('truncate', sidebarLabelClasses)}>Memory</span>
      </NavLink>
      <NavLink
        to="/tasks"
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
  const theme = useDemo((state) => state.theme)
  const toggleTheme = useDemo((state) => state.toggleTheme)
  const systemDark = useSyncExternalStore(
    subscribeToTheme,
    () => window.matchMedia(systemTheme).matches,
  )
  const dark = theme ? theme === 'dark' : systemDark
  const name = useMocks ? mockupData.profile.name : 'Hermes'
  const status = getServerStatus(health.data, health.error)
  const themeLabel = dark ? 'Switch to light mode' : 'Switch to dark mode'
  const diagnosticsLabel = `Server diagnostics, ${status.label}`

  return (
    <div className="mt-1 shrink-0 border-t border-sidebar-border pt-2">
      {updateAvailable && (
        <Link
          to="/diagnostics#updates"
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
          to="/diagnostics"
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
            {name[0]}
          </span>
          <div className={cn('min-w-0 whitespace-nowrap', sidebarLabelClasses)}>
            <div className="truncate text-sm font-medium">{name}</div>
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
  health,
  updateAvailable,
}: {
  collapsed?: boolean
  onToggle: () => void
  onSearch: (trigger: HTMLButtonElement) => void
  onNavigate?: () => void
  health: ReturnType<typeof useServerHealth>
  updateAvailable: boolean
}) {
  const demo = useDemo((state) => state.sessions)
  const { head, older, hasMore } = useSessionHistory()
  const [mountedAt] = useState(Date.now)
  const now = new Date(
    Math.max(mountedAt, head.dataUpdatedAt, health.dataUpdatedAt, health.errorUpdatedAt),
  )
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000
  const recent = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime() / 1000
  const history = useMemo(() => {
    const { rows, reachedCutoff } = collectSessions(
      head.data ? [head.data, ...(older.data?.pages ?? [])] : [],
      recent,
    )
    return {
      sessions: rows.map((session) => ({
        id: session.id,
        title: sessionTitle(session),
        group: sessionActivity(session) >= today ? 'today' : 'recent',
      })),
      reachedCutoff,
    }
  }, [head.data, older.data, recent, today])
  const sessions = useMocks ? demo : history.sessions
  const moreRecent = hasMore && !history.reachedCutoff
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
          to="/"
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
                      <li
                        className="chat-history-row flex items-center rounded-lg pr-0.5"
                        key={session.id}
                      >
                        <NavLink
                          end
                          to={'/c/' + encodeURIComponent(session.id)}
                          onClick={onNavigate}
                          className="relative flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-muted-foreground hover:text-sidebar-foreground focus-visible:-outline-offset-2 aria-[current=page]:font-medium aria-[current=page]:text-sidebar-foreground md:min-h-8"
                          title={session.title}
                        >
                          <MessageSquare
                            aria-hidden="true"
                            className="size-3.5 shrink-0"
                            strokeWidth={1.6}
                          />
                          <span className="truncate">{session.title}</span>
                        </NavLink>
                        {!useMocks && <SessionActions id={session.id} title={session.title} />}
                      </li>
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
  const [query, setQuery] = useState('')
  const demo = useDemo((state) => state.sessions)
  const { head, older, hasMore } = useSessionHistory()
  const needle = query.trim().toLocaleLowerCase()
  const label = useMocks ? 'Search by title or message' : 'Search by title or preview'
  const index = useMemo(
    () =>
      useMocks
        ? demo.map(({ id, title, messages }) => ({
            id,
            title,
            preview: messages.map(({ text }) => text).join(' '),
          }))
        : collectSessions(head.data ? [head.data, ...(older.data?.pages ?? [])] : []).rows.map(
            (session) => ({
              id: session.id,
              title: sessionTitle(session),
              preview: session.preview,
            }),
          ),
    [demo, head.data, older.data],
  )
  const results = useMemo(
    () =>
      needle
        ? index.filter(
            ({ title, preview }) =>
              title.toLocaleLowerCase().includes(needle) ||
              (preview ?? '').toLocaleLowerCase().includes(needle),
          )
        : index,
    [index, needle],
  )
  const { error, fetchNextPage, isFetching } = older
  const pageCount = older.data?.pages.length
  const searching = Boolean(needle) && hasMore && !error
  const loading = head.isLoading || (!searching && isFetching)
  const requestError = head.error ?? error
  const empty = !results.length && !hasMore
  const canLoadMore = hasMore && !searching && !isFetching && !error

  // Continue as each page arrives, including pages requested by the other history view.
  useEffect(() => {
    if (searching && !isFetching) void fetchNextPage({ cancelRefetch: false })
  }, [fetchNextPage, isFetching, pageCount, searching])

  return (
    <>
      <DialogTitle>Search chats</DialogTitle>
      <DialogDescription className="sr-only">{label}.</DialogDescription>
      <label className="flex h-10 items-center gap-2 rounded-xl border px-3">
        <Search size={17} className="text-muted-foreground" />
        <span className="sr-only">{label}</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={label}
          className="w-full bg-transparent outline-none focus-visible:outline-none"
        />
      </label>
      <ul className="max-h-[45dvh] overflow-y-auto">
        {results.map(({ id, title }) => (
          <li key={id}>
            <Link to={'/c/' + encodeURIComponent(id)} onClick={onSelect} className={navClasses}>
              <span className="truncate">{title}</span>
            </Link>
          </li>
        ))}
        <li className="empty:hidden">
          <RequestState
            loading={loading}
            error={requestError}
            retry={() =>
              head.error ? void head.refetch() : void fetchNextPage({ cancelRefetch: false })
            }
            empty={empty ? 'No chats found.' : undefined}
          />
          {searching && (
            <p role="status" className="px-2.5 py-2 text-sm text-muted-foreground">
              Searching older chats…
            </p>
          )}
          {canLoadMore && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void fetchNextPage({ cancelRefetch: false })}
            >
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
  const health = useServerHealth()
  const updates = useUpdates()
  const releases = updates.isError ? undefined : updates.data
  const updateAvailable =
    isUpdateAvailable(uiVersion, releases?.hermesUi?.version) === true ||
    (!health.isError &&
      isUpdateAvailable(health.data?.version, releases?.hermesAgent?.version) === true)
  const theme = useDemo((state) => state.theme)
  const desktopOpen = useDemo((state) => state.sidebarOpen)
  const setDesktopOpen = useDemo((state) => state.setSidebarOpen)
  const systemDark = useSyncExternalStore(
    subscribeToTheme,
    () => window.matchMedia(systemTheme).matches,
  )
  const [drawerRoute, setDrawerRoute] = useState<string>()
  const [searchOpen, setSearchOpen] = useState(false)
  const location = useLocation()
  const mobileTrigger = useRef<HTMLButtonElement>(null)
  const searchTrigger = useRef<HTMLButtonElement>(null)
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

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-[15px]">
      <Sidebar id="desktop-sidebar" open={desktopOpen}>
        <SidebarContent
          collapsed={!desktopOpen}
          onToggle={() => setDesktopOpen(!desktopOpen)}
          onSearch={openSearch}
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
                if (searchOpen) event.preventDefault()
              }}
              className="gap-0 md:hidden data-[side=left]:h-dvh data-[side=left]:w-[280px] data-[side=left]:max-w-[85vw] data-[side=left]:border-0"
            >
              <SheetTitle className="sr-only">Hermes menu</SheetTitle>
              <SidebarContent
                onToggle={closeDrawer}
                onNavigate={closeDrawer}
                onSearch={openSearch}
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
