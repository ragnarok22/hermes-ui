import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { matchPath, useLocation, useNavigate } from 'react-router-dom'
import { deleteSession, renameSession, sessionKeys } from '@/api/sessions'
import { RenameDeleteActions, type RenameDeleteAction } from '@/components/rename-delete-actions'

export function SessionActions({
  id,
  title,
  disabled,
}: {
  id: string
  title: string
  disabled?: boolean
}) {
  const [action, setAction] = useState<RenameDeleteAction['type']>()
  const query = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const mutation = useMutation({
    mutationFn: async (choice: RenameDeleteAction) => {
      if (choice.type === 'rename') await renameSession(id, choice.name)
      else await deleteSession(id)
    },
    onSuccess: (_, choice) => {
      setAction(undefined)
      void query.invalidateQueries({ queryKey: sessionKeys.list })
      if (choice.type === 'rename')
        void query.invalidateQueries({ queryKey: sessionKeys.detail(id) })
      else {
        if (matchPath('/c/:id', location.pathname)?.params.id === id)
          void navigate('/', { replace: true })
        query.removeQueries({ queryKey: sessionKeys.detail(id) })
        query.removeQueries({ queryKey: sessionKeys.messages(id) })
      }
    },
  })

  return (
    <RenameDeleteActions
      kind="chat"
      name={title}
      action={action}
      onActionChange={(nextAction) => {
        if (nextAction) mutation.reset()
        setAction(nextAction)
      }}
      onSubmit={mutation.mutate}
      isPending={mutation.isPending}
      error={
        mutation.error && (
          <p role="alert" className="text-sm text-destructive">
            {mutation.error.message}
          </p>
        )
      }
      disabled={disabled}
      triggerClassName="shrink-0 text-muted-foreground"
    />
  )
}
