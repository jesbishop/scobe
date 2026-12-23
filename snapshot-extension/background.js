// Scobe Snapshot: the toolbar button (or Alt+Shift+S) starts Scobe's Snapshot picker on the page.
// The page side (picker.js) serializes the picked element; this worker fills in what a page can't
// read on its own (cross-origin images, CSS-mask icons, screenshot crops), the same way the
// desktop app does, and copies the result for pasting into Scobe.

async function startSnapshot(tab) {
  if (!tab?.id || !/^(https?|file):/i.test(tab.url || '')) {
    await flashBadge(tab?.id, '!', 'Snapshot works on websites, not browser pages.')
    return
  }
  try {
    // snapshot.js is Scobe's Snapshot script, copied in when the extension is built.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['snapshot.js', 'picker.js'] })
  } catch (error) {
    await flashBadge(tab.id, '!', `Snapshot can't run on this page: ${error?.message || error}`)
  }
}
self.startSnapshot = startSnapshot

chrome.action.onClicked.addListener(tab => { void startSnapshot(tab) })

async function flashBadge(tabId, text, title) {
  if (tabId == null) return
  await chrome.action.setBadgeBackgroundColor({ tabId, color: '#000000' })
  await chrome.action.setBadgeText({ tabId, text })
  await chrome.action.setTitle({ tabId, title })
  setTimeout(() => {
    void chrome.action.setBadgeText({ tabId, text: '' })
    void chrome.action.setTitle({ tabId, title: 'Scobe Snapshot (Alt+Shift+S)' })
  }, 4000)
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'scobe:resolve') {
    resolveAssets(message.tree, message.view, sender.tab).then(
      tree => sendResponse({ ok: true, tree }),
      error => sendResponse({ ok: false, error: String(error?.message || error) })
    )
    return true
  }
  if (message?.type === 'scobe:copy') {
    copyText(message.text).then(
      ok => sendResponse({ ok }),
      error => sendResponse({ ok: false, error: String(error?.message || error) })
    )
    return true
  }
  return false
})

// ---------- Clipboard fallback (an offscreen document can copy without a click) ----------

async function copyText(text) {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })
  if (!contexts.length) {
    await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['CLIPBOARD'], justification: 'Copy the snapshot so it can be pasted into Scobe.' })
  }
  const result = await chrome.runtime.sendMessage({ target: 'scobe-offscreen', type: 'copy', text })
  return Boolean(result?.ok)
}

// ---------- Assets (ported from src/main/chrome.ts resolveSnapshotAssets) ----------

const IMAGE_EXT_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp' }

function base64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

async function blobDataUrl(blob) {
  return `data:${blob.type};base64,${base64(new Uint8Array(await blob.arrayBuffer()))}`
}

async function fetchWithTimeout(url, ms = 6000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    return await fetch(url, { signal: controller.signal, credentials: 'include' })
  } finally {
    clearTimeout(timer)
  }
}

async function fetchImageDataUrl(url, edge) {
  if (!/^https?:/i.test(url)) return null
  try {
    const response = await fetchWithTimeout(url)
    if (!response.ok) return null
    let mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!mime.startsWith('image/')) mime = IMAGE_EXT_MIME[(url.split(/[?#]/)[0].split('.').pop() || '').toLowerCase()] || ''
    if (!mime) return null
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (!bytes.length || bytes.length > 12 * 1024 * 1024) return null
    const maxEdge = Math.min(1600, Math.max(96, Math.round(edge * 2)))
    if ((mime === 'image/jpeg' || mime === 'image/png') && bytes.length > 160 * 1024) {
      try {
        const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }))
        const side = Math.max(bitmap.width, bitmap.height)
        if (side > maxEdge) {
          const scale = maxEdge / side
          const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
          canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
          return blobDataUrl(await canvas.convertToBlob(mime === 'image/png' ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.86 }))
        }
      } catch {
        /* keep the original bytes */
      }
    }
    return `data:${mime};base64,${base64(bytes)}`
  } catch {
    return null
  }
}

async function fetchSvgText(url) {
  try {
    if (url.startsWith('data:image/svg+xml')) {
      const comma = url.indexOf(',')
      const body = url.slice(comma + 1)
      return url.slice(0, comma).includes(';base64') ? new TextDecoder().decode(Uint8Array.from(atob(body), c => c.charCodeAt(0))) : decodeURIComponent(body)
    }
    if (!/^https?:/i.test(url)) return null
    const response = await fetchWithTimeout(url)
    if (!response.ok) return null
    const text = await response.text()
    return /<svg[\s>]/i.test(text) ? text : null
  } catch {
    return null
  }
}

let maskSeq = 0
function maskedSvgMarkup(source, node, color, meet) {
  const w = Math.max(1, Math.round(node.width || 1))
  const h = Math.max(1, Math.round(node.height || 1))
  const id = `vmask${(maskSeq++).toString(36)}${Date.now().toString(36)}`
  const href = `data:image/svg+xml;base64,${base64(new TextEncoder().encode(source))}`
  const fit = meet ? 'xMidYMid meet' : 'none'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" style="display:block">` +
    `<defs><mask id="${id}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}">` +
    `<image href="${href}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="${fit}"/></mask></defs>` +
    `<rect width="${w}" height="${h}" fill="${color.hex}" fill-opacity="${color.opacity}" mask="url(#${id})"/></svg>`
}

async function pool(items, size, work) {
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (cursor < items.length) await work(items[cursor++])
  }))
}

async function resolveAssets(tree, view, tab) {
  const all = []
  const visit = node => {
    all.push(node)
    for (const child of node.children || []) visit(child)
  }
  visit(tree)

  const images = new Map()
  await pool(all.filter(node => node.fetchSrc), 8, async node => {
    const edge = Math.max(node.width || 0, node.height || 0)
    if (!images.has(node.fetchSrc)) images.set(node.fetchSrc, fetchImageDataUrl(node.fetchSrc, edge))
    const data = await images.get(node.fetchSrc)
    if (!data) return
    if (!node.fetchBg) node.kind = 'image'
    node.fill = { type: 'image', dataUrl: data }
    // Scobe turns fetched SVG files into vector markup when it pastes them.
    if (!node.fetchBg && data.startsWith('data:image/svg+xml;base64,')) node.svgFromFetch = true
    delete node.shot
  })

  const masks = new Map()
  await pool(all.filter(node => node.maskSrc && node.maskColor), 6, async node => {
    if (!masks.has(node.maskSrc)) masks.set(node.maskSrc, fetchSvgText(node.maskSrc))
    const source = await masks.get(node.maskSrc)
    if (!source) return
    const markup = maskedSvgMarkup(source, node, node.maskColor, node.maskFit === 'meet')
    node.svg = markup
    node.kind = 'image'
    node.fill = { type: 'image', dataUrl: `data:image/svg+xml;base64,${base64(new TextEncoder().encode(markup))}` }
    delete node.shot
  })

  // Anything the page couldn't serialize (canvas, video, tainted images) is cropped from a
  // screenshot. The visible part of the tab is what Chrome can capture.
  const shots = all.filter(node => node.shot && node.kind === 'image' && !(node.fill?.type === 'image' && node.fill.dataUrl))
  if (shots.length && tab?.windowId != null && view?.w >= 1 && view?.h >= 1) {
    try {
      const capture = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' })
      const bitmap = await createImageBitmap(await (await fetch(capture)).blob())
      const scaleX = bitmap.width / view.w
      const scaleY = bitmap.height / view.h
      for (const node of shots) {
        const shot = node.shot
        const at = shot.fixed ? { x: shot.x, y: shot.y } : { x: shot.x + (shot.sx || 0) - view.x, y: shot.y + (shot.sy || 0) - view.y }
        let x = Math.round(at.x * scaleX)
        let y = Math.round(at.y * scaleY)
        let width = Math.round(shot.width * scaleX)
        let height = Math.round(shot.height * scaleY)
        if (x < 0) { width += x; x = 0 }
        if (y < 0) { height += y; y = 0 }
        if (x + width > bitmap.width) width = bitmap.width - x
        if (y + height > bitmap.height) height = bitmap.height - y
        if (width < 1 || height < 1) continue
        const canvas = new OffscreenCanvas(width, height)
        canvas.getContext('2d').drawImage(bitmap, x, y, width, height, 0, 0, width, height)
        node.kind = 'image'
        node.fill = { type: 'image', dataUrl: await blobDataUrl(await canvas.convertToBlob({ type: 'image/png' })) }
      }
    } catch {
      /* no screenshot: the layers still paste */
    }
  }

  for (const node of all) {
    delete node.shot
    delete node.fetchSrc
    delete node.fetchBg
    delete node.maskSrc
    delete node.maskColor
    delete node.maskFit
  }
  return tree
}
