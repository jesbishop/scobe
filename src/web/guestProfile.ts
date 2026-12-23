// The browser build is public, so visitors start as a neutral guest instead of the desktop app's
// built-in profile. This must load before accountProfile.ts, which reads these values as defaults.
import { CURRENT_USER } from '../shared/comments'

CURRENT_USER.name = 'Guest'
CURRENT_USER.email = ''
CURRENT_USER.initial = 'G'
