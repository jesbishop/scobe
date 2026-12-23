// Browser build of Scobe: the same renderer as the desktop app, with a web `window.vanta`
// (src/web) in place of the Electron preload. The Electron build (electron.vite.config.ts) is
// separate and unaffected. `npm run dev:web` serves it; `npm run build:web` writes site/app so
// the marketing site serves it at /app.
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { SNAPSHOT_SCRIPT } from './src/main/snapshotScript'
// @ts-expect-error -- plain ESM helper without type declarations
import { extensionFiles, zipFiles } from './snapshot-extension/pack.mjs'

const EXTENSION_ZIP = 'scobe-snapshot-extension.zip'
/** The Scobe Snapshot Chrome extension, zipped fresh so it always carries the current Snapshot script. */
const extensionZip = (): Buffer => zipFiles(extensionFiles(SNAPSHOT_SCRIPT))

const BASE = '/app/'

function csp(dev: boolean): string {
  return [
    "default-src 'self'",
    // Dev needs the React Refresh preamble, which Vite injects inline.
    `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    'img-src * data: blob:',
    "media-src 'self' data: blob:",
    // GitHub and GitLab APIs for repository import, Google Fonts, and dev HMR.
    "connect-src 'self' https: ws: wss:",
    // Live browsers on the canvas are iframes of whatever site is open.
    'frame-src https: http: blob: data:',
    "worker-src 'self' blob:"
  ].join('; ')
}

/** Serve the Snapshot script the desktop app injects into pages, for pasted-HTML snapshots. */
function scobeWeb(): Plugin {
  let dev = false
  return {
    name: 'scobe-web',
    configResolved(config) {
      dev = config.command === 'serve'
    },
    transformIndexHtml(html) {
      return html.replace('%SCOBE_WEB_CSP%', csp(dev))
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = (request.url || '').split('?')[0]
        if (path === `${BASE}scobe-snapshot.js`) {
          response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
          response.end(SNAPSHOT_SCRIPT)
          return
        }
        if (path === `${BASE}${EXTENSION_ZIP}`) {
          response.setHeader('Content-Type', 'application/zip')
          response.end(extensionZip())
          return
        }
        // The renderer links a few root files (the favicon); point them at the app's public files.
        if (/^\/favicon[\w-]*\.(svg|png)$/.test(path)) {
          request.url = BASE + path.slice(1)
        }
        next()
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'scobe-snapshot.js', source: SNAPSHOT_SCRIPT })
      this.emitFile({ type: 'asset', fileName: EXTENSION_ZIP, source: extensionZip() })
    }
  }
}

export default defineConfig({
  root: resolve(__dirname, 'src/web'),
  base: BASE,
  publicDir: resolve(__dirname, 'src/renderer/public'),
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/renderer')
    }
  },
  plugins: [react(), scobeWeb()],
  // Lets the shared renderer hide desktop-only UI (src/renderer/platform.ts).
  define: {
    'import.meta.env.VITE_SCOBE_WEB': JSON.stringify('true')
  },
  server: {
    host: '127.0.0.1',
    port: 5190,
    open: BASE,
    fs: { allow: [resolve(__dirname)] }
  },
  build: {
    outDir: resolve(__dirname, 'site/app'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 12000
  }
})
