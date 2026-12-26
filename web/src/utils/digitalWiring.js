// Model for Digital-style wiring (see docs/superpowers/specs/2026-12-25-digital-wiring-mode-design.md).
//
// In hneemann/Digital a wire is a loose set of segments: every click commits what was drawn, a
// right-click leaves it dangling, and clicking a free end carries on. Golden Gates' engine
// (ggl.view) already resolves connectivity purely from geometry — wires sharing an endpoint, or a
// junction point lying on a wire, form one net, and ports match on wire endpoints — so dangling
// and chained wires need no engine change. What this module adds is the normalization that keeps
// the stored wires shaped like Golden Gates' own: a leg drawn from a dangling end is MERGED into
// that wire (one polyline), and a leg that ends on another wire's path gets a junction record (the
// dot), exactly as Golden Gates' Alt-click junction does.
//
// Pure functions on grid-unit points. No Vue, no side effects except applyWireEdit, which applies
// an edit to the arrays it is given.

import { computeComponentPorts } from './portGeometry'
import { normalizePolyline, pointOnPolyline } from './orthogonalRouting'

// Ports and wire ends are matched by rounded coordinates, the same way ggl.view matches them
// (some components put ports on half-grid positions).
export function posKey(p) {
  return `${Math.round(p.x * 1000) / 1000},${Math.round(p.y * 1000) / 1000}`
}

const samePoint = (a, b) => posKey(a) === posKey(b)
const firstPoint = w => w.points[0]
const lastPoint = w => w.points[w.points.length - 1]

/**
 * Absolute grid positions of every component port.
 * @returns {Map<string, 'input'|'output'>} posKey -> direction (first port seen wins)
 */
export function buildPortIndex(components, circuitManager = null) {
  const index = new Map()
  for (const component of components || []) {
    for (const port of computeComponentPorts(component, circuitManager)) {
      const key = posKey({ x: component.x + port.x, y: component.y + port.y })
      if (!index.has(key)) index.set(key, port.direction)
    }
  }
  return index
}

/**
 * The first wire whose path covers p.
 * @returns {{index: number, atEnd: 'start'|'end'|null} | null}
 */
export function findWireAt(wires, p) {
  for (let i = 0; i < wires.length; i++) {
    const w = wires[i]
    if (!w?.points?.length) continue
    if (samePoint(firstPoint(w), p)) return { index: i, atEnd: 'start' }
    if (samePoint(lastPoint(w), p)) return { index: i, atEnd: 'end' }
    if (pointOnPolyline(w.points, p)) return { index: i, atEnd: null }
  }
  return null
}

// Indices of wires that have an endpoint at p.
function wiresEndingAt(wires, p) {
  const out = []
  wires.forEach((w, i) => {
    if (w?.points?.length && (samePoint(firstPoint(w), p) || samePoint(lastPoint(w), p)))
      out.push(i)
  })
  return out
}

// Index of the first wire (not in `skip`) whose path covers p, or -1.
function wireCovering(wires, p, skip = new Set()) {
  for (let i = 0; i < wires.length; i++) {
    if (skip.has(i)) continue
    if (wires[i]?.points?.length && pointOnPolyline(wires[i].points, p)) return i
  }
  return -1
}

/**
 * Decide what one end of a newly committed leg attaches to.
 * - 'port'     : a component port (never merged; fan-out off a port stays separate wires)
 * - 'merge'    : exactly one wire has a free end here, touching nothing else -> one polyline
 * - 'node'     : wire ends already meet here, or an end sits on another wire -> share, show a dot
 * - 'junction' : lies on another wire's path -> junction record (dot)
 * - 'free'     : nothing here -> dangling end
 */
function classifyEnd(wires, ports, p) {
  if (ports.has(posKey(p))) return { kind: 'port' }
  const ending = wiresEndingAt(wires, p)
  // A lone free end merges; an end that already sits on another wire's path (e.g. a Golden Gates
  // junction branch at its dot) is a T-node, so the new leg joins it without rewriting it.
  if (ending.length === 1 && wireCovering(wires, p, new Set(ending)) === -1) {
    return { kind: 'merge', index: ending[0] }
  }
  if (ending.length >= 1) return { kind: 'node', index: ending[0] }
  const covering = wireCovering(wires, p)
  if (covering !== -1) return { kind: 'junction', index: covering }
  return { kind: 'free' }
}

// Points of wire w ordered so that they END at p (p must be one of w's endpoints).
function pointsEndingAt(w, p) {
  const pts = w.points.map(q => ({ x: q.x, y: q.y }))
  return samePoint(pts[0], p) ? pts.reverse() : pts
}

/**
 * Turn one committed Digital leg into an edit of the circuit's wires.
 *
 * @param {Object} args
 * @param {Array} args.wires      current wires (not mutated)
 * @param {Array} args.junctions  current wireJunctions (not mutated)
 * @param {Array<{x,y}>} args.points  the committed polyline, grid units, start -> end
 * @param {Map<string,'input'|'output'>} args.ports  from buildPortIndex
 * @param {string} args.newId     id for the resulting wire
 * @returns {null | {
 *   removeIds: string[],
 *   wire: Object,
 *   addJunctions: Array<{pos, sourceWireIndex, connectedWireId}>,
 *   remapJunctions: Array<{index: number, connectedWireId: string}>
 * }} null when the leg has zero length
 */
export function commitDigitalWire({ wires, junctions, points, ports, newId }) {
  // Drop repeated points first (normalizePolyline leaves 2-point input untouched), so a
  // zero-length leg comes back as a single point. Digital drops zero-length wires too.
  let pts = normalizePolyline(
    (points || []).filter((p, i, all) => i === 0 || !samePoint(p, all[i - 1]))
  )
  if (pts.length < 2) return null

  const start = { ...pts[0] }
  const end = { ...pts[pts.length - 1] }
  const startEnd = classifyEnd(wires, ports, start)
  const endEnd = classifyEnd(wires, ports, end)

  // Merging both ends into the same wire would close a loop; share the endpoints instead.
  if (startEnd.kind === 'merge' && endEnd.kind === 'merge' && startEnd.index === endEnd.index) {
    startEnd.kind = 'free'
    endEnd.kind = 'free'
  }

  const removeIndices = new Set()
  if (startEnd.kind === 'merge') {
    pts = [...pointsEndingAt(wires[startEnd.index], start), ...pts.slice(1)]
    removeIndices.add(startEnd.index)
  }
  if (endEnd.kind === 'merge') {
    pts = [...pts, ...pointsEndingAt(wires[endEnd.index], end).reverse().slice(1)]
    removeIndices.add(endEnd.index)
  }
  pts = normalizePolyline(pts)

  // Orient like a Golden Gates wire: output port at the start, input port at the end.
  const typeAt = p => ports.get(posKey(p))
  const a = typeAt(pts[0])
  const b = typeAt(pts[pts.length - 1])
  if ((a === 'input' && b !== 'input') || (b === 'output' && a !== 'output')) pts.reverse()

  const head = pts[0]
  const tail = pts[pts.length - 1]
  const wire = {
    id: newId,
    points: pts,
    startConnection: { pos: { x: head.x, y: head.y }, portType: 'output' },
    endConnection: { pos: { x: tail.x, y: tail.y }, portType: 'input' }
  }

  // Junction dots: where an end landed on a wire's path or on a multi-wire node...
  const addJunctions = []
  const hasJunctionAt = p =>
    (junctions || []).some(j => samePoint(j.pos, p)) || addJunctions.some(j => samePoint(j.pos, p))
  for (const [p, cls] of [
    [start, startEnd],
    [end, endEnd]
  ]) {
    if ((cls.kind === 'junction' || cls.kind === 'node') && !hasJunctionAt(p)) {
      addJunctions.push({
        pos: { x: p.x, y: p.y },
        sourceWireIndex: cls.index,
        connectedWireId: newId
      })
    }
  }
  // ...and where an existing dangling end lies on the new wire's interior (Digital connects a wire
  // end that touches another wire anywhere along it).
  wires.forEach((w, i) => {
    if (removeIndices.has(i) || !w?.points?.length) return
    for (const p of [firstPoint(w), lastPoint(w)]) {
      if (ports.has(posKey(p))) continue
      if (samePoint(p, head) || samePoint(p, tail)) continue
      if (!pointOnPolyline(pts, p) || hasJunctionAt(p)) continue
      addJunctions.push({ pos: { x: p.x, y: p.y }, sourceWireIndex: -1, connectedWireId: w.id })
    }
  })

  const removeIds = [...removeIndices].map(i => wires[i].id)
  const remapJunctions = []
  ;(junctions || []).forEach((j, index) => {
    if (removeIds.includes(j.connectedWireId))
      remapJunctions.push({ index, connectedWireId: newId })
  })

  return { removeIds, wire, addJunctions, remapJunctions }
}

/**
 * Point each junction's sourceWireIndex at a wire that actually covers it, when the stored index
 * no longer does (indices shift whenever a wire is removed). ggl.view resolves junctions by
 * geometry and ignores this index, but the editor uses it to clean up dots on delete.
 * Mutates and returns `junctions`.
 */
export function recomputeJunctionSources(wires, junctions) {
  for (const j of junctions || []) {
    const current = wires[j.sourceWireIndex]
    const stillValid =
      current && current.id !== j.connectedWireId && pointOnPolyline(current.points, j.pos)
    if (stillValid) continue
    const connected = wires.findIndex(w => w.id === j.connectedWireId)
    const found = wireCovering(wires, j.pos, new Set(connected === -1 ? [] : [connected]))
    if (found !== -1) j.sourceWireIndex = found
  }
  return junctions
}

/**
 * Apply an edit from commitDigitalWire to the live arrays (mutating them in place).
 */
export function applyWireEdit(wires, junctions, edit) {
  if (!edit) return
  for (const { index, connectedWireId } of edit.remapJunctions) {
    if (junctions[index]) junctions[index].connectedWireId = connectedWireId
  }
  for (const id of edit.removeIds) {
    const i = wires.findIndex(w => w.id === id)
    if (i !== -1) wires.splice(i, 1)
  }
  wires.push(edit.wire)
  for (const j of edit.addJunctions) junctions.push({ ...j, pos: { ...j.pos } })
  recomputeJunctionSources(wires, junctions)
}
