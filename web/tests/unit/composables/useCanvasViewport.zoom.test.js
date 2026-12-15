import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { ref, nextTick } from 'vue'
import {
  useCanvasViewport,
  clampZoom,
  ZOOM_MIN,
  ZOOM_MAX,
  ZOOM_BUTTON_FACTOR
} from '@/composables/useCanvasViewport'

// A stand-in scroll container: an 800x600 viewport at client (100, 50), scrolled to (400, 300).
function makeScrollContainer({ scrollLeft = 400, scrollTop = 300 } = {}) {
  return {
    scrollLeft,
    scrollTop,
    clientWidth: 800,
    clientHeight: 600,
    getBoundingClientRect: () => ({ left: 100, top: 50, right: 900, bottom: 650 })
  }
}

// Canvas (unscaled) point under client point (x, y) for a given container + zoom.
const canvasPointAt = (sc, zoom, clientX, clientY) => ({
  x: (sc.scrollLeft + clientX - 100) / zoom,
  y: (sc.scrollTop + clientY - 50) / zoom
})

describe('clampZoom', () => {
  it('keeps zoom within range', () => {
    expect(clampZoom(0.01)).toBe(ZOOM_MIN)
    expect(clampZoom(100)).toBe(ZOOM_MAX)
    expect(clampZoom(1.5)).toBe(1.5)
  })

  it('falls back to 100% for non-numbers', () => {
    expect(clampZoom(NaN)).toBe(1)
    expect(clampZoom(undefined)).toBe(1)
  })

  it('rounds away floating-point drift so 100% stays exactly 1', () => {
    expect(clampZoom(1.25 / 1.25 + 1e-12)).toBe(1)
  })
})

describe('useCanvasViewport zoom', () => {
  // In-memory localStorage (the test environment doesn't provide a usable one).
  beforeEach(() => {
    const store = new Map()
    vi.stubGlobal('localStorage', {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
      clear: () => store.clear()
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('buttons zoom by a constant ratio, not a fixed step', () => {
    const vp = useCanvasViewport()
    vp.zoomIn()
    expect(vp.zoom.value).toBeCloseTo(ZOOM_BUTTON_FACTOR)
    vp.zoomOut()
    vp.zoomOut()
    expect(vp.zoom.value).toBeCloseTo(1 / ZOOM_BUTTON_FACTOR)
  })

  it('reaches well past the old 0.5x-2x range, then stops at the limits', () => {
    const vp = useCanvasViewport()
    for (let i = 0; i < 50; i++) vp.zoomOut()
    expect(vp.zoom.value).toBe(ZOOM_MIN)
    for (let i = 0; i < 50; i++) vp.zoomIn()
    expect(vp.zoom.value).toBe(ZOOM_MAX)
  })

  it('resetZoom returns to 100%', () => {
    const vp = useCanvasViewport()
    vp.zoomBy(2.7)
    vp.resetZoom()
    expect(vp.zoom.value).toBe(1)
  })

  it('keeps the canvas point under the anchor fixed while zooming', async () => {
    const sc = makeScrollContainer()
    const vp = useCanvasViewport({ scrollContainer: ref(sc) })
    const anchor = { clientX: 300, clientY: 200 }
    const before = canvasPointAt(sc, vp.zoom.value, anchor.clientX, anchor.clientY)

    vp.zoomBy(1.6, anchor)
    await nextTick()

    expect(vp.zoom.value).toBeCloseTo(1.6)
    const after = canvasPointAt(sc, vp.zoom.value, anchor.clientX, anchor.clientY)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('zooms about the center of the view when there is no anchor (buttons)', async () => {
    const sc = makeScrollContainer()
    const vp = useCanvasViewport({ scrollContainer: ref(sc) })
    const center = { clientX: 100 + 400, clientY: 50 + 300 }
    const before = canvasPointAt(sc, 1, center.clientX, center.clientY)

    vp.zoomOut()
    await nextTick()

    const after = canvasPointAt(sc, vp.zoom.value, center.clientX, center.clientY)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('never scrolls to a negative position', async () => {
    const sc = makeScrollContainer({ scrollLeft: 0, scrollTop: 0 })
    const vp = useCanvasViewport({ scrollContainer: ref(sc) })
    vp.zoomBy(0.5, { clientX: 800, clientY: 600 })
    await nextTick()
    expect(sc.scrollLeft).toBe(0)
    expect(sc.scrollTop).toBe(0)
  })

  it('leaves scroll alone when already at a limit', async () => {
    const sc = makeScrollContainer()
    localStorage.setItem('gg.zoom', String(ZOOM_MAX))
    const vp = useCanvasViewport({ scrollContainer: ref(sc) })
    vp.zoomIn()
    await nextTick()
    expect(vp.zoom.value).toBe(ZOOM_MAX)
    expect(sc.scrollLeft).toBe(400)
  })

  it('remembers the zoom across runs, clamped to range', async () => {
    const vp = useCanvasViewport()
    vp.zoomBy(3)
    await nextTick()
    expect(useCanvasViewport().zoom.value).toBe(3)

    localStorage.setItem('gg.zoom', '50')
    expect(useCanvasViewport().zoom.value).toBe(ZOOM_MAX)
  })

  describe('zoomToFit', () => {
    it('zooms out so large content fits with a margin, centered', async () => {
      const sc = makeScrollContainer()
      const vp = useCanvasViewport({ scrollContainer: ref(sc) })
      // 3000 x 1000 px of content starting at (1000, 2000); view is 800 x 600, margin 40.
      vp.zoomToFit({ minX: 1000, minY: 2000, maxX: 4000, maxY: 3000 })
      await nextTick()

      expect(vp.zoom.value).toBeCloseTo(720 / 3000) // width is the limiting side
      const z = vp.zoom.value
      // Content's screen extent sits within the view, centered horizontally and vertically.
      const left = 1000 * z - sc.scrollLeft
      const right = 4000 * z - sc.scrollLeft
      const top = 2000 * z - sc.scrollTop
      const bottom = 3000 * z - sc.scrollTop
      expect(left).toBeCloseTo(800 - right)
      expect(top).toBeCloseTo(600 - bottom)
      expect(left).toBeGreaterThanOrEqual(39.9)
    })

    it('shows a small circuit at 100% rather than blowing it up', async () => {
      const sc = makeScrollContainer()
      localStorage.setItem('gg.zoom', '0.3')
      const vp = useCanvasViewport({ scrollContainer: ref(sc) })
      vp.zoomToFit({ minX: 200, minY: 200, maxX: 300, maxY: 260 })
      expect(vp.zoom.value).toBe(1)
    })

    it('goes to 100% at the origin for an empty circuit', () => {
      const sc = makeScrollContainer()
      const vp = useCanvasViewport({ scrollContainer: ref(sc) })
      vp.zoomBy(0.5)
      vp.zoomToFit(null)
      expect(vp.zoom.value).toBe(1)
      expect(sc.scrollLeft).toBe(0)
      expect(sc.scrollTop).toBe(0)
    })
  })

  describe('zoomFeedback (drives the zoom % readout)', () => {
    it('pulses on every user zoom, even at a limit', () => {
      const vp = useCanvasViewport()
      const start = vp.zoomFeedback.value
      vp.zoomIn()
      vp.resetZoom()
      vp.zoomToFit(null)
      expect(vp.zoomFeedback.value).toBe(start + 3)
      for (let i = 0; i < 30; i++) vp.zoomIn()
      const atMax = vp.zoomFeedback.value
      vp.zoomIn()
      expect(vp.zoomFeedback.value).toBe(atMax + 1)
    })

    it('does not pulse when zoom is restored directly (tab switch)', () => {
      const vp = useCanvasViewport()
      const start = vp.zoomFeedback.value
      vp.zoom.value = 2
      expect(vp.zoomFeedback.value).toBe(start)
    })
  })
})
