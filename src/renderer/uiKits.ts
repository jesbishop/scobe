import type { AutoLayout, DesignNode } from '../shared/types'
import type { VariableState } from '../shared/variables'
import { remeasureText } from './textLayout'
import { reflowAutoLayout } from '../shared/layoutEngine'
import { registerKitFiles, type ComponentLibraryFile } from './componentLibrary'

export type UiKit = { file: ComponentLibraryFile; description: string; accent: string }

type Theme = {
  font: string
  ink: string
  muted: string
  line: string
  surface: string
  subtle: string
  primary: string
  onPrimary: string
  secondary: string
  radius: number
  pill: number
}

const EMPTY_VARIABLES: VariableState = { version: 1, collections: [], variables: [] }

/** Builds one kit file: every component is a main with real auto layout, text and shapes. */
function buildKit(id: string, name: string, theme: Theme, define: (kit: KitBuilder) => void): ComponentLibraryFile {
  const kit = new KitBuilder(id, theme)
  define(kit)
  return { id, name, nodes: reflowAutoLayout(kit.nodes), variables: EMPTY_VARIABLES, updatedAt: 0 }
}

class KitBuilder {
  nodes: DesignNode[] = []
  private column = 0
  private row = 0
  private count = 0
  constructor(
    private kitId: string,
    readonly t: Theme
  ) {}

  // Deterministic ids: instances placed from a kit must find the same main after a restart.
  private uid(): string {
    this.count += 1
    return `${this.kitId}:${this.count}`
  }

  frame(parentId: string | undefined, name: string, layout: Partial<AutoLayout> & { mode: 'horizontal' | 'vertical' }, extra: Partial<DesignNode> = {}): string {
    const id = this.uid()
    this.nodes.push({
      id,
      type: 'frame',
      name,
      pageId: 'kit',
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

  fill(color: string, opacity = 1): Partial<DesignNode> {
    return { fills: [{ type: 'solid', color, opacity, visible: true }], fill: color, fillOpacity: opacity }
  }

  stroke(color: string, width = 1): Partial<DesignNode> {
    return { stroke: color, strokeWidth: width, strokeAlign: 'inside' }
  }

  text(parentId: string, value: string, style: Partial<DesignNode> = {}): string {
    const id = this.uid()
    this.nodes.push(
      remeasureText({
        id,
        type: 'text',
        name: value.slice(0, 32),
        pageId: 'kit',
        parentId,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        text: value,
        fontFamily: this.t.font,
        fontSize: 14,
        fontWeight: 500,
        fill: this.t.ink,
        textResize: 'auto-width',
        ...style
      })
    )
    return id
  }

  shape(parentId: string, name: string, extra: Partial<DesignNode>): string {
    const id = this.uid()
    this.nodes.push({ id, type: 'rect', name, pageId: 'kit', parentId, x: 0, y: 0, width: 16, height: 16, ...extra })
    return id
  }

  /** A main component, laid out on the kit's page in a loose grid. */
  component(name: string, layout: Partial<AutoLayout> & { mode: 'horizontal' | 'vertical' }, extra: Partial<DesignNode> = {}): string {
    const id = this.frame(undefined, name, layout, {
      ...extra,
      x: this.column * 360,
      y: this.row * 200,
      componentDefinition: { id: this.uid(), properties: [] }
    })
    this.column += 1
    if (this.column === 4) {
      this.column = 0
      this.row += 1
    }
    return id
  }

  check(parentId: string, color: string) {
    const box = this.frame(parentId, 'Check', { mode: 'horizontal', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, { width: 12, height: 12 })
    this.shape(box, 'Tick short', { width: 4.5, height: 1.8, rotation: 45, radius: 1, ...this.fill(color), layoutAbsolute: true, x: 0.6, y: 6.2 })
    this.shape(box, 'Tick long', { width: 8, height: 1.8, rotation: -50, radius: 1, ...this.fill(color), layoutAbsolute: true, x: 3.4, y: 5.2 })
  }
}

function sdsKit(): ComponentLibraryFile {
  const t: Theme = { font: 'Inter', ink: '#1E1E1E', muted: '#757575', line: '#D9D9D9', surface: '#FFFFFF', subtle: '#F5F5F5', primary: '#2C2C2C', onPrimary: '#F5F5F5', secondary: '#E3E3E3', radius: 8, pill: 999 }
  return buildKit('kit:simple-design-system', 'Simple Design System', t, (k) => {
    const button = (label: string, bg: string, fg: string, border?: string) => {
      const id = k.component(`Button / ${label}`, { mode: 'horizontal', gap: 8, padding: { t: 12, r: 16, b: 12, l: 16 }, justifyContent: 'center' }, { radius: t.radius, ...k.fill(bg), ...(border ? k.stroke(border) : {}) })
      k.text(id, 'Button', { fontSize: 16, fontWeight: 500, fill: fg })
    }
    button('Primary', t.primary, t.onPrimary)
    button('Neutral', t.secondary, t.ink)
    button('Subtle', t.surface, t.ink, t.line)

    const input = k.component('Input field', { mode: 'vertical', gap: 8, alignItems: 'start', sizingH: 'fixed' }, { width: 280 })
    k.text(input, 'Label', { fontSize: 16, fill: t.ink })
    const box = k.frame(input, 'Input', { mode: 'horizontal', padding: { t: 12, r: 16, b: 12, l: 16 }, sizingH: 'fill' }, { layoutSizingH: 'fill', radius: t.radius, ...k.fill(t.surface), ...k.stroke(t.line) })
    k.text(box, 'Value', { fontSize: 16, fontWeight: 400, fill: t.muted })
    k.text(input, 'Description', { fontSize: 14, fontWeight: 400, fill: t.muted })

    const checkbox = k.component('Checkbox field', { mode: 'horizontal', gap: 12, alignItems: 'start' })
    const tick = k.frame(checkbox, 'Checkbox', { mode: 'horizontal', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, { width: 16, height: 16, radius: 4, ...k.fill(t.primary) })
    k.check(tick, t.onPrimary)
    const labels = k.frame(checkbox, 'Labels', { mode: 'vertical', gap: 4, alignItems: 'start' })
    k.text(labels, 'Label', { fontSize: 16, fontWeight: 400 })
    k.text(labels, 'Description', { fontSize: 14, fontWeight: 400, fill: t.muted })

    const toggle = k.component('Switch field', { mode: 'horizontal', gap: 12 })
    const track = k.frame(toggle, 'Switch', { mode: 'horizontal', padding: 2, justifyContent: 'end', sizingH: 'fixed', sizingV: 'fixed' }, { width: 40, height: 24, radius: t.pill, ...k.fill(t.primary) })
    k.shape(track, 'Knob', { type: 'ellipse', width: 20, height: 20, ...k.fill(t.surface) })
    k.text(toggle, 'Label', { fontSize: 16, fontWeight: 400 })

    const tag = k.component('Tag', { mode: 'horizontal', gap: 8, padding: { t: 6, r: 10, b: 6, l: 10 } }, { radius: t.radius, ...k.fill(t.subtle), ...k.stroke(t.line) })
    k.text(tag, 'Tag', { fontSize: 14, fill: t.ink })

    const avatar = k.component('Avatar', { mode: 'horizontal', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, { width: 40, height: 40, radius: t.pill, ...k.fill(t.secondary) })
    k.text(avatar, 'AB', { fontSize: 14, fontWeight: 600 })

    const card = k.component('Card', { mode: 'vertical', gap: 16, padding: 24, alignItems: 'start', sizingH: 'fixed' }, { width: 300, radius: t.radius, ...k.fill(t.surface), ...k.stroke(t.line) })
    k.shape(card, 'Image', { width: 252, height: 120, radius: 4, layoutSizingH: 'fill', ...k.fill(t.subtle) })
    const body = k.frame(card, 'Body', { mode: 'vertical', gap: 8, alignItems: 'start' })
    k.text(body, 'Title', { fontSize: 24, fontWeight: 600 })
    k.text(body, 'Body text for whatever you’d like to say.', { fontSize: 16, fontWeight: 400, fill: t.muted, width: 252, textResize: 'auto-height' })
    const action = k.frame(card, 'Button', { mode: 'horizontal', padding: { t: 8, r: 12, b: 8, l: 12 } }, { radius: t.radius, ...k.fill(t.primary) })
    k.text(action, 'Button', { fontSize: 14, fill: t.onPrimary })

    const notice = k.component('Notification', { mode: 'horizontal', gap: 12, padding: 16, alignItems: 'start', sizingH: 'fixed' }, { width: 320, radius: t.radius, ...k.fill(t.subtle), ...k.stroke(t.line) })
    k.shape(notice, 'Icon', { type: 'ellipse', width: 20, height: 20, ...k.fill(t.primary) })
    const copy = k.frame(notice, 'Copy', { mode: 'vertical', gap: 4, alignItems: 'start' })
    k.text(copy, 'Title', { fontSize: 16, fontWeight: 600 })
    k.text(copy, 'Body text for the notification.', { fontSize: 14, fontWeight: 400, fill: t.muted })

    const tabs = k.component('Tabs', { mode: 'horizontal', gap: 4, padding: 4 }, { radius: t.radius, ...k.fill(t.subtle) })
    ;['Tab', 'Tab', 'Tab'].forEach((label, i) => {
      const tab = k.frame(tabs, `Tab ${i + 1}`, { mode: 'horizontal', padding: { t: 6, r: 14, b: 6, l: 14 } }, { radius: 6, ...(i === 0 ? k.fill(t.surface) : {}) })
      k.text(tab, label, { fontSize: 14, fill: i === 0 ? t.ink : t.muted })
    })

    const nav = k.component('Navigation', { mode: 'horizontal', gap: 24, padding: { t: 16, r: 24, b: 16, l: 24 }, justifyContent: 'space-between', sizingH: 'fixed' }, { width: 640, ...k.fill(t.surface), ...k.stroke(t.line) })
    k.shape(nav, 'Logo', { width: 32, height: 32, radius: 8, ...k.fill(t.primary) })
    const links = k.frame(nav, 'Links', { mode: 'horizontal', gap: 24 })
    ;['Pricing', 'Solutions', 'Community', 'Resources'].forEach((label) => k.text(links, label, { fontSize: 16, fontWeight: 400 }))
    const cta = k.frame(nav, 'Button', { mode: 'horizontal', padding: { t: 8, r: 12, b: 8, l: 12 } }, { radius: t.radius, ...k.fill(t.primary) })
    k.text(cta, 'Sign in', { fontSize: 14, fill: t.onPrimary })
  })
}

function materialKit(): ComponentLibraryFile {
  const t: Theme = { font: 'Roboto', ink: '#1D1B20', muted: '#49454F', line: '#79747E', surface: '#FEF7FF', subtle: '#F3EDF7', primary: '#6750A4', onPrimary: '#FFFFFF', secondary: '#E8DEF8', radius: 12, pill: 100 }
  return buildKit('kit:material-3', 'Material 3', t, (k) => {
    const button = (name: string, extra: Partial<DesignNode>, fg: string) => {
      const id = k.component(name, { mode: 'horizontal', gap: 8, padding: { t: 10, r: 24, b: 10, l: 24 }, justifyContent: 'center' }, { radius: t.pill, ...extra })
      k.text(id, 'Label', { fontSize: 14, fontWeight: 500, fill: fg, letterSpacing: 0.1, letterSpacingUnit: 'px' })
    }
    button('Filled button', k.fill(t.primary), t.onPrimary)
    button('Tonal button', k.fill(t.secondary), '#1D192B')
    button('Outlined button', { ...k.stroke(t.line) }, t.primary)

    const fab = k.component('FAB', { mode: 'horizontal', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, { width: 56, height: 56, radius: 16, ...k.fill('#EADDFF'), effects: [{ id: 'kit-shadow', type: 'DROP_SHADOW', visible: true, color: '#000000', opacity: 0.18, offsetX: 0, offsetY: 4, radius: 8, spread: 0 }] })
    const plus = k.frame(fab, 'Add', { mode: 'horizontal', sizingH: 'fixed', sizingV: 'fixed' }, { width: 16, height: 16 })
    k.shape(plus, 'H', { width: 16, height: 2, radius: 1, layoutAbsolute: true, x: 0, y: 7, ...k.fill('#21005D') })
    k.shape(plus, 'V', { width: 2, height: 16, radius: 1, layoutAbsolute: true, x: 7, y: 0, ...k.fill('#21005D') })

    const chip = k.component('Filter chip', { mode: 'horizontal', gap: 8, padding: { t: 6, r: 16, b: 6, l: 8 } }, { radius: 8, ...k.fill(t.secondary) })
    k.check(chip, '#1D192B')
    k.text(chip, 'Filter', { fontSize: 14, fill: '#1D192B' })

    const sw = k.component('Switch', { mode: 'horizontal', padding: 4, justifyContent: 'end', sizingH: 'fixed', sizingV: 'fixed' }, { width: 52, height: 32, radius: t.pill, ...k.fill(t.primary) })
    k.shape(sw, 'Handle', { type: 'ellipse', width: 24, height: 24, ...k.fill(t.onPrimary) })

    const field = k.component('Outlined text field', { mode: 'vertical', gap: 2, padding: { t: 8, r: 16, b: 8, l: 16 }, alignItems: 'start', sizingH: 'fixed' }, { width: 280, radius: 4, ...k.stroke(t.line) })
    k.text(field, 'Label', { fontSize: 12, fontWeight: 400, fill: t.primary })
    k.text(field, 'Input text', { fontSize: 16, fontWeight: 400 })

    const card = k.component('Elevated card', { mode: 'vertical', gap: 8, padding: 16, alignItems: 'start', sizingH: 'fixed' }, {
      width: 280,
      radius: t.radius,
      ...k.fill('#F7F2FA'),
      effects: [{ id: 'kit-shadow', type: 'DROP_SHADOW', visible: true, color: '#000000', opacity: 0.15, offsetX: 0, offsetY: 1, radius: 3, spread: 0 }]
    })
    k.text(card, 'Title', { fontSize: 22, fontWeight: 400 })
    k.text(card, 'Supporting text for the card goes here.', { fontSize: 14, fontWeight: 400, fill: t.muted, width: 248, textResize: 'auto-height' })

    const bar = k.component('Top app bar', { mode: 'horizontal', gap: 16, padding: { t: 16, r: 16, b: 16, l: 16 }, sizingH: 'fixed' }, { width: 412, ...k.fill(t.surface) })
    k.shape(bar, 'Menu', { width: 18, height: 12, radius: 1, ...k.fill(t.ink) })
    k.text(bar, 'Title', { fontSize: 22, fontWeight: 400 })

    const navBar = k.component('Navigation bar', { mode: 'horizontal', justifyContent: 'space-between', padding: { t: 12, r: 24, b: 16, l: 24 }, sizingH: 'fixed' }, { width: 412, ...k.fill(t.subtle) })
    ;['Home', 'Search', 'Saved', 'Profile'].forEach((label, i) => {
      const item = k.frame(navBar, label, { mode: 'vertical', gap: 4 })
      const pill = k.frame(item, 'Indicator', { mode: 'horizontal', justifyContent: 'center', sizingH: 'fixed', sizingV: 'fixed' }, { width: 64, height: 32, radius: 16, ...(i === 0 ? k.fill(t.secondary) : {}) })
      k.shape(pill, 'Icon', { width: 18, height: 18, radius: 4, ...k.fill(i === 0 ? '#1D192B' : t.muted) })
      k.text(item, label, { fontSize: 12, fontWeight: i === 0 ? 600 : 500, fill: i === 0 ? t.ink : t.muted })
    })

    const snack = k.component('Snackbar', { mode: 'horizontal', gap: 24, padding: { t: 14, r: 16, b: 14, l: 16 }, justifyContent: 'space-between', sizingH: 'fixed' }, { width: 344, radius: 4, ...k.fill('#322F35') })
    k.text(snack, 'Message sent', { fontSize: 14, fontWeight: 400, fill: '#F5EFF7' })
    k.text(snack, 'Undo', { fontSize: 14, fontWeight: 500, fill: '#D0BCFF' })
  })
}

let built: UiKit[] | null = null

/** The built-in kits shown in Assets › UI kits (built once, on first use). */
export function uiKits(): UiKit[] {
  if (!built) {
    built = [
      { file: sdsKit(), description: 'Figma’s Simple Design System: buttons, inputs, cards and navigation.', accent: '#2C2C2C' },
      { file: materialKit(), description: 'Google’s Material 3 essentials: buttons, chips, fields and bars.', accent: '#6750A4' }
    ]
    registerKitFiles(built.map((kit) => kit.file))
  }
  return built
}
