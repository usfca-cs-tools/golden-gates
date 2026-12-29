import { describe, it, expect, vi } from 'vitest'
import { ref, computed } from 'vue'
import { useCanvasController } from '@/composables/useCanvasController'
import { useSelectionController } from '@/composables/useSelectionController'
import { GRID_SIZE } from '@/utils/constants'

// Golden Gates wiring: a plain click selects a whole wire, Ctrl/Cmd-click picks out the piece
// under the pointer, Shift-click adds a whole wire. Runs through the real selection controller.
const P = (x, y) => ({ x, y })
const wire = (id, pts) => ({
  id,
  points: pts.map(([x, y]) => P(x, y)),
  startConnection: { pos: P(...pts[0]), portType: 'output' },
  endConnection: { pos: P(...pts.at(-1)), portType: 'input' }
})
const xy = w => w.points.map(p => [p.x, p.y])
const ends = s => [
  [s.a.x, s.a.y],
  [s.b.x, s.b.y]
]

function setup({ digital = false } = {}) {
  // An L-shaped jog (0,4)-(4,4)-(4,0)-(10,0), and a straight wire below it.
  const circuit = ref({
    components: [],
    wires: [
      wire('jog', [
        [0, 4],
        [4, 4],
        [4, 0],
        [10, 0]
      ]),
      wire('low', [
        [0, 8],
        [10, 8]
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
  const selection = useSelectionController(
    computed(() => circuit.value.components),
    computed(() => circuit.value.wires),
    null,
    null,
    null,
    { getJunctions: () => circuit.value.wireJunctions }
  )
  let mouse = P(0, 0) // grid units
  const pushSnapshot = vi.fn()
  const controller = useCanvasController(
    circuitManager,
    {
      getMousePos: () => ({ x: mouse.x * GRID_SIZE, y: mouse.y * GRID_SIZE }),
      snapToGrid: p => p,
      gridSize: ref(GRID_SIZE)
    },
    { drawingWire: ref(false), cancelWireDrawing: vi.fn(), currentMousePos: ref(null) },
    selection,
    { isDragging: () => false, dragging: ref(null), startWireDrag: vi.fn() },
    { pushSnapshot },
    {
      digitalWiring: { isDrawing: ref(false), move: vi.fn(), stop: vi.fn() },
      isDigitalWiring: ref(digital),
      isRunning: () => false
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
  // A full click on wire `index` at grid point p: press, release, click.
  const click = (index, p, mods = {}) => {
    mouse = p
    controller.handleWireMouseDown(index, ev(mods))
    controller.handleMouseUp(ev(mods))
    controller.handleWireClick(index, ev(mods))
  }
  const moveTo = p => {
    mouse = p
    controller.handleMouseMove(ev())
  }
  return { controller, circuit, selection, click, moveTo, ev, pushSnapshot }
}

describe('clicking wires in Golden Gates wiring', () => {
  it('a plain click selects the whole wire', () => {
    const { selection, click } = setup()
    click(0, P(4, 2))
    expect([...selection.selectedWires.value]).toEqual([0])
    expect(selection.selectedWireSegments.value).toEqual([])
  })

  it('Ctrl-click selects just the piece under the pointer', () => {
    const { selection, click } = setup()
    click(0, P(4, 2), { ctrlKey: true })
    expect(selection.selectedWires.value.size).toBe(0)
    expect(selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [4, 4],
        [4, 0]
      ]
    ])
  })

  it('Cmd-click (Mac) does the same', () => {
    const { selection, click } = setup()
    click(0, P(7, 0), { metaKey: true })
    expect(selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [4, 0],
        [10, 0]
      ]
    ])
  })

  it('a click off the grid, beside the wire, still picks the nearest piece', () => {
    const { selection, click } = setup()
    click(0, P(4.3, 1.6), { ctrlKey: true })
    expect(selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [4, 4],
        [4, 0]
      ]
    ])
  })

  it('near a corner, picks the piece the pointer is actually on, not one rounded to the corner', () => {
    const vertical = setup()
    vertical.click(0, P(4, 3.6), { ctrlKey: true })
    expect(vertical.selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [4, 4],
        [4, 0]
      ]
    ])
    const horizontal = setup()
    horizontal.click(0, P(3.6, 4), { ctrlKey: true })
    expect(horizontal.selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [0, 4],
        [4, 4]
      ]
    ])
    const top = setup()
    top.click(0, P(4.4, 0), { ctrlKey: true })
    expect(top.selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [4, 0],
        [10, 0]
      ]
    ])
  })

  it('Shift-click on a picked piece adds the whole wire instead of starting a drag', () => {
    const { controller, selection, click, moveTo, ev } = setup()
    click(0, P(4, 2), { ctrlKey: true })
    controller.handleWireMouseDown(0, ev({ shiftKey: true }))
    moveTo(P(6, 2))
    expect(controller.isStretching()).toBe(false)
    controller.handleMouseUp(ev({ shiftKey: true }))
    controller.handleWireClick(0, ev({ shiftKey: true }))
    expect([...selection.selectedWires.value]).toEqual([0])
  })

  it('Ctrl-clicking more pieces adds them, and Ctrl-clicking one again takes it out', () => {
    const { selection, click } = setup()
    click(0, P(4, 2), { ctrlKey: true })
    click(0, P(2, 4), { ctrlKey: true })
    click(1, P(5, 8), { ctrlKey: true })
    expect(selection.selectedWireSegments.value).toHaveLength(3)
    click(0, P(4, 2), { ctrlKey: true })
    expect(selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [0, 4],
        [4, 4]
      ],
      [
        [0, 8],
        [10, 8]
      ]
    ])
  })

  it('Ctrl-click keeps the rest of the selection (a selected whole wire)', () => {
    const { selection, click } = setup()
    click(1, P(5, 8))
    click(0, P(4, 2), { ctrlKey: true })
    expect([...selection.selectedWires.value]).toEqual([1])
    expect(selection.selectedWireSegments.value).toHaveLength(1)
  })

  it('Ctrl-click on a wire selected whole narrows it to the clicked piece', () => {
    const { selection, click } = setup()
    click(0, P(4, 2))
    click(0, P(4, 2), { ctrlKey: true })
    expect(selection.selectedWires.value.size).toBe(0)
    expect(selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [4, 4],
        [4, 0]
      ]
    ])
  })

  it('a plain click after Ctrl-clicks goes back to selecting the whole wire', () => {
    const { selection, click } = setup()
    click(0, P(4, 2), { ctrlKey: true })
    click(1, P(5, 8))
    expect([...selection.selectedWires.value]).toEqual([1])
    expect(selection.selectedWireSegments.value).toEqual([])
  })

  it('Shift-click adds a whole wire to the selection, and again takes it out', () => {
    const { selection, click } = setup()
    click(0, P(4, 2))
    click(1, P(5, 8), { shiftKey: true })
    expect([...selection.selectedWires.value].sort()).toEqual([0, 1])
    click(1, P(5, 8), { shiftKey: true })
    expect([...selection.selectedWires.value]).toEqual([0])
  })

  it('pieces are split at a junction dot and where another wire ends on it', () => {
    const { circuit, selection, click } = setup()
    circuit.value.wireJunctions = [{ pos: P(7, 0), connectedWireId: 'jog', sourceWireIndex: 0 }]
    circuit.value.wires.push(
      wire('tap', [
        [7, 0],
        [7, -3]
      ])
    )
    click(0, P(8, 0), { ctrlKey: true })
    expect(selection.selectedWireSegments.value.map(ends)).toEqual([
      [
        [7, 0],
        [10, 0]
      ]
    ])
  })

  it('a Ctrl-clicked piece can be dragged, stretching the wires to follow', () => {
    const { controller, circuit, click, moveTo, ev, pushSnapshot } = setup()
    click(0, P(4, 2), { ctrlKey: true })
    // A plain press on the piece drags it.
    controller.handleWireMouseDown(0, ev())
    moveTo(P(6, 2))
    expect(controller.isStretching()).toBe(true)
    controller.handleMouseUp(ev())
    expect(xy(circuit.value.wires[0])).toEqual([
      [0, 4],
      [6, 4],
      [6, 0],
      [10, 0]
    ])
    expect(pushSnapshot).toHaveBeenCalledTimes(1)
  })

  it('a Ctrl press on a picked piece does not start a drag; the click takes the piece out', () => {
    const { controller, selection, click, moveTo, circuit, ev } = setup()
    click(0, P(4, 2), { ctrlKey: true })
    const before = xy(circuit.value.wires[0])
    controller.handleWireMouseDown(0, ev({ ctrlKey: true }))
    moveTo(P(6, 2))
    expect(controller.isStretching()).toBe(false)
    expect(xy(circuit.value.wires[0])).toEqual(before)
    click(0, P(4, 2), { ctrlKey: true })
    expect(selection.selectedWireSegments.value).toEqual([])
  })

  it('Delete removes only the Ctrl-clicked piece', () => {
    const { controller, circuit, click } = setup()
    click(0, P(4, 2), { ctrlKey: true })
    controller.deleteSelectedElements()
    const shapes = circuit.value.wires.map(w => JSON.stringify(xy(w))).sort()
    expect(shapes).toEqual(
      [
        [
          [0, 4],
          [4, 4]
        ],
        [
          [4, 0],
          [10, 0]
        ],
        [
          [0, 8],
          [10, 8]
        ]
      ]
        .map(s => JSON.stringify(s))
        .sort()
    )
  })
})

describe('clicking wires in Legacy wiring is unchanged', () => {
  it('Ctrl-click selects the whole wire', () => {
    const { selection, click } = setup({ digital: true })
    click(0, P(4, 2), { ctrlKey: true })
    expect([...selection.selectedWires.value]).toEqual([0])
    expect(selection.selectedWireSegments.value).toEqual([])
  })
})
