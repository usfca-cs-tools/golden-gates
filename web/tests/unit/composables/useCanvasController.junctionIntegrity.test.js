import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'

// Paste is driven through a mocked clipboard so the test controls exactly what is pasted.
const pasted = { components: [], wires: [], junctions: [] }
vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({
    hasClipboardData: ref(true),
    copyToClipboard: vi.fn(),
    cutToClipboard: vi.fn(),
    pasteFromClipboard: vi.fn(() => pasted),
    getClipboardDataForOS: vi.fn(),
    setClipboardDataFromOS: vi.fn(),
    getClipboardStats: vi.fn(() => ({ components: 0, wires: 0, junctions: 0 })),
    calculateBounds: vi.fn(() => ({ minX: 0, minY: 0, maxX: 0, maxY: 0 })),
    serializeElements: vi.fn(),
    deserializeElements: vi.fn()
  })
}))

import { useCanvasController } from '@/composables/useCanvasController'

const P = (x, y) => ({ x, y })
const wire = (id, points) => ({
  id,
  points,
  startConnection: { pos: { ...points[0] }, portType: 'output' },
  endConnection: { pos: { ...points[points.length - 1] }, portType: 'input' }
})

function setup(wires, junctions) {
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
  const controller = useCanvasController(
    circuitManager,
    { getMousePos: () => P(0, 0), snapToGrid: p => p, gridSize: ref(15) },
    { drawingWire: ref(false), cancelWireDrawing: vi.fn() },
    {
      clearSelection: () => selectedWires.value.clear(),
      selectComponent: vi.fn(),
      checkAndClearJustFinished: () => false,
      selectedComponents: ref(new Set()),
      selectedWires
    },
    { isDragging: () => false },
    { pushSnapshot: vi.fn() }
  )
  return { controller, circuit, selectedWires }
}

describe('junction records stay attached to the right wires', () => {
  it('deleting an unrelated wire after an earlier delete keeps a T-junction (stale index)', () => {
    const wires = [
      wire('A', [P(0, 20), P(5, 20)]),
      wire('trunk', [P(0, 0), P(10, 0)]),
      wire('B', [P(0, 30), P(5, 30)]),
      wire('branch', [P(5, 0), P(5, 8)])
    ]
    const junctions = [{ pos: P(5, 0), sourceWireIndex: 1, connectedWireId: 'branch' }]
    const { controller, circuit, selectedWires } = setup(wires, junctions)

    selectedWires.value = new Set([0]) // delete A: trunk shifts to index 0
    controller.deleteSelectedElements()
    selectedWires.value = new Set([1]) // B is now at index 1 (where the trunk used to be)
    controller.deleteSelectedElements()

    expect(circuit.value.wires.map(w => w.id)).toEqual(['trunk', 'branch'])
    expect(circuit.value.wireJunctions).toHaveLength(1)
    expect(circuit.value.wires[circuit.value.wireJunctions[0].sourceWireIndex].id).toBe('trunk')
  })

  it('deleting the trunk still removes its junction', () => {
    const wires = [wire('trunk', [P(0, 0), P(10, 0)]), wire('branch', [P(5, 0), P(5, 8)])]
    const junctions = [{ pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'branch' }]
    const { controller, circuit, selectedWires } = setup(wires, junctions)
    selectedWires.value = new Set([0])
    controller.deleteSelectedElements()
    expect(circuit.value.wireJunctions).toHaveLength(0)
  })

  it('a pasted junction points at the pasted trunk, not the original', async () => {
    const wires = [wire('trunk', [P(0, 0), P(10, 0)]), wire('branch', [P(5, 0), P(5, 8)])]
    const junctions = [{ pos: P(5, 0), sourceWireIndex: 0, connectedWireId: 'branch' }]
    const { controller, circuit } = setup(wires, junctions)
    pasted.wires = [wire('trunk2', [P(0, 20), P(10, 20)]), wire('branch2', [P(5, 20), P(5, 28)])]
    pasted.junctions = [{ pos: P(5, 20), sourceWireIndex: 0, connectedWireId: 'branch2' }]

    await controller.pasteFromClipboard()

    const j = circuit.value.wireJunctions.find(x => x.connectedWireId === 'branch2')
    expect(circuit.value.wires[j.sourceWireIndex].id).toBe('trunk2')
  })
})
