import { useEffect, useRef } from 'react'

// The phone's Back button closes what is open (a form, a day, a photo) instead
// of leaving the app. Every open layer stands for one entry in the browser's
// history, at the same address: nothing is added to the URL.

type Layer = { close: () => void }

const layers: Layer[] = []
let waiting = false // for the popstate of a step back this module made itself
let scheduled = false
let listening = false

function depth(): number {
  const state = window.history.state as { depth?: unknown } | null
  return typeof state?.depth === 'number' ? state.depth : 0
}

// After a reload nothing is open, so the entry the page came back on counts as
// the bottom. It is renamed, never stepped back from: a step while the page is
// still loading can leave the app.
if (depth() > 0) window.history.replaceState(null, '')

// Brings the history in step with the layers, once the screen has settled: one
// that closes as another opens then changes nothing.
function settle() {
  if (scheduled) return
  scheduled = true
  setTimeout(() => {
    scheduled = false
    if (waiting) return // the popstate settles again
    const extra = depth() - layers.length
    if (extra > 0) {
      waiting = true
      window.history.go(-extra)
      return
    }
    for (let d = depth() + 1; d <= layers.length; d++) window.history.pushState({ depth: d }, '')
  }, 0)
}

function popped() {
  if (waiting) waiting = false
  else while (layers.length > depth()) layers.pop()?.close()
  settle()
}

/** While `open`, Back calls `close`. */
export function useBack(open: boolean, close: () => void) {
  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    if (!listening) {
      listening = true
      window.addEventListener('popstate', popped)
    }
    if (!open) return
    const layer = { close: () => latest.current() }
    layers.push(layer)
    settle()
    return () => {
      const i = layers.indexOf(layer)
      if (i >= 0) layers.splice(i, 1)
      settle()
    }
  }, [open])
}
