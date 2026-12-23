import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command }) => {
  const nonce = command === 'serve' ? randomBytes(18).toString('base64') : undefined
  return {
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          browser: resolve(__dirname, 'src/preload/browser.ts')
        }
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer')
      }
    },
    ...(nonce ? { html: { cspNonce: nonce } } : {}),
    publicDir: resolve(__dirname, 'src/renderer/public'),
    plugins: [react(), ...(nonce ? [{
      name: 'scobe-development-csp',
      transformIndexHtml: {
        order: 'post' as const,
        handler: (html: string) => html.replace("script-src 'self'", "script-src 'self' 'nonce-" + nonce + "'")
      }
    }] : [])]
  }
  }
})
