// Copies text for the service worker, which has no clipboard of its own.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target !== 'scobe-offscreen' || message.type !== 'copy') return
  const field = document.getElementById('copy')
  field.value = message.text
  field.select()
  const ok = document.execCommand('copy')
  field.value = ''
  sendResponse({ ok })
})
