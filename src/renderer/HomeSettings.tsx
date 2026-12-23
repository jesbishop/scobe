import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Camera, Mail, Palette, Plug, ShieldCheck, SlidersHorizontal, User, Users, X, IndentIncrease } from 'lucide-react'
import { CURRENT_USER } from '../shared/comments'
import { reducedMotion, setReducedMotion } from './themeStyles'
import { playChime, setSoundEnabled, soundEnabled } from './uiSounds'
import { TabSizePreference, ThemeStylePicker } from './ThemePicker'
import { McpSettings } from './McpSettings'
import { accountProfileChanged } from './accountProfile'
import './homeSettings.css'

/** Settings on the Home screen: a section list on the left, cards on the right. Every section is on one page, one under another; the list on the left jumps to a section and highlights the one you have scrolled to. */
type SectionId = 'General' | 'Teams' | 'Preferences' | 'Security' | 'MCP'
const SECTIONS: { id: SectionId; Icon: typeof User }[] = [
  { id: 'General', Icon: User }, { id: 'Teams', Icon: Users }, { id: 'Preferences', Icon: SlidersHorizontal },
  { id: 'Security', Icon: ShieldCheck }, { id: 'MCP', Icon: Plug }
]
const PROFILE_KEY = 'scobe.settings.profile'
const load = <T,>(key: string, fallback: T): T => { try { const value = localStorage.getItem(key); return value ? { ...fallback, ...JSON.parse(value) } : fallback } catch { return fallback } }
const save = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} }

/** Preferences: Light / Dark / System for every theme, and Reduced Motion. */
function PreferenceRows() {
  const [still, setStill] = useState(reducedMotion)
  const [sound, setSound] = useState(soundEnabled)
  return <div className="hs-pref-rows">
    <div className="hs-pref-row">
      <div><strong>Sound</strong><span>A soft tick when you select or add things, and a chime when you switch themes.</span></div>
      <div className="hs-sound">
        <button type="button" className={`hs-toggle${sound ? ' is-on' : ''}`} aria-pressed={sound} onClick={() => { setSoundEnabled(!sound); setSound(!sound); if (!sound) window.setTimeout(() => playChime(), 0) }}>{sound ? 'On' : 'Off'}</button>
      </div>
    </div>
    <div className="hs-pref-row">
      <div><strong>Reduced Motion</strong><span>Minimize Scobe’s animations and transitions.</span></div>
      <button type="button" className={`hs-toggle${still ? ' is-on' : ''}`} aria-pressed={still} onClick={() => { setReducedMotion(!still); setStill(!still) }}>{still ? 'On' : 'Off'}</button>
    </div>
  </div>
}


function Card({ icon, title, sub, children, className = '' }: { icon: ReactNode; title: string; sub?: string; children: ReactNode; className?: string }) {
  return <section className={`hs-card ${className}`}>
    <header className="hs-card-head"><h2>{icon}{title}</h2>{sub && <p>{sub}</p>}</header>
    {children}
  </section>
}

export function HomeSettings({ theme, onToggleTheme, onInvite }: { theme: 'light' | 'dark'; onToggleTheme: () => void; onInvite: () => void }) {
  const [section, setSection] = useState<SectionId>('General')
  const nodes = useRef(new Map<SectionId, HTMLDivElement>())
  const register = (id: SectionId) => (el: HTMLDivElement | null) => { if (el) nodes.current.set(id, el); else nodes.current.delete(id) }
  const jumping = useRef(0)
  /** Clicking a category scrolls to its section; the highlight follows right away. */
  const jump = (id: SectionId) => {
    setSection(id)
    jumping.current = Date.now()
    nodes.current.get(id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }
  // While scrolling, highlight the section nearest the top of the page (the last one once you reach the bottom).
  useEffect(() => {
    const first = nodes.current.get('General')
    let scroller: HTMLElement | null = first?.parentElement ?? null
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    const target: HTMLElement | Window = scroller ?? window
    const update = () => {
      if (Date.now() - jumping.current < 700) return
      const top = (scroller?.getBoundingClientRect().top ?? 0) + 120
      const atEnd = scroller ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4 : innerHeight + scrollY >= document.body.scrollHeight - 4
      let current: SectionId = 'General'
      if (atEnd) current = SECTIONS[SECTIONS.length - 1].id
      else for (const { id } of SECTIONS) { const el = nodes.current.get(id); if (el && el.getBoundingClientRect().top <= top) current = id }
      setSection(current)
    }
    target.addEventListener('scroll', update, { passive: true })
    update()
    return () => target.removeEventListener('scroll', update)
  }, [])
  const [profile, setProfile] = useState(() => load(PROFILE_KEY, { name: CURRENT_USER.name, avatar: CURRENT_USER.avatarUrl || '' }))
  // Saving also updates your account photo and name everywhere in Scobe.
  useEffect(() => { save(PROFILE_KEY, profile); accountProfileChanged() }, [profile])
  const [photoError, setPhotoError] = useState('')
  const file = useRef<HTMLInputElement>(null)

  const pickPhoto = (picked?: File) => {
    if (!picked) return
    if (!/^image\/(jpeg|png|webp|gif)$/.test(picked.type)) { setPhotoError('Use a JPEG, PNG, WebP or GIF image.'); return }
    if (picked.size > 5 * 1024 * 1024) { setPhotoError('That image is over 5MB.'); return }
    const reader = new FileReader()
    reader.onload = () => { setPhotoError(''); setProfile(current => ({ ...current, avatar: String(reader.result) })) }
    reader.readAsDataURL(picked)
  }
  const removePhoto = () => setProfile(current => ({ ...current, avatar: '' }))
  const initial = (profile.name.trim()[0] || CURRENT_USER.initial).toUpperCase()

  return <div className="hs">
    <aside className="hs-side">
      <nav aria-label="Settings sections">
        {SECTIONS.map(({ id, Icon }) => <button type="button" key={id} aria-current={section === id ? 'page' : undefined} onClick={() => jump(id)}><Icon size={16} strokeWidth={1.75} />{id}</button>)}
      </nav>
    </aside>
    <div className="hs-main">
      <div className="hs-section" id="hs-General" data-section="General" ref={register('General')}>
        <Card icon={<User size={18} strokeWidth={1.75} />} title="Profile">
          <div className="hs-fields">
            <div className="hs-field">
              <span className="hs-label">Avatar</span>
              <div className="hs-avatar-row">
                <div className="hs-avatar" style={{ background: CURRENT_USER.color }}>
                  {profile.avatar ? <img src={profile.avatar} alt="" draggable={false} /> : <span>{initial}</span>}
                  <div className="hs-avatar-actions">
                    <button type="button" aria-label="Replace photo" title="Replace photo" onClick={() => file.current?.click()}><Camera size={14} strokeWidth={2} /></button>
                    {profile.avatar && <button type="button" aria-label="Remove photo" title="Remove photo" onClick={removePhoto}><X size={14} strokeWidth={2} /></button>}
                  </div>
                </div>
                <button type="button" className="hs-button" onClick={() => file.current?.click()}><Camera size={15} strokeWidth={1.75} />{profile.avatar ? 'Replace Photo' : 'Upload Photo'}</button>
                {profile.avatar && <button type="button" className="hs-text-button" onClick={removePhoto}>Remove</button>}
                <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={event => { pickPhoto(event.target.files?.[0]); event.target.value = '' }} />
              </div>
              <span className={`hs-note${photoError ? ' is-error' : ''}`} role={photoError ? 'alert' : undefined}>{photoError || 'JPEG, PNG, WebP, or GIF. Max 5MB.'}</span>
            </div>
            <label className="hs-field"><span className="hs-label">Name</span>
              <input className="hs-input" value={profile.name} onChange={event => setProfile(current => ({ ...current, name: event.target.value }))} />
            </label>
            <label className="hs-field"><span className="hs-label"><Mail size={14} strokeWidth={1.75} />Email</span>
              <input className="hs-input" value={CURRENT_USER.email} disabled />
              <span className="hs-note">Email cannot be changed.</span>
            </label>
          </div>
        </Card>
      </div>
      <div className="hs-section" id="hs-Teams" data-section="Teams" ref={register('Teams')}><Card icon={<Users size={18} strokeWidth={1.75} />} title="Teams" sub="Invite people to your workspace to design and build together.">
        <div><button type="button" className="hs-button" onClick={onInvite}><Users size={15} strokeWidth={1.75} />Invite members</button></div>
      </Card></div>
      <div className="hs-section" id="hs-Preferences" data-section="Preferences" ref={register('Preferences')}>
        <Card icon={<Palette size={18} strokeWidth={1.75} />} title="Theme preferences">
          <ThemeStylePicker theme={theme} />
        </Card>
        <Card icon={<IndentIncrease size={18} strokeWidth={1.75} />} title="Tab size preference">
          <TabSizePreference />
        </Card>
        <Card icon={<SlidersHorizontal size={18} strokeWidth={1.75} />} title="Preferences">
          <PreferenceRows />
        </Card>
      </div>
      <div className="hs-section" id="hs-Security" data-section="Security" ref={register('Security')}><Card icon={<ShieldCheck size={18} strokeWidth={1.75} />} title="Security" sub="Your files are stored on this device. Repository and provider tokens never leave Scobe’s main process."><span /></Card></div>
      <div className="hs-section" id="hs-MCP" data-section="MCP" ref={register('MCP')}><Card icon={<Plug size={18} strokeWidth={1.75} />} title="Scobe MCP" sub="Connect Claude Code, Codex, Cursor and other coding agents so they can create and edit right on your canvas."><McpSettings /></Card></div>
    </div>
  </div>
}
