import { ref, computed } from 'vue'
import { routeOrthogonal } from '../utils/orthogonalRouting'
import {
  applyWireEdit,
  buildPortIndex,
  commitDigitalWire,
  findWireAt,
  posKey
} from '../utils/digitalWiring'

let idSequence = 0
// 'wire_' prefix: useAppController routes engine step events to wires by that prefix.
const nextWireId = () => `wire_${Date.now()}_${idSequence++}`

/**
 * Controller for Digital-style wire drawing (hneemann/Digital's MouseControllerWireRect).
 *
 * It drives useWireController's existing drawing state (drawingWire / wirePoints / wireDirection),
 * so the canvas renders the L-shaped preview exactly as it does for Golden Gates wiring. The
 * difference is the commit model: every click stores the leg drawn so far (one undo step) and
 * carries on, a click on a pin or a wire ends the wire there, and stop() leaves what was stored
 * in place (a dangling end that a later click can continue).
 *
 * @param {Object} deps
 * @param {Object} deps.wireManagement  useWireController instance
 * @param {() => Array} deps.getWires
 * @param {() => Array} deps.getJunctions
 * @param {() => Array} deps.getComponents
 * @param {Object|null} deps.circuitManager  for subcircuit port geometry
 * @param {(edits: Object[]) => void} deps.applyEdit  stores edits from commitDigitalWire, in order,
 *   as ONE undo step
 */
export function useDigitalWiring({
  wireManagement,
  getWires,
  getJunctions,
  getComponents,
  circuitManager = null,
  applyEdit
}) {
  const { drawingWire, wirePoints, wireDirection, startConnection } = wireManagement
  // Owned drawing: true only while the shared drawing state is one this controller started, so a
  // cancel from anywhere else (Esc, tab switch, mode toggle) ends it here too.
  const ownsDrawing = ref(false)
  const isDrawing = computed(() => ownsDrawing.value && drawingWire.value)
  // Digital picks the first leg's axis from the first direction the mouse moves; until then the
  // L has no orientation.
  let axisDecided = false

  const anchor = () => wirePoints.value[0]

  function anchorAt(p) {
    wirePoints.value = [{ x: p.x, y: p.y }]
    wireDirection.value = 'horizontal'
    axisDecided = false
  }

  function start(p) {
    wireManagement.cancelWireDrawing()
    startConnection.value = null // no Golden Gates port bookkeeping: ends are resolved on commit
    drawingWire.value = true
    ownsDrawing.value = true
    anchorAt(p)
  }

  function move(p) {
    if (!isDrawing.value || axisDecided) return
    const a = anchor()
    // Half a grid cell of travel counts as a move (pins can sit on half-grid positions).
    const movedX = Math.abs(p.x - a.x) >= 0.5
    const movedY = Math.abs(p.y - a.y) >= 0.5
    if (!movedX && !movedY) return
    wireDirection.value = movedX ? 'horizontal' : 'vertical'
    axisDecided = true
  }

  /**
   * Store the leg from the anchor to p.
   * @returns {'continue'|'stop'}
   */
  function commit(p) {
    if (!isDrawing.value) return 'stop'
    const target = { x: p.x, y: p.y }
    const points = [anchor(), ...routeOrthogonal(anchor(), target, wireDirection.value)]
    const wires = getWires()
    const ports = buildPortIndex(getComponents(), circuitManager)

    // Like Digital, decide whether this click ends the wire from the circuit as it was BEFORE the
    // leg is inserted: landing on a pin or on any wire (including this drawing's own earlier legs,
    // e.g. clicking the anchor again) finishes it.
    const endsHere = ports.has(posKey(target)) || findWireAt(wires, target) !== null

    // An L is two segments in Digital, so a corner that lands on a pin connects to it. Golden
    // Gates matches pins only at wire ends, so split the leg there: each piece is its own edit,
    // computed against the circuit as the previous piece left it, and all are stored together.
    const pieces = [[points[0]]]
    for (let i = 1; i < points.length; i++) {
      pieces[pieces.length - 1].push(points[i])
      if (i < points.length - 1 && ports.has(posKey(points[i]))) pieces.push([points[i]])
    }
    const scratchWires = [...wires]
    const scratchJunctions = getJunctions().map(j => ({ ...j, pos: { ...j.pos } }))
    const edits = []
    for (const piece of pieces) {
      const edit = commitDigitalWire({
        wires: scratchWires,
        junctions: scratchJunctions,
        points: piece,
        ports,
        newId: nextWireId()
      })
      if (!edit) continue
      edits.push(edit)
      applyWireEdit(scratchWires, scratchJunctions, edit)
    }
    if (edits.length) applyEdit(edits)

    if (endsHere) {
      stop()
      return 'stop'
    }
    anchorAt(target)
    return 'continue'
  }

  function stop() {
    ownsDrawing.value = false
    axisDecided = false
    wireManagement.cancelWireDrawing()
  }

  // Digital's "flip": swap which leg of the L comes first.
  function flip() {
    if (!isDrawing.value) return
    wireDirection.value = wireDirection.value === 'horizontal' ? 'vertical' : 'horizontal'
    axisDecided = true
  }

  return { isDrawing, start, move, commit, stop, flip }
}
