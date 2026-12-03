import { MoreHorizontal } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { matchPath, useLocation, useNavigate } from 'react-router-dom'
import { deleteSession, renameSession, sessionKeys } from '@/api/sessions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export function SessionActions({
  id,
  title,
  disabled,
}: {
  id: string
  title: string
  disabled?: boolean
}) {
  const [action, setAction] = useState<'rename' | 'delete'>()
  const [name, setName] = useState(title)
  const query = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const mutation = useMutation({
    mutationFn: async (choice: 'rename' | 'delete') => {
      if (choice === 'rename') await renameSession(id, name.trim())
      else await deleteSession(id)
    },
    onSuccess: (_, choice) => {
      setAction(undefined)
      void query.invalidateQueries({ queryKey: sessionKeys.list })
      if (choice === 'rename') void query.invalidateQueries({ queryKey: sessionKeys.detail(id) })
      else {
        if (matchPath('/c/:id', location.pathname)?.params.id === id)
          void navigate('/', { replace: true })
        query.removeQueries({ queryKey: sessionKeys.detail(id) })
        query.removeQueries({ queryKey: sessionKeys.messages(id) })
      }
    },
  })

  function open(choice: 'rename' | 'delete') {
    mutation.reset()
    setName(title)
    setAction(choice)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            className="shrink-0 text-muted-foreground"
            disabled={disabled}
            aria-label={'Actions for ' + title}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => open('rename')}>Rename</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => open('delete')}>
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={Boolean(action)}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setAction(undefined)
        }}
      >
        <DialogContent>
          <DialogTitle>{action === 'rename' ? 'Rename chat' : 'Delete chat'}</DialogTitle>
          <DialogDescription>
            {action === 'rename' ? 'Enter a new title.' : 'Hermes will delete this conversation.'}
          </DialogDescription>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (action) mutation.mutate(action)
            }}
          >
            {action === 'rename' && (
              <input
                value={name}
                aria-label="Title"
                onChange={(event) => setName(event.target.value)}
                className="rounded-lg border px-3 py-2"
              />
            )}
            {mutation.error && (
              <p role="alert" className="text-sm text-destructive">
                {mutation.error.message}
              </p>
            )}
            <Button
              type="submit"
              className="justify-self-end rounded-full"
              variant={action === 'delete' ? 'destructive' : 'default'}
              disabled={mutation.isPending || (action === 'rename' && !name.trim())}
            >
              {action === 'rename' ? 'Save' : 'Delete'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
