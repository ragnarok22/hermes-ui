import { MoreHorizontal } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type RenameDeleteAction = { type: 'rename'; name: string } | { type: 'delete' }

const copy = {
  chat: {
    inputLabel: 'Title',
    renameDescription: 'Enter a new title.',
    deleteDescription: 'Hermes will delete this conversation.',
  },
  task: {
    inputLabel: 'Task name',
    renameDescription: 'Enter a new name.',
    deleteDescription: 'Hermes will stop running this task.',
  },
}

export function RenameDeleteActions({
  kind,
  name,
  action,
  onActionChange,
  onSubmit,
  onEdit,
  isPending,
  error,
  disabled,
  triggerClassName,
}: {
  kind: keyof typeof copy
  name: string
  action: RenameDeleteAction['type'] | undefined
  onActionChange: (action: RenameDeleteAction['type'] | undefined) => void
  onSubmit: (action: RenameDeleteAction) => void
  onEdit?: (trigger: HTMLButtonElement | null) => void
  isPending: boolean
  error: ReactNode
  disabled?: boolean
  triggerClassName?: string
}) {
  const [draft, setDraft] = useState(name)
  const trigger = useRef<HTMLButtonElement>(null)
  const labels = copy[kind]
  const isRenaming = action === 'rename'
  const trimmedName = draft.trim()

  function open(nextAction: RenameDeleteAction['type']) {
    setDraft(name)
    onActionChange(nextAction)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            size="icon-sm"
            variant="ghost"
            className={triggerClassName}
            disabled={disabled}
            aria-label={'Actions for ' + name}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {onEdit ? (
            <DropdownMenuItem onSelect={() => onEdit(trigger.current)}>Edit</DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => open('rename')}>Rename</DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onSelect={() => open('delete')}>
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={Boolean(action)}
        onOpenChange={(open) => {
          if (!open && !isPending) onActionChange(undefined)
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            trigger.current?.focus()
          }}
        >
          <DialogTitle>{`${isRenaming ? 'Rename' : 'Delete'} ${kind}`}</DialogTitle>
          <DialogDescription>
            {isRenaming ? labels.renameDescription : labels.deleteDescription}
          </DialogDescription>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (isPending) return
              if (action === 'rename' && trimmedName)
                onSubmit({ type: 'rename', name: trimmedName })
              if (action === 'delete') onSubmit({ type: 'delete' })
            }}
          >
            {isRenaming && (
              <input
                value={draft}
                aria-label={labels.inputLabel}
                onChange={(event) => setDraft(event.target.value)}
                className="rounded-lg border px-3 py-2"
              />
            )}
            {error}
            <Button
              type="submit"
              className="justify-self-end rounded-full"
              variant={action === 'delete' ? 'destructive' : 'default'}
              disabled={isPending || (isRenaming && !trimmedName)}
            >
              {isRenaming ? 'Save' : 'Delete'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
