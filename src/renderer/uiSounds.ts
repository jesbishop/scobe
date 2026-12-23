/**
 * Interface sounds, synthesized with Web Audio (no sound files):
 *  - tick:  selecting things and adding them to the canvas — a ~20 ms blip at 1 kHz with a soft click on the front.
 *  - chime: switching themes / light-dark — two sine partials (1040 Hz + 1320 Hz, a major third) that ring out over
 *           ~350 ms, quick attack and an exponential fade.
 * Both were measured from the reference recording. Levels are fixed and kept low (the chime especially); Sound can be
 * turned off in Settings → Preferences.
 */
const ENABLED_KEY = 'scobe:sound'

export const soundEnabled = () => { try { return localStorage.getItem(ENABLED_KEY) !== '0' } catch { return true } }
export function setSoundEnabled(on: boolean) { try { localStorage.setItem(ENABLED_KEY, on ? '1' : '0') } catch {} }

let context: AudioContext | null = null
const audio = () => {
  if (typeof window === 'undefined' || !soundEnabled()) return null
  try {
    context = context || new AudioContext()
    if (context.state === 'suspended') void context.resume()
    return context
  } catch { return null }
}

/** One sine partial with a fast attack and an exponential fade. */
function partial(ctx: AudioContext, out: AudioNode, frequency: number, level: number, attack: number, decay: number, at: number) {
  const osc = ctx.createOscillator(), gain = ctx.createGain()
  osc.type = 'sine'; osc.frequency.value = frequency
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.linearRampToValueAtTime(level, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  osc.connect(gain).connect(out)
  osc.start(at); osc.stop(at + attack + decay + 0.02)
}

const lastPlayed: Record<string, number> = {}
/** Avoid machine-gun repeats (marquee selection, bulk adds): one of each sound per short window. */
const throttled = (name: string, gapMs: number) => {
  const now = performance.now()
  if (now - (lastPlayed[name] || 0) < gapMs) return true
  lastPlayed[name] = now
  return false
}

/** Select / add: a short, soft tick. `add` sits a touch higher so placing something reads slightly brighter. */
export function playTick(kind: 'select' | 'add' = 'select') {
  if (throttled('tick', 70)) return
  const ctx = audio(); if (!ctx) return
  const at = ctx.currentTime + 0.002
  const out = ctx.createGain(); out.gain.value = 0.12; out.connect(ctx.destination)
  partial(ctx, out, kind === 'add' ? 1180 : 1000, 0.9, 0.002, 0.022, at)
  // The click on the front: a 6 ms burst of high-passed noise.
  const length = Math.floor(ctx.sampleRate * 0.006)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2
  const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain()
  filter.type = 'highpass'; filter.frequency.value = 2500
  level.gain.value = 0.25
  noise.buffer = buffer
  noise.connect(filter).connect(level).connect(out)
  noise.start(at)
}

/** Theme switch: a soft two-note chime. */
export function playChime() {
  if (throttled('chime', 120)) return
  const ctx = audio(); if (!ctx) return
  const at = ctx.currentTime + 0.002
  // Kept low on purpose: a quiet confirmation, not an alert.
  const out = ctx.createGain(); out.gain.value = 0.045; out.connect(ctx.destination)
  partial(ctx, out, 1040, 0.9, 0.012, 0.36, at)
  partial(ctx, out, 1320, 0.65, 0.012, 0.34, at)
}
