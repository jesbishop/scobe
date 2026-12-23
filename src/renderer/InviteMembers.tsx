import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Info, Minus, UserRound, X } from 'lucide-react'
import { OPEN_CLOUD_ACCOUNT } from './CloudAccount'
import './inviteMembers.css'

type Role = 'admin' | 'editor' | 'viewer'
const ROLES: { id: Role; name: string; detail: string }[] = [
  { id: 'admin', name: 'Admin', detail: 'Can manage members and team settings' },
  { id: 'editor', name: 'Editor', detail: 'Can create and edit files' },
  { id: 'viewer', name: 'Viewer', detail: 'Can only view and comment on files' }
]
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DISMISSED = 'scobe:invite-card-dismissed'

/** "Add members to your team" card for the Home sidebar. */
export function InviteMembersCard() {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(DISMISSED) === '1' } catch { return false } })
  const [open, setOpen] = useState(false)
  if (hidden) return null
  return <>
    <section className="invite-card" aria-label="Add members to your team">
      <header><strong>Add members to your team</strong>
        <button type="button" aria-label="Hide this card" title="Hide" onClick={() => { setHidden(true); try { localStorage.setItem(DISMISSED, '1') } catch { /* stays hidden for this session */ } }}><Minus size={14} /></button>
      </header>
      <p>Scobe is better with others. Add your colleagues to collab.</p>
      <button type="button" className="invite-card-button" onClick={() => setOpen(true)}><UserRound size={15} strokeWidth={1.75} />Invite members</button>
    </section>
    {open && <InviteMembersDialog onClose={() => setOpen(false)} />}
  </>
}

export function InviteMembersDialog({ onClose }: { onClose: () => void }) {
  const [emails, setEmails] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [role, setRole] = useState<Role>('editor')
  const [roleOpen, setRoleOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [needsSignIn, setNeedsSignIn] = useState(false)
  const [done, setDone] = useState<Array<{ email: string; status: string }> | null>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); if (roleOpen) setRoleOpen(false); else onClose() }
      if (event.key !== 'Tab' || !dialog.current) return
      const items = [...dialog.current.querySelectorAll<HTMLElement>('button:not(:disabled),input')]
      const first = items[0], last = items.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [roleOpen, onClose])

  // Typed text becomes chips on comma, space, Enter or paste; anything left over is added on send.
  const commit = (text: string) => {
    const parts = text.split(/[\s,;]+/).map(part => part.trim().toLowerCase()).filter(Boolean)
    if (!parts.length) return
    setEmails(current => [...new Set([...current, ...parts])])
    setDraft('')
    setError('')
  }
  const all = [...new Set([...emails, ...draft.split(/[\s,;]+/).map(part => part.trim().toLowerCase()).filter(Boolean)])]
  const invalid = all.filter(email => !EMAIL.test(email))
  const current = ROLES.find(item => item.id === role)!

  const send = async () => {
    if (!all.length) { setError('Add at least one email address.'); input.current?.focus(); return }
    if (invalid.length) { setError(`Check ${invalid.length === 1 ? 'this address' : 'these addresses'}: ${invalid.join(', ')}`); return }
    commit(draft)
    setBusy(true); setError(''); setNeedsSignIn(false)
    try { setDone(await window.vanta.sendTeamInvites(all, role)) }
    catch (err) {
      const message = (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      setError(message)
      setNeedsSignIn(/sign in/i.test(message))
    } finally { setBusy(false) }
  }

  return createPortal(<div className="invite-backdrop" data-chrome-overlay="" onPointerDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <div ref={dialog} className="invite-dialog" role="dialog" aria-modal="true" aria-labelledby="invite-title">
      {done ? <>
        <h2 id="invite-title">{done.some(item => item.status === 'sent') ? 'Invites sent' : 'Invites saved'}</h2>
        <ul className="invite-results">
          {done.map(item => <li key={item.email}><span>{item.email}</span><em>{item.status === 'sent' ? 'Email sent' : item.status === 'existing' ? 'Already on Scobe, added to your team' : 'Couldn’t send'}</em></li>)}
        </ul>
        <footer><button type="button" className="invite-secondary" onClick={() => { setDone(null); setEmails([]); setDraft('') }}>Invite more</button><button type="button" className="invite-primary" onClick={onClose}>Done</button></footer>
      </> : <>
        <h2 id="invite-title">Invite members</h2>
        <p className="invite-sub">Send an email invite to a coworker to join your team.</p>
        <label className="invite-label" htmlFor="invite-email">Email</label>
        <div className="invite-emails" onPointerDown={event => { if (event.target === event.currentTarget) { event.preventDefault(); input.current?.focus() } }}>
          {emails.map(email => <span key={email} className={`invite-chip${EMAIL.test(email) ? '' : ' is-invalid'}`}>{email}
            <button type="button" aria-label={`Remove ${email}`} onClick={() => setEmails(list => list.filter(item => item !== email))}><X size={12} /></button></span>)}
          <input id="invite-email" ref={input} value={draft} type="text" autoComplete="off" spellCheck={false}
            placeholder={emails.length ? '' : 'Comma separated emails'}
            onChange={event => { const value = event.target.value; if (/[\s,;]$/.test(value)) commit(value); else setDraft(value) }}
            onPaste={event => { const text = event.clipboardData.getData('text'); if (/[\s,;]/.test(text.trim())) { event.preventDefault(); commit(draft + text) } }}
            onKeyDown={event => {
              if (event.key === 'Enter') { event.preventDefault(); if (draft.trim()) commit(draft); else void send() }
              if (event.key === 'Backspace' && !draft && emails.length) setEmails(list => list.slice(0, -1))
            }}
            onBlur={() => commit(draft)} />
        </div>
        <span className="invite-label">Role</span>
        <div className="invite-role">
          <button type="button" className="invite-role-trigger" aria-haspopup="listbox" aria-expanded={roleOpen} onClick={() => setRoleOpen(value => !value)}>
            <span><b>{current.name}</b><small>{current.detail}</small></span><ChevronDown size={14} />
          </button>
          {roleOpen && <div className="invite-role-menu" role="listbox" aria-label="Role">
            {ROLES.map(item => <button type="button" key={item.id} role="option" aria-selected={item.id === role} className={item.id === role ? 'is-selected' : ''}
              onClick={() => { setRole(item.id); setRoleOpen(false) }}>
              <span className="invite-role-check">{item.id === role && <Check size={13} strokeWidth={2.5} />}</span>
              <span><b>{item.name}</b><small>{item.detail}</small></span>
            </button>)}
          </div>}
        </div>
        <div className="invite-note"><Info size={16} strokeWidth={1.6} /><p>Each person gets an <b>email invite to join your team</b> on Scobe. People who already use Scobe are added straight away.</p></div>
        {error && <p className="invite-error" role="alert">{error}{needsSignIn && <> <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CLOUD_ACCOUNT))}>Sign in</button></>}</p>}
        <footer>
          <button type="button" className="invite-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="invite-primary" disabled={busy || !all.length} onClick={() => void send()}>
            {busy ? 'Sending…' : all.length > 1 ? `Send ${all.length} invites` : 'Send invite'}
          </button>
        </footer>
      </>}
    </div>
  </div>, document.body)
}
