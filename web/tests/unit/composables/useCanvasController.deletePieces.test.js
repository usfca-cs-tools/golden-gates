import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { useCanvasController } from '@/composables/useCanvasController'
import { wiresInRect } from '@/utils/digitalWiring'

// Delete with a Legacy (Digital-style) rectangle selection: only the wire pieces the box caught
// go; the rest of each wire stays, and the delete is one undo step.
const P = (x, y) => ({ x, y })
const wire = (id, pts) => ({
  id,
  points: pts.map(([x, y]) => P(x, y)),
  startConnection: { pos: P(...pts[0]), portType: 'output' },
  endConnection: { pos: P(...pts.at(-1)), portType: 'input' }
})
const shape = ws => ws.map(w => w.points.map(p => [p.x, p.y]))

function setup(wires, junctions = []) {
  const circuit = ref({ components: [], wires, wireJunctions: junctions })
  const circuitManager = {
    activeCircuit: circuit,
    activeTabId: ref('t'),
    allCircuits: ref(new Map([['t', circuit.value]])),
    markCircuitAsModified: vi.fn(),
    removeComponent: vi.fn(),
    removeWire: id => {
      const i = circuit.value.wires.findIndex(w => w.id === id)
      if (i !== -1) circuit.value.wires.splice(i, 1)
    },
    addComponent: vi.fn(),
    addWire: w => circuit.value.wires.push(w)
  }
  const selectedWires = ref(new Set())
  const selectedWireSegments = ref([])
  const pushSnapshot = vi.fn()
  const controller = useCanvasController(
    circuitManager,
    { getMousePos: () => P(0, 0), snapToGrid: p => p, gridSize: ref(15) },
    { drawingWire: ref(false), cancelWireDrawing: vi.fn() },
    {
      clearSelection: () => {
        selectedWires.value.clear()
        selectedWireSegments.value = []
      },
      selectComponent: vi.fn(),
      checkAndClearJustFinished: () => false,
      selectedComponents: ref(new Set()),
      selectedWires,
      selectedWireSegments
    },
    { isDragging: () => false },
    { pushSnapshot }
  )
  // Select what a rectangle from min to max catches, the way the selection controller does.
  const boxSelect = (min, max) => {
    const hit = wiresInRect(circuit.value.wires, circuit.value.wireJunctions, min, max)
    selectedWires.value = new Set(hit.wholeWires)
    selectedWireSegments.value = hit.segments
  }
  return { controller, circuit, boxSelect, pushSnapshot, circuitManager, selectedWireSegments }
}

const stair = () =>
  wire('w', [
    [0, 0],
    [10, 0],
    [10, 10],
    [16, 10],
    [16, 15],
    [22, 15]
  ])

describe('deleting wire pieces caught by a rectangle', () => {
  it('a box around one corner deletes only the two legs that meet there', () => {
    const { controller, circuit, boxSelect, pushSnapshot, circuitManager, selectedWireSegments } =
      setup([stair()])
    boxSelect(P(15, 9), P(17, 11))
    expect(selectedWireSegments.value).toHaveLength(2)

    expect(controller.deleteSelectedElements()).toBe(true)

    expect(pushSnapshot).toHaveBeenCalledTimes(1)
    expect(circuitManager.markCircuitAsModified).toHaveBeenCalled()
    expect(shape(circuit.value.wires)).toEqual([
      [
        [0, 0],
        [10, 0],
        [10, 10]
      ],
      [
        [16, 15],
        [22, 15]
      ]
    ])
    expect(selectedWireSegments.value).toEqual([])
  })

  it('a box that catches nothing deletes nothing', () => {
    const { controller, circuit, boxSelect, pushSnapshot } = setup([stair()])
    boxSelect(P(3, 3), P(5, 5))
    expect(controller.deleteSelectedElements()).toBe(false)
    expect(pushSnapshot).not.toHaveBeenCalled()
    expect(shape(circuit.value.wires)).toEqual(shape([stair()]))
  })

  it('a whole wire and pieces of another are deleted together', () => {
    const { controller, circuit, boxSelect } = setup([
      stair(),
      wire('short', [
        [15, 11],
        [17, 11]
      ])
    ])
    boxSelect(P(14, 9), P(18, 12))
    controller.deleteSelectedElements()
    expect(circuit.value.wires.map(w => w.id)).not.toContain('short')
    expect(shape(circuit.value.wires)).toEqual([
      [
        [0, 0],
        [10, 0],
        [10, 10]
      ],
      [
        [16, 15],
        [22, 15]
      ]
    ])
  })
})

describe('deleting a trunk wire whole', () => {
  it('cuts its classic branches off the source pin they claimed', () => {
    const trunk = wire('trunk', [
      [0, 0],
      [20, 0]
    ])
    const branch = wire('branch', [
      [10, 0],
      [10, 8]
    ])
    branch.startConnection.pos = P(0, 0) // the trunk's source pin
    const { controller, circuit, boxSelect, selectedWireSegments } = setup(
      [trunk, branch],
      [{ pos: P(10, 0), sourceWireIndex: 0, connectedWireId: 'branch' }]
    )
    // Just the trunk, whole, as clicking it selects it.
    boxSelect(P(-1, -1), P(21, 0.5))
    selectedWireSegments.value = []

    expect(controller.deleteSelectedElements()).toBe(true)

    expect(circuit.value.wires.map(w => w.id)).toEqual(['branch'])
    expect(circuit.value.wires[0].startConnection.pos).toEqual(P(10, 0))
  })
})
