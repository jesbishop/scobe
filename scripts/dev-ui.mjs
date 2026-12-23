import { resolveConfig } from 'electron-vite'
import { build, createServer } from 'vite'

// Keep the UI server independent of Electron so desktop launches can attach to it.
const resolved = await resolveConfig({ root: process.cwd() }, 'serve', 'development')
if (!resolved.config?.renderer) throw new Error('Scobe renderer configuration is missing.')
const renderer = resolved.config.renderer
const server = await createServer({ ...renderer, server: { ...renderer.server, host: '127.0.0.1', port: 5173, strictPort: true } })
await server.listen()
server.printUrls()
for (const [label, config] of [['main', resolved.config.main], ['preload', resolved.config.preload]]) {
  if (!config) continue
  const watcher = await build({ ...config, build: { ...config.build, watch: {} } })
  watcher.on('event', event => {
    if (event.code === 'END') {
      console.log(`Scobe ${label} updated.`)
      if (label === 'preload') server.ws.send({ type: 'full-reload' })
    }
  })
}
console.log('Scobe live UI ready. Open the local Electron launcher; renderer changes update automatically.')
