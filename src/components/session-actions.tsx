import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { matchPath, useLocation, useNavigate } from 'react-router-dom'
import { useProfile, useProfilePath } from '@/api/profile-context'
import {
  cacheRenamedSession,
  deleteSession,
  renameSession,
  resetSessionHistory,
  sessionKeys,
} from '@/api/sessions'
import { RenameDeleteActions, type RenameDeleteAction } from '@/components/rename-delete-actions'
import { useRuns, useRunState } from '@/hooks/use-hermes-runs'

export function SessionActions({ id, title }: { id: string; title: string }) {
  const profile = useProfile()?.id
  const path = useProfilePath()
  const { discardConversation } = useRuns()
  const locked = useRunState((turns) => Boolean(turns[id]?.running || turns[id]?.checking))
  const [action, setAction] = useState<RenameDeleteAction['type']>()
  const query = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const mutation = useMutation({
    mutationFn: async (choice: RenameDeleteAction) => {
      if (choice.type === 'rename') return (await renameSession(id, choice.name, profile)).session
      await deleteSession(id, profile)
    },
    onSuccess: (session, choice) => {
      setAction(undefined)
      if (session) void cacheRenamedSession(query, session)
      if (choice.type === 'delete') {
        discardConversation(id)
        query.removeQueries({ queryKey: sessionKeys.detail(id) })
        query.removeQueries({ queryKey: sessionKeys.messages(id) })
        void resetSessionHistory(query, id)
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
      onSubmit={(choice) =>
        mutation.mutate(choice, {
          onSuccess: () => {
            if (
              choice.type === 'delete' &&
              matchPath(path('/c/:id'), location.pathname)?.params.id === id
            )
              void navigate(path('/'), { replace: true })
          },
        })
      }
      isPending={mutation.isPending}
      error={
        mutation.error && (
          <p role="alert" className="text-sm text-destructive">
            {mutation.error.message}
          </p>
        )
      }
      disabled={locked}
      triggerClassName="chat-history-action size-11 text-muted-foreground focus-visible:-outline-offset-2 md:size-8"
    />
  )
}
