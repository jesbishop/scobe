# Scobe Snapshot (Chrome extension)

Snapshot any part of a website in Chrome, then paste it into Scobe (desktop or browser version) as editable layers.

## Using it

1. On any website, click the Scobe icon in the toolbar, or press Alt+Shift+S.
2. Hover to highlight an element. Use ↑ / ↓ to pick its parent or child. Click (or press Enter) to snapshot it, or press Esc to cancel.
3. When the toast says "Copied", paste into Scobe with Ctrl+V (⌘V on a Mac).

## How it works

- `snapshot.js` is Scobe's own Snapshot script (`src/main/snapshotScript.ts`), the same one the desktop app injects into its live browsers. It is copied in at build time and isn't stored in this folder.
- `picker.js` turns on the Snapshot picker and waits for the picked element's layers.
- `background.js` fills in what the page can't read: cross-origin images, CSS-mask icons, and screenshot crops of anything still unreadable. It ports `resolveSnapshotAssets` from `src/main/chrome.ts`, but crops only from the visible part of the tab.
- The result is copied as text starting with `scobe-snapshot:1:`. Scobe reads it in `src/renderer/snapshotClipboard.ts` and pastes it through the same import the desktop Snapshot uses.

## Building and installing

- `npm run build:extension` writes `dist/snapshot-extension` (for "Load unpacked" in `chrome://extensions` with Developer mode on) and `dist/scobe-snapshot-extension.zip`.
- `npm run build:web` also puts the zip at `site/app/scobe-snapshot-extension.zip`. "Get Snapshot" in the browser version of Scobe links to it.
- To publish on the Chrome Web Store, upload the zip from `npm run build:extension`.
