import { describe, it, expect } from 'vitest'
import { settleJunctionsAfterMove } from '@/utils/digitalWiring'

const wire = (id, pts) => ({
  id,
  points: pts.map(([x, y]) => ({ x, y })),
  startConnection: { pos: { x: pts[0][0], y: pts[0][1] } },
  endConnection: { pos: { x: pts.at(-1)[0], y: pts.at(-1)[1] } }
})
const noPorts = new Map()

describe('settleJunctionsAfterMove', () => {
  it('drops the dot a branch carried off its trunk', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [10, 0]
      ]),
      wire('branch', [
        [5, 3],
        [5, 8]
      ])
    ]
    const junctions = [{ pos: { x: 5, y: 3 }, sourceWireIndex: 0, connectedWireId: 'branch' }]
    settleJunctionsAfterMove({ wires, junctions, movedWireIds: ['branch'], ports: noPorts })
    expect(junctions).toEqual([])
  })

  it('keeps a dot whose branch was moved along the trunk', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [10, 0]
      ]),
      wire('branch', [
        [7, 0],
        [7, 5]
      ])
    ]
    const junctions = [{ pos: { x: 7, y: 0 }, sourceWireIndex: 0, connectedWireId: 'branch' }]
    settleJunctionsAfterMove({ wires, junctions, movedWireIds: ['branch'], ports: noPorts })
    expect(junctions).toHaveLength(1)
  })

  it('leaves junctions the move did not touch alone, even odd ones', () => {
    const wires = [
      wire('a', [
        [0, 0],
        [10, 0]
      ]),
      wire('m', [
        [0, 20],
        [5, 20]
      ])
    ]
    const junctions = [{ pos: { x: 3, y: 0 }, sourceWireIndex: 0, connectedWireId: 'gone' }]
    settleJunctionsAfterMove({ wires, junctions, movedWireIds: ['m'], ports: noPorts })
    expect(junctions).toHaveLength(1)
  })

  it('with connectEnds, joins a moved end that landed mid-wire', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [10, 0]
      ]),
      wire('leg', [
        [4, 6],
        [4, 0]
      ])
    ]
    const junctions = []
    settleJunctionsAfterMove({
      wires,
      junctions,
      movedWireIds: ['leg'],
      ports: noPorts,
      connectEnds: true
    })
    expect(junctions).toEqual([{ pos: { x: 4, y: 0 }, sourceWireIndex: 0, connectedWireId: 'leg' }])
  })

  it('with connectEnds, joins a still end that a moved wire now runs over', () => {
    const wires = [
      wire('still', [
        [4, 6],
        [4, 0]
      ]),
      wire('moved', [
        [0, 0],
        [10, 0]
      ])
    ]
    const junctions = []
    settleJunctionsAfterMove({
      wires,
      junctions,
      movedWireIds: ['moved'],
      ports: noPorts,
      connectEnds: true
    })
    expect(junctions).toEqual([
      { pos: { x: 4, y: 0 }, sourceWireIndex: 1, connectedWireId: 'still' }
    ])
  })

  it('never adds a junction at a port, nor without connectEnds', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [10, 0]
      ]),
      wire('leg', [
        [4, 6],
        [4, 0]
      ])
    ]
    const j1 = []
    settleJunctionsAfterMove({ wires, junctions: j1, movedWireIds: ['leg'], ports: noPorts })
    expect(j1).toEqual([])
    const j2 = []
    settleJunctionsAfterMove({
      wires,
      junctions: j2,
      movedWireIds: ['leg'],
      ports: new Map([['4,0', 'input']]),
      connectEnds: true
    })
    expect(j2).toEqual([])
  })

  it('drops the dot a host wire moved away from, though the tapping wire stayed put', () => {
    const wires = [
      wire('host', [
        [0, 5],
        [10, 5]
      ]),
      wire('tap', [
        [4, 0],
        [4, 3]
      ])
    ]
    const junctions = [{ pos: { x: 4, y: 3 }, sourceWireIndex: 0, connectedWireId: 'tap' }]
    settleJunctionsAfterMove({
      wires,
      junctions,
      movedWireIds: ['host'],
      previousPaths: [
        [
          { x: 0, y: 3 },
          { x: 10, y: 3 }
        ]
      ],
      ports: noPorts
    })
    expect(junctions).toEqual([])
  })

  it('keeps one record where a move stacked two dots on the same spot', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [10, 0]
      ]),
      wire('a', [
        [4, 0],
        [4, 6]
      ]),
      wire('b', [
        [4, 0],
        [4, -6]
      ])
    ]
    const junctions = [
      { pos: { x: 4, y: 0 }, sourceWireIndex: 0, connectedWireId: 'a' },
      { pos: { x: 4, y: 0 }, sourceWireIndex: 0, connectedWireId: 'b' }
    ]
    settleJunctionsAfterMove({ wires, junctions, movedWireIds: ['b'], ports: noPorts })
    expect(junctions).toHaveLength(1)
  })

  it('keeps one of two identical records a move left at the same spot', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [10, 0]
      ]),
      wire('leg', [
        [4, 0],
        [4, 6]
      ])
    ]
    const j = () => ({ pos: { x: 4, y: 0 }, sourceWireIndex: 0, connectedWireId: 'leg' })
    const junctions = [j(), j()]
    settleJunctionsAfterMove({ wires, junctions, movedWireIds: ['leg'], ports: noPorts })
    expect(junctions).toHaveLength(1)
  })

  it('with connectEnds, adds no dot where a moved end meets one other free end', () => {
    const wires = [
      wire('h', [
        [20, 10],
        [30, 10]
      ]),
      wire('v', [
        [30, 20],
        [30, 10]
      ])
    ]
    const junctions = []
    settleJunctionsAfterMove({
      wires,
      junctions,
      movedWireIds: ['v'],
      ports: noPorts,
      connectEnds: true
    })
    expect(junctions).toEqual([])
  })

  it('keeps the working record when the one before it at the same spot is stale', () => {
    const wires = [
      wire('trunk', [
        [0, 0],
        [10, 0]
      ]),
      wire('b', [
        [4, 0],
        [4, -6]
      ])
    ]
    const junctions = [
      { pos: { x: 4, y: 0 }, sourceWireIndex: 0, connectedWireId: 'gone' },
      { pos: { x: 4, y: 0 }, sourceWireIndex: 0, connectedWireId: 'b' }
    ]
    settleJunctionsAfterMove({ wires, junctions, movedWireIds: ['b'], ports: noPorts })
    expect(junctions.map(j => j.connectedWireId)).toEqual(['b'])
  })
})
