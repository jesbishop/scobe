# Scobe in the browser

The browser version runs the same renderer as the desktop app (`src/renderer`). `src/web` gives it a browser version of `window.vanta`, the API the Electron preload provides on the desktop. The Electron build (`electron.vite.config.ts`, `src/main`, `src/preload`) is separate and does not change.

## Commands

- `npm run dev:web` runs the Vite dev server at http://127.0.0.1:5190/app/ and opens it in your browser. Set `BROWSER=none` to stop it opening a tab.
- `npm run build:web` builds into `site/app`, so the marketing site serves it at `/app` (the hero's "Open in browser" button links there).
- `npm run preview:web` serves `site/` on port 4321, the same way the marketing site is served locally.

## Deploying

The marketing site is static (Vercel, `site/vercel.json`). Run `npm run build:web` before deploying, so the deploy includes `site/app`. You can either commit `site/app`, or set the Vercel build command to `npm ci && npm run build:web` with `site` as the output directory. The build is about 11 MB. The TypeScript parser, which is used only to read components during a repository import, is split into its own chunk and loads only when an import needs it.

## What works in the browser

- Home, files, pages, every canvas design and editing tool, layers, the inspector, components, variables, the design system panel, dev mode, comments, prototypes already on the canvas, and undo history.
- Saving. The workspace (camera, layers, pages, browser frames) is saved in IndexedDB (`scobe-web` database), and the renderer's own localStorage and IndexedDB data is kept as usual. Everything is stored per browser and per origin.
- A black "Get Snapshot" button sits at the top right of the title bar, where the desktop app has its window buttons. It opens a dialog to install the Scobe Snapshot Chrome extension (`snapshot-extension/`, see its README). The extension snapshots any part of a website and copies it; pasting with Ctrl+V adds it as editable layers, in the web app and in the desktop app.
- Design system import:
  - From a folder or a single file, using the browser's file picker.
  - From pasted CSS.
  - From GitHub, using the GitHub API and raw.githubusercontent.com, because GitHub's zip download blocks cross-origin requests. Private repositories need a token.
  - From GitLab, using its archive zip, which allows cross-origin requests.
  - Tokens for these imports are kept only for the browser tab's session.
- Snapshot of pasted HTML. Paste HTML markup onto the canvas and it becomes editable layers. Scripts in the pasted markup don't run.
- The color sampler uses the browser's EyeDropper.

## Desktop only (a "… is in the desktop app" prompt explains it)

- Live browsers on the canvas. The Tabs rail item, the Browser tool and its `B` shortcut are hidden in the browser version (`IS_WEB` in `src/renderer/platform.ts`), and browser frames from older saves are dropped. Too many sites refuse to load inside another site. The iframe support is still in `src/web/livePages.ts` (including YouTube, Vimeo and Maps embeds): set `LIVE_BROWSERS` in `src/web/vantaWeb.ts` to `true` and remove the `IS_WEB` checks to bring it back.
- Snapshot, inspect, measure and style guides from live sites.
- Running repositories (npm install, dev server), repository pages, flow recording, design branches, and rendered component capture.
- The MCP server and connecting coding agents. "Open in agent" copies the prompt to the clipboard instead.
- Chat with Scobe, quick edits, voice and dictation, Create SVG, remove background, Scobe accounts, and team invites.
