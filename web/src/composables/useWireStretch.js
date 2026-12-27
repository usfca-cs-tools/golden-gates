import { ref } from 'vue'
import { computeComponentPorts } from '../utils/portGeometry'
import { cleanPolyline, recomputeJunctionSources } from '../utils/digitalWiring'
import { planStretch, shiftSegment } from '../utils/wireStretch'

/**
 * Controller for dragging a selection (in either wiring mode): the caught wire pieces (and any
 * selected components and whole wires) move with the mouse, and the wires running out of the
 * selection stretch to follow, staying on their pins and never folding back (see
 * utils/wireStretch.js).
 *
 * @param {Object} deps
 * @param {() => Object|null} deps.getCircuit  active circuit ({components, wires, wireJunctions})
 * @param {Object|null} deps.circuitManager  for subcircuit port geometry
 * @param {Object} deps.selection  useSelectionController instance
 * @param {() => void} deps.pushSnapshot  undo snapshot, taken once before the first change
 * @param {() => string} [deps.getTabId]  the active tab, remembered when a drag starts
 * @param {(tabId: string) => void} deps.markModified  marks the drag's tab unsaved
 */
export function useWireStretch({
  getCircuit,
  circuitManager = null,
  selection,
  pushSnapshot,
  markModified,
  getTabId = () => null
}) {
  const active = ref(false)
  let state = null

  function pinsOf(components) {
    const pins = []
    for (const c of components || []) {
      computeComponentPorts(c, circuitManager).forEach((port, i) => {
        pins.push({
          id: `${c.id}:${port.direction}:${i}`,
          componentId: c.id,
          pos: { x: c.x + port.x, y: c.y + port.y }
        })
      })
    }
    return pins
  }

  /**
   * Start dragging the current selection from grid point `start`.
   * @returns {boolean} whether a stretch drag started
   */
  function begin(start) {
    const circuit = getCircuit()
    const segments = selection.selectedWireSegments?.value || []
    if (!circuit || segments.length === 0) return false
    const plan = planStretch({
      wires: circuit.wires,
      junctions: circuit.wireJunctions || [],
      pins: pinsOf(circuit.components),
      segments,
      wholeWires: [...(selection.selectedWires?.value || [])],
      movingComponentIds: [...(selection.selectedComponents?.value || [])]
    })
    if (!plan) return false
    state = {
      // The drag edits the circuit it started in, even if another tab becomes active meanwhile.
      circuit,
      tabId: getTabId(),
      plan,
      start: { ...start },
      shown: { x: 0, y: 0 },
      snapshotTaken: false,
      segments: segments.map(s => ({ ...s, a: { ...s.a }, b: { ...s.b } })),
      paths: circuit.wires.map(w => JSON.stringify(w.points)),
      components: circuit.components
        .filter(c => plan.movingComponentIds.has(c.id))
        .map(c => ({ c, x: c.x, y: c.y }))
    }
    active.value = true
    return true
  }

  // Show the selection moved by d.
  function show(d) {
    const circuit = state.circuit
    const g = state.plan.at(d)
    circuit.wires.forEach((w, i) => {
      const moved = g.wires[i]
      if (!moved) return
      w.points = moved.points
      if (w.startConnection?.pos) w.startConnection.pos = moved.startConnection.pos
      if (w.endConnection?.pos) w.endConnection.pos = moved.endConnection.pos
    })
    ;(circuit.wireJunctions || []).forEach((j, i) => {
      if (g.junctions[i]) j.pos = g.junctions[i].pos
    })
    for (const m of state.components) {
      m.c.x = m.x + d.x
      m.c.y = m.y + d.y
    }
    // The highlight belongs to the tab on show; don't paint this drag's pieces onto another one.
    if (getCircuit() === circuit) {
      selection.selectedWireSegments.value = state.segments.map(s => shiftSegment(state.plan, s, d))
    }
    state.shown = d
  }

  /** Follow the mouse at grid point p. */
  function update(p) {
    if (!state) return
    const want = { x: p.x - state.start.x, y: p.y - state.start.y }
    const d = state.plan.resolve(want, state.shown)
    if (d.x === state.shown.x && d.y === state.shown.y) return
    if (!state.snapshotTaken) {
      pushSnapshot?.()
      state.snapshotTaken = true
    }
    show(d)
  }

  /**
   * Finish the drag where it is.
   * @returns {boolean} whether anything moved
   */
  function end() {
    if (!state) return false
    const d = state.shown
    const moved = d.x !== 0 || d.y !== 0
    const circuit = state.circuit
    if (moved) {
      // Tidy the wires the drag reshaped (a leg pulled into line with its neighbour merges).
      circuit.wires.forEach((w, i) => {
        if (JSON.stringify(w.points) !== state.paths[i]) w.points = cleanPolyline(w.points)
      })
      recomputeJunctionSources(circuit.wires, circuit.wireJunctions || [])
      markModified?.(state.tabId)
    }
    state = null
    active.value = false
    return moved
  }

  /** Put everything back where it was and stop. */
  function cancel() {
    if (!state) return
    show({ x: 0, y: 0 })
    state = null
    active.value = false
  }

  return { isStretching: () => active.value, active, begin, update, end, cancel }
}
