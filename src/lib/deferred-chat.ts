import { lazy } from 'react'
import { matchRoutes } from 'react-router-dom'

let chat: Promise<typeof import('@/pages/chat')> | undefined

function loadChat() {
  return (chat ??= import('@/pages/chat'))
}

export const NewChat = lazy(() => loadChat().then((module) => ({ default: module.NewChat })))
export const Conversation = lazy(() =>
  loadChat().then((module) => ({ default: module.Conversation })),
)

export function preloadInitialChat(pathname: string) {
  const chatRoutes = [
    { path: '/' },
    { path: '/c/:id' },
    { path: '/p/:profile' },
    { path: '/p/:profile/c/:id' },
  ]
  if (matchRoutes(chatRoutes, pathname, import.meta.env.BASE_URL)) {
    // Start the request alongside the connection check on direct visits to chat.
    void loadChat().catch(() => {
      // The route boundary handles a rejected import when the route is rendered.
    })
  }
}
