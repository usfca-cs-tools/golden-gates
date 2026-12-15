/**
 * Bounding box of everything drawn in a circuit, in canvas pixels (unzoomed), or null for an
 * empty circuit. Used by Zoom to Fit.
 *
 * Component positions, wire points and junctions are in grid units; `getDimensions(component)`
 * returns a component's size in pixels.
 */
export function contentBounds({
  components = [],
  wires = [],
  wireJunctions = [],
  gridSize,
  getDimensions
}) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  const include = (x, y) => {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }

  for (const c of components) {
    const { width = 0, height = 0 } = getDimensions(c) || {}
    const x = c.x * gridSize
    const y = c.y * gridSize
    include(x, y)
    include(x + width, y + height)
  }
  for (const wire of wires) {
    for (const p of wire.points || []) include(p.x * gridSize, p.y * gridSize)
  }
  for (const j of wireJunctions) {
    if (j.pos) include(j.pos.x * gridSize, j.pos.y * gridSize)
  }

  if (minX === Infinity) return null
  return { minX, minY, maxX, maxY }
}
