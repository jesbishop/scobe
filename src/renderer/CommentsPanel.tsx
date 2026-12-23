import { useEffect, useMemo, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { CheckIcon, MoreHorizIcon, SearchIcon } from './lucideIcons'
import type { DesignNode, DesignPage } from '../shared/types'
import { formatCommentTime, getCommentPerson } from '../shared/comments'
import { CommentAvatar, CommentRichText } from './CommentOverlays'
import { useAccountProfile } from './accountProfile'

function readShowComments(): boolean {
  try {
    const flags = JSON.parse(localStorage.getItem('scobe:canvas-view') || '{}') as Record<string, boolean>
    return flags.comments !== false
  } catch {
    return true
  }
}

function writeShowComments(on: boolean) {
  let flags: Record<string, boolean> = {}
  try {
    flags = JSON.parse(localStorage.getItem('scobe:canvas-view') || '{}')
  } catch {
    flags = {}
  }
  flags.comments = on
  localStorage.setItem('scobe:canvas-view', JSON.stringify(flags))
  document.documentElement.dataset.viewComments = String(on)
  window.dispatchEvent(new Event('scobe:canvas-view-settings'))
}

export function CommentsPanel({
  comments,
  pages,
  activeId,
  showResolved,
  query,
  onQuery,
  onToggleResolved,
  onSelect,
  onResolve
}: {
  comments: DesignNode[]
  pages: DesignPage[]
  activeId: string | null
  showResolved: boolean
  query: string
  onQuery: (value: string) => void
  onToggleResolved: () => void
  onSelect: (id: string) => void
  onResolve: (id: string) => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [showComments, setShowComments] = useState(readShowComments)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  useAccountProfile()
  const pageName = (id?: string) => pages.find((page) => page.id === id)?.name || 'Page 1'

  useEffect(() => {
    const sync = () => setShowComments(readShowComments())
    window.addEventListener('scobe:canvas-view-settings', sync)
    return () => window.removeEventListener('scobe:canvas-view-settings', sync)
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const close = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return comments
      .filter((node) => !node.drafting)
      .filter((node) => (showResolved ? true : !node.resolved))
      .filter((node) => {
        if (!q) return true
        const blob = [
          String(node.commentNumber || ''),
          pageName(node.pageId),
          ...(node.messages || []).map((message) => message.text)
        ]
          .join(' ')
          .toLowerCase()
        return blob.includes(q)
      })
      .sort((a, b) => (b.messages?.[0]?.createdAt || 0) - (a.messages?.[0]?.createdAt || 0))
  }, [comments, pages, query, showResolved])

  const toggleComments = () => {
    const next = !showComments
    setShowComments(next)
    writeShowComments(next)
  }

  return (
    <div className="comments-panel">
      <div className="comments-panel-head">
        <h3>Comments</h3>
      </div>
      <div className="comments-panel-tools">
        <div className="comments-search">
          <SearchIcon sx={{ fontSize: 16 }} />
          <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search" />
        </div>
        <button
          ref={triggerRef}
          type="button"
          title="Comment options"
          aria-label="Comment options"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <MoreHorizIcon sx={{ fontSize: 18 }} />
        </button>
        {menuOpen && (
          <div ref={menuRef} className="comments-panel-menu" role="menu">
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={showResolved}
              className={showResolved ? 'is-on' : undefined}
              onClick={() => {
                onToggleResolved()
              }}
            >
              <span className="comments-panel-menu-check">{showResolved && <Check size={13} />}</span>
              <span>Show resolved</span>
            </button>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={showComments}
              className={showComments ? 'is-on' : undefined}
              onClick={() => {
                toggleComments()
              }}
            >
              <span className="comments-panel-menu-check">{showComments && <Check size={13} />}</span>
              <span>Show comments</span>
            </button>
          </div>
        )}
      </div>
      <div className="comments-list">
        {!filtered.length && <p className="comments-empty">No comments yet. Click the canvas to leave one.</p>}
        {filtered.map((node) => {
          const first = node.messages?.[0]
          const author = getCommentPerson(first?.authorId || 'user-jesse')
          return (
            <button
              key={node.id}
              type="button"
              className={`comments-item${activeId === node.id ? ' is-active' : ''}${node.resolved ? ' is-resolved' : ''}${node.unread ? ' is-unread' : ''}`}
              onClick={() => onSelect(node.id)}
            >
              <div className="comments-item-top">
                <CommentAvatar person={author} />
                <div className="comments-item-meta">
                  <div className="comments-item-line">
                    <strong>
                      #{node.commentNumber || 1} · {pageName(node.pageId)}
                    </strong>
                    {!node.resolved && (
                      <span
                        className="comments-resolve"
                        title="Resolve"
                        onClick={(event) => {
                          event.stopPropagation()
                          onResolve(node.id)
                        }}
                      >
                        <CheckIcon sx={{ fontSize: 16 }} />
                      </span>
                    )}
                  </div>
                  <div className="comments-item-sub">
                    <span>{author.name}</span>
                    <span>{first ? formatCommentTime(first.createdAt) : ''}</span>
                  </div>
                </div>
              </div>
              {first && (
                <div className="comments-item-text">
                  <CommentRichText text={first.text} />
                </div>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
