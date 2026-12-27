import { describe, it, expect } from 'vitest'
import {
  deleteWireSegments,
  detachCutBranches,
  wiresInRect as wiresInRectWithFlags
} from '@/utils/digitalWiring'

// Most cases only care which pieces are caught; the inside-the-box flags are tested on their own.
const wiresInRect = (...args) => {
  const r = wiresInRectWithFlags(...args)
  return { ...r, segments: r.segments.map(({ wireId, a, b }) => ({ wireId, a, b })) }
}

const P = (x, y) => ({ x, y })
const wire = (id, pts) => ({
  id,
  points: pts.map(([x, y]) => P(x, y)),
  startConnection: { pos: P(...pts[0]), portType: 'output' },
  endConnection: { pos: P(...pts.at(-1)), portType: 'input' }
})
const ids = () => {
  let n = 0
  return () => `new_${++n}`
}
const shape = ws => ws.map(w => [w.id, w.points.map(p => [p.x, p.y])])

// The staircase from the report: deleting the two segments that meet at one corner leaves the
// rest of the wire as two separate wires.
describe('deleteWireSegments', () => {
  const stair = () =>
    wire('w', [
      [0, 0],
      [10, 0],
      [10, 10],
      [16, 10],
      [16, 15],
      [22, 15]
    ])

  it('deletes the two segments at a corner and keeps the rest as two wires', () => {
    const wires = [stair()]
    const junctions = []
    const done = deleteWireSegments(
      wires,
      junctions,
      [
        { wireId: 'w', a: P(10, 10), b: P(16, 10) },
        { wireId: 'w', a: P(16, 10), b: P(16, 15) }
      ],
      ids()
    )
    expect(done).toBe(true)
    expect(shape(wires)).toEqual([
      [
        'w',
        [
          [0, 0],
          [10, 0],
          [10, 10]
        ]
      ],
      [
        'new_1',
        [
          [16, 15],
          [22, 15]
        ]
      ]
    ])
    expect(wires[0].startConnection.pos).toEqual(P(0, 0))
    expect(wires[0].endConnection.pos).toEqual(P(10, 10))
    expect(wires[1].startConnection.pos).toEqual(P(16, 15))
    expect(wires[1].endConnection.pos).toEqual(P(22, 15))
  })

  it('matches a segment whichever way round it is given', () => {
    const wires = [stair()]
    deleteWireSegments(wires, [], [{ wireId: 'w', a: P(10, 0), b: P(0, 0) }], ids())
    expect(shape(wires)).toEqual([
      [
        'w',
        [
          [10, 0],
          [10, 10],
          [16, 10],
          [16, 15],
          [22, 15]
        ]
      ]
    ])
  })

  it('removes the wire when every segment goes', () => {
    const wires = [
      wire('w', [
        [0, 0],
        [5, 0],
        [5, 5]
      ]),
      wire('other', [
        [0, 9],
        [9, 9]
      ])
    ]
    deleteWireSegments(
      wires,
      [],
      [
        { wireId: 'w', a: P(0, 0), b: P(5, 0) },
        { wireId: 'w', a: P(5, 0), b: P(5, 5) }
      ],
      ids()
    )
    expect(shape(wires)).toEqual([
      [
        'other',
        [
          [0, 9],
          [9, 9]
        ]
      ]
    ])
  })

  it('does nothing for segments that are no longer on the wire', () => {
    const wires = [stair()]
    const before = JSON.stringify(wires)
    expect(deleteWireSegments(wires, [], [{ wireId: 'w', a: P(1, 1), b: P(2, 1) }], ids())).toBe(
      false
    )
    expect(JSON.stringify(wires)).toBe(before)
  })

  it('moves a branch dot to the piece it sits on, and drops one left on a deleted part', () => {
    const wires = [
      stair(),
      wire('b', [
        [5, 0],
        [5, -6]
      ]),
      wire('c', [
        [13, 10],
        [13, 20]
      ])
    ]
    const junctions = [
      { pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'b' },
      { pos: P(13, 10), sourceWireIndex: 0, connectedWireId: 'c' }
    ]
    deleteWireSegments(
      wires,
      junctions,
      [
        { wireId: 'w', a: P(10, 10), b: P(16, 10) },
        { wireId: 'w', a: P(16, 10), b: P(16, 15) }
      ],
      ids()
    )
    expect(junctions.map(j => j.connectedWireId)).toEqual(['b'])
  })

  it('keeps a classic branch start connection when its first segment survives', () => {
    const branch = wire('br', [
      [5, 0],
      [5, 8],
      [12, 8]
    ])
    branch.startConnection = { pos: P(0, 0), portType: 'output' } // the trunk's source
    const trunk = wire('trunk', [
      [0, 0],
      [10, 0]
    ])
    const wires = [trunk, branch]
    // Its dot on the trunk, as an Alt-click branch always has.
    const junctions = [{ pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'br' }]
    deleteWireSegments(wires, junctions, [{ wireId: 'br', a: P(5, 8), b: P(12, 8) }], ids())
    expect(wires[1].startConnection.pos).toEqual(P(0, 0))
    expect(wires[1].endConnection.pos).toEqual(P(5, 8))
  })
})

describe('wiresInRect (Digital rectangle rules)', () => {
  const stair = () =>
    wire('w', [
      [0, 0],
      [10, 0],
      [10, 10],
      [16, 10],
      [16, 15],
      [22, 15]
    ])

  it('a box around one corner catches the two segments meeting there', () => {
    const { wholeWires, segments } = wiresInRect([stair()], [], P(14, 8), P(18, 12))
    expect(wholeWires).toEqual([])
    expect(segments).toEqual([
      { wireId: 'w', a: P(10, 10), b: P(16, 10) },
      { wireId: 'w', a: P(16, 10), b: P(16, 15) }
    ])
  })

  it('selects a whole wire only when every point is inside', () => {
    const { wholeWires, segments } = wiresInRect([stair()], [], P(-1, -1), P(30, 30))
    expect(wholeWires).toEqual([0])
    expect(segments).toEqual([])
  })

  it('a box across the middle of a wire catches that wire', () => {
    const { segments } = wiresInRect(
      [
        wire('h', [
          [0, 5],
          [20, 5]
        ])
      ],
      [],
      P(8, 3),
      P(12, 7)
    )
    expect(segments).toEqual([{ wireId: 'h', a: P(0, 5), b: P(20, 5) }])
  })

  it('marks which ends of each caught piece lie inside the box', () => {
    const { segments } = wiresInRectWithFlags([stair()], [], P(15, 9), P(17, 11))
    expect(segments).toEqual([
      { wireId: 'w', a: P(10, 10), b: P(16, 10), aIn: false, bIn: true },
      { wireId: 'w', a: P(16, 10), b: P(16, 15), aIn: true, bIn: false }
    ])
    const crossed = wiresInRectWithFlags([stair()], [], P(12, 9), P(13, 11)).segments
    expect(crossed).toEqual([{ wireId: 'w', a: P(10, 10), b: P(16, 10), aIn: false, bIn: false }])
  })

  it('a box across the middle of one leg catches only that leg', () => {
    // Across the 10,10 -> 16,10 leg, between its corners: the other legs stay unselected.
    const { wholeWires, segments } = wiresInRect([stair()], [], P(12, 9), P(13, 11))
    expect(wholeWires).toEqual([])
    expect(segments).toEqual([{ wireId: 'w', a: P(10, 10), b: P(16, 10) }])
  })

  it('a box next to a wire, not touching it, catches nothing', () => {
    const { segments } = wiresInRect([stair()], [], P(12, 11), P(13, 13))
    expect(segments).toEqual([])
  })

  it('a box across a leg split by a T-junction catches only the piece it crosses', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [20, 0]
      ]),
      wire('tap', [
        [10, 0],
        [10, 8]
      ])
    ]
    const junctions = [{ pos: P(10, 0), sourceWireIndex: 0, connectedWireId: 'tap' }]
    const { segments } = wiresInRect(wires, junctions, P(14, -1), P(15, 1))
    expect(segments).toEqual([{ wireId: 'trunk', a: P(10, 0), b: P(20, 0) }])
  })

  it('a box around a junction dot catches every piece meeting at it', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [20, 0]
      ]),
      wire('br', [
        [10, 0],
        [10, 8]
      ])
    ]
    const junctions = [{ pos: P(10, 0), sourceWireIndex: 0, connectedWireId: 'br' }]
    const { segments } = wiresInRect(wires, junctions, P(9, -1), P(11, 1))
    expect(segments).toEqual([
      { wireId: 'trunk', a: P(0, 0), b: P(10, 0) },
      { wireId: 'trunk', a: P(10, 0), b: P(20, 0) },
      { wireId: 'br', a: P(10, 0), b: P(10, 8) }
    ])
    deleteWireSegments(wires, junctions, segments, ids())
    expect(wires).toEqual([])
    expect(junctions).toEqual([])
  })

  it('deleting the pieces at a T leaves the far parts of the trunk', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [20, 0]
      ]),
      wire('br', [
        [10, 0],
        [10, 8]
      ])
    ]
    const junctions = [{ pos: P(10, 0), sourceWireIndex: 0, connectedWireId: 'br' }]
    const { segments } = wiresInRect(wires, junctions, P(9, 7), P(11, 9))
    expect(segments).toEqual([{ wireId: 'br', a: P(10, 0), b: P(10, 8) }])
    deleteWireSegments(wires, junctions, segments, ids())
    expect(shape(wires)).toEqual([
      [
        'trunk',
        [
          [0, 0],
          [20, 0]
        ]
      ]
    ])
    expect(junctions).toEqual([])
  })
})

// A classic Golden Gates branch connects at its trunk's source pin (startConnection), not where it
// is drawn. Cutting the trunk between that pin and the branch must cut the branch off too.
describe('deleteWireSegments with classic branches', () => {
  const setup = () => {
    const trunk = wire('trunk', [
      [0, 0],
      [20, 0]
    ])
    const branch = wire('branch', [
      [10, 0],
      [10, 8]
    ])
    branch.startConnection.pos = P(0, 0) // the Input pin the trunk starts at
    const junctions = [{ pos: P(10, 0), sourceWireIndex: 0, connectedWireId: 'branch' }]
    return { wires: [trunk, branch], junctions }
  }

  it('a cut between the pin and the junction moves the branch start to where it is drawn', () => {
    const { wires, junctions } = setup()
    deleteWireSegments(wires, junctions, [{ wireId: 'trunk', a: P(0, 0), b: P(10, 0) }], ids())
    const branch = wires.find(w => w.id === 'branch')
    expect(branch.startConnection.pos).toEqual(P(10, 0))
  })

  it('a cut past the junction leaves the branch connected at the pin', () => {
    const { wires, junctions } = setup()
    deleteWireSegments(wires, junctions, [{ wireId: 'trunk', a: P(10, 0), b: P(20, 0) }], ids())
    const branch = wires.find(w => w.id === 'branch')
    expect(branch.startConnection.pos).toEqual(P(0, 0))
  })

  // The engine joins wires only where their ends meet or at a dot, so a cut-off trunk resting on
  // another wire of the same pin (no dot) does not keep its branch connected.
  it('a trunk end left resting on another wire, with no dot, does not reach the pin', () => {
    const other = wire('other', [
      [1, 5],
      [20, 5],
      [20, 30]
    ])
    const trunk = wire('trunk', [
      [1, 5],
      [1, 0],
      [20, 0],
      [20, 5],
      [35, 5]
    ])
    const branch = wire('branch', [
      [10, 0],
      [10, -5]
    ])
    branch.startConnection.pos = P(1, 5)
    const wires = [other, trunk, branch]
    const junctions = [{ pos: P(10, 0), sourceWireIndex: 1, connectedWireId: 'branch' }]
    deleteWireSegments(
      wires,
      junctions,
      [
        { wireId: 'trunk', a: P(20, 5), b: P(35, 5) },
        { wireId: 'trunk', a: P(1, 5), b: P(1, 0) }
      ],
      ids()
    )
    expect(wires.find(w => w.id === 'trunk').points.at(-1)).toEqual(P(20, 5)) // on other's corner
    expect(wires.find(w => w.id === 'branch').startConnection.pos).toEqual(P(10, 0))
  })
})

describe('detachCutBranches', () => {
  const branchOff = trunkPoints => {
    const trunk = wire('trunk', trunkPoints)
    const branch = wire('branch', [
      [10, 0],
      [10, 8]
    ])
    branch.startConnection.pos = P(0, 0)
    return { trunk, branch }
  }

  it('keeps a branch whose trunk reaches the pin through a dot', () => {
    const { trunk, branch } = branchOff([
      [10, 0],
      [20, 0]
    ])
    const feed = wire('feed', [
      [0, 0],
      [0, -3],
      [15, -3],
      [15, 0]
    ])
    // feed, from the pin, ends on the trunk at (15,0), joined there by a dot
    const junctions = [
      { pos: P(10, 0), sourceWireIndex: 0, connectedWireId: 'branch' },
      { pos: P(15, 0), sourceWireIndex: 0, connectedWireId: 'feed' }
    ]
    detachCutBranches([trunk, branch, feed], junctions)
    expect(branch.startConnection.pos).toEqual(P(0, 0))
  })

  it('detaches a branch whose trunk only rests on a wire to the pin, with no dot', () => {
    const { trunk, branch } = branchOff([
      [10, 0],
      [20, 0]
    ])
    const feed = wire('feed', [
      [0, 0],
      [0, -3],
      [15, -3],
      [15, 0]
    ])
    const junctions = [{ pos: P(10, 0), sourceWireIndex: 0, connectedWireId: 'branch' }]
    detachCutBranches([trunk, branch, feed], junctions)
    expect(branch.startConnection.pos).toEqual(P(10, 0))
  })

  it('detaches a branch whose trunk is gone', () => {
    const { branch } = branchOff([
      [0, 0],
      [20, 0]
    ])
    detachCutBranches([branch], [])
    expect(branch.startConnection.pos).toEqual(P(10, 0))
  })
})
