/** Capture continues on the audio thread while the canvas applies edits. */
class ScobeMicrophoneProcessor extends AudioWorkletProcessor {
  constructor() { super(); this.chunk = new Float32Array(2048); this.offset = 0 }
  process(inputs) {
    const input = inputs[0]?.[0]
    if (input) {
      let cursor = 0
      while (cursor < input.length) {
        const count = Math.min(this.chunk.length-this.offset,input.length-cursor)
        this.chunk.set(input.subarray(cursor,cursor+count),this.offset)
        this.offset += count; cursor += count
        if (this.offset === this.chunk.length) {
          this.port.postMessage(this.chunk,[this.chunk.buffer])
          this.chunk = new Float32Array(2048); this.offset = 0
        }
      }
    }
    return true
  }
}
registerProcessor('scobe-microphone',ScobeMicrophoneProcessor)
