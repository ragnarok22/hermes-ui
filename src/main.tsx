import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ApiError } from '@/api/client'
import { appUpdates } from '@/lib/app-updates'
import { preloadInitialChat } from '@/lib/deferred-chat'
import './index.css'
import App from './app.tsx'

if (import.meta.env.PROD) {
  window.addEventListener('vite:preloadError', (event) => {
    appUpdates.reportDeferredAssetError((event as Event & { payload: unknown }).payload)
  })

  if ('serviceWorker' in navigator) {
    const register = () =>
      void appUpdates.register(navigator.serviceWorker, `${import.meta.env.BASE_URL}sw.js`)
    if (document.readyState === 'complete') register()
    else window.addEventListener('load', register, { once: true })

    window.addEventListener('online', appUpdates.checkForUpdate)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') appUpdates.checkForUpdate()
    })
  }
}

preloadInitialChat(window.location.pathname)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => count < 2 && error instanceof ApiError && error.retryable,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
