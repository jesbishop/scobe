import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Moon, Sun, X } from 'lucide-react'
import { TAB_SIZES, THEME_STYLES, appearance, chooseThemeStyle, chosenThemeStyle, dayTheme, nightTheme, setAppearance, setTabSize, setThemeChoiceMode, singleTheme, systemMode, tabSize, themeChoiceMode, type Appearance, type TabSize, type ThemeChoiceMode, type ThemeStyle } from './themeStyles'
import { playChime } from './uiSounds'
import './homeSettings.css'

/**
 * A theme preview card: a miniature Scobe window in the theme's own colours — a header with three pills, a title pill,
 * the theme's two status colours, a content panel with a highlighted row, and a side panel.
 */
export function ThemeTile({ style }: { style: ThemeStyle; mode?: 'light' | 'dark' }) {
  const p = style.light
  const dark = style.mode === 'dark'
  const pill = dark ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.12)'
  const surface = dark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.035)'
  const chrome = p.sidebar || p.panel
  return <span className="tp-preview" style={{ background: p.bg }} aria-hidden="true">
    <span className="tp-preview-head" style={{ background: chrome }}><i style={{ background: pill }} /><i style={{ background: pill }} /><i style={{ background: pill }} /></span>
    <span className="tp-preview-body">
      <span className="tp-preview-top"><i className="tp-preview-title" style={{ background: pill }} /><span className="tp-preview-dots"><b style={{ background: style.preview.dots[0] }} /><b style={{ background: style.preview.dots[1] }} /></span></span>
      <span className="tp-preview-content">
        <span className="tp-preview-main" style={{ background: surface }}>
          <span className="tp-preview-row" style={{ background: `color-mix(in srgb, ${style.preview.bar} 26%, transparent)` }}><i style={{ background: style.preview.bar }} /></span>
        </span>
        <span className="tp-preview-side" style={{ background: chrome }} />
      </span>
    </span>
    {style.beta && <span className="tp-beta" style={{ color: dark ? '#7fb3f2' : '#1f5fd1', borderColor: dark ? '#7fb3f2' : '#1f5fd1' }}>Beta</span>}
  </span>
}

function ThemeCards({ styles, chosen, onChoose, label }: { styles: ThemeStyle[]; chosen: string; onChoose: (id: string) => void; label: string }) {
  return <div className="tp-cards" role="radiogroup" aria-label={label}>
    {styles.map(style => <button type="button" role="radio" key={style.id} aria-checked={chosen === style.id} className="tp-card" onClick={() => onChoose(style.id)}>
      <ThemeTile style={style} />
      <span className="tp-card-text">
        <span className="tp-card-name"><span className="tp-radio" aria-hidden />{style.name}</span>
        <span className="tp-card-desc">{style.description}</span>
      </span>
    </button>)}
  </div>
}

/**
 * Theme preferences, laid out like a settings page: a description, the Theme mode ("Single theme" or "Sync with
 * system"), then the theme cards — all themes for a single theme, or a day theme and a night theme when syncing.
 * Choices apply immediately and are saved.
 */
export function ThemeStylePicker(_props: { theme?: 'light' | 'dark' }) {
  const [mode, setMode] = useState<ThemeChoiceMode>(themeChoiceMode)
  const [single, setSingle] = useState(singleTheme)
  const [day, setDay] = useState(dayTheme)
  const [night, setNight] = useState(nightTheme)
  useEffect(() => {
    const sync = () => { setMode(themeChoiceMode()); setSingle(singleTheme()); setDay(dayTheme()); setNight(nightTheme()) }
    window.addEventListener('storage', sync); window.addEventListener('scobe:theme-style', sync); window.addEventListener('scobe:appearance', sync)
    return () => { window.removeEventListener('storage', sync); window.removeEventListener('scobe:theme-style', sync); window.removeEventListener('scobe:appearance', sync) }
  }, [])
  const choose = (id: string) => { if (id !== chosenThemeStyle()) playChime(); chooseThemeStyle(id) }
  const light = THEME_STYLES.filter(style => style.mode === 'light'), darkThemes = THEME_STYLES.filter(style => style.mode === 'dark')
  return <div className="tp">
    <p className="tp-lead">Choose how Scobe looks to you. Select a single theme, or sync with your system and automatically switch between day and night themes. Selections are applied immediately and saved automatically.</p>
    <div className="tp-mode">
      <span className="tp-mode-label">Theme mode</span>
      <div className="tp-mode-row">
        <ScobeSelect<ThemeChoiceMode> id="tp-mode-select" label="Theme mode" value={mode} options={[{ value: 'single', label: 'Single theme' }, { value: 'sync', label: 'Sync with system' }]}
          onChange={next => { setMode(next); setThemeChoiceMode(next); playChime() }} />
        <span className="tp-mode-hint">{mode === 'sync' ? 'Scobe will match your system’s light or dark setting' : 'Scobe will use your selected theme'}</span>
      </div>
    </div>
    {mode === 'single'
      ? <ThemeCards styles={THEME_STYLES} chosen={single} onChoose={choose} label="Theme" />
      : <>
        <div className="tp-group"><h4>Day theme</h4><p>Active when your system is set to light mode.</p><ThemeCards styles={light} chosen={day} onChoose={choose} label="Day theme" /></div>
        <div className="tp-group"><h4>Night theme</h4><p>Active when your system is set to dark mode.</p><ThemeCards styles={darkThemes} chosen={night} onChoose={choose} label="Night theme" /></div>
      </>}
  </div>
}

/**
 * A dropdown in Scobe's own popup style (instead of the system's native list): a button with the current value and a
 * chevron; the menu opens below it with a check on the current option. Escape or a click outside closes it; the arrow
 * keys move between options and Enter picks one.
 */
export function ScobeSelect<T extends string>({ value, options, onChange, label, id, small }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string; id?: string; small?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(() => Math.max(0, options.findIndex(option => option.value === value)))
  const root = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    setActive(Math.max(0, options.findIndex(option => option.value === value)))
    const down = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  }, [open])
  const pick = (next: T) => { setOpen(false); if (next !== value) onChange(next) }
  const current = options.find(option => option.value === value)
  return <span ref={root} className={`scobe-select${small ? ' is-small' : ''}${open ? ' is-open' : ''}`}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false) }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        if (!open) { setOpen(true); return }
        setActive(index => (index + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
      } else if ((event.key === 'Enter' || event.key === ' ') && open) { event.preventDefault(); pick(options[active].value) }
    }}>
    <button type="button" id={id} className="scobe-select-button" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => setOpen(current => !current)}>
      <span>{current?.label}</span><ChevronDown size={15} strokeWidth={2} aria-hidden />
    </button>
    {open && <span className="scobe-select-menu" role="listbox" aria-label={label}>
      {options.map((option, index) => <button type="button" role="option" key={option.value} aria-selected={option.value === value} className={index === active ? 'is-active' : undefined}
        onMouseEnter={() => setActive(index)} onClick={() => pick(option.value)}>
        <span>{option.label}</span>{option.value === value && <Check size={14} strokeWidth={2.25} aria-hidden />}
      </button>)}
    </span>}
  </span>
}

/** Tab size: the size of the file tabs along the top of Scobe. */
export function TabSizePreference() {
  const [size, setSize] = useState<TabSize>(tabSize)
  const [saved, setSaved] = useState(false)
  return <div className="tp-tab">
    <span className="tp-tab-label">Choose the size of the tabs at the top of Scobe</span>
    <ScobeSelect<TabSize> small label="Tab size" value={size} options={TAB_SIZES.map(option => ({ value: option.id, label: option.label }))}
      onChange={next => { setSize(next); setTabSize(next); setSaved(true); window.setTimeout(() => setSaved(false), 1600) }} />
    {saved && <span className="tp-saved"><Check size={14} strokeWidth={2.25} />Saved</span>}
  </div>
}

/** The rail card's compact picker: just the theme names, with a check on the one in use. Click to apply. */
export function ThemeStyleList() {
  const [chosen, setChosen] = useState(chosenThemeStyle)
  useEffect(() => {
    const sync = () => setChosen(chosenThemeStyle())
    window.addEventListener('storage', sync); window.addEventListener('scobe:theme-style', sync)
    return () => { window.removeEventListener('storage', sync); window.removeEventListener('scobe:theme-style', sync) }
  }, [])
  return <div className="theme-list" role="radiogroup" aria-label="Theme style">
    {THEME_STYLES.map(style => <button type="button" role="radio" key={style.id} aria-checked={chosen === style.id} className="theme-list-item"
      // The rail list has no mode dropdown: picking a theme here always applies it (turns Sync with system off).
      onClick={() => { if (chosen !== style.id) playChime(); if (themeChoiceMode() === 'sync') setThemeChoiceMode('single'); chooseThemeStyle(style.id); setChosen(style.id); window.dispatchEvent(new CustomEvent('scobe:theme-style')) }}>
      <span>{style.name}</span>
      {chosen === style.id && <Check size={14} strokeWidth={2.25} aria-hidden />}
    </button>)}
  </div>
}

/**
 * Light / Dark as a real switch (sun ↔ moon). (A saved "System" choice from before still follows the OS until you flip it.)
 */
export function AppearanceChoice() {
  const [pref, setPref] = useState<Appearance>(appearance)
  const [osMode, setOsMode] = useState(systemMode)
  useEffect(() => {
    const sync = () => { setPref(appearance()); setOsMode(systemMode()) }
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    window.addEventListener('scobe:appearance', sync); query?.addEventListener('change', sync)
    return () => { window.removeEventListener('scobe:appearance', sync); query?.removeEventListener('change', sync) }
  }, [])
  const mode = pref === 'system' ? osMode : pref
  const pick = (next: Appearance) => { if (next === pref) return; playChime(); setAppearance(next); setPref(next) }
  return <div className="theme-mode">
    <button type="button" role="switch" aria-checked={mode === 'dark'} aria-label="Dark mode" className={`theme-switch${mode === 'dark' ? ' is-dark' : ''}`}
      onClick={() => pick(mode === 'dark' ? 'light' : 'dark')}>
      <Sun className="theme-switch-sun" size={12} strokeWidth={2.25} />
      <Moon className="theme-switch-moon" size={12} strokeWidth={2.25} />
      <span className="theme-switch-knob">{mode === 'dark' ? <Moon size={11} strokeWidth={2.5} /> : <Sun size={11} strokeWidth={2.5} />}</span>
    </button>
  </div>
}

/**
 * The rail's theme card: opens beside the rail button with Light / Dark / System and every theme, in the same
 * style-guide cards as Settings → Preferences. Closes on Escape or a click outside.
 */
export function ThemesPopover({ anchor, theme, onClose }: { anchor: HTMLElement; theme: 'light' | 'dark'; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; bottom: number }>({ left: 0, bottom: 0 })
  useLayoutEffect(() => {
    const place = () => { const box = anchor.getBoundingClientRect(); setAt({ left: box.right + 10, bottom: Math.max(12, window.innerHeight - box.bottom) }) }
    place(); window.addEventListener('resize', place); return () => window.removeEventListener('resize', place)
  }, [anchor])
  useEffect(() => {
    const down = (event: PointerEvent) => { const target = event.target as Node; if (!card.current?.contains(target) && !anchor.contains(target)) onClose() }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key) }
  }, [anchor, onClose])
  // data-chrome-overlay: the live browser views (native, always drawn on top) step aside while this is open
  return createPortal(<div ref={card} className="theme-pop" data-chrome-overlay="" role="dialog" aria-label="Themes" style={{ left: at.left, bottom: at.bottom }}>
    <header className="theme-pop-head">
      <strong>Themes</strong>
      <button type="button" className="theme-pop-close" aria-label="Close themes" onClick={onClose}><X size={15} /></button>
    </header>
    <div className="theme-pop-body"><ThemeStyleList /></div>
  </div>, document.body)
}
