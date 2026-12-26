import { describe, it, expect } from 'vitest'
import {
  cleanPolyline,
  nearestPort,
  posKey,
  buildPortIndex,
  findWireAt,
  commitDigitalWire,
  applyWireEdit,
  recomputeJunctionSources
} from '@/utils/digitalWiring'

const P = (x, y) => ({ x, y })
const wire = (id, points, start = 'output', end = 'input') => ({
  id,
  points,
  startConnection: { pos: { ...points[0] }, portType: start },
  endConnection: { pos: { ...points[points.length - 1] }, portType: end }
})

// An output port at (0,0) and an input port at (10,4)
const ports = new Map([
  [posKey(P(0, 0)), 'output'],
  [posKey(P(10, 4)), 'input']
])

function commit(wires, junctions, points, newId = 'wire_new') {
  return commitDigitalWire({ wires, junctions, points, ports, newId })
}

describe('posKey / findWireAt', () => {
  it('keys coordinates so 1 and 1.0 match', () => {
    expect(posKey(P(1, 2))).toBe(posKey({ x: 1.0, y: 2.0 }))
  })

  it('reports which end of a wire a point is at, or null mid-path', () => {
    const wires = [wire('a', [P(0, 0), P(5, 0), P(5, 3)])]
    expect(findWireAt(wires, P(0, 0))).toEqual({ index: 0, atEnd: 'start' })
    expect(findWireAt(wires, P(5, 3))).toEqual({ index: 0, atEnd: 'end' })
    expect(findWireAt(wires, P(3, 0))).toEqual({ index: 0, atEnd: null })
    expect(findWireAt(wires, P(9, 9))).toBeNull()
  })
})

describe('buildPortIndex', () => {
  it('maps absolute port coordinates to their direction', () => {
    const components = [{ id: 'and1', type: 'and-gate', x: 10, y: 5, props: {} }]
    const index = buildPortIndex(components, null)
    expect(index.size).toBeGreaterThan(0)
    expect([...index.values()]).toContain('input')
    expect([...index.values()]).toContain('output')
  })

  it('skips unknown component types', () => {
    expect(buildPortIndex([{ id: 'x', type: 'nope', x: 0, y: 0, props: {} }], null).size).toBe(0)
  })
})

describe('commitDigitalWire', () => {
  it('returns null for a zero-length commit', () => {
    expect(commit([], [], [P(3, 3), P(3, 3)])).toBeNull()
  })

  it('creates a dangling wire between two free points', () => {
    const edit = commit([], [], [P(2, 2), P(6, 2)])
    expect(edit.removeIds).toEqual([])
    expect(edit.addJunctions).toEqual([])
    expect(edit.wire.id).toBe('wire_new')
    expect(edit.wire.points).toEqual([P(2, 2), P(6, 2)])
    expect(edit.wire.startConnection).toEqual({ pos: P(2, 2), portType: 'output' })
    expect(edit.wire.endConnection).toEqual({ pos: P(6, 2), portType: 'input' })
  })

  it('collapses collinear points from the L route', () => {
    const edit = commit([], [], [P(0, 0), P(3, 0), P(6, 0)])
    expect(edit.wire.points).toEqual([P(0, 0), P(6, 0)])
  })

  it('continuing from a dangling end merges both legs into one wire', () => {
    const first = wire('w1', [P(0, 0), P(6, 0)]) // from the output port, free end at (6,0)
    const edit = commit([first], [], [P(6, 0), P(6, 4), P(10, 4)])
    expect(edit.removeIds).toEqual(['w1'])
    expect(edit.wire.points).toEqual([P(0, 0), P(6, 0), P(6, 4), P(10, 4)])
    expect(edit.wire.startConnection.pos).toEqual(P(0, 0))
    expect(edit.wire.endConnection.pos).toEqual(P(10, 4))
  })

  it('merges a straight continuation without leaving a redundant vertex', () => {
    const first = wire('w1', [P(0, 0), P(3, 0)])
    const edit = commit([first], [], [P(3, 0), P(6, 0)])
    expect(edit.wire.points).toEqual([P(0, 0), P(6, 0)])
  })

  it('merges when the dangling wire is stored the other way round', () => {
    // free end is the wire's START this time
    const first = wire('w1', [P(6, 0), P(0, 0)])
    const edit = commit([first], [], [P(6, 0), P(6, 4)])
    expect(edit.removeIds).toEqual(['w1'])
    expect(edit.wire.points[0]).toEqual(P(0, 0))
    expect(edit.wire.points[edit.wire.points.length - 1]).toEqual(P(6, 4))
  })

  it('orients a wire drawn from an input port so the output end is the start', () => {
    const edit = commit([], [], [P(10, 4), P(0, 4), P(0, 0)])
    expect(edit.wire.startConnection.pos).toEqual(P(0, 0))
    expect(edit.wire.endConnection.pos).toEqual(P(10, 4))
    expect(edit.wire.points[0]).toEqual(P(0, 0))
  })

  it('bridges two dangling wires into one', () => {
    const a = wire('a', [P(0, 0), P(3, 0)])
    const b = wire('b', [P(7, 4), P(10, 4)])
    const edit = commit([a, b], [], [P(3, 0), P(7, 0), P(7, 4)])
    expect(edit.removeIds.sort()).toEqual(['a', 'b'])
    expect(edit.wire.points).toEqual([P(0, 0), P(7, 0), P(7, 4), P(10, 4)])
  })

  it('ending mid-way along another wire adds a junction instead of merging', () => {
    const trunk = wire('t', [P(0, 0), P(10, 0)])
    const edit = commit([trunk], [], [P(5, 6), P(5, 0)])
    expect(edit.removeIds).toEqual([])
    expect(edit.addJunctions).toEqual([
      { pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'wire_new' }
    ])
  })

  it('starting on a vertex in the middle of a wire adds a junction', () => {
    const trunk = wire('t', [P(0, 0), P(5, 0), P(5, 5)])
    const edit = commit([trunk], [], [P(5, 0), P(9, 0)])
    expect(edit.removeIds).toEqual([])
    expect(edit.addJunctions).toHaveLength(1)
    expect(edit.addJunctions[0].pos).toEqual(P(5, 0))
  })

  it('a free point where two wires already end becomes a dotted node, no merge', () => {
    const a = wire('a', [P(0, 0), P(4, 0)])
    const b = wire('b', [P(4, 0), P(4, 4)])
    const edit = commit([a, b], [], [P(4, 0), P(8, 0)])
    expect(edit.removeIds).toEqual([])
    expect(edit.addJunctions.map(j => j.pos)).toEqual([P(4, 0)])
  })

  it('does not merge into a junction branch at its dot (keeps Golden Gates branches intact)', () => {
    const trunk = wire('t', [P(0, 0), P(10, 0)])
    const branch = wire('br', [P(5, 0), P(5, 4)])
    const junctions = [{ pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'br' }]
    const edit = commit([trunk, branch], junctions, [P(5, 0), P(5, -4)])
    expect(edit.removeIds).toEqual([])
    expect(edit.addJunctions).toEqual([]) // the dot is already there
  })

  it('does not add a second junction where one already is', () => {
    const trunk = wire('t', [P(0, 0), P(10, 0)])
    const existing = [{ pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'other' }]
    const edit = commit([trunk], existing, [P(5, 6), P(5, 0)])
    expect(edit.addJunctions).toEqual([])
  })

  it('does not merge a wire with itself when both ends land on the same dangling wire', () => {
    const a = wire('a', [P(2, 2), P(6, 2)])
    const edit = commit([a], [], [P(2, 2), P(2, 5), P(6, 5), P(6, 2)])
    expect(edit.removeIds).toEqual([])
    expect(edit.wire.points[0]).toEqual(P(2, 2))
  })

  it('never merges at a port, even if another wire ends there (fan-out)', () => {
    const a = wire('a', [P(0, 0), P(0, 5)])
    const edit = commit([a], [], [P(0, 0), P(4, 0)])
    expect(edit.removeIds).toEqual([])
    expect(edit.addJunctions).toEqual([])
  })

  it('connects an existing dangling end that the new wire passes over', () => {
    const stub = wire('s', [P(5, 5), P(5, 0)]) // free end at (5,0)
    const edit = commit([stub], [], [P(2, 0), P(9, 0)])
    expect(edit.addJunctions).toEqual([{ pos: P(5, 0), sourceWireIndex: -1, connectedWireId: 's' }])
  })

  it('remaps junctions that referenced a merged-away wire', () => {
    const first = wire('w1', [P(0, 0), P(6, 0)])
    const branch = wire('br', [P(3, 0), P(3, 4)])
    const junctions = [{ pos: P(3, 0), sourceWireIndex: 0, connectedWireId: 'w1' }]
    const edit = commit([first, branch], junctions, [P(6, 0), P(6, 4)])
    expect(edit.remapJunctions).toEqual([{ index: 0, connectedWireId: 'wire_new' }])
  })
})

describe('applyWireEdit', () => {
  it('removes merged wires, appends the new one, and fixes junction sources', () => {
    const first = wire('w1', [P(0, 0), P(6, 0)])
    const trunk = wire('t', [P(0, 8), P(10, 8)])
    const wires = [first, trunk]
    const junctions = [{ pos: P(5, 8), sourceWireIndex: 1, connectedWireId: 'x' }]
    const edit = commitDigitalWire({
      wires,
      junctions,
      points: [P(6, 0), P(6, 4)],
      ports,
      newId: 'n'
    })
    applyWireEdit(wires, junctions, edit)
    expect(wires.map(w => w.id)).toEqual(['t', 'n'])
    // the trunk shifted from index 1 to 0; its junction must follow it
    expect(junctions[0].sourceWireIndex).toBe(0)
  })
})

describe('recomputeJunctionSources', () => {
  it('points each junction at the first other wire covering it', () => {
    const wires = [wire('a', [P(0, 0), P(4, 0)]), wire('b', [P(2, 0), P(2, 3)])]
    const junctions = [{ pos: P(2, 0), sourceWireIndex: 7, connectedWireId: 'b' }]
    recomputeJunctionSources(wires, junctions)
    expect(junctions[0].sourceWireIndex).toBe(0)
  })

  it('leaves a junction alone when no other wire covers it', () => {
    const wires = [wire('b', [P(2, 0), P(2, 3)])]
    const junctions = [{ pos: P(9, 9), sourceWireIndex: 3, connectedWireId: 'b' }]
    recomputeJunctionSources(wires, junctions)
    expect(junctions[0].sourceWireIndex).toBe(3)
  })
})

describe('cleanPolyline', () => {
  it('drops repeats and straight-through points but keeps a turn-back point', () => {
    expect(cleanPolyline([P(0, 0), P(0, 0), P(5, 0), P(9, 0)])).toEqual([P(0, 0), P(9, 0)])
    expect(cleanPolyline([P(10, 0), P(20, 0), P(5, 0)])).toEqual([P(10, 0), P(20, 0), P(5, 0)])
  })
})

describe('commitDigitalWire — overlaps and corners (Digital semantics)', () => {
  it('a leg running back along an existing wire adds nothing', () => {
    const a = wire('a', [P(10, 10), P(20, 10)])
    expect(commit([a], [], [P(20, 10), P(15, 10)])).toBeNull()
  })

  it('a leg folding back past the start keeps the whole span (no wire is shortened)', () => {
    const a = wire('a', [P(10, 10), P(20, 10)])
    const edit = commit([a], [], [P(20, 10), P(5, 10)])
    expect(edit.removeIds).toEqual(['a'])
    const xs = edit.wire.points.map(p => p.x).sort((m, n) => m - n)
    expect(xs[0]).toBe(5)
    expect(xs[xs.length - 1]).toBe(20)
    expect(edit.wire.points).toHaveLength(2)
  })

  it('folding back over a branched wire keeps the branch on the wire', () => {
    const a = wire('a', [P(10, 10), P(20, 10)])
    const br = wire('br', [P(15, 20), P(15, 10)])
    const junctions = [{ pos: P(15, 10), sourceWireIndex: 0, connectedWireId: 'br' }]
    const wires = [a, br]
    const edit = commit(wires, junctions, [P(20, 10), P(5, 10)])
    applyWireEdit(wires, junctions, edit)
    const merged = wires.find(w => w.id === 'wire_new')
    const covers = x => {
      const xs = merged.points.map(p => p.x)
      return Math.min(...xs) <= x && x <= Math.max(...xs)
    }
    expect(covers(15)).toBe(true)
    expect(covers(20)).toBe(true)
    expect(wires[junctions[0].sourceWireIndex].id).toBe('wire_new')
  })

  it("the leg's corner landing on another wire's corner connects with a junction", () => {
    const c = wire('c', [P(5, 10), P(5, 3), P(12, 3)])
    const edit = commit([c], [], [P(0, 3), P(5, 3), P(5, -4)])
    expect(edit.addJunctions.map(j => j.pos)).toEqual([P(5, 3)])
  })

  it("an existing wire's corner lying on the new leg connects with a junction", () => {
    const u = wire('u', [P(7, 9), P(10, 9), P(10, 14), P(16, 14), P(16, 8), P(19, 8)])
    const edit = commit([u], [], [P(8, 16), P(8, 14), P(18, 14)])
    // the leg lies over the U's bottom, so both of its corners connect
    expect(edit.addJunctions.map(j => j.pos)).toEqual([P(10, 14), P(16, 14)])
  })

  it('plain crossings (no corner or end on the other wire) do not connect', () => {
    const v = wire('v', [P(5, 0), P(5, 10)])
    const edit = commit([v], [], [P(0, 5), P(10, 5)])
    expect(edit.addJunctions).toEqual([])
  })
})

describe('nearestPort', () => {
  it('returns the port within half a cell of the point, else null', () => {
    const list = [
      { pos: P(22.667, 9), direction: 'output' },
      { pos: P(19, 8), direction: 'input' }
    ]
    expect(nearestPort(list, P(23, 9))).toEqual(P(22.667, 9))
    expect(nearestPort(list, P(23.3, 9))).toBeNull()
    expect(nearestPort(list, P(19.2, 7.7))).toEqual(P(19, 8))
  })
})
