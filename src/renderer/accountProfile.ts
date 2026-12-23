import { useEffect, useState } from 'react'
import { CURRENT_USER } from '../shared/comments'

/**
 * Your account photo and name, set in Settings → General, applied everywhere Scobe shows you (sidebar profile,
 * top-right avatar, file cards, search, comments…). Every avatar reads CURRENT_USER, so we update that record and
 * broadcast a change so the app redraws.
 */
const PROFILE_KEY = 'scobe.settings.profile'
const EVENT = 'scobe:profile'
const defaults = { name: CURRENT_USER.name, initial: CURRENT_USER.initial }

export function applyAccountProfile() {
  let saved: { name?: string; avatar?: string } = {}
  try { saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}') } catch {}
  const name = (saved.name || '').trim() || defaults.name
  CURRENT_USER.name = name
  CURRENT_USER.initial = (name[0] || defaults.initial).toUpperCase()
  CURRENT_USER.avatarUrl = saved.avatar || undefined
}

/** Settings saved a new photo or name: update the account and tell the app to redraw. */
export function accountProfileChanged() {
  applyAccountProfile()
  window.dispatchEvent(new CustomEvent(EVENT))
}

/** Re-render when the account photo or name changes. Returns a counter so callers can key on it if needed. */
export function useAccountProfile() {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion(value => value + 1)
    const fromOtherWindow = (event: StorageEvent) => { if (event.key === PROFILE_KEY) { applyAccountProfile(); bump() } }
    window.addEventListener(EVENT, bump); window.addEventListener('storage', fromOtherWindow)
    return () => { window.removeEventListener(EVENT, bump); window.removeEventListener('storage', fromOtherWindow) }
  }, [])
  return version
}

applyAccountProfile()
