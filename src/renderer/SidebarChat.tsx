import { Plus } from 'lucide-react'
import { ChatComposer, ChatWorkspace, type ChatSession, type JevComposerProps, type JevThreadHandlers } from './ChatView'
import './sidebarChat.css'

export function SidebarChat({ chats, activeId, busy, input, onInput, onSend, onNew, onSelect, composer, thread }: {
  chats: ChatSession[]
  activeId: string
  busy: boolean
  input: string
  onInput: (value: string) => void
  onSend: () => void
  onNew: () => void
  onSelect: (id: string) => void
  composer: JevComposerProps
  thread: JevThreadHandlers
}) {
  const active = chats.find(chat => chat.id === activeId)
  return <section className="sidebar-chat" aria-label="AI chat">
    <header className="sidebar-chat-header">
      <select aria-label="Conversation" value={activeId} onChange={event => onSelect(event.target.value)}>
        {chats.map(chat => <option key={chat.id} value={chat.id}>{chat.title}</option>)}
      </select>
      <button type="button" title="New chat" aria-label="New chat" onClick={onNew}><Plus size={16} /></button>
    </header>
    <ChatWorkspace embedded messages={active?.messages || []} busy={busy} jev={thread} />
    <div className="sidebar-chat-composer">
      <ChatComposer value={input} onChange={onInput} onSend={onSend} busy={busy} placeholder="Ask anything…"
        compact jev={{ ...composer, mode: 'chat' }} />
    </div>
  </section>
}
