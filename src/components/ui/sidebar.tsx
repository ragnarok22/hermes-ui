import type { ComponentProps } from 'react'
import { cn } from 'cn'

// Adapted from shadcn's Sidebar in icon mode for the app's desktop flex layout.
export function Sidebar({
  open,
  className,
  ...props
}: ComponentProps<'aside'> & { open: boolean }) {
  return (
    <aside
      data-slot="sidebar"
      data-state={open ? 'expanded' : 'collapsed'}
      data-collapsible={open ? undefined : 'icon'}
      className={cn(
        'group/sidebar hidden w-[260px] shrink-0 data-[collapsible=icon]:w-14 md:flex motion-safe:transition-[width] motion-safe:duration-200 motion-safe:ease-in-out',
        className,
      )}
      {...props}
    />
  )
}
