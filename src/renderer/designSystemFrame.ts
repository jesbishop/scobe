import type { AutoLayout, DesignNode } from '../shared/types'
import { resolveVariable, type Variable, type VariableState } from '../shared/variables'
import { insertComponentInstance } from '../shared/componentInstances'
import { remeasureText } from './textLayout'
import { resolveStyleEffects, textStylePatch, type FileStyle } from './styleStore'
import { syncLegacyEffectFields } from '../shared/effects'
import { primaryCollection } from '../shared/designSystemApply'
import { reflowAutoLayout } from '../shared/layoutEngine'

export type DesignSystemSource = {
  name: string
  variables: VariableState
  styles: FileStyle[]
  /** Main components in the file (nodes with componentDefinition). */
  components: DesignNode[]
  /** Every node in the document, so component instances can be built from their masters. */
  allNodes: DesignNode[]
  /** The variables and styles live in the file, so the board's colors and text can be bound to them. */
  bindable?: boolean
}

type Rgba = { hex: string; opacity: number }

const WIDTH = 1440
const GUTTER = 96
const CONTENT = WIDTH - GUTTER * 2
const INK = '#0B0D10'
const MUTED = '#6B7280'
const LINE = '#E7E9ED'
const SUBTLE = '#F6F7F9'
const PURPLE = '#9747FF'
const MONO = 'JetBrains Mono'
const GENERIC_FONTS = /^(inherit|initial|sans-serif|serif|monospace|system-ui|ui-sans-serif|ui-serif|ui-monospace|-apple-system|var\()/i

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16)
  const channel = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function onColor(hex: string): string {
  return contrast(hex, '#FFFFFF') >= contrast(hex, INK) ? '#FFFFFF' : INK
}

function saturation(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  return max === 0 ? 0 : (max - min) / max
}

function cleanFamily(value: string | undefined): string | null {
  const first = String(value || '').split(',')[0].replace(/["']/g, '').trim()
  return first && !GENERIC_FONTS.test(first) ? first : null
}

/**
 * Builds the file's design system as a specimen document (Figma's "build my design system on this
 * page"): dark hero, contents strip, then numbered foundations sections and the component matrix.
 * Everything is editable auto layout, set in the system's own fonts and colors.
 */
export function buildDesignSystemFrame(source: DesignSystemSource, place: { x: number; y: number; pageId: string }): { nodes: DesignNode[]; rootId: string } {
  const nodes: DesignNode[] = []
  const id = () => crypto.randomUUID()
  const pageId = place.pageId

  const frame = (
    parentId: string | undefined,
    name: string,
    layout: Partial<AutoLayout> & { mode: 'horizontal' | 'vertical' },
    extra: Partial<DesignNode> = {}
  ): string => {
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

  const solid = (color: string, opacity = 1) => ({ fills: [{ type: 'solid' as const, color, opacity, visible: true }], fill: color, fillOpacity: opacity })
  // Shapes with no fills fall back to the default grey, so "no fill" is a zero-opacity paint.
  const clear = solid('#FFFFFF', 0)

  const collection = primaryCollection(source.variables)
  const modes = collection?.modes || []
  const darkMode = modes.find((mode) => mode.appearance === 'dark' || /dark/i.test(mode.name))
  const lightMode = modes.find((mode) => mode !== darkMode) || modes[0]
  const colorVars = source.variables.variables.filter((v) => v.type === 'color')
  const numberVars = source.variables.variables.filter((v) => v.type === 'number')
  const stringVars = source.variables.variables.filter((v) => v.type === 'string')
  const textStyles = source.styles.filter((style) => style.kind === 'text')
  const effectStyles = source.styles.filter((style) => style.kind === 'effect' || style.kind === 'shader')
  const colorOf = (variable: Variable, modeId?: string): Rgba | null => {
    const value = resolveVariable(source.variables, variable.id, modeId)
    return value && typeof value === 'object' && 'hex' in value ? value : null
  }

  // The specimen speaks in the system's own typefaces.
  const patches = textStyles.map((style) => ({ style, patch: textStylePatch(style, source.variables) }))
  const bySize = [...patches].sort((a, b) => Number(b.patch.fontSize) - Number(a.patch.fontSize))
  const fontVar = (pattern: RegExp) => cleanFamily(String(resolveVariable(source.variables, stringVars.find((v) => pattern.test(`${v.group} ${v.name}`))?.id || '') ?? ''))
  const headingFont =
    cleanFamily(patches.find(({ style }) => /head|display|title|h1/i.test(style.name))?.patch.fontFamily) ||
    cleanFamily(bySize[0]?.patch.fontFamily) ||
    fontVar(/head|display|title/i) ||
    cleanFamily(String(resolveVariable(source.variables, stringVars[0]?.id || '') ?? '')) ||
    'Inter'
  const bodyFont =
    cleanFamily(patches.find(({ style }) => /body|paragraph|text|base/i.test(style.name))?.patch.fontFamily) ||
    fontVar(/body|sans|base|text/i) ||
    cleanFamily(bySize[bySize.length - 1]?.patch.fontFamily) ||
    headingFont

  // Bound boards use the file's own variables and text styles, not copies of their values: text
  // takes the text color variables, and any text matching a text style's size and family uses it.
  const isText = (v: Variable) => /text|foreground|fg|ink|content/i.test(`${v.group}/${v.name}`) && !/inverse|on-|placeholder|disabled|link|error|danger|success|warning/i.test(v.name)
  const lightText = colorVars.filter(isText).map((variable) => ({ variable, value: colorOf(variable, lightMode?.id) })).filter((entry) => entry.value && luminance(entry.value.hex) < 0.5)
  const inkVar = source.bindable ? lightText.find((entry) => !/muted|secondary|subtle|tertiary/i.test(entry.variable.name))?.variable : undefined
  const mutedVar = source.bindable ? lightText.find((entry) => /muted|secondary|subtle/i.test(entry.variable.name))?.variable : undefined
  const bindText = (style: Partial<DesignNode>): Partial<DesignNode> => {
    if (!source.bindable) return style
    const next: Partial<DesignNode> = { ...style }
    const fill = style.fill ?? INK
    const colorVar = fill === INK ? inkVar : fill === MUTED ? mutedVar : undefined
    if (colorVar && !style.variableBindings?.fill) next.variableBindings = { ...style.variableBindings, fill: colorVar.id }
    if (!style.textStyleId && style.fontFamily !== MONO) {
      const size = Number(style.fontSize ?? 14), family = cleanFamily(String(style.fontFamily ?? bodyFont))
      const match = patches.find(({ patch }) => Number(patch.fontSize) === size && cleanFamily(String(patch.fontFamily)) === family && (style.fontWeight == null || Number(patch.fontWeight) === Number(style.fontWeight)))
      if (match) Object.assign(next, match.patch, { textStyleId: match.style.id, fill: style.fill ?? INK })
    }
    return next
  }
  const text = (parentId: string, value: string, style: Partial<DesignNode> = {}): string => {
    const nodeId = id()
    nodes.push(
      remeasureText({
        id: nodeId,
        type: 'text',
        name: value.slice(0, 48),
        pageId,
        parentId,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        text: value,
        fontFamily: bodyFont,
        fontSize: 14,
        fontWeight: 400,
        fill: INK,
        textResize: 'auto-width',
        ...bindText(style)
      })
    )
    return nodeId
  }
  const para = (parentId: string, value: string, width: number, style: Partial<DesignNode> = {}) =>
    text(parentId, value, { width, textResize: 'auto-height', ...style })
  const rect = (parentId: string, name: string, extra: Partial<DesignNode>): string => {
    const nodeId = id()
    nodes.push({ id: nodeId, type: 'rect', name, pageId, parentId, x: 0, y: 0, width: 40, height: 40, ...extra })
    return nodeId
  }
  const spacer = (parentId: string, height: number) => frame(parentId, 'Spacer', { mode: 'vertical', sizingH: 'fixed', sizingV: 'fixed' }, { width: 1, height })
  const rule = (parentId: string, color = LINE, opacity = 1) =>
    frame(parentId, 'Divider', { mode: 'vertical', sizingH: 'fill', sizingV: 'fixed' }, { height: 1, width: 10, layoutSizingH: 'fill', ...solid(color, opacity) })
  const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`
  const label = (parentId: string, value: string, fill = MUTED) =>
    text(parentId, value.toUpperCase(), { fontSize: 12, fontWeight: 700, fill, letterSpacing: 10, letterSpacingUnit: 'percent' })

  // Brand accent: a primary/brand/accent color, else the most saturated mid-tone.
  const resolved = colorVars.map((variable) => ({ variable, light: colorOf(variable, lightMode?.id), dark: darkMode ? colorOf(variable, darkMode.id) : null }))
  const named = resolved.find(({ variable, light }) => light && /primary|brand|accent|action/i.test(`${variable.group}/${variable.name}`) && !/foreground|fg|text|on-/i.test(variable.name) && saturation(light.hex) > 0.25)
  const vivid = [...resolved]
    .filter(({ light }) => light && luminance(light.hex) > 0.05 && luminance(light.hex) < 0.7)
    .sort((a, b) => saturation(b.light!.hex) - saturation(a.light!.hex))[0]
  const accent = named?.light?.hex || vivid?.light?.hex || '#0D99FF'
  const darkest = [...resolved].filter(({ light }) => light && luminance(light.hex) < 0.03).sort((a, b) => luminance(a.light!.hex) - luminance(b.light!.hex))[0]
  const heroBg = darkest?.light?.hex || '#0B0F14'
  const heroInk = '#FFFFFF'
  const heroMuted = '#8C97A8'

  const title = /^design system$/i.test(source.name.trim()) ? 'Design system' : `${source.name} — Design system`
  const brand = /^design system$/i.test(source.name.trim()) ? 'Design system' : source.name
  const rootId = frame(undefined, title, { mode: 'vertical', sizingH: 'fixed' }, {
    x: place.x,
    y: place.y,
    width: WIDTH,
    height: 1200,
    ...solid('#FFFFFF'),
    clipsContent: true,
    // The board is a light document: bound colors resolve in the light mode whatever mode is active.
    ...(source.bindable && collection && lightMode ? { variableModes: { [collection.id]: lightMode.id } } : {})
  })

  // ── Hero ───────────────────────────────────────────────────────────
  const HERO_H = 800
  const hero = frame(rootId, 'Hero', { mode: 'vertical', padding: { t: 88, r: GUTTER, b: 0, l: GUTTER }, sizingH: 'fill', sizingV: 'fixed' }, {
    layoutSizingH: 'fill',
    height: HERO_H,
    ...solid(heroBg),
    clipsContent: true
  })
  // Hero-sized mask keeps the decorative rings inside the hero.
  rect(hero, 'Hero mask', { layoutAbsolute: true, x: 0, y: 0, width: WIDTH, height: HERO_H, isMask: true, ...solid('#000000') })
  const glow = rect(hero, 'Glow', { type: 'ellipse', layoutAbsolute: true, x: 880, y: -260, width: 640, height: 640, ...solid(accent, 0.55) })
  Object.assign(nodes.find((n) => n.id === glow)!, { effects: [{ id: id(), type: 'LAYER_BLUR', visible: true, radius: 200 }] })
  for (let i = 0; i < 7; i++) {
    const size = 980 - i * 130
    rect(hero, `Ring ${i + 1}`, {
      type: 'ellipse',
      layoutAbsolute: true,
      x: 1200 - size / 2,
      y: 40 - size / 2,
      width: size,
      height: size,
      ...clear,
      stroke: '#FFFFFF',
      strokeWidth: 1,
      strokeOpacity: 0.07 + i * 0.015,
      strokeAlign: 'center'
    })
  }
  const top = frame(hero, 'Top', { mode: 'horizontal', justifyContent: 'space-between', alignItems: 'center', sizingH: 'fill' }, { layoutSizingH: 'fill' })
  const mark = frame(top, 'Wordmark', { mode: 'horizontal', gap: 12, alignItems: 'center' })
  const logo = frame(mark, 'Logo', { mode: 'vertical', alignItems: 'center', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, { width: 36, height: 36, radius: 10, ...solid(accent) })
  text(logo, brand.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'DS', { fontFamily: headingFont, fontSize: 14, fontWeight: 800, fill: onColor(accent) })
  text(mark, brand, { fontFamily: headingFont, fontSize: 22, fontWeight: 800, fill: heroInk, letterSpacing: -2, letterSpacingUnit: 'percent' })
  label(top, `Design system · v1.0 · ${new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`, heroMuted)

  const headline = frame(hero, 'Headline', { mode: 'vertical', padding: { t: 112, r: 0, b: 28, l: 0 } })
  const h1 = { fontFamily: headingFont, fontSize: 104, fontWeight: 800, lineHeight: 104, letterSpacing: -4, letterSpacingUnit: 'percent' as const }
  text(headline, 'One system.', { ...h1, fill: heroInk })
  text(headline, 'A shared language.', { ...h1, fill: heroMuted })
  para(
    hero,
    `The single source of truth for how ${brand === 'Design system' ? 'this product' : brand} looks, reads and behaves. Every value on this page is a live Scobe variable or style — change one and it changes everywhere.`,
    660,
    { fontSize: 20, lineHeight: 32, fill: '#C7D0DB' }
  )
  const metaWrap = frame(hero, 'Meta', { mode: 'vertical', padding: { t: 72, r: 0, b: 0, l: 0 }, sizingH: 'fill' }, { layoutSizingH: 'fill' })
  rule(metaWrap, '#FFFFFF', 0.12)
  const meta = frame(metaWrap, 'Meta row', { mode: 'horizontal', sizingH: 'fill' }, { layoutSizingH: 'fill' })
  const totals = [
    colorVars.length && plural(colorVars.length, 'color'),
    textStyles.length && plural(textStyles.length, 'type style'),
    numberVars.length && plural(numberVars.length, 'number'),
    effectStyles.length && plural(effectStyles.length, 'effect')
  ]
    .filter(Boolean)
    .join(' · ')
  const metaCells: Array<[string, string, string]> = [
    ['Heading font', headingFont, headingFont],
    ['Body font', bodyFont, bodyFont],
    ['Tokens', totals || 'None yet', headingFont],
    ['Modes', darkMode ? `${lightMode?.name || 'Light'} & ${darkMode.name}` : 'Single mode', headingFont]
  ]
  metaCells.forEach(([key, value, family], i) => {
    if (i) rect(meta, 'Divider', { width: 1, height: 96, ...solid('#FFFFFF', 0.12) })
    const cell = frame(meta, key, { mode: 'vertical', gap: 8, padding: { t: 28, r: 24, b: 32, l: i ? 32 : 0 }, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    label(cell, key, heroMuted)
    para(cell, value, CONTENT / metaCells.length - (i ? 56 : 24), { fontFamily: family, fontSize: 22, lineHeight: 30, fontWeight: 700, fill: heroInk })
  })

  // ── Contents ───────────────────────────────────────────────────────
  const sections = [
    colorVars.length ? 'Color foundations' : '',
    'Typography',
    numberVars.length || effectStyles.length ? 'Layout & effects' : '',
    source.components.length ? 'Components' : ''
  ].filter(Boolean)
  const toc = frame(rootId, 'Contents', { mode: 'horizontal', sizingH: 'fill' }, { layoutSizingH: 'fill' })
  sections.forEach((name, i) => {
    if (i) rect(toc, 'Divider', { width: 1, height: 76, ...solid(LINE) })
    const cell = frame(toc, name, { mode: 'vertical', gap: 4, padding: { t: 22, r: 24, b: 22, l: 24 }, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    text(cell, String(i + 1).padStart(2, '0'), { fontFamily: MONO, fontSize: 12, fontWeight: 500, fill: MUTED })
    text(cell, name, { fontFamily: headingFont, fontSize: 16, fontWeight: 700 })
  })
  rule(rootId)

  let sectionIndex = 0
  const section = (name: string, description: string) => {
    sectionIndex += 1
    // UI kit page header: a plain bold title with a short gray note under it.
    const block = frame(rootId, name, { mode: 'vertical', gap: 56, padding: { t: 64, r: 64, b: 80, l: 64 }, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    const head = frame(block, 'Heading', { mode: 'vertical', gap: 12, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    text(head, name === 'Color foundations' ? 'Color' : name, { fontFamily: 'Inter', fontSize: 32, fontWeight: 700, lineHeight: 40, fill: '#000000' })
    para(head, description, 520, { fontFamily: 'Inter', fontSize: 13, lineHeight: 20, fill: '#757575' })
    return block
  }
  const sectionEnd = () => rule(rootId)
  const groupTitle = (parentId: string, name: string, hint?: string) => {
    const row = frame(parentId, `${name} title`, { mode: 'horizontal', gap: 12, alignItems: 'end' })
    label(row, name)
    if (hint) text(row, hint, { fontFamily: MONO, fontSize: 12, fill: MUTED })
  }

  // ── 01 Color ───────────────────────────────────────────────────────
  if (colorVars.length) {
    const block = section(
      'Color foundations',
      darkMode
        ? 'Every color is a variable with a light and a dark value, so dark mode is a remap — not a redesign. Contrast is measured against the label color.'
        : 'Every color is a variable, grouped as it is in Variables. Contrast is measured against the label color.'
    )
    const groups = new Map<string, typeof resolved>()
    for (const entry of resolved) {
      if (!entry.light) continue
      const key = entry.variable.group || 'Colors'
      groups.set(key, [...(groups.get(key) || []), entry])
    }
    for (const [group, list] of groups) {
      // UI kit swatches: small squares, name in bold and the hex underneath, in a wrapping row.
      const groupFrame = frame(block, group, { mode: 'vertical', gap: 16, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      text(groupFrame, group, { fontFamily: 'Inter', fontSize: 13, fontWeight: 600, fill: '#000000' })
      const row = frame(groupFrame, `${group} swatches`, { mode: 'horizontal', gap: 16, wrap: true, counterGap: 24, sizingH: 'fixed' }, { width: CONTENT })
      for (const { variable, light, dark } of list) {
        const card = frame(row, variable.name, { mode: 'vertical', gap: 8, sizingH: 'fixed' }, { width: 72 })
        const chip = frame(card, 'Chip', { mode: 'horizontal', sizingH: 'fixed', sizingV: 'fixed' }, {
          width: 72,
          height: 72,
          radius: 4,
          clipsContent: true,
          ...(luminance(light!.hex) > 0.9 ? { stroke: LINE, strokeWidth: 1, strokeAlign: 'inside' as const } : {})
        })
        frame(chip, 'Light', { mode: 'vertical', sizingH: 'fixed', sizingV: 'fixed' }, { width: dark ? 36 : 72, height: 72, ...solid(light!.hex, light!.opacity), ...(source.bindable ? { variableBindings: { fill: variable.id }, ...(collection && lightMode ? { variableModes: { [collection.id]: lightMode.id } } : {}) } : {}) })
        if (dark) frame(chip, 'Dark', { mode: 'vertical', sizingH: 'fixed', sizingV: 'fixed' }, { width: 36, height: 72, ...solid(dark.hex, dark.opacity), ...(source.bindable ? { variableBindings: { fill: variable.id }, ...(collection && darkMode ? { variableModes: { [collection.id]: darkMode.id } } : {}) } : {}) })
        const info = frame(card, 'Info', { mode: 'vertical', gap: 2 })
        para(info, variable.name, 72, { fontFamily: 'Inter', fontSize: 11, fontWeight: 600, lineHeight: 14, fill: '#000000' })
        text(info, `${light!.hex.replace('#', '').toUpperCase()}${light!.opacity < 1 ? ` · ${Math.round(light!.opacity * 100)}` : ''}`, { fontFamily: MONO, fontSize: 10, fill: '#757575' })
      }
    }
    sectionEnd()
  }

  // ── 02 Typography ──────────────────────────────────────────────────
  {
    const block = section(
      'Typography',
      textStyles.length
        ? `${headingFont}${headingFont !== bodyFont ? ` gives headings their voice and ${bodyFont} carries long-form reading` : ' carries every level of the hierarchy'}. ${textStyles.length === 1 ? 'One text style is defined so far.' : `${textStyles.length} text styles cover hero to caption.`}`
        : 'The typefaces defined in this file. Add text styles to document the full scale.'
    )
    const families = [...new Set([headingFont, bodyFont])]
    const cards = frame(block, 'Typefaces', { mode: 'horizontal', gap: 24, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    families.forEach((family, i) => {
      const card = frame(cards, family, { mode: 'horizontal', gap: 36, alignItems: 'center', padding: 40, sizingH: 'fill' }, {
        layoutSizingH: 'fill',
        radius: 24,
        ...solid(SUBTLE),
        stroke: LINE,
        strokeWidth: 1,
        strokeAlign: 'inside'
      })
      text(card, 'Aa', { fontFamily: family, fontSize: 140, fontWeight: 800, lineHeight: 140, letterSpacing: -4, letterSpacingUnit: 'percent' })
      const about = frame(card, 'About', { mode: 'vertical', gap: 8 })
      label(about, families.length === 1 ? 'Primary typeface' : i === 0 ? 'Heading' : 'Body')
      text(about, family, { fontFamily: family, fontSize: 32, fontWeight: 700 })
      para(about, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz 0123456789', families.length === 1 ? 760 : 300, { fontFamily: family, fontSize: 15, lineHeight: 24, fill: MUTED })
    })
    // Specimen: the full alphabet set large, the glyphs people actually use, then every weight.
    {
      const specimen = frame(block, 'Specimen', { mode: 'horizontal', gap: 96, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      const big = frame(specimen, 'Alphabet', { mode: 'vertical', gap: 4 })
      label(big, 'Primary typeface')
      spacer(big, 12)
      for (const line of ['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ', 'abcdefghijklm', 'nopqrstuvwxyz', '0123456789.']) {
        text(big, line, { fontFamily: headingFont, fontSize: 72, fontWeight: 500, lineHeight: 80, letterSpacing: -2, letterSpacingUnit: 'percent' })
      }
      spacer(big, 20)
      text(big, '! ? @ # % & { } ( ) [ ] → ← ↑ ↓ ✓ × ⌘ ⇧', { fontFamily: headingFont, fontSize: 32, lineHeight: 44, fill: INK })
      const weights = frame(specimen, 'Weights', { mode: 'vertical', gap: 0, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      label(weights, 'Weights')
      spacer(weights, 20)
      for (const [name, weight] of [['Regular', 400], ['Medium', 500], ['Semi Bold', 600], ['Bold', 700], ['Extra Bold', 800]] as const) {
        const row = frame(weights, name, { mode: 'horizontal', gap: 24, alignItems: 'center', padding: { t: 14, r: 0, b: 14, l: 0 }, sizingH: 'fill' }, { layoutSizingH: 'fill' })
        text(row, name, { fontSize: 14, fill: MUTED, width: 110, height: 20, lineHeight: 20, textResize: 'fixed' })
        text(row, 'AaBbCcDdEeGgNn 1234567890', { fontFamily: bodyFont, fontSize: 20, fontWeight: weight, lineHeight: 28 })
        rule(weights)
      }
    }
    if (bySize.length) {
      const list = frame(block, 'Type scale', { mode: 'vertical', sizingH: 'fill' }, { layoutSizingH: 'fill' })
      groupTitle(list, 'Type scale', plural(bySize.length, 'style'))
      spacer(list, 20)
      rule(list)
      for (const { style, patch } of bySize) {
        const size = Number(patch.fontSize) || 16
        const row = frame(list, style.name, { mode: 'horizontal', gap: 48, alignItems: 'center', padding: { t: 28, r: 0, b: 28, l: 0 }, sizingH: 'fill' }, { layoutSizingH: 'fill' })
        const metaCol = frame(row, 'Meta', { mode: 'vertical', gap: 4, sizingH: 'fixed' }, { width: 260 })
        text(metaCol, style.name, { fontSize: 16, fontWeight: 700 })
        text(metaCol, `${patch.fontFamily} · ${patch.fontWeight} · ${patch.fontSize}/${patch.lineHeight || 'Auto'}`, { fontFamily: MONO, fontSize: 12, fill: MUTED })
        const sample =
          size >= 40 ? 'Design that feels like home.' : size >= 22 ? 'Every value here is a live variable.' : 'Tell us how you work and the system does the rest — every color, size and space on this page comes straight from the file.'
        if (size >= 22) text(row, sample, { ...patch, textStyleId: style.id, fill: INK })
        else para(row, sample, 820, { ...patch, textStyleId: style.id, fill: INK })
        rule(list)
      }
    }
    sectionEnd()
  }

  // ── 03 Layout & effects ────────────────────────────────────────────
  if (numberVars.length || effectStyles.length) {
    const block = section('Layout & effects', 'A consistent spacing scale, disciplined corner radii, and elevation reserved for things that float.')
    const value = (v: Variable) => Number(resolveVariable(source.variables, v.id)) || 0
    const isRadius = (v: Variable) => /radius|rounded|corner/i.test(`${v.group} ${v.name}`)
    const spacing = numberVars.filter((v) => !isRadius(v)).sort((a, b) => value(a) - value(b))
    const radii = numberVars.filter(isRadius).sort((a, b) => value(a) - value(b))
    if (spacing.length || radii.length) {
      const cols = frame(block, 'Layout', { mode: 'horizontal', gap: 80, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      if (spacing.length) {
        const col = frame(cols, 'Spacing', { mode: 'vertical', sizingH: 'fill' }, { layoutSizingH: 'fill' })
        groupTitle(col, 'Spacing', plural(spacing.length, 'step'))
        spacer(col, 16)
        for (const variable of spacing.slice(0, 18)) {
          const v = value(variable)
          const row = frame(col, variable.name, { mode: 'horizontal', gap: 16, alignItems: 'center', padding: { t: 10, r: 0, b: 10, l: 0 }, sizingH: 'fill' }, { layoutSizingH: 'fill' })
          text(row, variable.group ? `${variable.group.toLowerCase()}/${variable.name}` : variable.name, { fontFamily: MONO, fontSize: 12.5, fill: MUTED, width: 150, height: 18, lineHeight: 18, textResize: 'fixed' })
          text(row, String(v), { fontSize: 15, fontWeight: 700, width: 44, height: 20, lineHeight: 20, textResize: 'fixed', textAlign: 'right' })
          rect(row, `${variable.name} bar`, {
            width: Math.max(4, Math.min(320, v * 5)),
            height: 22,
            radius: 4,
            ...solid(accent, 0.18),
            stroke: accent,
            strokeWidth: 2,
            strokeAlign: 'inside'
          })
          rule(col)
        }
      }
      if (radii.length) {
        const col = frame(cols, 'Corner radius', { mode: 'vertical', gap: 20, sizingH: 'fill' }, { layoutSizingH: 'fill' })
        groupTitle(col, 'Corner radius', plural(radii.length, 'step'))
        const tiles = frame(col, 'Radius tiles', { mode: 'horizontal', gap: 16, wrap: true, counterGap: 24, sizingH: 'fill' }, { layoutSizingH: 'fill' })
        for (const variable of radii.slice(0, 10)) {
          const v = value(variable)
          const tile = frame(tiles, variable.name, { mode: 'vertical', gap: 4 })
          rect(tile, variable.name, { width: 96, height: 96, radius: Math.min(48, v), ...solid(accent, 0.1), stroke: accent, strokeWidth: 2, strokeAlign: 'inside' })
          spacer(tile, 8)
          text(tile, variable.name, { fontSize: 15, fontWeight: 700 })
          text(tile, v >= 999 ? 'Pill' : `${v}px`, { fontFamily: MONO, fontSize: 12, fill: MUTED })
        }
      }
    }
    if (effectStyles.length) {
      const wrap = frame(block, 'Elevation', { mode: 'vertical', gap: 20, sizingH: 'fill' }, { layoutSizingH: 'fill' })
      groupTitle(wrap, 'Elevation & effects', plural(effectStyles.length, 'style'))
      const panel = frame(wrap, 'Effect cards', { mode: 'horizontal', gap: 24, wrap: true, counterGap: 24, padding: 32, sizingH: 'fill' }, {
        layoutSizingH: 'fill',
        radius: 24,
        ...solid(SUBTLE)
      })
      for (const style of effectStyles) {
        const card = frame(panel, style.name, { mode: 'vertical', gap: 4 })
        const sample = frame(card, `${style.name} sample`, { mode: 'vertical', alignItems: 'center', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, {
          width: 264,
          height: 128,
          radius: 16,
          ...solid('#FFFFFF')
        })
        Object.assign(nodes.find((n) => n.id === sample)!, syncLegacyEffectFields(resolveStyleEffects(style, source.variables)), { effectStyleId: style.id })
        text(sample, style.name.split('/').pop() || style.name, { fontFamily: headingFont, fontSize: 15, fontWeight: 700 })
        spacer(card, 8)
        text(card, style.name, { fontSize: 15, fontWeight: 700 })
        text(card, style.kind === 'shader' ? 'Shader style' : `${style.effects?.length || 0} ${style.effects?.length === 1 ? 'effect' : 'effects'}`, { fontFamily: MONO, fontSize: 12, fill: MUTED })
      }
    }
    sectionEnd()
  }

  // ── 04 Components ──────────────────────────────────────────────────
  if (source.components.length) {
    const block = section('Components', 'Live instances of every main component in this file. Edit a main and its instance here updates with it.')
    const wrap = frame(block, 'Component matrix', { mode: 'vertical', gap: 0, sizingH: 'fill' }, { layoutSizingH: 'fill' })
    const tag = frame(wrap, 'Matrix label', { mode: 'horizontal', gap: 8, alignItems: 'center', padding: { t: 0, r: 0, b: 12, l: 4 } })
    rect(tag, 'Component glyph', { width: 9, height: 9, rotation: 45, radius: 1.5, ...solid(PURPLE) })
    text(tag, `Components · ${source.components.length}`, { fontSize: 13, fontWeight: 600, fill: PURPLE })
    const matrix = frame(wrap, 'Instances', { mode: 'horizontal', gap: 56, wrap: true, counterGap: 48, padding: 40, sizingH: 'fill' }, {
      layoutSizingH: 'fill',
      radius: 20,
      stroke: PURPLE,
      strokeWidth: 2,
      strokeAlign: 'inside',
      strokeDash: 8,
      strokeGap: 6
    })
    for (const main of source.components.slice(0, 40)) {
      const defId = main.componentDefinition?.id
      if (!defId) continue
      const cell = frame(matrix, main.name || 'Component', { mode: 'vertical', gap: 12 })
      const working = [...source.allNodes, ...nodes]
      const result = insertComponentInstance(working, defId, { x: 0, y: 0 }, pageId)
      if (!result) continue
      for (const node of result.nodes.slice(working.length)) {
        nodes.push(node.id === result.instanceId ? { ...node, parentId: cell, layoutAbsolute: false } : node)
      }
      text(cell, main.name || 'Component', { fontFamily: MONO, fontSize: 12, fill: MUTED })
    }
    sectionEnd()
  }

  // ── Footer ─────────────────────────────────────────────────────────
  const foot = frame(rootId, 'Footer', { mode: 'horizontal', justifyContent: 'space-between', alignItems: 'center', padding: { t: 40, r: GUTTER, b: 40, l: GUTTER }, sizingH: 'fill' }, {
    layoutSizingH: 'fill'
  })
  const counts = [colorVars.length + numberVars.length + stringVars.length && plural(colorVars.length + numberVars.length + stringVars.length, 'variable'), textStyles.length && plural(textStyles.length, 'text style'), effectStyles.length && plural(effectStyles.length, 'effect')]
    .filter(Boolean)
    .join(', ')
  text(foot, `Generated by Scobe${counts ? ` from ${counts}` : ''}`, { fontSize: 14, fontWeight: 600, fill: MUTED })
  text(foot, `${brand} · v1.0`, { fontSize: 14, fontWeight: 600, fill: MUTED })

  return { nodes, rootId }
}

/**
 * The compact style guide used for imported repositories and live pages: the Typography board on top
 * (it is the biggest), then Color, then Spacing & radius ("Layout & effects"), stacked in one column on
 * soft gray boards, without the hero, contents strip or footer of the full documentation page.
 */
export function buildFoundationsBoard(source: DesignSystemSource, place: { x: number; y: number; pageId: string }, name: string): { nodes: DesignNode[]; rootId: string } {
  const built = buildDesignSystemFrame(source, place)
  let nodes = reflowAutoLayout(built.nodes)
  const root = nodes.find((n) => n.id === built.rootId)!
  const order = ['Typography', 'Color foundations', 'Layout & effects']
  const sections = order
    .map((title) => nodes.find((n) => n.parentId === built.rootId && n.type === 'frame' && n.name === title))
    .filter((n): n is DesignNode => Boolean(n))
  if (!sections.length) return { nodes, rootId: built.rootId }
  const kept = new Set(sections.map((n) => n.id))
  for (let grew = true; grew;) {
    grew = false
    for (const node of nodes) if (node.parentId && kept.has(node.parentId) && !kept.has(node.id)) { kept.add(node.id); grew = true }
  }
  kept.add(built.rootId)
  nodes = nodes.filter((n) => kept.has(n.id))
  const GAP = 120
  let y = 0
  const width = Math.max(...sections.map((n) => n.width || 1440))
  for (const section of sections) {
    Object.assign(section, {
      x: 0, y, width, layoutSizingH: 'fixed', fill: '#F5F5F5', fillOpacity: 1,
      fills: [{ type: 'solid', color: '#F5F5F5', opacity: 1, visible: true }], radius: 0, clipsContent: true
    })
    y += (section.height || 0) + GAP
  }
  Object.assign(root, {
    name,
    layout: undefined,
    fills: [{ type: 'solid', color: '#FFFFFF', opacity: 0, visible: true }],
    fill: '#FFFFFF',
    fillOpacity: 0,
    width,
    height: y - GAP,
    clipsContent: false
  })
  return { nodes, rootId: built.rootId }
}
