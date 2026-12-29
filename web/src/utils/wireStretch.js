// Stretch-moving part of the wiring (either wiring mode): drag what a selection rectangle caught,
// and the wires running out of the selection stretch to follow, staying connected.
//
// Every point the rectangle enclosed moves with the mouse; a wire piece the rectangle only
// crossed moves bodily (both its ends). Selected components move too, with their pins. A pin of a
// component that is NOT moving never moves, so wires stay on it. Then each straight piece is:
//   - translated, when both its ends move;
//   - stretched, when one end moves and the other stays: it keeps its direction, so a horizontal
//     piece only allows sideways movement and a vertical one only up-and-down, and it may shrink
//     to one grid step but never collapse or flip past its fixed end (that is the bound that
//     keeps a dragged junction between the components it joins);
//   - left alone otherwise.
// A move is allowed only if it keeps exactly the same contacts: no wire end, corner or leg leaves
// a wire or pin it touched, and none lands on (or lies along) a new one. The selection moves one
// grid step at a time, so it stops short of anything in its way instead of jumping across it.
//
// Pure functions on grid-unit points; no Vue.

import { posKey, digitalSegments } from './digitalWiring'
import { pointOnPolyline } from './orthogonalRouting'

const EPS = 1e-6
const samePoint = (a, b) => !!a && !!b && posKey(a) === posKey(b)
const ends = w => [w.points[0], w.points[w.points.length - 1]]

/**
 * Plan a stretch-move of a selection.
 * @param {Object} args
 * @param {Array} args.wires circuit wires ({id, points, startConnection, endConnection})
 * @param {Array} args.junctions circuit junction records ({pos, ...})
 * @param {Array} args.pins every component pin: {id, componentId, pos}
 * @param {Array} args.segments caught wire pieces {wireId, a, b, aIn?, bIn?}
 * @param {number[]} [args.wholeWires] indices of wires selected whole
 * @param {Set<string>|string[]} [args.movingComponentIds] selected components
 * @returns {Object|null} plan (see below), or null when nothing would move
 */
export function planStretch({
  wires: liveWires,
  junctions: liveJunctions = [],
  pins: livePins = [],
  segments = [],
  wholeWires = [],
  movingComponentIds = []
}) {
  // Work on a copy of the geometry as it is now: the caller moves the live objects while dragging.
  const copyPos = p => (p ? { x: p.x, y: p.y } : p)
  const copyConn = c => (c ? { ...c, pos: copyPos(c.pos) } : c)
  const wires = liveWires.map(w => ({
    ...w,
    points: (w.points || []).map(copyPos),
    startConnection: copyConn(w.startConnection),
    endConnection: copyConn(w.endConnection)
  }))
  const junctions = liveJunctions.map(j => ({ ...j, pos: copyPos(j.pos) }))
  const pins = livePins.map(pin => ({ ...pin, pos: copyPos(pin.pos) }))
  const movingComps = new Set(movingComponentIds)
  const moving = new Set()
  for (const s of segments) {
    const aIn = s.aIn ?? true
    const bIn = s.bIn ?? true
    if (!aIn && !bIn) {
      // Only crossed by the rectangle: the piece moves bodily.
      moving.add(posKey(s.a))
      moving.add(posKey(s.b))
    } else {
      if (aIn) moving.add(posKey(s.a))
      if (bIn) moving.add(posKey(s.b))
    }
  }
  for (const i of wholeWires) for (const p of wires[i]?.points || []) moving.add(posKey(p))
  for (const pin of pins) if (movingComps.has(pin.componentId)) moving.add(posKey(pin.pos))
  // Wires stay on the pins of components that are not moving.
  for (const pin of pins) if (!movingComps.has(pin.componentId)) moving.delete(posKey(pin.pos))
  if (moving.size === 0 && movingComps.size === 0) return null

  // Bounds from the stretched pieces.
  let lockX = false
  let lockY = false
  let dxMin = -Infinity
  let dxMax = Infinity
  let dyMin = -Infinity
  let dyMax = Infinity
  for (const piece of digitalSegments(wires, junctions)) {
    const am = moving.has(posKey(piece.a))
    const bm = moving.has(posKey(piece.b))
    if (am === bm) continue
    const m = am ? piece.a : piece.b
    const f = am ? piece.b : piece.a
    const horizontal = Math.abs(m.y - f.y) < EPS
    const vertical = Math.abs(m.x - f.x) < EPS
    if (horizontal && !vertical) {
      lockY = true
      const len = Math.abs(f.x - m.x)
      const min = Math.min(1, len)
      if (f.x > m.x) dxMax = Math.min(dxMax, Math.floor(f.x - m.x - min + EPS))
      else dxMin = Math.max(dxMin, Math.ceil(f.x - m.x + min - EPS))
    } else if (vertical && !horizontal) {
      lockX = true
      const len = Math.abs(f.y - m.y)
      const min = Math.min(1, len)
      if (f.y > m.y) dyMax = Math.min(dyMax, Math.floor(f.y - m.y - min + EPS))
      else dyMin = Math.max(dyMin, Math.ceil(f.y - m.y + min - EPS))
    } else {
      // A slanted piece (or a zero-length one) can't stretch and stay straight: hold still.
      lockX = true
      lockY = true
    }
  }

  // Only wires with a moving point, and pins of moving components, can gain or lose contacts.
  const touches = w =>
    w.points.some(p => moving.has(posKey(p))) ||
    [w.startConnection?.pos, w.endConnection?.pos].some(p => p && moving.has(posKey(p)))
  const changed = new Set(wires.flatMap((w, i) => (w?.points?.length && touches(w) ? [i] : [])))
  const before = contacts(wires, pins, changed, movingComps)

  const shiftPoint = (p, d) =>
    moving.has(posKey(p)) ? { x: p.x + d.x, y: p.y + d.y } : { x: p.x, y: p.y }
  const shiftConn = (c, d) => (c?.pos ? { ...c, pos: shiftPoint(c.pos, d) } : c)

  /** Geometry with the selection moved by d (grid units). */
  function at(d) {
    return {
      wires: wires.map(w => ({
        ...w,
        points: w.points.map(p => shiftPoint(p, d)),
        startConnection: shiftConn(w.startConnection, d),
        endConnection: shiftConn(w.endConnection, d)
      })),
      junctions: junctions.map(j => ({ ...j, pos: shiftPoint(j.pos, d) })),
      pins: pins.map(pin =>
        movingComps.has(pin.componentId)
          ? { ...pin, pos: { x: pin.pos.x + d.x, y: pin.pos.y + d.y } }
          : pin
      )
    }
  }

  /** The requested move limited to the axes and bounds the stretched pieces allow. */
  function clamp(d) {
    const fit = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)))
    return {
      x: lockX ? 0 : fit(d.x, dxMin, dxMax),
      y: lockY ? 0 : fit(d.y, dyMin, dyMax)
    }
  }

  /** Whether moving by d keeps every wire straight-legged and every connection as it was. */
  function valid(d) {
    if (d.x === 0 && d.y === 0) return true
    const g = at(d)
    for (const i of changed) if (foldsBack(g.wires[i].points)) return false
    const after = contacts(g.wires, g.pins, changed, movingComps)
    if (after.size !== before.size) return false
    for (const c of after) if (!before.has(c)) return false
    return true
  }

  /**
   * The move to show for a requested d: d clamped, then walked to one grid step at a time from
   * `from` (the move shown now), stopping before the first step that would change a contact.
   * So a leg is held short of a wire or pin in its way rather than jumping across it.
   */
  function resolve(d, from = { x: 0, y: 0 }) {
    const target = clamp(d)
    const steps = Math.max(Math.abs(target.x - from.x), Math.abs(target.y - from.y))
    let last = valid(from) ? from : { x: 0, y: 0 }
    for (let k = 1; k <= steps; k++) {
      const c = {
        x: Math.round(from.x + ((target.x - from.x) * k) / steps),
        y: Math.round(from.y + ((target.y - from.y) * k) / steps)
      }
      if (!valid(c)) break
      last = c
    }
    return last
  }

  return { moving, movingComponentIds: movingComps, lockX, lockY, at, clamp, valid, resolve }
}

// Where wires touch other wires and pins: the contacts a move must keep. Recorded by place, not
// just by which wires touch, so a free end that lands on a wire it already touches elsewhere
// still counts as new. A wire touching itself, a corner lying on a wire, legs lying over one
// another and a pin a wire merely passes over are recorded too: none of them may appear or
// disappear. Only contacts that can change are listed: those of the `changed` wires (indices)
// and of the pins of moving components.
function contacts(wires, pins, changed, movingComps) {
  const out = new Set()
  const legsOf = w => w.points.slice(1).map((b, k) => [w.points[k], b])
  const onLegs = (legs, p) => legs.some(([a, b]) => pointOnPolyline([a, b], p))
  // x's ends and corners on y (y may be x itself, skipping the legs that meet at that point)
  const touchesOf = (x, y) => {
    const xl = legsOf(x)
    const yl = legsOf(y)
    const self = x === y
    const n = x.points.length
    x.points.forEach((p, k) => {
      const legs = self ? yl.filter((_, j) => j !== k - 1 && j !== k) : yl
      if (!onLegs(legs, p)) return
      const where = k === 0 ? 'start' : k === n - 1 ? 'end' : 'corner'
      out.add(`${x.id}.${where === 'corner' ? `c${k}` : where}>${y.id}`)
    })
    xl.forEach((l, k) => {
      yl.forEach((m, j) => {
        if (self && Math.abs(j - k) <= 1) return
        if (overlap(l, m)) out.add(self ? `${x.id}=self` : `${x.id}=${y.id}`)
      })
    })
  }
  for (const i of changed) {
    const x = wires[i]
    wires.forEach((y, j) => {
      if (!y?.points?.length) return
      touchesOf(x, y)
      if (j !== i) touchesOf(y, x)
    })
  }
  wires.forEach((x, i) => {
    if (!x?.points?.length) return
    const xe = ends(x)
    for (const pin of pins) {
      if (!changed.has(i) && !movingComps.has(pin.componentId)) continue
      if (
        xe.some(p => samePoint(p, pin.pos)) ||
        samePoint(x.startConnection?.pos, pin.pos) ||
        samePoint(x.endConnection?.pos, pin.pos)
      ) {
        out.add(`${x.id}@${pin.id}`)
      } else if (pointOnPolyline(x.points, pin.pos)) {
        out.add(`${x.id}~${pin.id}`)
      }
    }
  })
  return out
}

// Two straight legs lying along the same line over a stretch of positive length.
function overlap([a, b], [c, d]) {
  const flat = (p, q) => Math.abs(p.y - q.y) < EPS
  const upright = (p, q) => Math.abs(p.x - q.x) < EPS
  const shared = (lo1, hi1, lo2, hi2) => Math.min(hi1, hi2) - Math.max(lo1, lo2) > EPS
  if (flat(a, b) && flat(c, d) && Math.abs(a.y - c.y) < EPS) {
    return shared(Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(c.x, d.x), Math.max(c.x, d.x))
  }
  if (upright(a, b) && upright(c, d) && Math.abs(a.x - c.x) < EPS) {
    return shared(Math.min(a.y, b.y), Math.max(a.y, b.y), Math.min(c.y, d.y), Math.max(c.y, d.y))
  }
  return false
}

// A leg of zero length, or a corner where the wire doubles back over itself.
function foldsBack(points) {
  for (let i = 1; i < points.length; i++) {
    if (samePoint(points[i - 1], points[i])) return true
    if (i < points.length - 1) {
      const a = points[i - 1]
      const b = points[i]
      const c = points[i + 1]
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
      const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)
      if (Math.abs(cross) < EPS && dot < 0) return true
    }
  }
  return false
}

/** Move a caught piece the way a plan moves its ends (for the highlight). */
export function shiftSegment(plan, seg, d) {
  const s = p => (plan.moving.has(posKey(p)) ? { x: p.x + d.x, y: p.y + d.y } : { ...p })
  return { ...seg, a: s(seg.a), b: s(seg.b) }
}

/** A point within `radius` grid cells of a caught piece. */
export function pieceNear(segments, p, radius = 0.5) {
  return (segments || []).find(s => {
    const minX = Math.min(s.a.x, s.b.x) - radius
    const maxX = Math.max(s.a.x, s.b.x) + radius
    const minY = Math.min(s.a.y, s.b.y) - radius
    const maxY = Math.max(s.a.y, s.b.y) + radius
    return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY
  })
}
