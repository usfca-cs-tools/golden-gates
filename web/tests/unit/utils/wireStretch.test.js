import { describe, it, expect } from 'vitest'
import { planStretch, shiftSegment, pieceNear } from '@/utils/wireStretch'
import { wiresInRect } from '@/utils/digitalWiring'

const P = (x, y) => ({ x, y })
const wire = (id, pts) => ({
  id,
  points: pts.map(([x, y]) => P(x, y)),
  startConnection: { pos: P(...pts[0]), portType: 'output' },
  endConnection: { pos: P(...pts.at(-1)), portType: 'input' }
})
const xy = w => w.points.map(p => [p.x, p.y])

// The layout from the report: input B's pin at (0,4), a jog at x=4, the mux input at (10,0).
const jog = () =>
  wire('bw', [
    [0, 4],
    [4, 4],
    [4, 0],
    [10, 0]
  ])
const pins = [
  { id: 'B:0', componentId: 'B', pos: P(0, 4) },
  { id: 'M:0', componentId: 'M', pos: P(10, 0) }
]
// Plan a stretch for what a box from min to max catches.
function plan(wires, min, max, extra = {}) {
  const junctions = extra.junctions || []
  const caught = wiresInRect(wires, junctions, min, max)
  return planStretch({
    wires,
    junctions,
    pins: extra.pins || pins,
    segments: caught.segments,
    wholeWires: caught.wholeWires,
    movingComponentIds: extra.movingComponentIds || []
  })
}

describe('stretching a jog between two components', () => {
  const boxJog = wires => plan(wires, P(3.5, -0.5), P(4.5, 4.5))

  it('moves the jog sideways and stretches the legs to the pins', () => {
    const wires = [jog()]
    const p = boxJog(wires)
    expect(p.lockY).toBe(true)
    expect(p.lockX).toBe(false)
    const d = p.resolve(P(3, 0))
    expect(d).toEqual(P(3, 0))
    const moved = p.at(d).wires[0]
    expect(xy(moved)).toEqual([
      [0, 4],
      [7, 4],
      [7, 0],
      [10, 0]
    ])
    expect(moved.startConnection.pos).toEqual(P(0, 4))
    expect(moved.endConnection.pos).toEqual(P(10, 0))
  })

  it('ignores the up-and-down part of a diagonal drag', () => {
    expect(boxJog([jog()]).resolve(P(2, 5))).toEqual(P(2, 0))
  })

  it('stops one step short of the far pin however far it is dragged right', () => {
    const p = boxJog([jog()])
    for (const far of [6, 7, 50, 1000]) expect(p.resolve(P(far, 0))).toEqual(P(5, 0))
    expect(xy(p.at(P(5, 0)).wires[0])[1]).toEqual([9, 4])
  })

  it('stops one step short of the near pin however far it is dragged left', () => {
    const p = boxJog([jog()])
    for (const far of [-4, -5, -50, -1000]) expect(p.resolve(P(far, 0))).toEqual(P(-3, 0))
    expect(xy(p.at(P(-3, 0)).wires[0])[1]).toEqual([1, 4])
  })

  it('keeps the ends on the pins when the box also encloses a pin', () => {
    const p = plan([jog()], P(-0.5, -0.5), P(4.5, 4.5))
    const d = p.resolve(P(2, 0))
    expect(d).toEqual(P(2, 0))
    expect(xy(p.at(d).wires[0])).toEqual([
      [0, 4],
      [6, 4],
      [6, 0],
      [10, 0]
    ])
  })

  it('a box across the jog (no end inside) moves it too', () => {
    const p = plan([jog()], P(3.5, 1.5), P(4.5, 2.5))
    expect(p.resolve(P(-2, 0))).toEqual(P(-2, 0))
    expect(xy(p.at(P(-2, 0)).wires[0])[2]).toEqual([2, 0])
  })

  it('does not move a corner whose two legs run to fixed points in different directions', () => {
    const p = plan([jog()], P(3.5, 3.5), P(4.5, 4.5)) // just the (4,4) corner
    expect(p.lockX && p.lockY).toBe(true)
    expect(p.resolve(P(3, 2))).toEqual(P(0, 0))
  })
})

describe('stretching keeps connections exactly as they were', () => {
  it('holds the jog short of another wire in its way', () => {
    const other = wire('other', [
      [6, 1],
      [6, 3]
    ])
    const p = plan([jog(), other], P(3.5, -0.5), P(4.5, 4.5))
    expect(p.valid(P(2, 0))).toBe(false) // would lie on top of "other"
    expect(p.resolve(P(2, 0))).toEqual(P(1, 0)) // backs off to the nearest allowed spot
    expect(p.resolve(P(3, 0))).toEqual(P(1, 0)) // won't jump across it either
    expect(p.valid(P(3, 0))).toBe(true) // even though the spot beyond is clear
  })

  it('will not run the jog across a pin', () => {
    const extra = [...pins, { id: 'C:0', componentId: 'C', pos: P(7, 2) }]
    const p = plan([jog()], P(3.5, -0.5), P(4.5, 4.5), { pins: extra })
    expect(p.valid(P(3, 0))).toBe(false)
    expect(p.resolve(P(3, 0))).toEqual(P(2, 0))
  })

  it('a wire tapping the jog slides along with it and stays connected', () => {
    const tap = wire('tap', [
      [4, 2],
      [-3, 2]
    ])
    const junctions = [{ pos: P(4, 2), sourceWireIndex: 0, connectedWireId: 'tap' }]
    const p = plan([jog(), tap], P(3.5, -0.5), P(4.5, 4.5), { junctions })
    const d = p.resolve(P(3, 0))
    expect(d).toEqual(P(3, 0))
    const g = p.at(d)
    expect(xy(g.wires[1])).toEqual([
      [7, 2],
      [-3, 2]
    ])
    expect(g.junctions[0].pos).toEqual(P(7, 2))
  })
})

describe('moving components with the selection', () => {
  it('moves a selected component and the wire end on its pin together', () => {
    const p = plan([jog()], P(-1, -0.5), P(4.5, 4.5), { movingComponentIds: ['B'] })
    const d = p.resolve(P(2, 0))
    expect(d).toEqual(P(2, 0))
    const g = p.at(d)
    expect(xy(g.wires[0])).toEqual([
      [2, 4],
      [6, 4],
      [6, 0],
      [10, 0]
    ])
    expect(g.wires[0].startConnection.pos).toEqual(P(2, 4))
    expect(g.pins.find(q => q.id === 'B:0').pos).toEqual(P(2, 4))
  })
})

describe('helpers', () => {
  it('shiftSegment moves only the ends the plan moves', () => {
    const p = plan([jog()], P(3.5, -0.5), P(4.5, 4.5))
    expect(shiftSegment(p, { wireId: 'bw', a: P(0, 4), b: P(4, 4) }, P(2, 0))).toEqual({
      wireId: 'bw',
      a: P(0, 4),
      b: P(6, 4)
    })
  })

  it('pieceNear finds a caught piece within half a cell', () => {
    const segs = [{ wireId: 'bw', a: P(4, 0), b: P(4, 4) }]
    expect(pieceNear(segs, P(4.3, 2))).toBe(segs[0])
    expect(pieceNear(segs, P(5, 2))).toBeUndefined()
  })

  it('returns null when nothing is selected', () => {
    expect(planStretch({ wires: [jog()], pins, segments: [] })).toBeNull()
  })
})

// Found by adversarial testing: contacts are checked by place, not just by which wires touch.
describe('contacts are kept by place', () => {
  it('a jog may not come to lie along another wire', () => {
    // Two nested jogs: w2 at x=5, w3 at x=4; dragging w3's jog right would lie on w2's.
    const w2 = wire('w2', [
      [0, 6],
      [5, 6],
      [5, 1],
      [10, 1]
    ])
    const p = plan([jog(), w2], P(3.5, -0.5), P(4.5, 4.5), {
      pins: [
        ...pins,
        { id: 'X:0', componentId: 'X', pos: P(0, 6) },
        { id: 'Y:0', componentId: 'Y', pos: P(10, 1) }
      ]
    })
    expect(p.valid(P(1, 0))).toBe(false)
    expect(p.resolve(P(3, 0))).toEqual(P(0, 0))
  })

  it('a free end may not land on a wire it already touches elsewhere', () => {
    const trunk = wire('trunk', [
      [0, 0],
      [20, 0]
    ])
    const branch = wire('br', [
      [5, 0],
      [5, 6],
      [12, 6],
      [12, 3]
    ]) // T on the trunk at (5,0); free end at (12,3)
    const p = plan([trunk, branch], P(11.5, 2.5), P(12.5, 3.5), {
      pins: [
        { id: 'S:0', componentId: 'S', pos: P(0, 0) },
        { id: 'T:0', componentId: 'T', pos: P(20, 0) }
      ]
    })
    expect(p.resolve(P(0, -5))).toEqual(P(0, -2)) // stops one step below the trunk
  })

  it('a free end may not land on its own wire', () => {
    const w = wire('self', [
      [0, 0],
      [14, 0],
      [14, 5],
      [9, 5],
      [9, 2]
    ])
    const p = plan([w], P(8.5, 1.5), P(9.5, 2.5), {
      pins: [{ id: 'S:0', componentId: 'S', pos: P(0, 0) }]
    })
    expect(p.resolve(P(0, -5))).toEqual(P(0, -1))
  })

  it('a corner may not come to rest on another wire', () => {
    const other = wire('o', [
      [7, -3],
      [7, 2]
    ]) // its end (7,2) isn't touched; the jog's corner (7,0) would sit on its leg
    const p = plan([jog(), other], P(3.5, -0.5), P(4.5, 4.5))
    expect(p.valid(P(3, 0))).toBe(false)
  })
})
