import { describe, it, expect } from 'vitest'
import { feederMates } from '@/utils/wireNets'
import { posKey } from '@/utils/digitalWiring'

const P = (x, y) => ({ x, y })
const wire = (id, points) => ({
  id,
  points,
  startConnection: { pos: { ...points[0] }, portType: 'output' },
  endConnection: { pos: { ...points[points.length - 1] }, portType: 'input' }
})
// input ports at (10,0) and (10,8)
const inputs = new Set([posKey(P(10, 0)), posKey(P(10, 8))])

describe('feederMates', () => {
  it('is empty for a Golden Gates-shaped circuit (every wire reaches an input)', () => {
    const wires = [wire('a', [P(0, 0), P(10, 0)]), wire('b', [P(5, 0), P(5, 8), P(10, 8)])]
    const junctions = [{ pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'b' }]
    expect(feederMates(wires, junctions, inputs, 'a')).toEqual([])
    expect(feederMates(wires, junctions, inputs, 'b')).toEqual([])
  })

  it('finds a feeder leg joined at a shared free endpoint', () => {
    // output -> (4,4) is a feeder; (4,4) -> both inputs carry the engine's step events
    const wires = [
      wire('feed', [P(0, 4), P(4, 4)]),
      wire('up', [P(4, 4), P(4, 0), P(10, 0)]),
      wire('down', [P(4, 4), P(4, 8), P(10, 8)])
    ]
    expect(feederMates(wires, [], inputs, 'up')).toEqual([0])
    expect(feederMates(wires, [], inputs, 'down')).toEqual([0])
  })

  it('finds a feeder joined through a junction', () => {
    const wires = [wire('sink', [P(0, 0), P(10, 0)]), wire('stub', [P(5, 0), P(5, 5)])]
    const junctions = [{ pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'stub' }]
    expect(feederMates(wires, junctions, inputs, 'sink')).toEqual([1])
  })

  it('does not reach into another net', () => {
    const wires = [wire('sink', [P(0, 0), P(10, 0)]), wire('other', [P(0, 20), P(5, 20)])]
    expect(feederMates(wires, [], inputs, 'sink')).toEqual([])
  })

  it('returns [] for an unknown wire id', () => {
    expect(feederMates([wire('a', [P(0, 0), P(1, 0)])], [], inputs, 'zzz')).toEqual([])
  })
})
