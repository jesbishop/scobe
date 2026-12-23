// Runs before the renderer's modules evaluate, so `window.vanta` exists when the app starts.
import { installWebVanta } from './vantaWeb'

installWebVanta()
