import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import securityHeaders from './server/security-headers.json' with { type: 'json' }

export default defineConfig(({ mode }) => {
  const proxy = {
    target: `http://127.0.0.1:${loadEnv(mode, process.cwd(), 'PORT').PORT || 8080}`,
    changeOrigin: false,
  }
  return {
    server: {
      headers: securityHeaders,
      proxy: { '/hermes': proxy, '/ui-api': proxy },
    },
    preview: { headers: securityHeaders },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        includeAssets: ['icons/apple-touch-icon.png'],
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
          globPatterns: ['**/*.{html,js,css,woff2}'],
          navigateFallbackDenylist: [/^\/(?:hermes|ui-api)(?:\/|$)/],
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
