import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import './inviteMembers.css'

/** The Scobe Snapshot extension zip, built next to the web app (vite.web.config.ts). */
export const SNAPSHOT_EXTENSION_ZIP = `${import.meta.env.BASE_URL}scobe-snapshot-extension.zip`

/** How to install the Scobe Snapshot Chrome extension (shown from "Get Snapshot" in the browser version). */
export function GetSnapshotDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onClose])

  return createPortal(
    <div className="invite-backdrop" data-chrome-overlay="" onPointerDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="invite-dialog get-snapshot-dialog" role="dialog" aria-modal="true" aria-labelledby="get-snapshot-title">
        <h2 id="get-snapshot-title">Get Scobe Snapshot</h2>
        <p className="invite-sub">Snapshot any part of a website in Chrome, then paste it into Scobe as editable layers.</p>
        <ol className="get-snapshot-steps">
          <li>Download the extension and unzip it.</li>
          <li>Open <code>chrome://extensions</code> and turn on <strong>Developer mode</strong>.</li>
          <li>Click <strong>Load unpacked</strong> and choose the unzipped folder.</li>
        </ol>
        <div className="invite-note">
          <span>On any page, click the Scobe icon in the toolbar (or press Alt+Shift+S), pick an element, then paste here with Ctrl+V.</span>
        </div>
        <footer>
          <button type="button" className="invite-secondary" onClick={onClose}>Not now</button>
          <a className="invite-primary get-snapshot-download" href={SNAPSHOT_EXTENSION_ZIP} download="scobe-snapshot-extension.zip" onClick={() => window.setTimeout(onClose, 0)}>Download extension</a>
        </footer>
      </div>
    </div>,
    document.body
  )
}
