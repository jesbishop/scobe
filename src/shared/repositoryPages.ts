export type RepositoryPage = { path: string; name: string; category: string; thumbnail: string; links: string[] }
export type RepositoryPageCatalog = { pages: RepositoryPage[]; skipped: string[]; limited: boolean }
export const PLACE_REPOSITORY_PAGES = 'scobe:place-repository-pages'
export function pagePath(href: string, base: string): string | null {
  try {
    const url = new URL(href, base)
    if (url.origin !== new URL(base).origin || !['http:', 'https:'].includes(url.protocol) || url.search || /(?:logout|signout|delete|remove|checkout|download|unsubscribe)|\.(?:pdf|zip|png|jpg|svg|css|js)$/i.test(url.pathname)) return null
    return url.pathname.replace(/\/$/, '') || '/'
  } catch { return null }
}
