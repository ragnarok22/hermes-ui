import { ChevronRight } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Trace({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="trace"
      className={cn('flex w-full min-w-0 flex-col gap-1', className)}
      {...props}
    />
  )
}

export function TraceLine({
  className,
  status,
  ...props
}: ComponentProps<'span'> & { status?: 'running' | 'error' | 'pending' }) {
  return (
    <span
      data-slot="trace-line"
      data-status={status}
      className={cn(
        'flex min-h-8 w-fit min-w-0 max-w-full items-center gap-2 text-sm text-muted-foreground transition-colors in-[button:hover]:text-foreground data-[status=error]:text-destructive data-[status=error]:in-[button:hover]:text-destructive motion-safe:data-[status=running]:*:data-[slot=trace-title]:shimmer',
        className,
      )}
      {...props}
    />
  )
}

export function TraceIcon({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="trace-icon"
      aria-hidden="true"
      className={cn('flex size-4 shrink-0 items-center justify-center [&_svg]:size-4', className)}
      {...props}
    />
  )
}

export function TraceTitle({ className, ...props }: ComponentProps<'span'>) {
  return <span data-slot="trace-title" className={cn('min-w-0 truncate', className)} {...props} />
}

export function TraceDescription({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="trace-description"
      className={cn('shrink-0 text-xs text-muted-foreground tabular-nums', className)}
      {...props}
    />
  )
}

export function TraceCollapsible({
  className,
  ...props
}: Omit<ComponentProps<typeof Collapsible.Root>, 'asChild'>) {
  return (
    <Collapsible.Root
      data-slot="trace-collapsible"
      className={cn('flex w-full min-w-0 flex-col', className)}
      {...props}
    />
  )
}

export function TraceCollapsibleTrigger({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Collapsible.Trigger>, 'asChild'>) {
  return (
    <Collapsible.Trigger
      data-slot="trace-collapsible-trigger"
      className={cn(
        'group/trace-trigger flex w-fit min-w-0 max-w-full items-center gap-1 rounded-md text-left text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11',
        className,
      )}
      {...props}
    >
      {children}
      <TraceIcon className="motion-safe:transition-transform group-aria-expanded/trace-trigger:rotate-90">
        <ChevronRight />
      </TraceIcon>
    </Collapsible.Trigger>
  )
}

export function TraceCollapsibleContent({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Collapsible.Content>, 'asChild'>) {
  return (
    <Collapsible.Content
      data-slot="trace-collapsible-content"
      className="min-w-0 overflow-hidden [--radix-accordion-content-height:var(--radix-collapsible-content-height)] motion-safe:data-open:animate-accordion-down motion-safe:data-closed:animate-accordion-up"
      {...props}
    >
      <div className={cn('mb-1 ml-[7px] min-w-0 border-l py-1 pl-4', className)}>{children}</div>
    </Collapsible.Content>
  )
}
