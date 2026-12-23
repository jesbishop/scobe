/**
 * Runs inside a browser tab and returns the page's visual language as plain data (see
 * src/shared/pageStyleGuide.ts): colors weighted by visible area, the type scale, fonts, radii,
 * shadows, spacing, CSS custom properties and a few real buttons/inputs.
 */
export const STYLE_GUIDE_SCRIPT = String.raw`(() => {
  const MAX_ELEMENTS = 4000
  const vw = innerWidth, vh = Math.max(innerHeight, 1)
  const toHex = (value) => {
    const m = String(value || '').match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const parts = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number)
    const [r, g, b] = parts
    const a = parts.length > 3 ? parts[3] : 1
    if (![r, g, b].every(Number.isFinite) || a < 0.04) return null
    return { hex: '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase(), opacity: Math.round(a * 100) / 100 }
  }
  const visible = (el, rect) => {
    if (rect.width < 2 || rect.height < 2) return false
    if (rect.bottom < 0 || rect.top > vh * 3 || rect.right < 0 || rect.left > vw) return false
    const cs = getComputedStyle(el)
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05
  }
  const colors = new Map()
  const addColor = (value, role, weight) => {
    const c = toHex(value)
    if (!c || weight <= 0) return
    const key = c.hex + '|' + role
    const prev = colors.get(key)
    colors.set(key, { hex: c.hex, opacity: c.opacity, role, weight: (prev ? prev.weight : 0) + weight })
  }
  const bump = (map, key, by = 1) => { if (key == null || key === '') return; map.set(key, (map.get(key) || 0) + by) }
  const fonts = new Map(), radii = new Map(), shadows = new Map(), spacing = new Map()
  const text = new Map()
  const components = []
  const seenComponents = new Set()
  // Named by what the text looks like, since most sites don't use h1–h6 consistently.
  const roleOf = (el, size, weight) => {
    const tag = el.tagName.toLowerCase()
    if (/^h[1-6]$/.test(tag)) return { role: 'Heading ' + tag[1], tag }
    if (tag === 'button' || el.getAttribute('role') === 'button') return { role: 'Button', tag: 'button' }
    if (tag === 'a') return { role: 'Link', tag }
    if (size >= 32) return { role: 'Display', tag }
    if (size >= 22) return { role: 'Heading', tag }
    if (size >= 17) return { role: weight >= 600 ? 'Title' : 'Body large', tag }
    if (size >= 14) return { role: weight >= 600 ? 'Label' : 'Body', tag }
    if (size >= 13) return { role: 'Small', tag }
    return { role: 'Caption', tag }
  }
  const all = document.body ? document.body.getElementsByTagName('*') : []
  addColor(getComputedStyle(document.body || document.documentElement).backgroundColor, 'background', vw * vh * 2)
  addColor(getComputedStyle(document.documentElement).backgroundColor, 'background', vw * vh)
  let scanned = 0
  for (const el of all) {
    if (scanned++ > MAX_ELEMENTS) break
    if (/^(SCRIPT|STYLE|NOSCRIPT|META|LINK|BR|SVG|PATH|G|DEFS)$/i.test(el.tagName)) continue
    const rect = el.getBoundingClientRect()
    if (!visible(el, rect)) continue
    const cs = getComputedStyle(el)
    const area = Math.min(rect.width, vw) * Math.min(rect.height, vh)
    const bg = toHex(cs.backgroundColor)
    if (bg) addColor(cs.backgroundColor, area > vw * vh * 0.25 ? 'background' : 'surface', area)
    const bw = parseFloat(cs.borderTopWidth) || 0
    if (bw > 0 && cs.borderTopStyle !== 'none') addColor(cs.borderTopColor, 'border', (rect.width + rect.height) * bw)
    const r = parseFloat(cs.borderTopLeftRadius) || 0
    if (r > 0 && r < 1000 && (bg || bw)) bump(radii, Math.round(r))
    if (cs.boxShadow && cs.boxShadow !== 'none') bump(shadows, cs.boxShadow)
    for (const prop of ['paddingTop', 'paddingLeft', 'rowGap', 'columnGap']) {
      const v = Math.round(parseFloat(cs[prop]) || 0)
      if (v > 0 && v <= 128) bump(spacing, v)
    }
    const direct = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim()
    if (direct.length > 1) {
      const size = parseFloat(cs.fontSize) || 16
      const family = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim()
      bump(fonts, family, direct.length)
      addColor(cs.color, 'text', direct.length * size)
      const weight = Number(cs.fontWeight) || 400
      const { role, tag } = roleOf(el, size, weight)
      const lh = cs.lineHeight === 'normal' ? Math.round(size * 1.2) : Math.round(parseFloat(cs.lineHeight) || size * 1.2)
      const key = [role, family, Math.round(size), weight].join('|')
      const prev = text.get(key)
      text.set(key, {
        role, tag, fontFamily: family, fontSize: Math.round(size * 10) / 10, fontWeight: weight, lineHeight: lh,
        letterSpacing: cs.letterSpacing === 'normal' ? 0 : Math.round((parseFloat(cs.letterSpacing) || 0) * 100) / 100,
        color: (toHex(cs.color) || { hex: '#000000' }).hex,
        sample: prev ? prev.sample : direct.slice(0, 80), count: (prev ? prev.count : 0) + 1
      })
    }
    const tag = el.tagName.toLowerCase()
    const isButton = tag === 'button' || el.getAttribute('role') === 'button' || (tag === 'a' && (bg || bw) && r > 0)
    const isInput = (tag === 'input' && /^(text|email|search|password|url|tel|)$/i.test(el.type || '')) || tag === 'textarea'
    if ((isButton || isInput) && components.length < 12 && rect.width < 480 && rect.height < 90) {
      const label = isInput ? (el.placeholder || el.value || 'Input') : (el.innerText || el.getAttribute('aria-label') || '').trim().split('\n')[0].slice(0, 32)
      if (!label) continue
      const bgc = toHex(cs.backgroundColor)
      const sig = [isInput ? 'input' : 'button', bgc && bgc.hex, cs.color, Math.round(r), Math.round(rect.height)].join('|')
      if (seenComponents.has(sig)) continue
      seenComponents.add(sig)
      components.push({
        kind: isInput ? 'input' : tag === 'a' ? 'link' : 'button', label,
        background: bgc ? bgc.hex : 'transparent', backgroundOpacity: bgc ? bgc.opacity : 0,
        color: (toHex(cs.color) || { hex: '#000000' }).hex,
        borderColor: (toHex(cs.borderTopColor) || { hex: '#000000' }).hex, borderWidth: bw,
        radius: Math.round(r), paddingX: Math.round(parseFloat(cs.paddingLeft) || 0), paddingY: Math.round(parseFloat(cs.paddingTop) || 0),
        fontFamily: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), fontSize: Math.round(parseFloat(cs.fontSize) || 14), fontWeight: Number(cs.fontWeight) || 400,
        width: Math.round(rect.width), height: Math.round(rect.height), shadow: cs.boxShadow && cs.boxShadow !== 'none' ? cs.boxShadow : ''
      })
    }
  }
  // CSS custom properties defined on :root / html.
  const variables = []
  const seenVars = new Set()
  const rootStyle = getComputedStyle(document.documentElement)
  for (const sheet of Array.from(document.styleSheets)) {
    let rules
    try { rules = sheet.cssRules } catch { continue }
    for (const rule of Array.from(rules || [])) {
      if (!rule.style || !/^(:root|html)(\s*,|$)/.test((rule.selectorText || '').trim())) continue
      for (const name of Array.from(rule.style)) {
        if (!name.startsWith('--') || seenVars.has(name)) continue
        seenVars.add(name)
        const value = rootStyle.getPropertyValue(name).trim()
        if (value && value.length < 120) variables.push({ name, value })
        if (variables.length >= 400) break
      }
    }
  }
  // Accent: the most-used saturated color on buttons and links.
  const sat = (hex) => { const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; const mx = Math.max(...c), mn = Math.min(...c); return mx ? (mx - mn) / mx : 0 }
  for (const comp of components) {
    if (comp.background !== 'transparent' && sat(comp.background) > 0.3) addColor('rgb(' + [1, 3, 5].map((i) => parseInt(comp.background.slice(i, i + 2), 16)).join(',') + ')', 'accent', 50000)
    if (comp.kind === 'link' && sat(comp.color) > 0.3) addColor('rgb(' + [1, 3, 5].map((i) => parseInt(comp.color.slice(i, i + 2), 16)).join(',') + ')', 'accent', 20000)
  }
  const top = (map, n) => Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, n)
  const meta = document.querySelector('meta[name="theme-color"]')
  const abs = (value) => {
    if (!value) return ''
    try { return new URL(value, location.href).href } catch { return '' }
  }
  const iconHref = (rel) => {
    const link = Array.from(document.querySelectorAll('link[rel]')).find((el) =>
      String(el.getAttribute('rel') || '').toLowerCase().split(/\s+/).includes(rel)
    )
    return abs(link && link.getAttribute('href'))
  }
  const logo =
    abs(document.querySelector('img[alt*="logo" i], img[class*="logo" i], img[id*="logo" i], header img, [role="banner"] img, a[href="/"] img, a[aria-label*="home" i] img')?.getAttribute('src')) ||
    iconHref('apple-touch-icon') ||
    iconHref('icon') ||
    iconHref('shortcut icon') ||
    abs('/favicon.ico')
  const textStyles = Array.from(text.values())
    .sort((a, b) => b.fontSize - a.fontSize || b.count - a.count)
    .filter((style, i, list) => list.findIndex((other) => other.role === style.role && Math.abs(other.fontSize - style.fontSize) < 1 && other.fontWeight === style.fontWeight) === i)
    .slice(0, 12)
  return {
    title: document.title || location.hostname,
    url: location.href,
    host: location.hostname.replace(/^www\./, ''),
    logo: logo || undefined,
    themeColor: meta ? meta.getAttribute('content') : undefined,
    colors: Array.from(colors.values()).sort((a, b) => b.weight - a.weight).slice(0, 40),
    fonts: top(fonts, 4).map(([family, count]) => ({ family, count })),
    textStyles,
    radii: top(radii, 6).map(([value, count]) => ({ value, count })).sort((a, b) => a.value - b.value),
    shadows: top(shadows, 4).map(([value, count]) => ({ value, count })),
    spacing: top(spacing, 10).map(([value, count]) => ({ value, count })).sort((a, b) => a.value - b.value),
    components,
    variables
  }
})()`
