import type { ComponentSpec, LayerSpec } from './componentBuilder'

/**
 * Components from the UI Collective course, as the course builds them in Figma: auto layout, every
 * color/radius/border bound to the Mapped and Alias variables, text in the course's text styles,
 * properties linked to layers ("Icon left", "↓ Icon left", "Label"…) and variant sets.
 */

const ICON = 20
const icon = (name: string, glyph: string, color: string, visibleProp?: string): LayerSpec =>
  ({ type: 'icon', name, icon: glyph, size: ICON, bind: { fill: color }, visibleProp })

/** The 2px focus ring the course draws 2px outside the component, following its size. */
const focusRing = (): LayerSpec => ({
  type: 'frame', name: 'Focus', ring: 4, absolute: { x: -4, y: -4, constraintH: 'left-right', constraintV: 'top-bottom' },
  stroke: '#7F56D9', strokeWidth: 2, bind: { stroke: 'border/focus', strokeWidth: 'border-width/medium', radius: 'border-radius/medium' }
})

// ── Button (1:16:53 – 1:27:28) ───────────────────────────────────────────────────────────────
export const BUTTON: ComponentSpec = {
  name: 'Button',
  properties: [
    { name: 'Icon left', type: 'boolean', value: true },
    { name: '↓ Icon left', type: 'instance-swap', value: '' },
    { name: 'Icon right', type: 'boolean', value: true },
    { name: '↓ Icon right', type: 'instance-swap', value: '' },
    { name: 'Label', type: 'text', value: 'Join UI Collective' }
  ],
  variants: [['State', ['Default', 'Hover', 'Focus', 'Disabled']], ['Type', ['Default', 'Outline', 'Transparent']]],
  build: ({ State, Type }) => {
    const disabled = State === 'Disabled'
    const hover = State === 'Hover'
    const solid = Type === 'Default'
    const surface = disabled ? (Type === 'Transparent' ? undefined : 'surface/disabled')
      : solid ? (hover ? 'surface/action-hover' : 'surface/action')
      : Type === 'Outline' ? 'surface/default' : undefined
    const border = Type === 'Transparent' ? undefined : disabled ? 'border/disabled' : hover ? 'border/action-hover' : 'border/action'
    const ink = disabled ? 'disabled' : solid ? 'on-action' : hover ? 'action-hover' : 'action'
    return {
      type: 'frame', name: 'Button', layout: { mode: 'horizontal', gap: 8, padding: [12, 8] },
      bind: {
        ...(surface ? { fill: surface } : {}),
        ...(border ? { stroke: border, strokeWidth: 'border-width/small' } : {}),
        radius: 'border-radius/small', 'layout.paddingX': 'scale/300', 'layout.paddingY': 'scale/200', 'layout.gap': 'scale/200'
      },
      children: [
        icon('Icon left', 'info-outline', `icon/${ink}`, 'Icon left'),
        { type: 'text', name: 'Label', text: 'Join UI Collective', style: 'body/medium', bind: { fill: `text/${ink}` }, textProp: 'Label' },
        icon('Icon right', 'info-outline', `icon/${ink}`, 'Icon right'),
        ...(State === 'Focus' ? [focusRing()] : [])
      ]
    }
  }
}

// ── Label (1:27:28 – 1:31:09) ────────────────────────────────────────────────────────────────
export const LABEL: ComponentSpec = {
  name: 'Label',
  properties: [
    { name: 'Label', type: 'text', value: 'Label' },
    { name: 'Icon', type: 'boolean', value: true }
  ],
  variants: [['Type', ['Default', 'Required']]],
  build: ({ Type }) => ({
    type: 'frame', name: 'Label', layout: { mode: 'horizontal', gap: 8, padding: 0, align: 'center' },
    children: [
      // The asterisk sits outside the frame so required and optional labels line up.
      ...(Type === 'Required' ? [{ type: 'text', name: 'Asterisk', text: '*', style: 'body/medium', bind: { fill: 'icon/error' }, absolute: { x: -12, y: 0 } } as LayerSpec] : []),
      { type: 'text', name: 'Label', text: 'Label', style: 'body/medium', bind: { fill: 'text/body' }, textProp: 'Label' },
      icon('Icon', 'help-outline', 'icon/action', 'Icon')
    ]
  })
}

// ── Field (1:31:09 – 1:38:27) ────────────────────────────────────────────────────────────────
export const FIELD: ComponentSpec = {
  name: 'Field',
  properties: [
    { name: 'Icon left', type: 'boolean', value: true },
    { name: '↓ Icon left', type: 'instance-swap', value: '' },
    { name: 'Icon right', type: 'boolean', value: true },
    { name: '↓ Icon right', type: 'instance-swap', value: '' },
    { name: 'Placeholder', type: 'text', value: 'Placeholder' }
  ],
  variants: [['State', ['Default', 'Hover', 'Focus', 'Disabled']], ['Filled', ['No', 'Yes']]],
  build: ({ State, Filled }) => {
    const disabled = State === 'Disabled'
    const hover = State === 'Hover'
    return {
      type: 'frame', name: 'Field', layout: { mode: 'horizontal', gap: 8, padding: [12, 8] }, sizingH: 'fixed', width: 320,
      bind: {
        fill: disabled ? 'surface/disabled' : hover ? 'surface/action-hover-light' : 'surface/default',
        stroke: disabled ? 'border/disabled' : hover ? 'border/action-hover' : 'border/default',
        strokeWidth: 'border-width/small', radius: 'border-radius/small',
        'layout.paddingX': 'scale/300', 'layout.paddingY': 'scale/200', 'layout.gap': 'scale/200'
      },
      children: [
        icon('Icon left', 'help-outline', disabled ? 'icon/disabled' : 'icon/default', 'Icon left'),
        { type: 'text', name: 'Placeholder', text: 'Placeholder', style: 'body/medium', grow: true, textProp: 'Placeholder',
          bind: { fill: disabled ? 'text/disabled' : Filled === 'Yes' ? 'text/body' : 'text/placeholder' } },
        icon('Icon right', 'mood-outline', disabled ? 'icon/disabled' : 'icon/default', 'Icon right'),
        ...(State === 'Focus' ? [focusRing()] : [])
      ]
    }
  }
}

// ── Input (1:38:27 – 1:42:57): Label + Field + hint text, built from instances ────────────────
export const INPUT: ComponentSpec = {
  name: 'Input',
  properties: [
    { name: 'Hint text', type: 'boolean', value: false },
    { name: '↓ Hint text', type: 'text', value: 'Hint text' }
  ],
  variants: [['Type', ['Default', 'Email']]],
  build: ({ Type }) => ({
    type: 'frame', name: 'Input', layout: { mode: 'vertical', gap: 8, padding: 0, align: 'start' }, sizingH: 'fixed', width: 320,
    children: <LayerSpec[]>[
      { type: 'instance', name: 'Label', component: 'Label', variant: { Type: 'Default' }, values: Type === 'Email' ? { Label: 'Email' } : {} },
      { type: 'instance', name: 'Field', component: 'Field', variant: { State: 'Default', Filled: 'No' }, grow: true,
        values: Type === 'Email' ? { 'Icon right': false, Placeholder: 'name@example.com' } : { 'Icon left': false, 'Icon right': false } },
      { type: 'text', name: 'Hint text', text: 'Hint text', style: 'body/small', bind: { fill: 'text/body' }, textProp: '↓ Hint text', visibleProp: 'Hint text', grow: true }
    ]
  })
}

// ── Menu item and Menu (1:42:57 – 1:54:00) ───────────────────────────────────────────────────
export const MENU_ITEM: ComponentSpec = {
  // A leading period keeps it out of the published library, as in Figma.
  name: '.Menu item',
  properties: [
    { name: 'Icon left', type: 'boolean', value: true },
    { name: '↓ Icon left', type: 'instance-swap', value: '' },
    { name: 'Icon right', type: 'boolean', value: true },
    { name: '↓ Icon right', type: 'instance-swap', value: '' },
    { name: 'Label', type: 'text', value: 'Menu item' }
  ],
  variants: [['State', ['Default', 'Hover', 'Disabled']], ['Selected', ['No', 'Yes']]],
  build: ({ State, Selected }) => {
    const disabled = State === 'Disabled'
    const hover = State === 'Hover'
    const selected = Selected === 'Yes' && !disabled
    const surface = disabled ? 'surface/disabled' : selected ? (hover ? 'surface/action-hover' : 'surface/action') : hover ? 'surface/action-hover-light' : 'surface/default'
    const border = disabled ? 'border/disabled' : selected ? (hover ? 'border/action-hover' : 'border/action') : hover ? 'border/action' : 'border/default'
    const ink = disabled ? 'disabled' : selected ? 'on-action' : hover ? 'action-hover' : 'body'
    const iconInk = ink === 'body' ? 'default' : ink
    return {
      type: 'frame', name: 'Menu item', layout: { mode: 'horizontal', gap: 12, padding: [16, 8] }, sizingH: 'fixed', width: 240,
      bind: { fill: surface, stroke: border, strokeWidth: 'border-width/small', 'layout.gap': 'scale/300' },
      strokeSides: { t: 0, r: 0, b: 1, l: 0 },
      children: [
        icon('Icon left', 'person-outline', `icon/${iconInk}`, 'Icon left'),
        { type: 'text', name: 'Label', text: 'Menu item', style: 'body/medium', grow: true, textProp: 'Label', bind: { fill: `text/${ink}` } },
        icon('Icon right', 'chevron-right', `icon/${iconInk}`, 'Icon right')
      ]
    }
  }
}

export const MENU: ComponentSpec = {
  name: 'Menu',
  properties: [{ name: 'Scroll bar', type: 'boolean', value: true }],
  build: () => ({
    type: 'frame', name: 'Menu', layout: { mode: 'horizontal', gap: 8, padding: 8, align: 'stretch' }, clip: true,
    bind: { fill: 'surface/default', stroke: 'border/default', strokeWidth: 'border-width/small', radius: 'border-radius/small' },
    children: [
      {
        type: 'frame', name: 'Items', layout: { mode: 'vertical', gap: 0, padding: 0, align: 'stretch' },
        children: Array.from({ length: 8 }, (_, i): LayerSpec => ({
          type: 'instance', name: 'Menu item', component: '.Menu item',
          variant: { State: 'Default', Selected: i === 0 ? 'Yes' : 'No' },
          values: { 'Icon left': false, Label: ['Profile', 'Account', 'Billing', 'Team', 'Notifications', 'Security', 'Integrations', 'Sign out'][i] }
        }))
      },
      {
        type: 'frame', name: 'Scroll bar', visibleProp: 'Scroll bar', layout: { mode: 'vertical', padding: 0 }, sizingH: 'fixed', sizingV: 'fixed', width: 4, height: 96,
        bind: { fill: 'border/default' }, radius: 999
      }
    ]
  })
}

/** In the course's order; later components may use earlier ones as instances. */
export const COURSE_COMPONENTS: ComponentSpec[] = [BUTTON, LABEL, FIELD, INPUT, MENU_ITEM, MENU]
