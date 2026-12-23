import type { AutoLayout, DesignNode } from '../shared/types'
import type { PageColor, PageStyleGuide } from '../shared/pageStyleGuide'
import { remeasureText } from './textLayout'

const WIDTH = 880
const PAD = 40
const INNER = WIDTH - PAD * 2
const INK = '#0B0D10'
const MUTED = '#6B7280'
const LINE = '#E7E9ED'
const SUBTLE = '#F6F7F9'
const MONO = 'JetBrains Mono'
const ROLE_ORDER: PageColor['role'][] = ['accent', 'background', 'surface', 'text', 'border']
const ROLE_LABEL: Record<PageColor['role'], string> = { accent: 'Accent', background: 'Background', surface: 'Surface', text: 'Text', border: 'Border' }

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16)
  const channel = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}

const onColor = (hex: string) => (luminance(hex) > 0.4 ? INK : '#FFFFFF')

/** One swatch per color: the role it plays most (accent wins), heaviest first, accents up front. */
function paletteOf(colors: PageColor[]): PageColor[] {
  const byHex = new Map<string, PageColor>()
  for (const color of colors) {
    const prev = byHex.get(color.hex)
    if (!prev) byHex.set(color.hex, { ...color })
    else {
      prev.weight += color.weight
      if (ROLE_ORDER.indexOf(color.role) < ROLE_ORDER.indexOf(prev.role)) prev.role = color.role
    }
  }
  return [...byHex.values()].sort((a, b) => Number(b.role === 'accent') - Number(a.role === 'accent') || b.weight - a.weight).slice(0, 12)
}

/**
 * Builds a compact style guide for a live page — the colors, type, components, shapes and tokens it
 * uses — as editable auto-layout layers, set in the page's own fonts.
 */
export function buildPageStyleGuide(guide: PageStyleGuide, place: { x: number; y: number; pageId: string }): { nodes: DesignNode[]; rootId: string } {
  const nodes: DesignNode[] = []
  const id = () => crypto.randomUUID()
  const pageId = place.pageId
  const solid = (color: string, opacity = 1) => ({ fills: [{ type: 'solid' as const, color, opacity, visible: true }], fill: color, fillOpacity: opacity })
  const heading = guide.textStyles.find((style) => /heading|display|title/i.test(style.role))?.fontFamily || guide.fonts[0]?.family || 'Inter'
  const body = guide.textStyles.find((style) => /^body/i.test(style.role))?.fontFamily || guide.fonts[0]?.family || 'Inter'

  const frame = (parentId: string | undefined, name: string, layout: Partial<AutoLayout> & { mode: 'horizontal' | 'vertical' }, extra: Partial<DesignNode> = {}): string => {
    const nodeId = id()
    nodes.push({
      id: nodeId,
      type: 'frame',
      name,
      pageId,
      parentId,
      x: 0,
      y: 0,
      width: extra.width ?? 100,
      height: extra.height ?? 100,
      fills: [],
      clipsContent: false,
      layout: { gap: 0, padding: 0, alignItems: 'start', justifyContent: 'start', sizingH: 'hug', sizingV: 'hug', ...layout },
      ...extra
    })
    return nodeId
  }
  const text = (parentId: string, value: string, style: Partial<DesignNode> = {}): string => {
    const nodeId = id()
    nodes.push(
      remeasureText({
        id: nodeId,
        type: 'text',
        name: value.slice(0, 40),
        pageId,
        parentId,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        text: value,
        fontFamily: 'Inter',
        fontSize: 13,
        fontWeight: 400,
        fill: INK,
        textResize: 'auto-width',
        ...style
      })
    )
    return nodeId
  }
  const rect = (parentId: string, name: string, extra: Partial<DesignNode>) => {
    const nodeId = id()
    nodes.push({ id: nodeId, type: 'rect', name, pageId, parentId, x: 0, y: 0, width: 40, height: 40, ...extra })
    return nodeId
  }
  const rule = (parentId: string) => frame(parentId, 'Divider', { mode: 'vertical', sizingH: 'fill', sizingV: 'fixed' }, { height: 1, width: 10, layoutSizingH: 'fill', ...solid(LINE) })
  const label = (parentId: string, value: string) => text(parentId, value.toUpperCase(), { fontSize: 11, fontWeight: 700, fill: MUTED, letterSpacing: 10, letterSpacingUnit: 'percent' })
  const section = (name: string, hint?: string) => {
    const block = frame(rootId, name, { mode: 'vertical', gap: 16, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    const head = frame(block, 'Heading', { mode: 'horizontal', gap: 10, alignItems: 'end' })
    label(head, name)
    if (hint) text(head, hint, { fontFamily: MONO, fontSize: 11, fill: MUTED })
    return block
  }

  const palette = paletteOf(guide.colors)
  const accent = palette.find((color) => color.role === 'accent')?.hex || guide.themeColor || palette.find((c) => luminance(c.hex) < 0.6 && luminance(c.hex) > 0.05)?.hex || '#0D99FF'

  const rootId = frame(undefined, `${guide.host} — Style guide`, { mode: 'vertical', gap: 32, padding: PAD, sizingH: 'fixed' }, {
    x: place.x,
    y: place.y,
    width: WIDTH,
    height: 800,
    radius: 28,
    ...solid('#FFFFFF'),
    stroke: LINE,
    strokeWidth: 1,
    strokeAlign: 'inside',
    clipsContent: true,
    effects: [
      { id: id(), type: 'DROP_SHADOW', visible: true, color: '#0B0D10', opacity: 0.06, offsetX: 0, offsetY: 8, radius: 24, spread: 0 },
      { id: id(), type: 'DROP_SHADOW', visible: true, color: '#0B0D10', opacity: 0.08, offsetX: 0, offsetY: 24, radius: 56, spread: -8 }
    ]
  })

  // Header (logo always top-left)
  const head = frame(rootId, 'Header', { mode: 'horizontal', gap: 16, alignItems: 'center', sizingH: 'fill' }, { layoutSizingH: 'fill' })
  if (guide.logo) {
    const logoWrap = frame(head, 'Logo', { mode: 'vertical', alignItems: 'center', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, { width: 56, height: 56, radius: 14, ...solid('#FFFFFF'), stroke: LINE, strokeWidth: 1, strokeAlign: 'inside', clipsContent: true })
    const imgId = id()
    nodes.push({
      id: imgId,
      type: 'image',
      name: 'Site logo',
      pageId,
      parentId: logoWrap,
      x: 8,
      y: 8,
      width: 40,
      height: 40,
      imageDataUrl: guide.logo,
      fills: [],
      radius: 8
    } as DesignNode)
  } else {
    const mark = frame(head, 'Site mark', { mode: 'vertical', alignItems: 'center', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, { width: 56, height: 56, radius: 14, ...solid(accent) })
    text(mark, (guide.host[0] || 'S').toUpperCase(), { fontFamily: heading, fontSize: 24, fontWeight: 800, fill: onColor(accent) })
  }
  const titles = frame(head, 'Title', { mode: 'vertical', gap: 6, sizingH: 'fill' }, { layoutSizingH: 'fill' })
  text(titles, guide.title.length > 64 ? `${guide.title.slice(0, 62)}…` : guide.title, { fontFamily: heading, fontSize: 26, fontWeight: 700, lineHeight: 32, width: INNER - 220, textResize: 'auto-height' })
  text(titles, guide.url.replace(/^https?:\/\//, '').slice(0, 80), { fontFamily: MONO, fontSize: 12, fill: MUTED })
  const pill = frame(head, 'Badge', { mode: 'horizontal', padding: { t: 6, r: 12, b: 6, l: 12 } }, { radius: 999, ...solid(SUBTLE), stroke: LINE, strokeWidth: 1, strokeAlign: 'inside' })
  text(pill, 'Style guide', { fontSize: 12, fontWeight: 600 })
  rule(rootId)

  // Colors
  if (palette.length) {
    const block = section('Colors', `${palette.length} in use`)
    const gap = 12
    const perRow = 6
    const cell = Math.floor((INNER - gap * (perRow - 1)) / perRow)
    const grid = frame(block, 'Swatches', { mode: 'horizontal', gap, wrap: true, counterGap: 20, sizingH: 'fixed' }, { width: INNER })
    for (const color of palette) {
      const card = frame(grid, color.hex, { mode: 'vertical', gap: 8, sizingH: 'fixed' }, { width: cell })
      const chip = frame(card, 'Chip', { mode: 'vertical', justifyContent: 'end', padding: 10, sizingH: 'fill', sizingV: 'fixed' }, {
        layoutSizingH: 'fill',
        height: 84,
        radius: 14,
        ...solid(color.hex, color.opacity),
        ...(luminance(color.hex) > 0.9 ? { stroke: LINE, strokeWidth: 1, strokeAlign: 'inside' as const } : {})
      })
      text(chip, ROLE_LABEL[color.role], { fontSize: 11, fontWeight: 600, fill: onColor(color.hex) })
      const meta = frame(card, 'Info', { mode: 'vertical', gap: 2 })
      text(meta, color.hex, { fontFamily: MONO, fontSize: 12, fontWeight: 500 })
      if (color.opacity < 1) text(meta, `${Math.round(color.opacity * 100)}% opacity`, { fontSize: 11, fill: MUTED })
    }
  }

  // Typography
  if (guide.textStyles.length || guide.fonts.length) {
    const block = section('Typography', guide.fonts.map((font) => font.family).slice(0, 3).join(' · '))
    const faces = frame(block, 'Typefaces', { mode: 'horizontal', gap: 12, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    for (const font of guide.fonts.slice(0, 2)) {
      const card = frame(faces, font.family, { mode: 'horizontal', gap: 20, alignItems: 'center', padding: 20, sizingH: 'fill' }, { layoutSizingH: 'fill', radius: 16, ...solid(SUBTLE) })
      text(card, 'Aa', { fontFamily: font.family, fontSize: 56, fontWeight: 700, lineHeight: 60 })
      const about = frame(card, 'About', { mode: 'vertical', gap: 2 })
      text(about, font.family, { fontFamily: font.family, fontSize: 18, fontWeight: 600 })
      text(about, font.family === heading && font.family !== body ? 'Headings' : font.family === body ? 'Body text' : 'Supporting', { fontSize: 12, fill: MUTED })
    }
    const list = frame(block, 'Type scale', { mode: 'vertical', sizingH: 'fill' }, { layoutSizingH: 'fill' })
    for (const style of guide.textStyles.slice(0, 9)) {
      rule(list)
      const row = frame(list, style.role, { mode: 'horizontal', gap: 24, alignItems: 'center', padding: { t: 14, r: 0, b: 14, l: 0 }, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      const meta = frame(row, 'Meta', { mode: 'vertical', gap: 3, sizingH: 'fixed' }, { width: 190 })
      text(meta, style.role, { fontSize: 13, fontWeight: 600 })
      text(meta, `${style.fontSize}/${style.lineHeight} · ${style.fontWeight}`, { fontFamily: MONO, fontSize: 11, fill: MUTED })
      const size = Math.min(48, style.fontSize)
      text(row, style.sample.length > 46 ? `${style.sample.slice(0, 44)}…` : style.sample, {
        fontFamily: style.fontFamily,
        fontSize: size,
        fontWeight: style.fontWeight,
        lineHeight: Math.round(size * Math.max(1.1, style.lineHeight / Math.max(1, style.fontSize))),
        letterSpacing: style.letterSpacing,
        letterSpacingUnit: 'px',
        fill: luminance(style.color) > 0.85 ? INK : style.color,
        width: INNER - 214,
        textResize: 'auto-height'
      })
    }
  }

  // Components rebuilt from the page's buttons and inputs
  if (guide.components.length) {
    const block = section('Components', `${guide.components.length} sampled`)
    const stage = frame(block, 'Samples', { mode: 'horizontal', gap: 16, wrap: true, counterGap: 16, alignItems: 'center', padding: 24, sizingH: 'fill' }, { layoutSizingH: 'fill', radius: 16, ...solid(SUBTLE) })
    for (const comp of guide.components.slice(0, 10)) {
      const input = comp.kind === 'input'
      const node = frame(stage, `${comp.kind[0].toUpperCase()}${comp.kind.slice(1)} · ${comp.label}`, {
        mode: 'horizontal',
        justifyContent: input ? 'start' : 'center',
        alignItems: 'center',
        padding: { t: Math.max(4, comp.paddingY), r: Math.max(8, comp.paddingX), b: Math.max(4, comp.paddingY), l: Math.max(8, comp.paddingX) },
        sizingH: input ? 'fixed' : 'hug',
        sizingV: 'fixed'
      }, {
        width: input ? Math.min(320, Math.max(180, comp.width)) : 100,
        height: Math.max(24, Math.min(64, comp.height)),
        radius: comp.radius,
        ...(comp.backgroundOpacity > 0 ? solid(comp.background, comp.backgroundOpacity) : input ? solid('#FFFFFF') : {}),
        ...(comp.borderWidth > 0 ? { stroke: comp.borderColor, strokeWidth: comp.borderWidth, strokeAlign: 'inside' as const } : {})
      })
      text(node, comp.label, { fontFamily: comp.fontFamily, fontSize: comp.fontSize, fontWeight: comp.fontWeight, fill: input ? MUTED : comp.color })
    }
  }

  // Shape, depth and spacing
  if (guide.radii.length || guide.shadows.length || guide.spacing.length) {
    const block = section('Shape & spacing')
    const cols = frame(block, 'Columns', { mode: 'horizontal', gap: 32, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    if (guide.radii.length) {
      const col = frame(cols, 'Radius', { mode: 'vertical', gap: 12, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      text(col, 'Corner radius', { fontSize: 13, fontWeight: 600 })
      const tiles = frame(col, 'Tiles', { mode: 'horizontal', gap: 10, wrap: true, counterGap: 10, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      for (const radius of guide.radii) {
        const tile = frame(tiles, `${radius.value}px`, { mode: 'vertical', gap: 6, alignItems: 'center' })
        rect(tile, 'Shape', { width: 48, height: 48, radius: Math.min(24, radius.value), ...solid(accent, 0.12), stroke: accent, strokeWidth: 1.5, strokeAlign: 'inside' })
        text(tile, `${radius.value}`, { fontFamily: MONO, fontSize: 11, fill: MUTED })
      }
    }
    if (guide.spacing.length) {
      const col = frame(cols, 'Spacing', { mode: 'vertical', gap: 8, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      text(col, 'Spacing', { fontSize: 13, fontWeight: 600 })
      for (const step of guide.spacing.slice(0, 8)) {
        const row = frame(col, `${step.value}px`, { mode: 'horizontal', gap: 10, alignItems: 'center' })
        text(row, String(step.value), { fontFamily: MONO, fontSize: 11, fill: MUTED, width: 28, height: 14, lineHeight: 14, textResize: 'fixed' })
        rect(row, 'Bar', { width: Math.max(4, Math.min(220, step.value * 3)), height: 10, radius: 3, ...solid(accent, 0.25) })
      }
    }
    if (guide.shadows.length) {
      const col = frame(block, 'Shadows', { mode: 'vertical', gap: 12, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      text(col, 'Shadows', { fontSize: 13, fontWeight: 600 })
      const cards = frame(col, 'Cards', { mode: 'horizontal', gap: 16, padding: 20, sizingH: 'fill' }, { layoutSizingH: 'fill', radius: 16, ...solid(SUBTLE) })
      for (const shadow of guide.shadows.slice(0, 3)) {
        const card = frame(cards, 'Shadow', { mode: 'vertical', gap: 8, sizingH: 'fill' }, { layoutSizingH: 'fill' })
        const box = frame(card, 'Sample', { mode: 'vertical', sizingH: 'fill', sizingV: 'fixed' }, { layoutSizingH: 'fill', height: 64, radius: 12, ...solid('#FFFFFF') })
        const first = shadow.value.match(/(rgba?\([^)]+\)|#[0-9a-f]{3,8})?\s*(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px(?:\s+(-?[\d.]+)px)?/i)
        if (first) {
          const rgba = (first[1] || 'rgba(0,0,0,0.2)').match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0.2]
          const hex = `#${rgba.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`
          Object.assign(nodes.find((n) => n.id === box)!, {
            effects: [{ id: id(), type: 'DROP_SHADOW', visible: true, color: hex, opacity: rgba[3] ?? 1, offsetX: Number(first[2]), offsetY: Number(first[3]), radius: Number(first[4]), spread: Number(first[5] || 0) }]
          })
        }
        text(card, shadow.value.length > 46 ? `${shadow.value.slice(0, 44)}…` : shadow.value, { fontFamily: MONO, fontSize: 10.5, fill: MUTED, width: 220, textResize: 'auto-height' })
      }
    }
  }

  // CSS variables the page defines
  if (guide.variables.length) {
    const shown = guide.variables.slice(0, 16)
    const block = section('CSS variables', `${guide.variables.length} on :root`)
    const grid = frame(block, 'Variables', { mode: 'horizontal', gap: 8, wrap: true, counterGap: 8, sizingH: 'fixed' }, { width: INNER })
    for (const variable of shown) {
      const chip = frame(grid, variable.name, { mode: 'horizontal', gap: 8, alignItems: 'center', padding: { t: 6, r: 10, b: 6, l: 10 }, sizingH: 'fixed' }, { width: (INNER - 8) / 2, radius: 8, ...solid(SUBTLE) })
      const colorMatch = variable.value.match(/^#[0-9a-f]{6}$/i)
      if (colorMatch) rect(chip, 'Swatch', { width: 14, height: 14, radius: 4, ...solid(variable.value.toUpperCase()), stroke: LINE, strokeWidth: 1, strokeAlign: 'inside' })
      text(chip, variable.name.length > 26 ? `${variable.name.slice(0, 24)}…` : variable.name, { fontFamily: MONO, fontSize: 11, fontWeight: 500 })
      text(chip, variable.value.length > 22 ? `${variable.value.slice(0, 20)}…` : variable.value, { fontFamily: MONO, fontSize: 11, fill: MUTED })
    }
  }

  rule(rootId)
  text(rootId, `Captured from ${guide.host} · ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · Scobe`, { fontSize: 12, fill: MUTED })
  return { nodes, rootId }
}
