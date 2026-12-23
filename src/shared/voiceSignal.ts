/** Adaptive speech detection that keeps quiet voices above the noise floor. */
export function createSpeechGate() {
  let noise = 0.0003
  return (rms: number, speaking: boolean): boolean => {
    const threshold = Math.max(0.0006, Math.min(0.006, noise * 2))
    const loud = Number.isFinite(rms) && rms > threshold
    if (!speaking && !loud) noise = noise * 0.98 + Math.max(0, rms || 0) * 0.02
    return loud
  }
}
/** Boost quiet recorded speech without amplifying silence or clipping loud audio. */
export function normalizeVoiceAudio(input: Float32Array): Float32Array {
  let sum = 0, peak = 0
  for (const raw of input) { const x = Number.isFinite(raw) ? raw : 0; sum += x*x; peak = Math.max(peak, Math.abs(x)) }
  const rms = Math.sqrt(sum / Math.max(1, input.length))
  const gain = rms < 0.000001 ? 1 : Math.min(64, 0.08 / rms, 0.95 / Math.max(peak, 0.001))
  return Float32Array.from(input, value => Number.isFinite(value) ? value * gain : 0)
}

/** Input gain before voice detection, with clipping and malformed samples guarded. */
export function amplifyMicrophone(input: Float32Array, gain: number): Float32Array {
  const boost = Number.isFinite(gain) ? Math.max(1, Math.min(8, gain)) : 2
  return Float32Array.from(input, value => Number.isFinite(value) ? Math.max(-.98, Math.min(.98, value * boost)) : 0)
}
