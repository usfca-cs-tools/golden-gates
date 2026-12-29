import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { useWireController } from '@/composables/useWireController'
import { applyWireEdit, deleteWireSegments } from '@/utils/digitalWiring'
import { GRID_SIZE } from '@/utils/constants'

// Golden Gates wiring with partly deleted wires: a wire drawn from a pin to a wire (Alt-click), or
// from a wire (Alt-click) to a pin or another wire, joins up what a deleted piece left behind.
//
// Input B at (0,0) has its output pin at (1,0); output R at (10,0) and S at (10,4) have their
// input pins at their own positions.
const P = (x, y) => ({ x, y })
const px = (x, y) => ({ x: x * GRID_SIZE, y: y * GRID_SIZE }) // a click, in pixels
const xy = w => w.points.map(p => [p.x, p.y])
const wire = (id, pts) => ({
  id,
  points: pts.map(([x, y]) => P(x, y)),
  startConnection: { pos: P(...pts[0]), portType: 'output' },
  endConnection: { pos: P(...pts.at(-1)), portType: 'input' }
})

function setup(wireList, junctions = []) {
  const components = ref([
    { id: 'B', type: 'input', x: 0, y: 0, props: {} },
    { id: 'R', type: 'output', x: 10, y: 0, props: {} },
    { id: 'S', type: 'output', x: 10, y: 4, props: {} }
  ])
  const wires = ref(wireList)
  const wireJunctions = ref(junctions)
  let edits = 0
  const wc = useWireController(components, 20, {
    wires,
    wireJunctions,
    applyEdit: edit => {
      edits++
      applyWireEdit(wires.value, wireJunctions.value, edit)
    }
  })
  return { wc, wires, wireJunctions, edits: () => edits }
}

// B -> R, with the piece from (3,0) to (6,0) deleted: a head stub on B and a tail stub on R.
function cutWire() {
  const wires = [
    wire('w', [
      [1, 0],
      [10, 0]
    ])
  ]
  const junctions = []
  let n = 0
  deleteWireSegments(wires, junctions, [{ wireId: 'w', a: P(3, 0), b: P(6, 0) }], () => `cut${n++}`)
  return { wires, junctions }
}

describe('connecting partly deleted wires (Golden Gates wiring)', () => {
  it('the delete leaves a head stub on B and a tail stub on R', () => {
    const { wires } = cutWire()
    expect(wires.map(xy)).toEqual([
      [
        [1, 0],
        [3, 0]
      ],
      [
        [6, 0],
        [10, 0]
      ]
    ])
  })

  it("from B, Alt-clicking the tail stub's loose end makes one wire again", () => {
    const { wires: list } = cutWire()
    const { wc, wires, wireJunctions, edits } = setup([list[1]])
    wc.startWireDrawing('B', 0, 'output')
    wc.completeWireAtJunction(0, P(6, 0))
    expect(wires.value.map(xy)).toEqual([
      [
        [1, 0],
        [10, 0]
      ]
    ])
    expect(wireJunctions.value).toEqual([])
    expect(edits()).toBe(1)
    expect(wc.drawingWire.value).toBe(false)
  })

  it("Alt-clicking the tail stub's loose end, then B, also makes one wire, running B to R", () => {
    const { wires: list } = cutWire()
    const { wc, wires, wireJunctions } = setup([list[1]])
    wc.startWireFromJunction(0, P(6, 0))
    wc.completeWire('B', 0, 'output')
    expect(wires.value.map(xy)).toEqual([
      [
        [1, 0],
        [10, 0]
      ]
    ])
    expect(wires.value[0].startConnection.pos).toEqual(P(1, 0))
    expect(wires.value[0].endConnection.pos).toEqual(P(10, 0))
    expect(wireJunctions.value).toEqual([])
  })

  it("Alt-clicking one stub's loose end, then the other's, joins them into one wire", () => {
    const { wires: list } = cutWire()
    const { wc, wires, wireJunctions } = setup(list)
    wc.startWireFromJunction(0, P(3, 0))
    wc.completeWireAtJunction(1, P(6, 0))
    expect(wires.value.map(xy)).toEqual([
      [
        [1, 0],
        [10, 0]
      ]
    ])
    expect(wireJunctions.value).toEqual([])
  })

  it("B's head stub can be carried on to another pin from its loose end", () => {
    const { wires: list } = cutWire()
    const { wc, wires, wireJunctions } = setup([list[0]])
    wc.startWireFromJunction(0, P(3, 0))
    wc.addWireWaypoint(px(3, 4)) // a corner below
    wc.completeWire('S', 0, 'input')
    expect(wires.value.map(xy)).toEqual([
      [
        [1, 0],
        [3, 0],
        [3, 4],
        [10, 4]
      ]
    ])
    expect(wireJunctions.value).toEqual([])
  })

  it('from B, Alt-clicking the middle of a sourceless wire taps it with a dot', () => {
    const tail = wire('t', [
      [8, 3],
      [8, 0],
      [10, 0]
    ])
    const { wc, wires, wireJunctions } = setup([tail])
    wc.startWireDrawing('B', 0, 'output')
    wc.addWireWaypoint(px(4, 2))
    wc.completeWireAtJunction(0, P(8, 2))
    expect(wires.value).toHaveLength(2)
    const added = wires.value[1]
    expect(added.points[0]).toEqual(P(1, 0))
    expect(added.points.at(-1)).toEqual(P(8, 2))
    expect(wireJunctions.value).toEqual([
      { pos: P(8, 2), sourceWireIndex: 0, connectedWireId: added.id }
    ])
  })

  it('Alt-clicking the middle of a sourceless wire, then B, runs the new wire from B', () => {
    const tail = wire('t', [
      [8, 3],
      [8, 0],
      [10, 0]
    ])
    const { wc, wires, wireJunctions } = setup([tail])
    wc.startWireFromJunction(0, P(8, 2))
    wc.completeWire('B', 0, 'output')
    expect(wires.value).toHaveLength(2)
    const added = wires.value[1]
    expect(added.points[0]).toEqual(P(1, 0))
    expect(added.points.at(-1)).toEqual(P(8, 2))
    expect(added.startConnection.pos).toEqual(P(1, 0))
    expect(wireJunctions.value.map(j => j.pos)).toEqual([P(8, 2)])
  })

  it('connects only where it starts and ends, not where its route touches another wire', () => {
    const { wires: list } = cutWire()
    const other = wire('x', [
      [5, 6],
      [5, 2]
    ])
    const { wc, wires, wireJunctions } = setup([list[0], other])
    wc.startWireFromJunction(0, P(3, 0))
    wc.addWireWaypoint(px(5, 4)) // the corner (5,4) lands on x, and the leg runs along it
    wc.completeWire('S', 0, 'input')
    expect(wireJunctions.value).toEqual([])
    expect(wires.value.map(xy)).toEqual([
      [
        [5, 6],
        [5, 2]
      ],
      [
        [1, 0],
        [5, 0],
        [5, 4],
        [10, 4]
      ]
    ])
  })

  it('a wire cannot be joined to itself', () => {
    const { wires: list } = cutWire()
    const { wc, wires } = setup([list[1]])
    wc.startWireFromJunction(0, P(6, 0))
    wc.completeWireAtJunction(0, P(8, 0))
    expect(wires.value.map(xy)).toEqual([
      [
        [6, 0],
        [10, 0]
      ]
    ])
    expect(wc.drawingWire.value).toBe(false)
  })
})

describe("Golden Gates' own branches are unchanged", () => {
  it('from an input pin, Alt-clicking a wire branches off its source as before', () => {
    const trunk = wire('w', [
      [1, 0],
      [10, 0]
    ])
    const { wc, wires, wireJunctions, edits } = setup([trunk])
    wc.startWireDrawing('S', 0, 'input')
    wc.addWireWaypoint(px(5, 4))
    wc.completeWireAtJunction(0, P(5, 0))
    expect(edits()).toBe(0)
    expect(wires.value).toHaveLength(2)
    expect(wires.value[1].startConnection.pos).toEqual(P(1, 0)) // the trunk's source pin
    expect(wires.value[1].points.at(-1)).toEqual(P(10, 4))
    expect(wireJunctions.value).toEqual([
      { pos: P(5, 0), sourceWireIndex: 0, connectedWireId: wires.value[1].id }
    ])
  })

  it('Alt-clicking a driven wire, then an input pin, branches as before', () => {
    const trunk = wire('w', [
      [1, 0],
      [10, 0]
    ])
    const { wc, wires, wireJunctions, edits } = setup([trunk])
    wc.startWireFromJunction(0, P(5, 0))
    wc.completeWire('S', 0, 'input')
    expect(edits()).toBe(0)
    expect(wires.value).toHaveLength(2)
    expect(wires.value[1].startConnection.pos).toEqual(P(1, 0))
    expect(wires.value[1].points[0]).toEqual(P(5, 0))
    expect(wireJunctions.value.map(j => j.pos)).toEqual([P(5, 0)])
  })
})
