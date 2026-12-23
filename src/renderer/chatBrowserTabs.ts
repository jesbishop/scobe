import { CHAT_BROWSER_ID } from '../shared/codingAgents'
import type { PageState } from '../shared/types'
export type ChatBrowserTab = Pick<PageState, 'id' | 'url' | 'title' | 'favicon' | 'canGoBack' | 'canGoForward' | 'loading'> & { error?: string }
export const CHAT_BROWSER_TABS_KEY = 'scobe:chat-browser-tabs:v1'
export function newChatBrowserTab(url = 'about:blank'): ChatBrowserTab {
  return { id: CHAT_BROWSER_ID + '-' + crypto.randomUUID(), url, title: url === 'about:blank' ? 'New tab' : new URL(url).hostname, favicon: '', canGoBack: false, canGoForward: false, loading: false }
}
export function restoreChatBrowserTabs(raw: string | null): ChatBrowserTab[] {
  try {
    const tabs: unknown = JSON.parse(raw || 'null')
    if (!Array.isArray(tabs)) return []
    const seen = new Set<string>()
    return tabs.flatMap(tab => {
      if (!tab || typeof tab.id !== 'string' || !tab.id.startsWith(CHAT_BROWSER_ID + '-') || typeof tab.url !== 'string' || seen.has(tab.id)) return []
      const url = new URL(tab.url)
      if (!['https:', 'http:'].includes(url.protocol) && tab.url !== 'about:blank') return []
      seen.add(tab.id)
      return [{ id: tab.id, url: tab.url, title: typeof tab.title === 'string' ? tab.title : url.hostname, favicon: '', canGoBack: false, canGoForward: false, loading: false }]
    }).slice(0, 12)
  } catch { return [] }
}
