import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { useWireController } from '@/composables/useWireController'

// A tunnel's one tap sits at the same spot in both directions.
vi.mock('@/utils/componentRegistry', () => ({
  componentRegistry: {
    input: { connections: { inputs: [], outputs: [{ x: 2, y: 1 }] } },
    tunnel: {
      getConnections: props =>
        props.direction === 'output'
          ? { inputs: [], outputs: [{ x: 0, y: 1 }] }
          : { inputs: [{ x: 0, y: 1 }], outputs: [] }
    }
  }
}))

// Drawing a wire onto a tunnel of the same port type flips the tunnel's direction. addWire takes
// the undo snapshot, so the flip must happen after it: otherwise the snapshot already holds the
// flipped tunnel and undoing the wire leaves the tunnel pointing the wrong way.
describe('wire onto a like-typed tunnel', () => {
  function setup(tunnelDirection) {
    const components = ref([
      { id: 'in', type: 'input', x: 0, y: 0, props: {} },
      { id: 't', type: 'tunnel', x: 10, y: 0, props: { direction: tunnelDirection, label: 'n' } }
    ])
    const seenAtAddWire = []
    const wc = useWireController(components, 20, {
      wires: ref([]),
      wireJunctions: ref([]),
      addWire: () => seenAtAddWire.push(components.value.find(c => c.id === 't').props.direction)
    })
    return { components, wc, seenAtAddWire }
  }

  it('flips the end tunnel only after addWire has run', () => {
    const { components, wc, seenAtAddWire } = setup('output')
    wc.startWireDrawing('in', 0, 'output')
    wc.completeWire('t', 0, 'output')
    expect(seenAtAddWire).toEqual(['output'])
    expect(components.value.find(c => c.id === 't').props.direction).toBe('input')
  })

  it('flips the start tunnel only after addWire has run', () => {
    const { components, wc, seenAtAddWire } = setup('output')
    wc.startWireDrawing('t', 0, 'output')
    wc.completeWire('in', 0, 'output')
    expect(seenAtAddWire).toEqual(['output'])
    expect(components.value.find(c => c.id === 't').props.direction).toBe('input')
  })

  it('leaves the tunnel alone when the wire is not created', () => {
    const { components, wc, seenAtAddWire } = setup('output')
    wc.startWireDrawing('in', 0, 'output')
    wc.completeWire('t', 5, 'output') // no such port
    expect(seenAtAddWire).toEqual([])
    expect(components.value.find(c => c.id === 't').props.direction).toBe('output')
  })
})
