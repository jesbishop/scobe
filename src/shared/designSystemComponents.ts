import { reflowAutoLayout } from './layoutEngine'
import type { AutoLayout, DesignNode } from './types'
import type { ImportedComponent, RepositoryElement, SourceFile } from './designSystemImport'

export type DsComponentTheme = {
  primary?: string
  onPrimary?: string
  surface?: string
  ink?: string
  muted?: string
  line?: string
  subtle?: string
  radius?: number
  font?: string
}

const DEFAULT_THEME: Required<DsComponentTheme> = {
  primary: '#2C2C2C',
  onPrimary: '#F5F5F5',
  surface: '#FFFFFF',
  ink: '#1E1E1E',
  muted: '#757575',
  line: '#D9D9D9',
  subtle: '#F5F5F5',
  radius: 8,
  font: 'Inter'
}

function fill(color: string, opacity = 1): Partial<DesignNode> {
  return { fills: [{ type: 'solid', color, opacity, visible: true }], fill: color, fillOpacity: opacity }
}

function stroke(color: string, width = 1): Partial<DesignNode> {
  return { stroke: color, strokeWidth: width, strokeAlign: 'inside' }
}

type BuilderOpts = { systemId: string; pageId: string; t: Required<DsComponentTheme> }

class MasterBuilder {
  nodes: DesignNode[] = []
  constructor(private opts: BuilderOpts) {}

  private push(node: DesignNode) {
    this.nodes.push({ ...node, systemId: this.opts.systemId, pageId: this.opts.pageId })
  }

  frame(
    parentId: string | undefined,
    name: string,
    layout: Partial<AutoLayout> & { mode: 'horizontal' | 'vertical' },
    extra: Partial<DesignNode> = {}
  ): string {
    const id = crypto.randomUUID()
    this.push({
      id,
      type: 'frame',
      name,
      parentId,
      x: 0,
      y: 0,
      width: extra.width ?? 100,
      height: extra.height ?? 40,
      fills: [],
      clipsContent: false,
      layout: { gap: 0, padding: 0, alignItems: 'center', justifyContent: 'start', sizingH: 'hug', sizingV: 'hug', ...layout },
      ...extra
    })
    return id
  }

  text(parentId: string, value: string, style: Partial<DesignNode> = {}): string {
    const id = crypto.randomUUID()
    const fontSize = style.fontSize ?? 14
    const text = value.slice(0, 48)
    this.push({
      id,
      type: 'text',
      name: text,
      parentId,
      x: 0,
      y: 0,
      width: Math.max(24, text.length * (fontSize * 0.55)),
      height: Math.ceil(fontSize * 1.25),
      text,
      fontFamily: style.fontFamily ?? this.opts.t.font,
      fontSize,
      fontWeight: style.fontWeight ?? 500,
      fill: style.fill ?? this.opts.t.ink,
      textResize: 'auto-width',
      ...style
    })
    return id
  }

  rect(parentId: string, name: string, extra: Partial<DesignNode>): string {
    const id = crypto.randomUUID()
    this.push({ id, type: 'rect', name, parentId, x: 0, y: 0, width: 16, height: 16, ...extra })
    return id
  }

  image(parentId: string, dataUrl: string, size: number): void {
    this.push({ id: crypto.randomUUID(), parentId, type: 'image', name: 'Icon', x: 0, y: 0, width: size, height: size, imageDataUrl: dataUrl })
  }

  componentMaster(name: string, layout: Partial<AutoLayout> & { mode: 'horizontal' | 'vertical' }, extra: Partial<DesignNode> = {}): string {
    return this.frame(undefined, name, layout, {
      ...extra,
      componentDefinition: { id: crypto.randomUUID(), properties: [] }
    })
  }
}

function buttonAppearance(classes: string | undefined, theme: Required<DsComponentTheme>) {
  let horizontal = 16, vertical = 10, radius = theme.radius, background = theme.primary, foreground = theme.onPrimary
  for (const token of classes?.split(/\s+/) || []) {
    const padding = token.match(/^p([xy]?)-(\d+(?:\.\d+)?)$/)
    if (padding) {
      const pixels = Math.min(128, Number(padding[2]) * 4)
      if (padding[1] !== 'y') horizontal = pixels
      if (padding[1] !== 'x') vertical = pixels
    }
    const color = token.match(/^(bg|text)-\[(#[\da-f]{3}|#[\da-f]{6})\]$/i)
    if (color?.[1] === 'bg') background = color[2]
    if (color?.[1] === 'text') foreground = color[2]
    if (token === 'bg-transparent') background = '#00000000'
    if (token === 'bg-background' || token === 'bg-card') background = theme.surface
    if (token === 'text-foreground') foreground = theme.ink
    if (token === 'rounded-none') radius = 0
    if (token === 'rounded-full') radius = 999
  }
  return { padding: { t: vertical, r: horizontal, b: vertical, l: horizontal }, radius, background, foreground }
}

function buildKindMaster(b: MasterBuilder, comp: ImportedComponent, t: Required<DsComponentTheme>): void {
  const label = comp.name
  switch (comp.kind) {
    case 'button': {
      const appearance = buttonAppearance(comp.buttonClasses, t)
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 8, padding: appearance.padding, justifyContent: 'center' }, {
        radius: appearance.radius,
        ...fill(appearance.background)
      })
      b.text(id, comp.label || label, { fontSize: 14, fill: appearance.foreground })
      break
    }
    case 'input': {
      const id = b.componentMaster(label, { mode: 'vertical', gap: 6, alignItems: 'start', sizingH: 'fixed' }, { width: 260 })
      b.text(id, 'Label', { fontSize: 13, fontWeight: 500 })
      const field = b.frame(id, 'Field', { mode: 'horizontal', padding: { t: 10, r: 12, b: 10, l: 12 }, sizingH: 'fill' }, {
        layoutSizingH: 'fill',
        width: 260,
        radius: t.radius,
        ...fill(t.surface),
        ...stroke(t.line)
      })
      b.text(field, 'Placeholder', { fontSize: 14, fontWeight: 400, fill: t.muted })
      break
    }
    case 'dropdown': {
      if (comp.items?.length && /menu/i.test(label)) {
        const menu = b.componentMaster(label, { mode: 'vertical', gap: 4, padding: 6, alignItems: 'start', sizingH: 'fixed' }, {
          width: 220, radius: t.radius, ...fill(t.surface), ...stroke(t.line)
        })
        for (const item of comp.items) {
          const row = b.frame(menu, 'Menu item', { mode: 'horizontal', padding: { t: 6, r: 10, b: 6, l: 10 }, sizingH: 'fill' }, { width: 208, layoutSizingH: 'fill' })
          b.text(row, item, { fontSize: 14 })
        }
        break
      }
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 8, padding: { t: 10, r: 12, b: 10, l: 12 }, justifyContent: 'space-between', sizingH: 'fixed' }, {
        width: 220,
        radius: t.radius,
        ...fill(t.surface),
        ...stroke(t.line)
      })
      b.text(id, label, { fontSize: 14, fontWeight: 400 })
      b.text(id, '▾', { fontSize: 12, fill: t.muted, width: 12 })
      break
    }
    case 'dialog': {
      const id = b.componentMaster(label, { mode: 'vertical', gap: 12, padding: 20, alignItems: 'start', sizingH: 'fixed' }, {
        width: 320,
        radius: t.radius + 4,
        ...fill(t.surface),
        ...stroke(t.line)
      })
      b.text(id, label, { fontSize: 18, fontWeight: 600 })
      b.text(id, 'Dialog content area', { fontSize: 14, fontWeight: 400, fill: t.muted, width: 280, height: 40, textResize: 'fixed' })
      const actions = b.frame(id, 'Actions', { mode: 'horizontal', gap: 8, justifyContent: 'end' })
      const cancel = b.frame(actions, 'Cancel', { mode: 'horizontal', padding: { t: 8, r: 12, b: 8, l: 12 } }, { radius: t.radius, ...fill(t.subtle), ...stroke(t.line) })
      b.text(cancel, 'Cancel', { fontSize: 13 })
      const ok = b.frame(actions, 'Confirm', { mode: 'horizontal', padding: { t: 8, r: 12, b: 8, l: 12 } }, { radius: t.radius, ...fill(t.primary) })
      b.text(ok, 'OK', { fontSize: 13, fill: t.onPrimary })
      break
    }
    case 'alert': {
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 10, padding: 14, alignItems: 'start', sizingH: 'fixed' }, {
        width: 300,
        radius: t.radius,
        ...fill(t.subtle),
        ...stroke(t.line)
      })
      b.rect(id, 'Icon', { width: 20, height: 20, radius: 10, ...fill(t.primary) })
      const copy = b.frame(id, 'Copy', { mode: 'vertical', gap: 4, alignItems: 'start' })
      b.text(copy, label, { fontSize: 14, fontWeight: 600 })
      b.text(copy, 'Alert message', { fontSize: 13, fill: t.muted, width: 220, height: 36, textResize: 'fixed' })
      break
    }
    case 'card': {
      const id = b.componentMaster(label, { mode: 'vertical', gap: 12, padding: 16, alignItems: 'start', sizingH: 'fixed' }, {
        width: 280,
        radius: t.radius,
        ...fill(t.surface),
        ...stroke(t.line)
      })
      b.rect(id, 'Media', { width: 248, height: 100, radius: 6, layoutSizingH: 'fill', ...fill(t.subtle) })
      b.text(id, comp.heading || label, { fontSize: 16, fontWeight: 600 })
      b.text(id, comp.description || 'Supporting description text.', { fontSize: 13, fill: t.muted, width: 248, height: 32, textResize: 'fixed' })
      break
    }
    case 'checkbox': {
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 10, alignItems: 'center' })
      b.rect(id, 'Box', { width: 16, height: 16, radius: 4, ...fill(t.primary) })
      b.text(id, label, { fontSize: 14, fontWeight: 400 })
      break
    }
    case 'switch': {
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 10, alignItems: 'center' })
      const track = b.frame(id, 'Track', { mode: 'horizontal', padding: 2, justifyContent: 'end', sizingH: 'fixed', sizingV: 'fixed' }, {
        width: 40,
        height: 22,
        radius: 999,
        ...fill(t.primary)
      })
      b.rect(track, 'Knob', { type: 'ellipse', width: 18, height: 18, ...fill(t.surface) })
      b.text(id, label, { fontSize: 14 })
      break
    }
    case 'tabs': {
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 4, padding: 4 }, { radius: t.radius, ...fill(t.subtle) })
      ;[0, 1, 2].forEach((i) => {
        const tab = b.frame(id, `Tab ${i + 1}`, { mode: 'horizontal', padding: { t: 6, r: 12, b: 6, l: 12 } }, {
          radius: 6,
          ...(i === 0 ? fill(t.surface) : {})
        })
        b.text(tab, i === 0 ? label : 'Tab', { fontSize: 13, fill: i === 0 ? t.ink : t.muted })
      })
      break
    }
    case 'avatar': {
      const id = b.componentMaster(label, { mode: 'horizontal', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, {
        width: 40,
        height: 40,
        radius: 999,
        ...fill(t.subtle),
        ...stroke(t.line)
      })
      b.text(id, label.slice(0, 2).toUpperCase(), { fontSize: 13, fontWeight: 600 })
      break
    }
    case 'badge': {
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 6, padding: { t: 4, r: 8, b: 4, l: 8 } }, {
        radius: t.radius,
        ...fill(t.subtle),
        ...stroke(t.line)
      })
      b.text(id, label, { fontSize: 12, fontWeight: 500 })
      break
    }
    case 'nav': {
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 20, padding: { t: 12, r: 20, b: 12, l: 20 }, justifyContent: 'space-between', sizingH: 'fixed' }, {
        width: 480,
        ...fill(t.surface),
        ...stroke(t.line)
      })
      b.rect(id, 'Logo', { width: 28, height: 28, radius: 6, ...fill(t.primary) })
      const links = b.frame(id, 'Links', { mode: 'horizontal', gap: 16 })
      ;['Home', 'Features', 'Pricing'].forEach((l) => b.text(links, l, { fontSize: 14, fontWeight: 400 }))
      break
    }
    case 'notification': {
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 10, padding: 14, alignItems: 'start', sizingH: 'fixed' }, {
        width: 300,
        radius: t.radius,
        ...fill(t.surface),
        ...stroke(t.line)
      })
      b.rect(id, 'Dot', { type: 'ellipse', width: 10, height: 10, ...fill(t.primary) })
      const copy = b.frame(id, 'Copy', { mode: 'vertical', gap: 4 })
      b.text(copy, label, { fontSize: 14, fontWeight: 600 })
      b.text(copy, 'Notification body', { fontSize: 13, fill: t.muted })
      break
    }
    case 'radio': {
      const id = b.componentMaster(label, { mode: 'horizontal', gap: 8, alignItems: 'center' })
      b.rect(id, 'Outer', { type: 'ellipse', width: 16, height: 16, radius: 8, ...stroke(t.line, 2), ...fill(t.surface) })
      b.rect(id, 'Inner', { type: 'ellipse', width: 8, height: 8, layoutAbsolute: true, x: 4, y: 4, ...fill(t.primary) })
      b.text(id, label, { fontSize: 14 })
      break
    }
    case 'slider': {
      const id = b.componentMaster(label, { mode: 'vertical', gap: 8, sizingH: 'fixed' }, { width: 220 })
      b.text(id, label, { fontSize: 13, fontWeight: 500 })
      const track = b.frame(id, 'Track', { mode: 'horizontal', alignItems: 'center', sizingH: 'fixed' }, { width: 220, height: 24 })
      b.rect(track, 'Rail', { width: 200, height: 4, radius: 2, ...fill(t.line) })
      b.rect(track, 'Thumb', { type: 'ellipse', width: 16, height: 16, layoutAbsolute: true, x: 120, y: 4, ...fill(t.primary) })
      break
    }
    case 'table': {
      const id = b.componentMaster(label, { mode: 'vertical', gap: 0, sizingH: 'fixed' }, { width: 320, ...stroke(t.line), radius: t.radius, clipsContent: true })
      const head = b.frame(id, 'Header', { mode: 'horizontal', padding: { t: 8, r: 12, b: 8, l: 12 }, sizingH: 'fill' }, { layoutSizingH: 'fill', ...fill(t.subtle) })
      b.text(head, label, { fontSize: 13, fontWeight: 600, width: 280 })
      const row = b.frame(id, 'Row', { mode: 'horizontal', padding: { t: 8, r: 12, b: 8, l: 12 }, sizingH: 'fill' }, { layoutSizingH: 'fill', ...fill(t.surface) })
      b.text(row, 'Cell value', { fontSize: 13, width: 280 })
      break
    }
    case 'accordion': {
      const id = b.componentMaster(label, { mode: 'vertical', gap: 0, sizingH: 'fixed' }, { width: 280, ...stroke(t.line), radius: t.radius })
      const head = b.frame(id, 'Trigger', { mode: 'horizontal', gap: 8, padding: { t: 12, r: 12, b: 12, l: 12 }, justifyContent: 'space-between', sizingH: 'fill' }, {
        layoutSizingH: 'fill',
        ...fill(t.surface)
      })
      b.text(head, label, { fontSize: 14, fontWeight: 500 })
      b.text(head, '+', { fontSize: 16, fill: t.muted })
      break
    }
    default: {
      const id = b.componentMaster(label, { mode: 'vertical', gap: 8, padding: 16, alignItems: 'start', sizingH: 'fixed' }, {
        width: 200,
        radius: t.radius,
        ...fill(t.surface),
        ...stroke(t.line)
      })
      b.text(id, label, { fontSize: 14, fontWeight: 600 })
      b.text(id, comp.kind, { fontSize: 12, fill: t.muted })
      break
    }
  }
}

export function themeFromColors(
  colors: { name: string; group: string; light: { hex: string } }[],
  numbers?: { name: string; group: string; value: number }[]
): DsComponentTheme {
  const match = (pred: (c: { name: string; group: string }) => boolean) =>
    colors.find((c) => pred(c))?.light.hex
  const radius =
    numbers?.find((n) => n.group === 'Radius' && /^(sm|md|default|base)$/i.test(n.name))?.value ??
    numbers?.find((n) => n.group === 'Radius')?.value
  return {
    primary: match((c) => /primary|brand|accent/i.test(`${c.group}/${c.name}`)) ?? DEFAULT_THEME.primary,
    onPrimary: match((c) => /primary-foreground|on-primary|primary-foreground/i.test(c.name)) ?? DEFAULT_THEME.onPrimary,
    surface: match((c) => /background|surface|card/i.test(`${c.group}/${c.name}`)) ?? DEFAULT_THEME.surface,
    ink: match((c) => /foreground|ink|text/i.test(`${c.group}/${c.name}`)) ?? DEFAULT_THEME.ink,
    muted: match((c) => /muted/i.test(`${c.group}/${c.name}`)) ?? DEFAULT_THEME.muted,
    line: match((c) => /border|line|divider/i.test(`${c.group}/${c.name}`)) ?? DEFAULT_THEME.line,
    subtle: match((c) => /muted|secondary|subtle/i.test(`${c.group}/${c.name}`)) ?? DEFAULT_THEME.subtle,
    radius: radius ?? DEFAULT_THEME.radius,
    font: DEFAULT_THEME.font
  }
}

function classStyles(files: SourceFile[]) {
  const rules = new Map<string, Record<string, string>>()
  for (const file of files) {
    if (!/\.css$/i.test(file.path)) continue
    const css = file.content.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
      const selectors = rule[1].trim().split(',').map((selector) => selector.trim().match(/^\.([\w-]+)$/)?.[1])
      if (!selectors.some(Boolean)) continue
      const declarations = Object.fromEntries(rule[2].split(';').flatMap((value) => {
        const colon = value.indexOf(':')
        return colon > 0 ? [[value.slice(0, colon).trim(), value.slice(colon + 1).trim()]] : []
      }))
      for (const className of selectors) {
        if (className) rules.set(className, { ...rules.get(className), ...declarations })
      }
    }
  }
  return rules
}

function buildSourceMaster(
  builder: MasterBuilder, comp: ImportedComponent, theme: Required<DsComponentTheme>,
  styles: ReturnType<typeof classStyles>
) {
  const build = (element: RepositoryElement, parent: string | undefined, root = false) => {
    if (element.tag === 'text' && parent && element.text) {
      builder.text(parent, element.text)
      return
    }
    const classes = element.classes?.split(/\s+/) || []
    const css = Object.assign({}, ...classes.map((name) => styles.get(name))) as Record<string, string>
    if (css.display === 'none' || classes.includes('hidden')) return
    const tag = element.tag.toLowerCase()
    const control = /^(button|input|select|textarea)$/.test(tag) || element.role === 'button' || /Button$/.test(element.tag)
    const sidebar = tag === 'aside' || tag === 'nav' && /rail|sidebar/i.test(element.classes || '')
    const toolbar = element.role === 'toolbar' || /toolbar/i.test(element.classes || '')
    const inline = control || toolbar || /^span$/.test(tag)
    const dimension = (value?: string) => {
      const match = value?.match(/^(\d+(?:\.\d+)?)(px|rem)?$/)
      return match ? Math.min(1200, Number(match[1]) * (match[2] === 'rem' ? 16 : 1)) : undefined
    }
    const width = dimension(css.width) || (sidebar ? 220 : undefined)
    const height = dimension(css.height)
    const direction = css['flex-direction'] === 'column' || classes.includes('flex-col') || sidebar
      ? 'vertical' : css.display === 'flex' || classes.includes('flex') || inline ? 'horizontal' : 'vertical'
    const bg = css['background-color'] || css.background
    const resolveColor = (value?: string) => {
      if (!value) return undefined
      if (/^#[\da-f]{3,8}$|^rgba?\(/i.test(value)) return value
      if (/^var\(--(?:sidebar|background|surface)\)$/.test(value)) return theme.surface
      if (/^var\(--(?:hover|muted|secondary)\)$/.test(value)) return theme.subtle
      if (/^var\(--(?:accent|primary)\)$/.test(value)) return theme.primary
      return undefined
    }
    const background = resolveColor(bg) || (control ? theme.subtle : sidebar || toolbar ? theme.surface : undefined)
    const padding = dimension(css.padding) ?? (control ? 7 : sidebar || toolbar ? 6 : 0)
    const layout: Partial<AutoLayout> & { mode: 'horizontal' | 'vertical' } = {
      mode: direction, alignItems: direction === 'horizontal' ? 'center' : 'start',
      gap: dimension(css.gap) ?? (control ? 4 : 3), padding,
      ...(width ? { sizingH: 'fixed' as const } : {}), ...(height ? { sizingV: 'fixed' as const } : {})
    }
    const border = Boolean(css.border || css['border-width'] || control || sidebar || toolbar)
    const shape: Partial<DesignNode> = {
      width: width || 1, height: height || 1, radius: dimension(css['border-radius']) ?? (control ? theme.radius : 0),
      ...(background ? fill(background) : {}), ...(border ? stroke(theme.line) : {})
    }
    const name = root ? comp.name : element.label || classes[0] || element.tag
    const id = root ? builder.componentMaster(name, layout, shape) : builder.frame(parent, name, layout, shape)
    if (element.text) builder.text(id, element.text)
    if (element.svg) builder.image(id, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(element.svg), width || height || 16)
    else for (const child of element.children || []) build(child, id)
    if (element.label && !element.children?.length) builder.text(id, element.label, {
      fontSize: dimension(css['font-size']) || 12, fill: resolveColor(css.color) || theme.ink
    })
    if (tag === 'hr') builder.rect(id, 'Divider', { width: 48, height: 1, ...fill(theme.line) })
  }
  const roots = comp.tree || []
  const one = roots.length === 1 && roots[0].tag !== 'text' && !(roots[0].classes || '').split(/\s+/).some((name) => name === 'hidden' || styles.get(name)?.display === 'none')
  if (one) build(roots[0], undefined, true)
  else {
    const id = builder.componentMaster(comp.name, { mode: 'vertical', alignItems: 'start', gap: 4 }, { width: 1, height: 1 })
    for (const element of roots) build(element, id)
  }
}

export function buildDesignSystemComponents(opts: {
  components: ImportedComponent[]
  systemId: string
  pageId: string
  theme?: DsComponentTheme
  origin?: { x: number; y: number }
  sourceFiles?: SourceFile[]
}): DesignNode[] {
  const t = { ...DEFAULT_THEME, ...opts.theme } as Required<DsComponentTheme>
  const origin = opts.origin ?? { x: 8000, y: 0 }
  const builder = new MasterBuilder({ systemId: opts.systemId, pageId: opts.pageId, t })
  const list = opts.components
  const styles = classStyles(opts.sourceFiles || [])
  let col = 0
  let row = 0
  const colW = 340
  const rowH = 200
  for (const comp of list) {
    const before = builder.nodes.length
    if (comp.tree?.length) buildSourceMaster(builder, comp, t, styles)
    else if (comp.kind !== 'generic') buildKindMaster(builder, comp, t)
    const masterId = builder.nodes[before]?.id
    if (masterId) {
      const master = builder.nodes[before]
      if (master) {
        master.repositoryComponentPath = comp.exportName ? `${comp.path}#${comp.exportName}` : comp.path
        master.x = origin.x + col * colW
        master.y = origin.y + row * rowH
      }
      col++
      if (col >= 4) {
        col = 0
        row++
      }
    }
  }
  return reflowAutoLayout(builder.nodes)
}