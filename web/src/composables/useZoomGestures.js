import { onMounted, onUnmounted } from 'vue'

// How strongly wheel deltas zoom: factor = exp(-deltaY * WHEEL_ZOOM_SPEED). A trackpad pinch
// sends many small deltas (smooth), while a mouse wheel notch sends ~100px; capping each event's
// delta keeps a notch to about one button step instead of a jarring jump.
const WHEEL_ZOOM_SPEED = 0.01
const MAX_WHEEL_DELTA = 25
const LINE_HEIGHT_PX = 16 // deltaMode 1 (lines, Firefox mouse wheels)

/** Zoom factor for one wheel event (pinch on a trackpad, or Ctrl/Cmd + mouse wheel). */
export function wheelZoomFactor(event) {
  let delta = event.deltaY
  if (event.deltaMode === 1) delta *= LINE_HEIGHT_PX
  else if (event.deltaMode === 2) delta *= 100 // pages: treat as a big notch, capped below
  delta = Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, delta))
  return Math.exp(-delta * WHEEL_ZOOM_SPEED)
}

// Zoom keyboard shortcuts, matched by physical key (event.code) so they work on any layout and
// with or without Shift (Shift+= is "+"). Same keys as the desktop View menu (main.cjs).
//   Cmd/Ctrl + =   zoom in        Cmd/Ctrl + 0          actual size (100%)
//   Cmd/Ctrl + -   zoom out       Cmd/Ctrl + Shift + 0  zoom to fit
const SHORTCUT_KEYS = {
  Equal: () => 'in',
  NumpadAdd: () => 'in',
  Minus: () => 'out',
  NumpadSubtract: () => 'out',
  Digit0: shift => (shift ? 'fit' : 'reset'),
  Numpad0: shift => (shift ? 'fit' : 'reset')
}

/** The zoom action ('in' | 'out' | 'reset' | 'fit') for a keydown, or null if it isn't one. */
export function zoomShortcutAction(event) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null
  return SHORTCUT_KEYS[event.code]?.(event.shiftKey) ?? null
}

function touchCenter(a, b) {
  return { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }
}

function touchDistance(a, b) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
}

/**
 * Smooth, continuous zoom for the circuit canvas (issue #150), anchored at the pointer:
 *  - trackpad pinch: Chromium/Electron and Firefox deliver it as a wheel event with ctrlKey set
 *  - Ctrl/Cmd + mouse wheel
 *  - Safari trackpad pinch: its non-standard gesturestart/gesturechange events
 *  - touchscreen: two-finger pinch zooms and the two fingers' movement scrolls the canvas
 * Plain wheel / two-finger trackpad scrolling is left alone, so it keeps scrolling natively.
 *
 * Zoom requests are coalesced to one per animation frame, so a large circuit re-renders at most
 * once a frame however fast the input device reports.
 *
 * @param {object} options
 * @param {import('vue').Ref<HTMLElement|null>} options.target element receiving the gestures
 *   (the canvas scroll container)
 * @param {(factor: number, anchor: {clientX: number, clientY: number}) => void} options.zoomBy
 * @param {(action: string) => void} [options.onShortcut] if given, Cmd/Ctrl zoom keys anywhere
 *   in the window call it with 'in' | 'out' | 'reset' | 'fit' (browser build; the desktop app's
 *   View menu owns these keys there)
 * @param {(fn: Function) => void} [options.schedule] frame scheduler (tests)
 */
export function useZoomGestures({
  target,
  zoomBy,
  onShortcut = null,
  schedule = fn =>
    typeof window.requestAnimationFrame === 'function'
      ? window.requestAnimationFrame(fn)
      : window.setTimeout(fn, 16)
}) {
  // Pending zoom: accumulated factor and the most recent anchor, applied on the next frame.
  let pendingFactor = 1
  let pendingAnchor = null
  let frameScheduled = false

  function requestZoom(factor, anchor) {
    if (!Number.isFinite(factor) || factor <= 0) return
    pendingFactor *= factor
    pendingAnchor = anchor
    if (frameScheduled) return
    frameScheduled = true
    schedule(flush)
  }

  function flush() {
    frameScheduled = false
    const factor = pendingFactor
    const anchor = pendingAnchor
    pendingFactor = 1
    pendingAnchor = null
    if (factor !== 1) zoomBy(factor, anchor)
  }

  // --- Wheel: trackpad pinch and Ctrl/Cmd + wheel ---------------------------------------------
  function onWheel(event) {
    if (!event.ctrlKey && !event.metaKey) return // ordinary scrolling
    event.preventDefault() // don't zoom the whole page
    requestZoom(wheelZoomFactor(event), { clientX: event.clientX, clientY: event.clientY })
  }

  // --- Safari trackpad pinch ------------------------------------------------------------------
  let lastGestureScale = 1
  function onGestureStart(event) {
    event.preventDefault()
    lastGestureScale = 1
  }
  function onGestureChange(event) {
    event.preventDefault()
    const scale = event.scale || 1
    requestZoom(scale / lastGestureScale, { clientX: event.clientX, clientY: event.clientY })
    lastGestureScale = scale
  }

  // --- Touchscreen: two-finger pinch + pan ----------------------------------------------------
  let lastTouch = null // { center, distance } while two fingers are down
  function onTouchStart(event) {
    if (event.touches.length === 2) {
      event.preventDefault() // the browser would otherwise zoom the page
      const [a, b] = event.touches
      lastTouch = { center: touchCenter(a, b), distance: touchDistance(a, b) }
    } else {
      lastTouch = null
    }
  }
  function onTouchMove(event) {
    if (!lastTouch || event.touches.length !== 2) return
    event.preventDefault()
    const [a, b] = event.touches
    const center = touchCenter(a, b)
    const distance = touchDistance(a, b)
    // Pan: scroll so the canvas follows the fingers.
    const sc = target.value
    if (sc) {
      sc.scrollLeft -= center.clientX - lastTouch.center.clientX
      sc.scrollTop -= center.clientY - lastTouch.center.clientY
    }
    if (lastTouch.distance > 0) requestZoom(distance / lastTouch.distance, center)
    lastTouch = { center, distance }
  }
  function onTouchEnd(event) {
    if (event.touches.length < 2) lastTouch = null
  }

  // --- Keyboard: Cmd/Ctrl + = / - / 0 / Shift+0 ----------------------------------------------
  function onKeyDown(event) {
    const action = zoomShortcutAction(event)
    if (!action) return
    event.preventDefault() // instead of the browser zooming the whole page
    onShortcut(action)
  }

  const listeners = [
    ['wheel', onWheel],
    ['gesturestart', onGestureStart],
    ['gesturechange', onGestureChange],
    ['touchstart', onTouchStart],
    ['touchmove', onTouchMove],
    ['touchend', onTouchEnd],
    ['touchcancel', onTouchEnd]
  ]
  let attachedTo = null

  function attach() {
    const el = target.value
    if (!el || attachedTo) return
    // passive: false — these handlers call preventDefault to stop the browser's own page zoom.
    for (const [type, fn] of listeners) el.addEventListener(type, fn, { passive: false })
    if (onShortcut) window.addEventListener('keydown', onKeyDown)
    attachedTo = el
  }

  function detach() {
    if (!attachedTo) return
    for (const [type, fn] of listeners) attachedTo.removeEventListener(type, fn)
    if (onShortcut) window.removeEventListener('keydown', onKeyDown)
    attachedTo = null
  }

  onMounted(attach)
  onUnmounted(detach)

  return { attach, detach, flush }
}
