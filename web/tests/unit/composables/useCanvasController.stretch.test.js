import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { useCanvasController } from '@/composables/useCanvasController'
import { wiresInRect } from '@/utils/digitalWiring'
import { GRID_SIZE } from '@/utils/constants'

// Dragging caught wire pieces in Legacy wiring, through the controller's mouse handlers.
const P = (x, y) => ({ x, y })
const wire = (id, pts) => ({
  id,
  points: pts.map(([x, y]) => P(x, y)),
  startConnection: { pos: P(...pts[0]), portType: 'output' },
  endConnection: { pos: P(...pts.at(-1)), portType: 'input' }
})
const xy = w => w.points.map(p => [p.x, p.y])

function setup({ digital = true, running = false } = {}) {
  // No components: the wire's ends are fixed simply by lying outside the box.
  const circuit = ref({
    components: [],
    wires: [
      wire('bw', [
        [0, 4],
        [4, 4],
        [4, 0],
        [10, 0]
      ])
    ],
    wireJunctions: []
  })
  const circuitManager = {
    activeCircuit: circuit,
    activeTabId: ref('t'),
    allCircuits: ref(new Map([['t', circuit.value]])),
    markCircuitAsModified: vi.fn(),
    removeComponent: vi.fn(),
    removeWire: vi.fn(),
    addComponent: vi.fn(),
    addWire: vi.fn()
  }
  let mouse = P(0, 0) // grid units
  const selectedWires = ref(new Set())
  const selectedWireSegments = ref([])
  const pushSnapshot = vi.fn()
  const controller = useCanvasController(
    circuitManager,
    {
      getMousePos: () => ({ x: mouse.x * GRID_SIZE, y: mouse.y * GRID_SIZE }),
      snapToGrid: p => p,
      gridSize: ref(GRID_SIZE)
    },
    { drawingWire: ref(false), cancelWireDrawing: vi.fn(), currentMousePos: ref(null) },
    {
      clearSelection: vi.fn(),
      selectComponent: vi.fn(),
      checkAndClearJustFinished: () => false,
      isSelecting: ref(false),
      selectedComponents: ref(new Set()),
      selectedWires,
      selectedWireSegments
    },
    { isDragging: () => false, dragging: ref(null) },
    { pushSnapshot },
    {
      digitalWiring: { isDrawing: ref(false), move: vi.fn(), stop: vi.fn() },
      isDigitalWiring: ref(digital),
      isRunning: () => running
    }
  )
  const ev = (extra = {}) => ({
    button: 0,
    clientX: mouse.x * GRID_SIZE,
    clientY: mouse.y * GRID_SIZE,
    target: { classList: { contains: () => false } },
    stopPropagation: vi.fn(),
    preventDefault: vi.fn(),
    ...extra
  })
  const boxJog = () => {
    selectedWireSegments.value = wiresInRect(
      circuit.value.wires,
      [],
      P(3.5, -0.5),
      P(4.5, 4.5)
    ).segments
  }
  const drag = (from, to) => {
    mouse = from
    controller.handleWireMouseDown(0, ev())
    mouse = to
    controller.handleMouseMove(ev())
  }
  const moveTo = p => {
    mouse = p
    controller.handleMouseMove(ev())
  }
  return {
    controller,
    circuit,
    selectedWireSegments,
    pushSnapshot,
    boxJog,
    drag,
    moveTo,
    ev,
    circuitManager
  }
}

describe('dragging caught wire pieces (Legacy wiring)', () => {
  it('moves the jog right and stretches the legs, as one undo step', () => {
    const { controller, circuit, boxJog, drag, pushSnapshot, circuitManager } = setup()
    boxJog()
    drag(P(4, 2), P(7, 2))
    expect(controller.isStretching()).toBe(true)
    controller.handleMouseUp()
    expect(controller.isStretching()).toBe(false)
    expect(xy(circuit.value.wires[0])).toEqual([
      [0, 4],
      [7, 4],
      [7, 0],
      [10, 0]
    ])
    expect(pushSnapshot).toHaveBeenCalledTimes(1)
    expect(circuitManager.markCircuitAsModified).toHaveBeenCalled()
  })

  it('never takes the jog past either end, however far it is dragged', () => {
    const right = setup()
    right.boxJog()
    right.drag(P(4, 2), P(400, 2))
    right.controller.handleMouseUp()
    expect(xy(right.circuit.value.wires[0])[1]).toEqual([9, 4])

    const left = setup()
    left.boxJog()
    left.drag(P(4, 2), P(-400, 2))
    left.controller.handleMouseUp()
    expect(xy(left.circuit.value.wires[0])[1]).toEqual([1, 4])
  })

  it('the highlight moves with the pieces', () => {
    const { controller, selectedWireSegments, boxJog, drag } = setup()
    boxJog()
    drag(P(4, 2), P(6, 2))
    controller.handleMouseUp()
    const vertical = selectedWireSegments.value.find(s => s.a.x === s.b.x)
    expect(vertical.a.x).toBe(6)
  })

  it('Escape puts everything back', () => {
    const { controller, circuit, boxJog, drag, ev } = setup()
    boxJog()
    drag(P(4, 2), P(7, 2))
    controller.handleKeyDown(ev({ key: 'Escape' }))
    expect(controller.isStretching()).toBe(false)
    expect(xy(circuit.value.wires[0])[1]).toEqual([4, 4])
  })

  it('a press on a wire with no caught pieces does not start a stretch', () => {
    const { controller, drag } = setup()
    drag(P(4, 2), P(7, 2))
    expect(controller.isStretching()).toBe(false)
  })

  it('follows the mouse back and forth, from where it started', () => {
    const { controller, circuit, boxJog, drag, moveTo } = setup()
    boxJog()
    drag(P(4, 2), P(8, 2))
    expect(xy(circuit.value.wires[0])[1]).toEqual([8, 4])
    moveTo(P(2, 2))
    expect(xy(circuit.value.wires[0])[1]).toEqual([2, 4])
    moveTo(P(-50, 9)) // far left and down: held one step from the left end
    expect(xy(circuit.value.wires[0])[1]).toEqual([1, 4])
    moveTo(P(5, 2))
    controller.handleMouseUp()
    expect(xy(circuit.value.wires[0])).toEqual([
      [0, 4],
      [5, 4],
      [5, 0],
      [10, 0]
    ])
  })

  it('arrow keys move the caught pieces, within the same bounds', () => {
    const { controller, circuit, boxJog, ev } = setup()
    boxJog()
    controller.handleKeyDown(ev({ key: 'ArrowRight' }))
    expect(xy(circuit.value.wires[0])[1]).toEqual([5, 4])
    controller.handleKeyDown(ev({ key: 'ArrowRight', shiftKey: true }))
    expect(xy(circuit.value.wires[0])[1]).toEqual([9, 4])
    controller.handleKeyDown(ev({ key: 'ArrowUp' })) // vertical: locked by the legs
    expect(xy(circuit.value.wires[0])[1]).toEqual([9, 4])
  })

  it('does nothing in Golden Gates wiring or while the simulation runs', () => {
    for (const opts of [{ digital: false }, { running: true }]) {
      const { controller, circuit, boxJog, drag } = setup(opts)
      boxJog()
      drag(P(4, 2), P(7, 2))
      expect(controller.isStretching()).toBe(false)
      expect(xy(circuit.value.wires[0])[1]).toEqual([4, 4])
    }
  })
})
