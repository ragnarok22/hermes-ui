import { Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useProfilePath } from '@/api/profile-context'
import { TopBar } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function PageContent({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string
  description: string
  action?: ReactNode
  className: string
  children: ReactNode
}) {
  return (
    <>
      <TopBar />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            'mx-auto flex w-full flex-col gap-6 px-4 pb-12 pt-4 sm:px-6 sm:pt-6',
            className,
          )}
        >
          <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
            <div className="min-w-0 flex-1 basis-72">
              <h1 className="text-[30px] font-semibold leading-tight tracking-tight">{title}</h1>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </div>
            {action}
          </header>
          {children}
        </div>
      </div>
    </>
  )
}

export function SearchField({
  label,
  placeholder,
  query,
  onChange,
}: {
  label: string
  placeholder: string
  query: string
  onChange: (query: string) => void
}) {
  return (
    <label className="flex h-9 w-full items-center gap-2 rounded-full border px-3 text-muted-foreground focus-within:border-ring sm:w-65">
      <Search size={16} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input
        type="search"
        className="w-full min-w-0 text-sm text-foreground outline-none focus-visible:outline-none"
        placeholder={placeholder}
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

export function EmptyPage({ title }: { title: string }) {
  const path = useProfilePath()
  return (
    <>
      <TopBar />
      <div className="m-auto grid justify-items-center gap-4 p-6">
        <h1 className="text-center text-xl font-semibold">{title}</h1>
        <Button asChild className="rounded-full">
          <Link to={path('/')}>New chat</Link>
        </Button>
      </div>
    </>
  )
}
