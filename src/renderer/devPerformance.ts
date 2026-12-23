/**
 * Development builds of React time every component render for the DevTools Performance tracks and,
 * to label them, deep-compare each component's old and new props. Canvas layers receive the whole
 * layer list as a prop, so on a busy canvas that comparison freezes the editor for seconds at a time
 * (a live design system build stalled for ~11s). React only does this when `console.timeStamp`
 * exists, so development builds hide it. This module must be imported before react-dom.
 * Production builds never run this code and never had the cost.
 */
if (import.meta.env.DEV) {
  try {
    Object.defineProperty(console, 'timeStamp', { value: undefined, configurable: true, writable: true })
  } catch {
    /* Leave the console as it is if it can't be changed. */
  }
}

export {}
