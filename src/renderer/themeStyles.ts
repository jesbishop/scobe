import { ensureGoogleFontLoaded } from './googleFonts'

/**
 * Theme preferences: the look of Scobe's own interface (your designs are never affected).
 * Each theme is a light or a dark theme. "Single theme" uses one theme all the time; "Sync with system" uses a day
 * (light) theme and a night (dark) theme and switches with the computer's setting. The colour-blind friendly themes
 * swap the red/green (or blue/yellow) pairs Scobe uses for status for colours that stay distinct.
 * Palettes become CSS variables on <html>; the same values draw the preview cards in Settings.
 */
export type ThemePalette = {
  bg: string; panel: string; canvas: string; text: string; muted: string; line: string
  hover: string; field: string; accent: string; accentSoft: string; accentText: string
  /** Optional highlight colours: section headings / card titles, and links / the selected item. */
  heading?: string; link?: string
  /** Optional chrome overrides (defaults: sidebar/panel, toolbar/panel, fieldBorder/line). */
  sidebar?: string; toolbar?: string; fieldBorder?: string
}
export type ThemeMode = 'light' | 'dark'
export type ThemeFamily = 'default' | 'clean' | 'protan' | 'tritan' | 'soft'
export type ThemeStyle = {
  id: string; name: string; description: string; font: string; mode: ThemeMode; family: ThemeFamily; beta?: boolean
  /** Preview card: the highlighted row's colour and the two status squares (success, danger) for this theme. */
  preview: { bar: string; dots: [string, string] }
  light: ThemePalette; dark: ThemePalette
}

const one = (palette: ThemePalette) => ({ light: palette, dark: palette })
const LIGHT: ThemePalette = { bg: '#ffffff', panel: '#f5f5f5', canvas: '#eeeeee', text: '#1a1a1a', muted: '#737373', line: '#e5e5e5', hover: '#f0f0f0', field: '#f5f5f5', accent: '#304D7A', accentSoft: '#E6EBF3', accentText: '#304D7A' }
/** Light default, but white sidebars and lighter-grey controls with thin strokes. */
const LIGHT_CLEAN: ThemePalette = {
  bg: '#ffffff', panel: '#ffffff', canvas: '#fbfbfb', text: '#1a1a1a', muted: '#8a8a8a', line: '#efefef',
  hover: '#f7f7f7', field: '#f4f4f4', accent: '#304D7A', accentSoft: '#E6EBF3', accentText: '#304D7A',
  sidebar: '#ffffff', toolbar: '#f4f4f4', fieldBorder: '#efefef'
}
const DARK: ThemePalette = { bg: '#1e1e1e', panel: '#2a2a2a', canvas: '#2c2c2c', text: '#f0f0f0', muted: '#a0a0a0', line: '#3a3a3a', hover: '#333333', field: '#383838', accent: '#304D7A', accentSoft: 'rgba(143,166,204,.2)', accentText: '#8FA6CC' }

export const THEME_STYLES: ThemeStyle[] = [
  {
    id: 'light-default', name: 'Light default', mode: 'light', family: 'default', font: 'satoshi',
    description: 'Scobe’s standard light theme, with full color contrast and brightness.',
    preview: { bar: '#4ac26b', dots: ['#4ac26b', '#cf222e'] }, ...one(LIGHT)
  },
  {
    id: 'light-clean', name: 'Light clean', mode: 'light', family: 'clean', font: 'satoshi',
    description: 'Like Light default, with white sidebars and light-grey buttons with thin strokes.',
    preview: { bar: '#4ac26b', dots: ['#4ac26b', '#cf222e'] }, ...one(LIGHT_CLEAN)
  },
  {
    id: 'dark-default', name: 'Dark default', mode: 'dark', family: 'default', font: 'satoshi',
    description: 'Scobe’s standard dark theme, with full color contrast and brightness on a dark background.',
    preview: { bar: '#3fb950', dots: ['#3fb950', '#f85149'] }, ...one(DARK)
  },
  {
    id: 'dark-protan', name: 'Dark protanopia and deuteranopia', mode: 'dark', family: 'protan', font: 'satoshi', beta: true,
    description: 'For people who may find it difficult to tell reds and greens apart, on a dark background.',
    preview: { bar: '#d29922', dots: ['#4c8df6', '#d29922'] },
    ...one({ ...DARK, accent: '#b7811c', accentSoft: 'rgba(210,153,34,.2)', accentText: '#e3b341' })
  },
  {
    id: 'dark-tritan', name: 'Dark tritanopia', mode: 'dark', family: 'tritan', font: 'satoshi', beta: true,
    description: 'For people who may find it difficult to tell blues from greens, or yellows from purples, on a dark background.',
    preview: { bar: '#e5534b', dots: ['#4c8df6', '#e5534b'] },
    ...one({ ...DARK, accent: '#c93c37', accentSoft: 'rgba(229,83,75,.2)', accentText: '#ff7b72' })
  },
  {
    id: 'dark-soft', name: 'Soft dark', mode: 'dark', family: 'soft', font: 'satoshi',
    description: 'A dark theme with reduced contrast, for comfortable viewing in low light.',
    preview: { bar: '#57ab5a', dots: ['#57ab5a', '#e5534b'] },
    ...one({ bg: '#23272e', panel: '#2b3038', canvas: '#1d2127', text: '#c5ced8', muted: '#808a96', line: '#3e4550', hover: '#333a43', field: '#2f353e', accent: '#3a6dc6', accentSoft: 'rgba(80,140,230,.18)', accentText: '#7fb3f2' })
  }
]
/** Light default and Dark default are Scobe's own palette: no override needed. */
const NATIVE = new Set(['light-default', 'dark-default'])


/** Each theme's typeface. `adjust` evens out x-heights (pixel fonts draw small) so text stays readable at Scobe's sizes. */
type ThemeFont = { name: string; stack: string; google?: string; adjust?: number; pixel?: boolean }
const FONTS: Record<string, ThemeFont> = {
  satoshi: { name: 'Satoshi', stack: '"Satoshi", "Google Sans", system-ui, sans-serif' },
  geist: { name: 'Geist', stack: '"Geist", system-ui, sans-serif', google: 'Geist' },
  bricolage: { name: 'Bricolage Grotesque', stack: '"Bricolage Grotesque", system-ui, sans-serif', google: 'Bricolage Grotesque' },
  grotesk: { name: 'Space Grotesk', stack: '"Space Grotesk", system-ui, sans-serif', google: 'Space Grotesk' },
  newsreader: { name: 'Newsreader', stack: '"Newsreader", Georgia, serif', google: 'Newsreader', adjust: 0.5 },
  plexmono: { name: 'IBM Plex Mono', stack: '"IBM Plex Mono", ui-monospace, Consolas, monospace', google: 'IBM Plex Mono' },
  pixelify: { name: 'Pixelify Sans', stack: '"Pixelify Sans", ui-monospace, monospace', google: 'Pixelify Sans', adjust: 0.52, pixel: true },
  dotgothic: { name: 'DotGothic16', stack: '"DotGothic16", ui-monospace, monospace', google: 'DotGothic16', adjust: 0.52, pixel: true },
  vt323: { name: 'VT323', stack: '"VT323", ui-monospace, monospace', google: 'VT323', adjust: 0.58, pixel: true },
  tiny5: { name: 'Tiny5', stack: '"Tiny5", ui-monospace, monospace', google: 'Tiny5', adjust: 0.56, pixel: true },
  silkscreen: { name: 'Silkscreen', stack: '"Silkscreen", ui-monospace, monospace', google: 'Silkscreen', adjust: 0.5, pixel: true }
}
export const themeFont = (style: ThemeStyle) => FONTS[style.font] || FONTS.satoshi
export const isPixelTheme = (style: ThemeStyle) => !!themeFont(style).pixel

const STYLE_KEY = 'scobe:theme-style'

const declarations = (p: ThemePalette) => [
  `--bg:${p.bg}`, `--canvas:${p.canvas}`, `--text:${p.text}`, `--text-strong:${p.text}`, `--muted:${p.muted}`, `--muted-2:${p.muted}`,
  `--line:${p.line}`, `--line-soft:${p.line}`, `--panel:${p.panel}`, `--sidebar:${p.sidebar || p.panel}`, `--toolbar:${p.toolbar || p.panel}`,
  `--rail:${p.sidebar || p.panel}`, `--hover:${p.hover}`, `--hover-2:${p.hover}`, `--hover-3:${p.line}`,
  `--tabs-bg:${p.panel}`, `--tab-active:${p.bg}`, `--chip:${p.hover}`, `--field:${p.field}`, `--field-hover:${p.hover}`, `--field-solid:${p.bg}`,
  `--field-border:${p.fieldBorder ?? p.line}`,
  `--slider-track:${p.line}`, `--titlebar-bg:${p.panel}`, `--theme-heading:${p.heading || p.text}`, `--theme-link:${p.link || p.accentText}`
].join(';')
// Accents stay out of Dev Mode, which repaints them maroon on purpose.
const accents = (p: ThemePalette) => [`--blue:${p.accent}`, `--accent:${p.accent}`, `--slider-fill:${p.accent}`, `--blue-soft:${p.accentSoft}`, `--blue-text:${p.accentText}`, `--select-bg:${p.accentSoft}`].join(';')
// Home: the rail and tab strip use the base colour, the page behind the cards uses the panel tint (like the default).
const homeChrome = (p: ThemePalette) => [`--file-chrome:${p.bg}`, `--sidebar:${p.bg}`, `--home-bg:${p.panel}`, `--theme-home:${p.panel}`].join(';')
const homeVars = (p: ThemePalette) => [`--home-bg:${p.panel}`, `--home-side:${p.panel}`, `--home-line:${p.line}`, `--home-text:${p.text}`, `--home-muted:${p.muted}`, `--home-hover:${p.hover}`, `--home-active:${p.line}`, `--home-blue:${p.accent}`].join(';')
const settingsVars = (p: ThemePalette) => [`--hs-text:${p.text}`, `--hs-muted:${p.muted}`, `--hs-faint:${p.muted}`, `--hs-line:${p.line}`, `--hs-card:${p.bg}`, `--hs-field:${p.field}`, `--hs-field-hover:${p.hover}`, `--hs-ring:${p.accent}`, `--hs-hover:${p.hover}`, `--hs-active:${p.hover}`].join(';')

function stylesheet() {
  return THEME_STYLES.filter(style => !NATIVE.has(style.id)).map(style => {
    const at = `html[data-style='${style.id}']`, dark = `${at}[data-theme='dark']`
    return [
      // Scobe's own light/dark tokens are declared on any [data-theme] element (the app shell has one too), so the
      // theme re-declares its palette there as well; otherwise dark mode shows the default greys under the theme.
      `${at},${at} [data-theme]{${declarations(style.light)}}`, `${dark},${dark} [data-theme]{${declarations(style.dark)}}`,
      `${at}:not([data-dev-mode='1']),${at}:not([data-dev-mode='1']) [data-theme]{${accents(style.light)}}`, `${dark}:not([data-dev-mode='1']),${dark}:not([data-dev-mode='1']) [data-theme]{${accents(style.dark)}}`,
      `${at} .app.is-home-view{${homeChrome(style.light)}}`, `${dark} .app.is-home-view{${homeChrome(style.dark)}}`,
      `${at} .home{${homeVars(style.light)}}`, `${dark} .home{${homeVars(style.dark)}}`,
      `${at} :is(.hs,.theme-pop){${settingsVars(style.light)}}`, `${dark} :is(.hs,.theme-pop){${settingsVars(style.dark)}}`
    ].join('\n')
  }).join('\n') + `
html[data-style] body, html[data-style] .app { background: var(--bg); color: var(--text); }
html[data-style] .app.is-home-view .paper-home, html[data-style] .app.is-home-view .paper-home .dashboard-rail, html[data-style] .app.is-home-view .slim-leftbar { background: var(--bg); }
/* The logo/search block at the top of the Home sidebar sits on the strip: same colour. */
html[data-style] .app.is-home-view .home-titlebar-profile { background: var(--bg) !important; }
/* The tab strip on Home uses fixed whites by default (and a different one once you scroll): follow the theme instead. */
html[data-style] .app.is-home-view .file-tabs, html[data-style] .app.is-home-view:has(.has-compact-header) .file-tabs { background: var(--bg) !important; }
html[data-style] .app.is-home-view .paper-home .home-main,
html[data-style] .app.is-home-view .paper-home .home-main .home-head { background: var(--theme-home) !important; }
/* The top of the page reads as one band: tab strip, sidebar and the sticky toolbar share the base colour, with no line under it. */
html[data-style] .app.is-home-view .paper-home .has-compact-header .home-head.home-toolbar { background: var(--bg) !important; border-bottom-color: transparent !important; }
/* Sidebar pieces that use fixed greys by default: selected item, hover, workspace box, New file. */
html[data-style] .paper-home .dashboard-link:hover { background: var(--hover) !important; }
html[data-style] .paper-home .dashboard-link[aria-current='page'] { background: var(--line) !important; color: var(--text) !important; }
html[data-style] .paper-home .dashboard-workspace-box { background: var(--field) !important; border-color: var(--line) !important; color: var(--text) !important; }
html[data-style] .paper-home .dashboard-new-file { background: var(--field) !important; border-color: var(--line) !important; color: var(--text) !important; }
html[data-style] .paper-home .dashboard-new-file:hover { background: var(--hover) !important; }
html[data-style] .home-title h1, html[data-style] .home-title p, html[data-style] .dashboard-link { color: var(--home-text); }
/* Highlight colours: headings (section labels, page and card titles) and links (selected item, text links). */
html[data-style] .home-title h1, html[data-style] .home-toolbar-title, html[data-style] .hs-card-head h2,
html[data-style] .paper-home .dashboard-workspace, html[data-style] .paper-home .dashboard-starred-heading { color: var(--theme-heading) !important; }
html[data-style] .paper-home .dashboard-link[aria-current='page'], html[data-style] .hs-side nav button[aria-current='page'],
html[data-style] .home-notice button, html[data-style] .home-welcome-tip > button { color: var(--theme-link) !important; }
html[data-style] .hs-primary { background: var(--accent); color: #fff; }
/* Light clean: white chrome, light-grey controls with thin strokes in the sidebars. */
html[data-style='light-clean'] .rightbar {
  --field: #f4f4f4;
  --field-hover: #eeeeee;
  --hover-2: #f4f4f4;
  --hover-3: #efefef;
  --field-border: #efefef;
  --slider-track: #e8e8e8;
}
html[data-style='light-clean'] .leftbar {
  --field: #f4f4f4;
  --field-hover: #eeeeee;
  --hover-2: #f4f4f4;
  --hover-3: #efefef;
  --field-border: #efefef;
}
html[data-style='light-clean'] .canvas-toolbar,
html[data-style='light-clean'] .canvas-toolbar-shell,
html[data-style='light-clean'] .repo-page-toolbar {
  background: #f4f4f4;
}
html[data-style='light-clean'] :is(.leftbar, .rightbar, .slim-leftbar) :is(button, .prop-copy-link, .prop-num, .tool-row button) {
  border-color: #efefef;
}
html[data-style='light-clean'] :is(.leftbar, .rightbar) .prop-copy-link {
  background: var(--field);
  border: 1px solid #efefef;
}
/* Keep icon-only chrome buttons stroke-free (rail, close, view toggles). */
html[data-style='light-clean'] :is(.leftbar, .rightbar, .slim-leftbar) :is(.rail-item, .dsc-icon, .dsc-add, .dsc-mic, .dsc-send, .dsc-inline, .ds2-view-toggle, .ds2-comp, .ds2-swatch, .ds2-swatch-edit) {
  border-color: transparent;
}
/* Light clean: drop chrome strokes around rail, sidebars, file title, and canvas edges. */
html[data-style='light-clean'] .leftbar,
html[data-style='light-clean'] .leftbar-panel,
html[data-style='light-clean'] .leftbar-panel.is-chat { border-right: 0; }
html[data-style='light-clean'] .leftbar-rail {
  border-right: 0;
  box-shadow: inset -1px 0 #f0f0f0;
}
html[data-style='light-clean'] .rightbar { border-left: 0; }
html[data-style='light-clean'] .leftbar-filehead { border-bottom: 0; }
html[data-style='light-clean'] .file-tabs { border-bottom: 0; }
html[data-style='light-clean'] .file-tabs::after { display: none; }
html[data-style='light-clean'] .rail-item.rail-item-after-sep::before { background: transparent; }
html[data-style='light-clean'] .has-file-strip .file-tab.home-tab,
html[data-style='light-clean'] .home-titlebar-profile,
html[data-style='light-clean'] .app.is-home-view .home-titlebar-profile,
html[data-style='light-clean'] .app.is-home-view .paper-home .slim-leftbar,
html[data-style='light-clean'] .app.is-home-view .paper-home .slim-leftbar .leftbar-rail {
  box-shadow: inset -1px 0 #f0f0f0; border-right: 0;
}
html[data-style='light-clean'] .has-file-strip .slim-leftbar::after,
html[data-style='light-clean'] .has-file-strip .is-inset-canvas::after { display: none; }
/* The canvas shows your designs at their own sizes: never size-adjust them for the interface font. */
.world, .world * { font-size-adjust: none !important; }
html[data-font] .app, html[data-font] .app * { letter-spacing: normal; }
html[data-reduced-motion='1'] .app *, html[data-reduced-motion='1'] .app *::before, html[data-reduced-motion='1'] .app *::after { animation-duration: 0.001s !important; animation-iteration-count: 1 !important; transition-duration: 0s !important; scroll-behavior: auto !important; }`
}

const styleOf = (id: string | null) => THEME_STYLES.find(style => style.id === id) || THEME_STYLES[0]
const MODE_KEY = 'scobe:theme-mode', DAY_KEY = 'scobe:theme-day', NIGHT_KEY = 'scobe:theme-night'
const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch {} }
const announce = () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('scobe:theme-style')) }
const currentMode = (): ThemeMode => (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : initialMode())

/** "Single theme" (one theme all the time) or "Sync with system" (a day theme and a night theme). */
export type ThemeChoiceMode = 'single' | 'sync'
export const themeChoiceMode = (): ThemeChoiceMode => (read(MODE_KEY) === 'sync' ? 'sync' : 'single')
/** The single theme (older saved ids from the previous theme set fall back to the default for the current mode). */
export function singleTheme(): string {
  const saved = read(STYLE_KEY)
  if (saved && THEME_STYLES.some(style => style.id === saved)) return saved
  return currentMode() === 'dark' ? 'dark-default' : 'light-default'
}
export const dayTheme = () => { const id = read(DAY_KEY); return id && styleOf(id).id === id && styleOf(id).mode === 'light' ? id : 'light-default' }
export const nightTheme = () => { const id = read(NIGHT_KEY); return id && styleOf(id).id === id && styleOf(id).mode === 'dark' ? id : 'dark-default' }

/** The theme in use for a light/dark mode. */
function activeFor(mode: ThemeMode): string {
  return themeChoiceMode() === 'sync' ? (mode === 'dark' ? nightTheme() : dayTheme()) : singleTheme()
}
/** The theme showing right now (the saved choice is the single source of truth, read fresh each time). */
export const chosenThemeStyle = (): string => activeFor(currentMode())

/** Same family in the other mode (Light tritanopia ↔ Dark tritanopia; Soft dark ↔ Light default). */
function counterpart(id: string, mode: ThemeMode): string {
  const style = styleOf(id)
  if (style.mode === mode) return style.id
  return (THEME_STYLES.find(item => item.mode === mode && item.family === style.family) || styleOf(mode === 'dark' ? 'dark-default' : 'light-default')).id
}

/** Paint a theme everywhere: its palette (data-style) and its typeface. */
function paint(styleId: string) {
  const root = document.documentElement
  const style = styleOf(styleId)
  if (NATIVE.has(style.id)) root.removeAttribute('data-style'); else root.setAttribute('data-style', style.id)
  const font = themeFont(style)
  if (font.google) for (const weight of [400, 500, 600, 700]) void ensureGoogleFontLoaded(font.google, weight).catch(() => {})
  if (style.font === 'satoshi') { root.removeAttribute('data-font'); root.style.removeProperty('--font'); root.style.removeProperty('font-size-adjust') }
  else {
    root.setAttribute('data-font', style.font)
    root.style.setProperty('--font', font.stack)
    if (font.adjust) root.style.setProperty('font-size-adjust', String(font.adjust)); else root.style.removeProperty('font-size-adjust')
  }
}

/** The theme's canvas colour for light or dark (used as the default page background). */
export function themeCanvasColor(mode: ThemeMode): string {
  return styleOf(activeFor(mode)).light.canvas
}

/**
 * Pick a theme. In "Single theme" it becomes the theme and Scobe switches to its light/dark mode. In "Sync with system"
 * a light theme becomes the day theme and a dark one the night theme.
 */
export function chooseThemeStyle(id: string) {
  const style = styleOf(id)
  if (themeChoiceMode() === 'sync') {
    write(style.mode === 'dark' ? NIGHT_KEY : DAY_KEY, style.id)
    paint(activeFor(currentMode()))
  } else {
    write(STYLE_KEY, style.id)
    paint(style.id)
    if (currentMode() !== style.mode) setAppearance(style.mode)
  }
  announce()
}
export function setThemeChoiceMode(next: ThemeChoiceMode) {
  if (next === 'sync' && themeChoiceMode() !== 'sync') {
    // Carry the current theme over as the day or night theme.
    const current = styleOf(singleTheme())
    write(current.mode === 'dark' ? NIGHT_KEY : DAY_KEY, current.id)
  }
  write(MODE_KEY, next)
  if (next === 'sync') setAppearance('system')
  else {
    // Keep what's showing now as the single theme.
    write(STYLE_KEY, activeFor(currentMode()))
    setAppearance(styleOf(singleTheme()).mode)
  }
  paint(activeFor(currentMode()))
  announce()
}
export const themeStyleMode = (id: string) => styleOf(id).mode

/**
 * Appearance: Light, Dark, or System (follow Windows/macOS). With "Sync with system" Scobe follows the computer;
 * otherwise the single theme decides. The app's own light/dark state still drives everything.
 */
export type Appearance = 'light' | 'dark' | 'system'
const APPEARANCE_KEY = 'scobe:appearance'
const systemQuery = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null)
export const systemMode = (): ThemeMode => (systemQuery()?.matches ? 'dark' : 'light')
export function appearance(): Appearance {
  try { const saved = localStorage.getItem(APPEARANCE_KEY); return saved === 'system' || saved === 'dark' || saved === 'light' ? saved : (localStorage.getItem('vanta-theme') === 'dark' ? 'dark' : 'light') } catch { return 'light' }
}
export function setAppearance(next: Appearance) {
  try { localStorage.setItem(APPEARANCE_KEY, next) } catch {}
  window.dispatchEvent(new CustomEvent('scobe:appearance'))
}
/** The mode Scobe should open in. */
export const initialMode = (): ThemeMode => { const pref = appearance(); return pref === 'system' ? systemMode() : pref }
/** Keep the app's light/dark in step with the Appearance choice (and with the OS while it's on System). */
export function watchAppearance(apply: (mode: ThemeMode) => void) {
  const update = () => apply(initialMode())
  const query = systemQuery()
  const onSystem = () => { if (appearance() === 'system') update() }
  query?.addEventListener('change', onSystem)
  window.addEventListener('scobe:appearance', update)
  return () => { query?.removeEventListener('change', onSystem); window.removeEventListener('scobe:appearance', update) }
}

/**
 * Light/dark changed (the light/dark switch, or the OS while syncing): show the right theme for the new mode.
 * A manual switch while a single theme is set moves to the same theme family in the other mode; a manual switch while
 * syncing turns sync off and keeps that family.
 */
export function syncThemeMode(mode: ThemeMode) {
  const pref = appearance()
  const manual = pref === 'system' ? mode !== systemMode() : mode !== pref
  if (manual) { try { localStorage.setItem(APPEARANCE_KEY, mode) } catch {} }
  if (themeChoiceMode() === 'sync' && appearance() !== 'system') { write(MODE_KEY, 'single'); write(STYLE_KEY, counterpart(activeFor(mode === 'dark' ? 'light' : 'dark'), mode)) }
  else if (themeChoiceMode() === 'single' && styleOf(singleTheme()).mode !== mode) write(STYLE_KEY, counterpart(singleTheme(), mode))
  // No "theme chosen" event here: that would reset page backgrounds on every light/dark change.
  paint(activeFor(mode))
}

/** Tab size: the size of the file tabs along the top of Scobe. */
const TAB_KEY = 'scobe:tab-size'
export type TabSize = 'small' | 'medium' | 'large'
export const TAB_SIZES: { id: TabSize; label: string }[] = [{ id: 'small', label: 'Small' }, { id: 'medium', label: 'Medium (Default)' }, { id: 'large', label: 'Large' }]
export const tabSize = (): TabSize => { const value = read(TAB_KEY); return value === 'small' || value === 'large' ? value : 'medium' }
export function setTabSize(size: TabSize) {
  write(TAB_KEY, size)
  if (size === 'medium') document.documentElement.removeAttribute('data-tab-size'); else document.documentElement.setAttribute('data-tab-size', size)
}

/** Reduced motion: switch off Scobe's own animations and transitions (the canvas content is untouched). */
const MOTION_KEY = 'scobe:reduced-motion'
export const reducedMotion = () => { try { return localStorage.getItem(MOTION_KEY) === '1' } catch { return false } }
export function setReducedMotion(on: boolean) {
  try { localStorage.setItem(MOTION_KEY, on ? '1' : '0') } catch {}
  if (on) document.documentElement.setAttribute('data-reduced-motion', '1'); else document.documentElement.removeAttribute('data-reduced-motion')
}

export function initThemeStyles() {
  // Always refresh the stylesheet, so a live code update never leaves an older theme list in place.
  let tag = document.getElementById('scobe-theme-styles') as HTMLStyleElement | null
  if (!tag) { tag = document.createElement('style'); tag.id = 'scobe-theme-styles'; document.head.append(tag) }
  tag.textContent = stylesheet()
  try { localStorage.removeItem('scobe:interface-font'); localStorage.removeItem('scobe:custom-font') } catch {}
  setReducedMotion(reducedMotion())
  try { localStorage.removeItem('scobe:contrast') } catch {}
  document.documentElement.removeAttribute('data-contrast')
  setTabSize(tabSize())
  paint(chosenThemeStyle())
}
// A live code update re-runs this module: repaint straight away with the new list.
if (typeof document !== 'undefined' && document.getElementById('scobe-theme-styles')) initThemeStyles()
