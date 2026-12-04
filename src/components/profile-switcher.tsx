import { ChevronsUpDown, Layers, Plus } from 'lucide-react'
import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { profileHome, profileLabel, useProfile } from '@/api/profile-context'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export function ProfileSwitcher({
  collapsed,
  onAdd,
}: {
  collapsed?: boolean
  onAdd: (trigger: HTMLButtonElement | null) => void
}) {
  const profile = useProfile()
  const navigate = useNavigate()
  const trigger = useRef<HTMLButtonElement>(null)
  if (!profile) return null
  const label = `Hermes profile: ${profileLabel(profile.id)}`

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          ref={trigger}
          type="button"
          aria-label={label}
          title={collapsed ? label : undefined}
          className={cn(
            'mb-2 flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-sidebar-border px-2 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring md:min-h-9',
            collapsed && 'justify-center px-0',
          )}
        >
          <Layers aria-hidden="true" className="size-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {profileLabel(profile.id)}
              </span>
              <ChevronsUpDown
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-44">
        <DropdownMenuRadioGroup
          value={profile.id}
          onValueChange={(id) => void navigate(profileHome(id))}
        >
          {profile.profiles.map((id) => (
            <DropdownMenuRadioItem
              key={id}
              value={id}
              className="min-h-10 cursor-pointer px-2 md:min-h-8"
            >
              <span className="truncate">{profileLabel(id)}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <div className="my-1 border-t border-border" role="separator" />
        <DropdownMenuItem
          className="min-h-10 cursor-pointer px-2 md:min-h-8"
          onSelect={() => onAdd(trigger.current)}
        >
          <Plus aria-hidden="true" /> Connect another profile
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
