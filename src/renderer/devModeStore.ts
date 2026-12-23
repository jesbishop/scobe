/** Shared Design ↔ Dev Mode flag (toolbar, inspector, rulers). */
export const DEV_MODE_EVENT = 'scobe:dev-mode'
const KEY = 'scobe:dev-mode'

/** Maroon accent while Dev Mode is on (replaces Figma green / Scobe blue). */
export const DEV_MODE_MAROON = '#9B2C4A'
export const DEV_MODE_MAROON_SOFT = '#f6e8ed'
export const DEV_MODE_MAROON_SOFT_DARK = 'rgba(155, 44, 74, 0.18)'
export const DEV_MODE_MAROON_TEXT_DARK = '#c45a74'
export const DEV_MODE_MAROON_HOVER = '#7E233C'

function syncDom(on: boolean): void {
  try {
    const root = document.documentElement
    root.dataset.devMode = on ? '1' : '0'
    root.style.setProperty('--dev', on ? DEV_MODE_MAROON : '')
    if (on) {
      const dark = root.dataset.theme === 'dark'
      const soft = dark ? DEV_MODE_MAROON_SOFT_DARK : DEV_MODE_MAROON_SOFT
      const text = dark ? DEV_MODE_MAROON_TEXT_DARK : DEV_MODE_MAROON
      root.style.setProperty('--blue', DEV_MODE_MAROON)
      root.style.setProperty('--accent', DEV_MODE_MAROON)
      root.style.setProperty('--blue-soft', soft)
      root.style.setProperty('--blue-text', text)
      root.style.setProperty('--select-bg', soft)
    } else {
      root.style.removeProperty('--blue')
      root.style.removeProperty('--accent')
      root.style.removeProperty('--blue-soft')
      root.style.removeProperty('--blue-text')
      root.style.removeProperty('--select-bg')
      root.style.removeProperty('--dev')
    }
  } catch {
    /* ignore SSR / early boot */
  }
}

export function readDevMode(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function writeDevMode(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
  syncDom(on)
  window.dispatchEvent(new CustomEvent(DEV_MODE_EVENT, { detail: { on } }))
}

/** Call once on boot so CSS tokens match persisted Dev Mode. */
export function hydrateDevModeDom(): void {
  syncDom(readDevMode())
}

export function toggleDevMode(): boolean {
  const next = !readDevMode()
  writeDevMode(next)
  return next
}

export function setCanvasRulersVisible(on: boolean): void {
  let flags: Record<string, unknown> = {}
  try {
    flags = JSON.parse(localStorage.getItem('scobe:canvas-view') || '{}')
  } catch {
    flags = {}
  }
  flags.rulers = on
  localStorage.setItem('scobe:canvas-view', JSON.stringify(flags))
  window.dispatchEvent(new Event('scobe:canvas-view-settings'))
}

export function readCanvasRulersVisible(): boolean {
  try {
    return JSON.parse(localStorage.getItem('scobe:canvas-view') || '{}').rulers !== false
  } catch {
    return true
  }
}
