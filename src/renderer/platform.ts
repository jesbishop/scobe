/** True in the browser build of Scobe (vite.web.config.ts defines it); false in the desktop app. */
export const IS_WEB = import.meta.env.VITE_SCOBE_WEB === 'true'

/** Where the browser build sends people for desktop-only features. */
export const DESKTOP_DOWNLOAD_URL = 'https://github.com/jesbishop/scobe/releases/latest'
