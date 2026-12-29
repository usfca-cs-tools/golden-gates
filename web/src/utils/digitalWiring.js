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
import { pointOnPolyline } from './orthogonalRouting'

// Ports and wire ends are matched by rounded coordinates, the same way ggl.view matches them
// (some components put ports on half-grid positions).
export function posKey(p) {
  return `${Math.round(p.x * 1000) / 1000},${Math.round(p.y * 1000) / 1000}`
}

const samePoint = (a, b) => posKey(a) === posKey(b)
const firstPoint = w => w.points[0]
const lastPoint = w => w.points[w.points.length - 1]

const EPS = 1e-6

/**
 * Drop repeated points and straight-through points (collinear, continuing the same way). Unlike
 * normalizePolyline, a point where the wire turns back on itself is kept: dropping it would
 * silently shorten the wire.
 */
export function cleanPolyline(points) {
  const dedup = []
  for (const p of points || []) {
    if (!dedup.length || !samePoint(dedup[dedup.length - 1], p)) dedup.push({ x: p.x, y: p.y })
  }
  if (dedup.length <= 2) return dedup
  const out = [dedup[0]]
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = out[out.length - 1]
    const b = dedup[i]
    const c = dedup[i + 1]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)
    if (Math.abs(cross) < EPS && dot > 0) continue // straight through
    out.push(b)
  }
  out.push(dedup[dedup.length - 1])
  return out
}

/** Every port as {pos, direction}, absolute grid units. */
export function listPorts(components, circuitManager = null) {
  const out = []
  for (const component of components || []) {
    for (const port of computeComponentPorts(component, circuitManager)) {
      out.push({
        pos: { x: component.x + port.x, y: component.y + port.y },
        direction: port.direction
      })
    }
  }
  return out
}

/**
 * The port nearest p within `radius` grid cells on both axes, or null. Some pins sit off the grid
 * (an AND gate's output is at x = n + 2/3); in Digital every pin is on the grid, so a click on the
 * nearest grid point always hits it. This gives the same forgiveness.
 */
export function nearestPort(ports, p, radius = 0.5) {
  let best = null
  let bestDist = Infinity
  for (const port of ports || []) {
    const dx = Math.abs(port.pos.x - p.x)
    const dy = Math.abs(port.pos.y - p.y)
    if (dx > radius + EPS || dy > radius + EPS) continue
    const d = dx + dy
    if (d < bestDist) {
      best = port.pos
      bestDist = d
    }
  }
  return best ? { x: best.x, y: best.y } : null
}

// Along the leg segment p->q, how far (0..1 of its length) do existing wires already lie on it,
// starting at p? Digital merges overlapping collinear wires, so that part adds nothing.
function coveredFraction(wires, p, q) {
  const len = Math.abs(q.x - p.x) + Math.abs(q.y - p.y)
  if (len < EPS) return 1
  const horizontal = Math.abs(q.y - p.y) < EPS
  const dir = horizontal ? Math.sign(q.x - p.x) : Math.sign(q.y - p.y)
  const along = r => (horizontal ? (r.x - p.x) * dir : (r.y - p.y) * dir)
  let reach = 0
  let progressed = true
  // Repeat: a run covered by one wire can continue on another collinear wire from its end.
  while (progressed) {
    progressed = false
    const from = horizontal ? { x: p.x + reach * dir, y: p.y } : { x: p.x, y: p.y + reach * dir }
    for (const w of wires) {
      const pts = w?.points || []
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i]
        const b = pts[i + 1]
        const collinear = horizontal
          ? Math.abs(a.y - p.y) < EPS && Math.abs(b.y - p.y) < EPS
          : Math.abs(a.x - p.x) < EPS && Math.abs(b.x - p.x) < EPS
        if (!collinear || !pointOnPolyline([a, b], from)) continue
        const far = Math.min(Math.max(along(a), along(b)), len)
        if (far > reach + EPS) {
          reach = far
          progressed = true
        }
      }
    }
  }
  return reach / len
}

// Remove the leading run of the leg that already lies on existing wires.
function trimCoveredStart(pts, wires) {
  let out = pts.map(p => ({ x: p.x, y: p.y }))
  while (out.length >= 2) {
    const [p, q] = out
    const f = coveredFraction(wires, p, q)
    if (f >= 1 - EPS) {
      out = out.slice(1) // whole first segment already drawn
      continue
    }
    if (f > EPS) out[0] = { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f }
    break
  }
  return out
}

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

/**
 * Whether p is a loose end of a wire: exactly one wire ends there and nothing else (no pin, no
 * other wire) touches it, so a wire drawn from or to p continues that wire.
 */
export function isLooseEnd(wires, ports, p) {
  return classifyEnd(wires, ports, p).kind === 'merge'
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
 * @param {boolean} [args.endsOnly] connect only at the leg's two ends, as Golden Gates wiring
 *   does: no junctions where its corners touch wires, and no trimming where it runs along one
 * @returns {null | {
 *   removeIds: string[],
 *   wire: Object,
 *   addJunctions: Array<{pos, sourceWireIndex, connectedWireId}>,
 *   remapJunctions: Array<{index: number, connectedWireId: string}>
 * }} null when the leg has zero length
 */
export function commitDigitalWire({ wires, junctions, points, ports, newId, endsOnly = false }) {
  // A zero-length leg comes back as a single point (Digital drops zero-length wires too). Parts of
  // the leg that run along existing wires are trimmed off: drawing back over a wire adds nothing,
  // and the rest of the leg then joins the wire where the overlap ends.
  let pts = cleanPolyline(points)
  if (!endsOnly) {
    pts = trimCoveredStart(pts, wires)
    pts = trimCoveredStart(pts.reverse(), wires).reverse()
    pts = cleanPolyline(pts)
  }
  if (pts.length < 2) return null
  const leg = pts.map(p => ({ x: p.x, y: p.y }))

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
  pts = cleanPolyline(pts)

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
  // ...and wherever a corner or end of one wire lies on the other (Digital wires are single
  // segments, so an L's corner is two segment ends and connects whatever it touches). Plain
  // crossings, where neither wire has a vertex, stay unconnected — as in Digital. Ports are left
  // to the endpoint matching above. With endsOnly (Golden Gates wiring), a wire connects only
  // where it starts and ends, wherever its route runs.
  const free = p => !endsOnly && !ports.has(posKey(p)) && !samePoint(p, head) && !samePoint(p, tail)
  for (const v of leg.slice(1, -1)) {
    if (!free(v) || hasJunctionAt(v)) continue
    const host = wireCovering(wires, v, removeIndices)
    if (host !== -1) {
      addJunctions.push({ pos: { x: v.x, y: v.y }, sourceWireIndex: host, connectedWireId: newId })
    }
  }
  wires.forEach((w, i) => {
    if (removeIndices.has(i) || !w?.points?.length) return
    for (const v of w.points) {
      if (!free(v) || hasJunctionAt(v) || !pointOnPolyline(leg, v)) continue
      addJunctions.push({ pos: { x: v.x, y: v.y }, sourceWireIndex: -1, connectedWireId: w.id })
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

/**
 * Bring junction records back in line with the wires after a move (drag or arrow-key nudge).
 * Mutates and returns `junctions`. Only junctions and wire ends the move touched are considered,
 * so junctions elsewhere in the circuit are left exactly as they were.
 *
 * - A junction marks where a wire taps another. One the move left touching fewer than two wires
 *   (a branch dragged off its trunk carries its dot along) no longer joins anything: drop it.
 * - With `connectEnds` (Digital wiring), a moved wire end that now lies on another wire, or a
 *   wire end another wire was moved onto, connects there, as it does in Digital: add the
 *   junction the engine needs to join the two (ggl.view joins a mid-wire tap only through one).
 *   Ends on a component port are connected by the port and need none.
 *
 * @param {Object} args
 * @param {Array} args.wires
 * @param {Array} args.junctions
 * @param {Iterable<string>} args.movedWireIds  wires whose geometry the move changed
 * @param {Array<Array<{x,y}>>} [args.previousPaths]  those wires' points before the move
 * @param {Map<string, string>} args.ports  from buildPortIndex
 * @param {boolean} [args.connectEnds]
 */
export function settleJunctionsAfterMove({
  wires,
  junctions,
  movedWireIds,
  previousPaths = [],
  ports,
  connectEnds
}) {
  const moved = new Set(movedWireIds)
  const live = wires.filter(w => w?.points?.length)
  // On a moved wire now, or on where one was: a host that moved away leaves its dot behind.
  const onMovedWire = p =>
    live.some(w => moved.has(w.id) && pointOnPolyline(w.points, p)) ||
    previousPaths.some(path => path?.length && pointOnPolyline(path, p))
  const touched = (wireId, p) => moved.has(wireId) || onMovedWire(p)
  const coveringCount = p => live.filter(w => pointOnPolyline(w.points, p)).length

  // A junction joins something only where its tapping wire passes and another wire meets it.
  const joins = j => {
    const tap = live.find(w => w.id === j.connectedWireId)
    return !!tap && pointOnPolyline(tap.points, j.pos) && coveringCount(j.pos) >= 2
  }
  for (let i = junctions.length - 1; i >= 0; i--) {
    const j = junctions[i]
    if (!touched(j.connectedWireId, j.pos)) continue
    // A move can also carry a dot onto another. ggl.view joins every wire through a junction's
    // point, so one working record there is enough.
    const duplicate = junctions.some((o, k) => k < i && samePoint(o.pos, j.pos) && joins(o))
    if (duplicate || !joins(j)) junctions.splice(i, 1)
  }

  if (connectEnds) {
    for (const w of live) {
      for (const end of [firstPoint(w), lastPoint(w)]) {
        if (!touched(w.id, end) || ports.has(posKey(end))) continue
        if (junctions.some(j => samePoint(j.pos, end))) continue
        const others = wires.filter(o => o !== w && o?.points?.length)
        const host = wires.findIndex(o => others.includes(o) && pointOnPolyline(o.points, end))
        if (host === -1) continue
        // Meeting just one other wire's free end is a plain corner: the engine joins wires that
        // share an endpoint, and Digital draws no dot there. Only a tap needs a junction.
        const endsHere = others.filter(
          o => samePoint(firstPoint(o), end) || samePoint(lastPoint(o), end)
        )
        const midWire = others.some(o => pointOnPolyline(o.points, end) && !endsHere.includes(o))
        if (!midWire && endsHere.length < 2) continue
        junctions.push({
          pos: { x: end.x, y: end.y },
          sourceWireIndex: host,
          connectedWireId: w.id
        })
      }
    }
  }
  return recomputeJunctionSources(wires, junctions)
}

/**
 * Delete parts of wires, as Digital deletes the wire segments a selection rectangle catches. A
 * Golden Gates wire is one polyline; each segment (consecutive point pair) of it is a Digital wire.
 * Deleting some segments leaves the runs between them, and each run becomes a wire of its own:
 * the first keeps the original id (and its start connection, when it still starts there), the
 * others get fresh ids. Junctions follow the run they sit on, and any left joining nothing go.
 * Mutates `wires` and `junctions`.
 *
 * @param {Array} wires
 * @param {Array} junctions
 * @param {Array<{wireId: string, a: {x,y}, b: {x,y}}>} segments  to delete, by end points
 * @param {() => string} newId  id for each extra wire a split creates
 * @returns {boolean} whether anything was deleted
 */
// `points` with each of `extra` that lies strictly inside one of its legs inserted there.
function withPointsOnPath(points, extra) {
  const out = [points[0]]
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const along = p => Math.abs(p.x - a.x) + Math.abs(p.y - a.y)
    const cuts = extra
      .filter(p => insideSegment(a, b, p))
      .sort((p, q) => along(p) - along(q))
      .filter((p, k, arr) => k === 0 || !samePoint(p, arr[k - 1]))
    out.push(...cuts.map(p => ({ x: p.x, y: p.y })), b)
  }
  return out
}

export function deleteWireSegments(wires, junctions, segments, newId) {
  const byWire = new Map()
  for (const s of segments) {
    if (!byWire.has(s.wireId)) byWire.set(s.wireId, [])
    byWire.get(s.wireId).push(s)
  }
  const isDoomed = (list, p, q) =>
    list.some(
      s => (samePoint(s.a, p) && samePoint(s.b, q)) || (samePoint(s.a, q) && samePoint(s.b, p))
    )

  let deleted = false
  const touchedIds = []
  const previousPaths = []
  for (const [wireId, list] of byWire) {
    const index = wires.findIndex(w => w.id === wireId)
    if (index === -1) continue
    const wire = wires[index]
    // Segments may end at a T-point in the middle of a polyline leg; add those points first.
    const pts = withPointsOnPath(
      wire.points,
      list.flatMap(s => [s.a, s.b])
    )
    // Runs of kept segments, as point lists.
    const runs = []
    let run = null
    for (let i = 0; i < pts.length - 1; i++) {
      if (isDoomed(list, pts[i], pts[i + 1])) {
        run = null
        continue
      }
      if (!run) {
        run = [pts[i]]
        runs.push(run)
      }
      run.push(pts[i + 1])
    }
    if (runs.length === 1 && runs[0].length === pts.length) continue // nothing matched
    const original = wire.points
    deleted = true
    previousPaths.push(original.map(p => ({ x: p.x, y: p.y })))

    const pieces = runs
      .filter(r => cleanPolyline(r).length >= 2)
      .map((r, k, kept) => {
        const points = cleanPolyline(r.map(p => ({ x: p.x, y: p.y })))
        const head = points[0]
        const tail = points[points.length - 1]
        const keepsStart = k === 0 && samePoint(head, original[0])
        const keepsEnd = k === kept.length - 1 && samePoint(tail, original[original.length - 1])
        return {
          ...wire,
          id: k === 0 ? wire.id : newId(),
          points,
          startConnection: keepsStart
            ? { ...wire.startConnection, pos: { ...wire.startConnection.pos } }
            : { pos: { x: head.x, y: head.y }, portType: 'output' },
          endConnection: keepsEnd
            ? { ...wire.endConnection, pos: { ...wire.endConnection.pos } }
            : { pos: { x: tail.x, y: tail.y }, portType: 'input' }
        }
      })
    wires.splice(index, 1, ...pieces)
    for (const p of pieces) touchedIds.push(p.id)

    // A junction tapped by this wire belongs to whichever piece now passes through it.
    for (const j of junctions) {
      if (j.connectedWireId !== wireId) continue
      const piece = pieces.find(p => pointOnPolyline(p.points, j.pos))
      if (piece) j.connectedWireId = piece.id
    }
    if (pieces.length === 0) touchedIds.push(wireId)
  }
  if (!deleted) return false

  settleJunctionsAfterMove({
    wires,
    junctions,
    movedWireIds: touchedIds,
    previousPaths,
    ports: new Map(),
    connectEnds: false
  })
  detachCutBranches(wires, junctions)
  return true
}

// A classic Golden Gates branch (Alt-click on a wire) records its trunk's source pin as its
// startConnection, and the engine connects it there. Once a cut or a delete leaves that pin
// unreachable along the wires from the branch, the branch starts where it is drawn instead.
// Reachability follows the engine's rules (ggl.view NetBuilder), walked on the drawn wires: two
// wires join where their ends meet, or at a junction dot that lies on both. A wire end that merely
// rests on another wire, with no dot, does not connect them.
export function detachCutBranches(wires, junctions = []) {
  const ends = w => [firstPoint(w), lastPoint(w)]
  const atDot = (w, j) => j.connectedWireId === w.id || pointOnPolyline(w.points, j.pos)
  const joined = (v, u) =>
    ends(v).some(p => ends(u).some(q => samePoint(p, q))) ||
    (junctions || []).some(j => atDot(v, j) && atDot(u, j))
  for (const w of wires) {
    if (!w?.points?.length) continue
    const pos = w.startConnection?.pos
    if (!pos || samePoint(pos, firstPoint(w))) continue
    const seen = new Set([w])
    const queue = [w]
    let found = false
    while (queue.length && !found) {
      const v = queue.shift()
      if (ends(v).some(p => samePoint(p, pos))) found = true
      for (const u of wires) {
        if (u?.points?.length && !seen.has(u) && joined(v, u)) seen.add(u) && queue.push(u)
      }
    }
    if (!found) w.startConnection = { ...w.startConnection, pos: { ...firstPoint(w) } }
  }
}

// p lies on segment a-b strictly between its ends.
function insideSegment(a, b, p) {
  return pointOnPolyline([a, b], p) && !samePoint(a, p) && !samePoint(b, p)
}

/**
 * Split each wire into Digital's wires: straight pieces between its corners and every point where
 * another wire ends on it or a junction dot sits on it (Digital keeps its wires split at those
 * T-points, which is what lets a rectangle take out just the pieces around one dot).
 * @returns {Array<{wireIndex: number, wireId: string, a: {x,y}, b: {x,y}}>}
 */
export function digitalSegments(wires, junctions = []) {
  const ends = []
  for (const w of wires) if (w?.points?.length) ends.push(firstPoint(w), lastPoint(w))
  for (const j of junctions) ends.push(j.pos)
  const out = []
  wires.forEach((w, wireIndex) => {
    const pts = w?.points || []
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      if (samePoint(a, b)) continue
      const cuts = ends.filter(p => insideSegment(a, b, p))
      const along = p => Math.abs(p.x - a.x) + Math.abs(p.y - a.y)
      const stops = [a, ...cuts.sort((p, q) => along(p) - along(q)), b].filter(
        (p, k, arr) => k === 0 || !samePoint(p, arr[k - 1])
      )
      for (let k = 0; k < stops.length - 1; k++) {
        out.push({ wireIndex, wireId: w.id, a: { ...stops[k] }, b: { ...stops[k + 1] } })
      }
    }
  })
  return out
}

/**
 * The piece of wire `wireIndex` nearest point p (grid units, need not be on the grid): what a
 * Ctrl/Cmd-click picks out. Pieces are the ones a selection box catches (see digitalSegments).
 * The piece is returned as if a box had crossed it without enclosing either end, so a drag moves
 * it as a whole.
 * @returns {{wireId, a, b, aIn: false, bIn: false} | null}
 */
export function pieceAt(wires, junctions, wireIndex, p) {
  let best = null
  let bestDist = Infinity
  for (const s of digitalSegments(wires, junctions)) {
    if (s.wireIndex !== wireIndex) continue
    const x = Math.min(Math.max(p.x, Math.min(s.a.x, s.b.x)), Math.max(s.a.x, s.b.x))
    const y = Math.min(Math.max(p.y, Math.min(s.a.y, s.b.y)), Math.max(s.a.y, s.b.y))
    const dist = Math.hypot(p.x - x, p.y - y)
    if (dist < bestDist) {
      bestDist = dist
      best = s
    }
  }
  if (!best) return null
  return { wireId: best.wireId, a: { ...best.a }, b: { ...best.b }, aIn: false, bIn: false }
}

/**
 * What a selection rectangle catches of the wires (min/max in grid units, boundary inclusive).
 * A whole Golden Gates wire is selected when every point of it lies inside (what copy takes).
 * Of the other wires, each straight piece is caught when either end lies inside, as in Digital,
 * or when the box crosses it, so a small box dragged across one piece picks out just that piece.
 * @returns {{ wholeWires: number[], segments: Array<{wireId, a, b}> }} segments of the other wires
 */
export function wiresInRect(wires, junctions, min, max) {
  const inside = p => min.x <= p.x && p.x <= max.x && min.y <= p.y && p.y <= max.y
  // Pieces are horizontal or vertical, so the box crosses one when their extents overlap.
  const crosses = ({ a, b }) =>
    Math.min(a.x, b.x) <= max.x &&
    Math.max(a.x, b.x) >= min.x &&
    Math.min(a.y, b.y) <= max.y &&
    Math.max(a.y, b.y) >= min.y
  const wholeWires = []
  wires.forEach((w, i) => {
    if (w?.points?.length && w.points.every(inside)) wholeWires.push(i)
  })
  const whole = new Set(wholeWires)
  const segments = digitalSegments(wires, junctions)
    .filter(s => !whole.has(s.wireIndex) && (inside(s.a) || inside(s.b) || crosses(s)))
    .map(({ wireId, a, b }) => ({ wireId, a, b, aIn: inside(a), bIn: inside(b) }))
  return { wholeWires, segments }
}
