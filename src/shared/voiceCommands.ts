/** Final utterances execute in order; one failed command does not stop listening. */
export function createVoiceCommandQueue(run: (text: string) => void | Promise<void>) {
  let tail = Promise.resolve()
  return (text: string): Promise<void> => {
    const command = text.trim()
    if (!command) return Promise.resolve()
    const next = tail.then(() => run(command))
    tail = next.catch(() => undefined)
    return next
  }
}
