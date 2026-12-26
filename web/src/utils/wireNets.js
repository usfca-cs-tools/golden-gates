// Frontend view of the nets ggl.view builds, used only to colour wires during a run.
//
// The engine reports a step event per connect() — i.e. per wire that reaches an input port. A
// wire drawn Digital-style can be a "feeder": a leg that is joined to its net only through a
// shared free end or a junction and never touches an input itself (e.g. output -> a free point
// where two branches leave). It never receives its own event, so it mirrors a net-mate's. A
// circuit drawn with Golden Gates gestures has no feeders (every wire ends on an input), so this
// changes nothing there.
//
// Grouping follows ggl.view's NetBuilder: wires sharing an endpoint, or meeting at a junction
// (every wire whose path covers the junction point, plus its connectedWireId), are one net.

import { pointOnPolyline } from './orthogonalRouting'
import { posKey } from './digitalWiring'
import { computeComponentPorts } from './portGeometry'

// Endpoints as ggl.view sees them (startConnection/endConnection), plus the drawn ends (a Golden
// Gates junction branch's startConnection is its trunk's source, not its first point).
function endpointKeys(w) {
  const keys = new Set()
  if (w.startConnection?.pos) keys.add(posKey(w.startConnection.pos))
  if (w.endConnection?.pos) keys.add(posKey(w.endConnection.pos))
  if (w.points?.length) {
    keys.add(posKey(w.points[0]))
    keys.add(posKey(w.points[w.points.length - 1]))
  }
  return keys
}

/** posKeys of every input port on the canvas */
export function inputPortKeys(components, circuitManager = null) {
  const keys = new Set()
  for (const c of components || []) {
    for (const port of computeComponentPorts(c, circuitManager)) {
      if (port.direction === 'input') keys.add(posKey({ x: c.x + port.x, y: c.y + port.y }))
    }
  }
  return keys
}

/** Net id (root index) for each wire. */
export function groupNets(wires, junctions) {
  const parent = wires.map((_, i) => i)
  const find = i => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const union = (a, b) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[rb] = ra
  }

  const byPoint = new Map()
  wires.forEach((w, i) => {
    for (const k of endpointKeys(w)) {
      if (byPoint.has(k)) union(byPoint.get(k), i)
      else byPoint.set(k, i)
    }
  })
  const indexOf = new Map(wires.map((w, i) => [w.id, i]))
  for (const j of junctions || []) {
    const touching = []
    wires.forEach((w, i) => {
      if (w.points?.length && pointOnPolyline(w.points, j.pos)) touching.push(i)
    })
    const connected = indexOf.get(j.connectedWireId)
    if (connected !== undefined) touching.push(connected)
    for (let k = 1; k < touching.length; k++) union(touching[0], touching[k])
  }
  return wires.map((_, i) => find(i))
}

/**
 * Indices of the feeder wires (no endpoint on an input port) on the same net as `wireId`.
 * @param {Array} wires
 * @param {Array} junctions
 * @param {Set<string>} inputKeys  from inputPortKeys
 * @param {string} wireId
 * @returns {number[]}
 */
export function feederMates(wires, junctions, inputKeys, wireId) {
  const self = wires.findIndex(w => w.id === wireId)
  if (self === -1) return []
  const nets = groupNets(wires, junctions)
  const out = []
  wires.forEach((w, i) => {
    if (i === self || nets[i] !== nets[self]) return
    const reachesInput = [...endpointKeys(w)].some(k => inputKeys.has(k))
    if (!reachesInput) out.push(i)
  })
  return out
}
