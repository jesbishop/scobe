// Entry for the browser build of Scobe: install the web `window.vanta`, then start the same
// renderer the desktop app uses. Imports evaluate in order, so the API is ready first.
import './guestProfile'
import './install'
import './web.css'
import '../renderer/main'
