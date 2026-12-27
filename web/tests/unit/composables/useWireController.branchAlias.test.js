import { describe, it, expect } from 'vitest'
import { ref, toRaw } from 'vue'
import { useWireController } from '@/composables/useWireController'

// A branch drawn from a junction copies its trunk's source. It must not share the position object:
// dragging the branch moves its startConnection.pos in place, which would drag the trunk's start
// off its pin and disconnect the circuit.
describe('branch from a junction', () => {
  it('starts from a copy of the trunk source position, not the same object', () => {
    const trunk = {
      id: 'trunk',
      points: [
        { x: 2, y: 1 },
        { x: 20, y: 1 }
      ],
      startConnection: { pos: { x: 2, y: 1 }, portType: 'output' },
      endConnection: { pos: { x: 20, y: 1 }, portType: 'input' }
    }
    const wc = useWireController(ref([]), 20, {
      wires: ref([trunk]),
      wireJunctions: ref([]),
      addWire: () => {}
    })
    wc.startWireFromJunction(0, { x: 10, y: 1 })
    expect(wc.startConnection.value.pos).toEqual(trunk.startConnection.pos)
    // ref() hands back a reactive proxy; compare the objects underneath.
    expect(toRaw(wc.startConnection.value.pos)).not.toBe(toRaw(trunk.startConnection.pos))
  })
})
