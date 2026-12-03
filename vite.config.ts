/// <reference lib="webworker" />

import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import packageInfo from './package.json' with { type: 'json' }
import securityHeaders from './server/security-headers.json' with { type: 'json' }
import { renderPageMetadata } from './shared/page-metadata.ts'

const offlineShell = 'index.html?offline-shell'

export default defineConfig(({ mode }) => {
  let base = '/'
  const shellAssets = new Set<string>()
  const proxy = {
    target: `http://127.0.0.1:${loadEnv(mode, process.cwd(), 'PORT').PORT || 8080}`,
    changeOrigin: false,
  }
  return {
    define: {
      __HERMES_UI_VERSION__: JSON.stringify(
        process.env.HERMES_UI_BUILD_VERSION || packageInfo.version,
      ),
    },
    server: {
      headers: securityHeaders,
      proxy: { '/hermes': proxy, '/ui-api': proxy },
    },
    preview: { headers: securityHeaders },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'vite-plugin-page-metadata',
        configResolved(config) {
          base = config.base
        },
        transformIndexHtml(html, context) {
          const address =
            context.server?.config.server.origin ??
            context.server?.resolvedUrls?.local[0] ??
            context.server?.resolvedUrls?.network[0]
          return renderPageMetadata(html, {
            base,
            origin: address ? new URL(address).origin : undefined,
            pathname: (context.originalUrl ?? context.path).split(/[?#]/, 1)[0],
          })
        },
      },
      {
        name: 'vite-plugin-precache-app-shell',
        apply: 'build',
        generateBundle: {
          order: 'post',
          handler(_, bundle) {
            shellAssets.clear()

            // Only follow static imports; route chunks and syntax highlighting load on demand.
            function addShellAssets(fileName: string) {
              const chunk = bundle[fileName]
              if (chunk?.type !== 'chunk' || shellAssets.has(fileName)) return

              shellAssets.add(fileName)
              chunk.viteMetadata?.importedCss.forEach((file) => shellAssets.add(file))
              chunk.viteMetadata?.importedAssets.forEach((file) => shellAssets.add(file))
              chunk.imports.forEach(addShellAssets)
            }

            for (const chunk of Object.values(bundle)) {
              if (chunk.type === 'chunk' && chunk.isEntry) addShellAssets(chunk.fileName)
            }
          },
        },
      },
      VitePWA({
        injectRegister: false,
        includeAssets: ['favicon.ico', 'icons/favicon-32.png', 'icons/apple-touch-icon.png'],
        manifest: {
          id: './',
          name: 'Hermes UI',
          short_name: 'Hermes',
          description: 'A web interface for Hermes.',
          display: 'standalone',
          background_color: '#ffffff',
          theme_color: '#ffffff',
          icons: [
            { src: 'icons/hermes-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/hermes-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'icons/hermes-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          clientsClaim: true,
          skipWaiting: false,
          globPatterns: ['**/*.{html,js,css,woff2,webp}'],
          manifestTransforms: [
            (entries) => ({
              // Keep the offline copy separate so earlier installations cannot mask live HTML.
              manifest: entries
                .filter(({ url }) => !url.startsWith('assets/') || shellAssets.has(url))
                .map((entry) =>
                  entry.url === 'index.html' ? { ...entry, url: offlineShell } : entry,
                ),
              warnings: [],
            }),
          ],
          navigateFallback: null,
          runtimeCaching: [
            {
              urlPattern: ({ request, sameOrigin, url }) => {
                if (!sameOrigin || request.mode !== 'navigate') return false
                const scope = new URL(
                  (self as unknown as ServiceWorkerGlobalScope).registration.scope,
                ).pathname
                return (
                  url.pathname.startsWith(scope) &&
                  !/^(?:hermes|ui-api|assets)(?:\/|$)/.test(url.pathname.slice(scope.length))
                )
              },
              handler: 'NetworkOnly',
              options: { precacheFallback: { fallbackURL: offlineShell } },
            },
            {
              urlPattern: ({ sameOrigin, url }) =>
                sameOrigin &&
                url.pathname.startsWith(new URL('assets/', self.location.href).pathname) &&
                /\/[^/]+-[\w-]{8}\.[\w.]+$/.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'hermes-ui-versioned-assets',
                cacheableResponse: { statuses: [200] },
                expiration: { maxEntries: 200 },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
  }
})
