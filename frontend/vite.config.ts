import { readFileSync } from 'node:fs'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { branding } from './src/config/branding'
import { config, readEnvironment } from './src/config/env'
export default defineConfig(({ mode }) => {
  const env = readEnvironment(loadEnv(mode, process.cwd()))
  const { name, description, short_name } = branding(env)
  return {
    envPrefix: Object.keys(config.shape),
    server: {
      proxy:
        mode !== 'development' || env.VITE_ENABLE_MOCK_API
          ? undefined
          : {
              '^/api/v[12]/': { target: 'http://127.0.0.1:8000', changeOrigin: false },
            },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('/node_modules/')) return
            if (/\/(react-dom|react|scheduler|react-router|react-router-dom)\//.test(id))
              return 'react-runtime'
            if (/\/(dexie|dexie-react-hooks)\//.test(id)) return 'indexed-db'
            if (id.includes('/zod/')) return 'validation'
            if (id.includes('/@radix-ui/') || id.includes('/lucide-react/')) return 'controls'
          },
        },
      },
    },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    plugins: [
      VitePWA({
        disable: !env.VITE_ENABLE_PWA,
        registerType: 'prompt',
        injectRegister: null,
        manifest: {
          name,
          short_name,
          description,
          theme_color: '#08796b',
          background_color: '#ffffff',
          display: 'standalone',
          start_url: '/',
          icons: [192, 512].map((n) => ({
            src: '/icon-' + n + '.png',
            sizes: n + 'x' + n,
            type: 'image/png',
          })),
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
        },
      }),
      {
        name: 'msw-dev',
        configureServer(server) {
          if (!env.VITE_ENABLE_MOCK_API) return
          server.middlewares.use('/mockServiceWorker.js', (_req, res) => {
            res.setHeader('Content-Type', 'text/javascript')
            res.end(readFileSync('node_modules/msw/lib/mockServiceWorker.js'))
          })
        },
      },
      react(),
      tailwind(),
      {
        name: 'metadata',
        transformIndexHtml: (html) =>
          html
            .replace('__TITLE__', name)
            .replace('__DESCRIPTION__', description.replaceAll('&', '&amp;').replaceAll('"', '&quot;')),
      },
    ],
  }
})
