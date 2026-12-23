// Runs in the page after snapshot.js (Scobe's Snapshot script): turns on its hover-and-click
// picker, waits for the picked element's layers, has the extension resolve images, then copies
// them for pasting into Scobe.
(() => {
  const NS = '__scobeSnapshotPicker'
  if (window[NS]) {
    window[NS].start()
    return
  }

  // Scobe recognizes clipboard text with this prefix (src/renderer/snapshotClipboard.ts).
  const PREFIX = 'scobe-snapshot:1:'
  let timer = 0
  let toastHost = null
  let toastTimer = 0

  function toast(text, { error = false, sticky = false } = {}) {
    if (!toastHost) {
      toastHost = document.createElement('div')
      toastHost.setAttribute('data-vanta-snapshot', '1')
      toastHost.style.cssText = 'all:initial;position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;'
      const shadow = toastHost.attachShadow({ mode: 'open' })
      shadow.innerHTML = '<style>div{font:500 13px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;background:#000;padding:10px 16px;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.25);max-width:420px;text-align:center}div.error{background:#8a1c1c}</style><div></div>'
    }
    const box = toastHost.shadowRoot.querySelector('div')
    box.textContent = text
    box.className = error ? 'error' : ''
    if (!toastHost.isConnected) document.documentElement.appendChild(toastHost)
    clearTimeout(toastTimer)
    if (!sticky) toastTimer = setTimeout(hideToast, error ? 5000 : 3200)
  }

  function hideToast() {
    clearTimeout(toastTimer)
    toastHost?.remove()
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // The page may not allow it (no focus, a permissions policy); the extension can still copy.
      const result = await chrome.runtime.sendMessage({ type: 'scobe:copy', text })
      return Boolean(result?.ok)
    }
  }

  async function finish(tree) {
    const snapshot = window.__vantaSnapshot
    snapshot.disable()
    hideToast()
    // Let the page repaint without the highlight before the extension takes screenshot crops.
    await new Promise(resolve => setTimeout(resolve, 80))
    const view = { x: window.scrollX, y: window.scrollY, w: window.innerWidth, h: window.innerHeight }
    const resolved = await chrome.runtime.sendMessage({ type: 'scobe:resolve', tree, view })
    if (!resolved?.ok) throw new Error(resolved?.error || 'Could not load the images in this snapshot.')
    toast('Copying…', { sticky: true })
    const payload = PREFIX + JSON.stringify({ source: { url: location.href, title: document.title }, tree: resolved.tree })
    if (!(await copy(payload))) throw new Error('Could not copy the snapshot. Try again.')
    toast('Copied. Paste into Scobe with Ctrl+V (⌘V on Mac).')
  }

  function stop() {
    clearInterval(timer)
    timer = 0
    window.__vantaSnapshot?.disable()
  }

  function start() {
    const snapshot = window.__vantaSnapshot
    if (!snapshot) {
      toast('Snapshot could not start on this page.', { error: true })
      return
    }
    stop()
    hideToast()
    snapshot.enable()
    timer = setInterval(() => {
      const result = snapshot.consume()
      if (!result || result.status === 'pending') return
      clearInterval(timer)
      timer = 0
      if (result.status === 'cancel') {
        stop()
        return
      }
      if (result.status === 'error' || !result.tree) {
        stop()
        toast(result.message || 'Snapshot failed.', { error: true })
        return
      }
      finish(result.tree).catch(error => {
        stop()
        toast(error?.message || 'Snapshot failed.', { error: true })
      })
    }, 120)
  }

  window[NS] = { start }
  start()
})()
