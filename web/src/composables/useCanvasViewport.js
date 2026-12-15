import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { GRID_SIZE } from '../utils/constants'

// Persist the zoom level so it's remembered across program runs (the desktop app relaunches
// to the same magnification the student left off at). Clamped to the same range the zoom
// controls enforce, so a stale/hand-edited value can't wedge the view.
const ZOOM_STORAGE_KEY = 'gg.zoom'
export const ZOOM_MIN = 0.1
export const ZOOM_MAX = 4
// The +/- buttons multiply/divide by this, so each click is the same perceived change at any
// zoom level (a fixed additive step is huge when zoomed out and tiny when zoomed in).
export const ZOOM_BUTTON_FACTOR = 1.25

export function clampZoom(value) {
  if (!Number.isFinite(value)) return 1
  // Round away float noise from repeated multiplication so 100% stays exactly 1.
  return Math.round(Math.min(Math.max(value, ZOOM_MIN), ZOOM_MAX) * 10000) / 10000
}

function loadPersistedZoom() {
  const stored = parseFloat(localStorage.getItem(ZOOM_STORAGE_KEY))
  if (!Number.isFinite(stored)) return 1
  return clampZoom(stored)
}

/**
 * Viewport state for the circuit canvas: size, grid and zoom. The canvas is scrolled by its
 * scroll container (native scrolling, trackpad two-finger scroll); zooming scales the circuit
 * and adjusts that scroll position so the point being zoomed about stays put on screen.
 *
 * @param {object} [options]
 * @param {import('vue').Ref<HTMLElement|null>} [options.scrollContainer] the element that
 *   scrolls the canvas; without it, zoom still changes but the view isn't re-anchored.
 */
export function useCanvasViewport({ scrollContainer = ref(null) } = {}) {
  // Container dimensions (viewport size)
  const containerWidth = ref(800)
  const containerHeight = ref(600)

  // Canvas dimensions (content size - can be larger than container)
  const canvasWidth = ref(800)
  const canvasHeight = ref(600)

  // Grid settings
  const gridSize = ref(GRID_SIZE)

  // Zoom settings
  const zoom = ref(loadPersistedZoom())
  const minZoom = ref(ZOOM_MIN)
  const maxZoom = ref(ZOOM_MAX)
  // Bumped whenever the user zooms (gestures, shortcuts, menu, fit) — not when a tab switch
  // restores a circuit's saved zoom — so the zoom % readout appears only for deliberate zooms.
  const zoomFeedback = ref(0)

  // Remember the zoom level across runs. Every zoom mutation (buttons, reset, pinch, Ctrl/Cmd +
  // wheel) flows through this ref, so one watcher covers them all.
  watch(zoom, value => {
    try {
      localStorage.setItem(ZOOM_STORAGE_KEY, String(value))
    } catch {
      /* ignore storage failures (private mode / quota) — persistence is best-effort */
    }
  })

  // Calculate dynamic canvas bounds based on circuit elements
  function calculateCanvasBounds(components, wires, wireJunctions, padding = 150) {
    // Start with container dimensions as minimum bounds
    let minX = 0
    let minY = 0
    let maxX = containerWidth.value
    let maxY = containerHeight.value

    // Check component bounds
    if (components && components.length > 0) {
      components.forEach(component => {
        const compMinX = component.x * gridSize.value
        const compMinY = component.y * gridSize.value
        const compMaxX = compMinX + (component.width || 4) * gridSize.value
        const compMaxY = compMinY + (component.height || 4) * gridSize.value

        minX = Math.min(minX, compMinX)
        minY = Math.min(minY, compMinY)
        maxX = Math.max(maxX, compMaxX)
        maxY = Math.max(maxY, compMaxY)
      })
    }

    // Check wire bounds
    if (wires && wires.length > 0) {
      wires.forEach(wire => {
        if (wire.points && wire.points.length > 0) {
          wire.points.forEach(point => {
            const wireX = point.x * gridSize.value
            const wireY = point.y * gridSize.value

            minX = Math.min(minX, wireX)
            minY = Math.min(minY, wireY)
            maxX = Math.max(maxX, wireX)
            maxY = Math.max(maxY, wireY)
          })
        }
      })
    }

    // Check junction bounds
    if (wireJunctions && wireJunctions.length > 0) {
      wireJunctions.forEach(junction => {
        if (junction.pos) {
          const junctionX = junction.pos.x * gridSize.value
          const junctionY = junction.pos.y * gridSize.value

          minX = Math.min(minX, junctionX)
          minY = Math.min(minY, junctionY)
          maxX = Math.max(maxX, junctionX)
          maxY = Math.max(maxY, junctionY)
        }
      })
    }

    // Add padding and ensure minimum size
    const paddedMinX = minX - padding
    const paddedMinY = minY - padding
    const paddedMaxX = maxX + padding
    const paddedMaxY = maxY + padding

    return {
      width: Math.max(containerWidth.value, paddedMaxX - paddedMinX),
      height: Math.max(containerHeight.value, paddedMaxY - paddedMinY)
    }
  }

  // Update canvas dimensions based on content
  function updateCanvasDimensions(components, wires, wireJunctions) {
    const bounds = calculateCanvasBounds(components, wires, wireJunctions)

    // Only update if dimensions actually changed
    if (bounds.width !== canvasWidth.value || bounds.height !== canvasHeight.value) {
      canvasWidth.value = bounds.width
      canvasHeight.value = bounds.height
    }

    return bounds
  }

  // Resize canvas to fit container
  function resizeCanvas(containerRef) {
    if (!containerRef) return

    const container = containerRef
    if (container) {
      const newWidth = container.clientWidth
      const newHeight = container.clientHeight

      // Only update if dimensions actually changed
      if (newWidth !== canvasWidth.value || newHeight !== canvasHeight.value) {
        canvasWidth.value = newWidth
        canvasHeight.value = newHeight
      }
    }
  }

  /**
   * Set the zoom level, keeping the canvas point under `anchor` (client coordinates) fixed on
   * screen. Without an anchor, zooms about the center of the visible canvas.
   */
  function setZoom(value, anchor = null) {
    const oldZoom = zoom.value
    const newZoom = clampZoom(value)
    zoomFeedback.value++ // show the readout even at a limit, so the user sees why nothing moved
    if (newZoom === oldZoom) return

    const sc = scrollContainer.value
    if (!sc) {
      zoom.value = newZoom
      return
    }

    // Anchor point relative to the scroll container's top-left corner.
    const rect = sc.getBoundingClientRect()
    const offsetX = anchor ? anchor.clientX - rect.left : sc.clientWidth / 2
    const offsetY = anchor ? anchor.clientY - rect.top : sc.clientHeight / 2
    // The canvas (unscaled) point currently under the anchor...
    const canvasX = (sc.scrollLeft + offsetX) / oldZoom
    const canvasY = (sc.scrollTop + offsetY) / oldZoom

    zoom.value = newZoom

    // ...should still be under it after zooming. Scroll once the canvas has re-rendered at the
    // new size, or the browser would clamp a scroll position past the old extent.
    const scrollTo = () => {
      sc.scrollLeft = Math.max(0, canvasX * newZoom - offsetX)
      sc.scrollTop = Math.max(0, canvasY * newZoom - offsetY)
    }
    scrollTo()
    nextTick(scrollTo)
  }

  /** Multiply the zoom by `factor` (>1 zooms in), about `anchor` (client coordinates). */
  function zoomBy(factor, anchor = null) {
    setZoom(zoom.value * factor, anchor)
  }

  function zoomIn() {
    zoomBy(ZOOM_BUTTON_FACTOR)
  }

  function zoomOut() {
    zoomBy(1 / ZOOM_BUTTON_FACTOR)
  }

  function resetZoom() {
    setZoom(1)
  }

  /**
   * Zoom and scroll so `bounds` (canvas pixels: { minX, minY, maxX, maxY }, or null for an empty
   * circuit) fills the visible canvas with a margin, centered. Never zooms in past 100%, so a
   * small circuit is shown at actual size rather than blown up.
   */
  function zoomToFit(bounds, { margin = 40 } = {}) {
    const sc = scrollContainer.value
    zoomFeedback.value++
    if (!bounds || !sc) {
      zoom.value = 1
      if (sc) {
        sc.scrollLeft = 0
        sc.scrollTop = 0
      }
      return
    }
    const width = Math.max(1, bounds.maxX - bounds.minX)
    const height = Math.max(1, bounds.maxY - bounds.minY)
    const availableWidth = Math.max(1, sc.clientWidth - 2 * margin)
    const availableHeight = Math.max(1, sc.clientHeight - 2 * margin)
    const newZoom = clampZoom(Math.min(availableWidth / width, availableHeight / height, 1))
    zoom.value = newZoom

    // Center the content in the view (scroll can't go negative, so content near the canvas
    // origin ends up at the left/top edge instead of centered).
    const scrollTo = () => {
      sc.scrollLeft = Math.max(0, bounds.minX * newZoom - (sc.clientWidth - width * newZoom) / 2)
      sc.scrollTop = Math.max(0, bounds.minY * newZoom - (sc.clientHeight - height * newZoom) / 2)
    }
    scrollTo()
    nextTick(scrollTo)
  }

  // Snap position to grid and return pixel coordinates
  function snapToGrid(pos) {
    return {
      x: Math.round(pos.x / gridSize.value) * gridSize.value,
      y: Math.round(pos.y / gridSize.value) * gridSize.value
    }
  }

  // Get mouse position in canvas coordinates
  function getMousePos(event) {
    // Find the SVG element - it might be the currentTarget or we need to traverse up
    let svg = event.currentTarget
    while (svg && svg.tagName !== 'svg') {
      svg = svg.parentElement
    }

    if (!svg || !svg.createSVGPoint) {
      // Fallback: find the nearest SVG element
      svg = event.target.closest('svg')
    }

    if (!svg || !svg.createSVGPoint) {
      console.error('Could not find SVG element')
      return { x: 0, y: 0 }
    }

    const pt = svg.createSVGPoint()
    pt.x = event.clientX
    pt.y = event.clientY

    // Transform to SVG coordinates and account for zoom
    const svgP = pt.matrixTransform(svg.getScreenCTM().inverse())
    return {
      x: svgP.x / zoom.value,
      y: svgP.y / zoom.value
    }
  }

  // Set up resize observer
  function setupResizeObserver(containerRef) {
    let resizeObserver = null
    let resizeHandler = null

    onMounted(() => {
      // Initial resize
      resizeCanvas(containerRef.value)

      // Set up resize observer
      if (window.ResizeObserver && containerRef.value) {
        resizeObserver = new ResizeObserver(() => {
          resizeCanvas(containerRef.value)
        })
        resizeObserver.observe(containerRef.value)
      }

      // Fallback to window resize - store function reference for proper cleanup
      resizeHandler = () => resizeCanvas(containerRef.value)
      window.addEventListener('resize', resizeHandler)
    })

    onUnmounted(() => {
      if (resizeObserver && containerRef.value) {
        resizeObserver.unobserve(containerRef.value)
      }
      if (resizeHandler) {
        window.removeEventListener('resize', resizeHandler)
      }
    })
  }

  return {
    // State
    containerWidth,
    containerHeight,
    canvasWidth,
    canvasHeight,
    gridSize,
    zoom,
    minZoom,
    maxZoom,
    zoomFeedback,

    // Methods
    resizeCanvas,
    setZoom,
    zoomBy,
    zoomIn,
    zoomOut,
    resetZoom,
    zoomToFit,
    snapToGrid,
    getMousePos,
    setupResizeObserver,
    updateCanvasDimensions
  }
}
