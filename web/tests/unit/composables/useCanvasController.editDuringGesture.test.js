import { describe, it, expect, vi } from 'vitest'
import { computed, ref } from 'vue'
import { useCircuitModel } from '@/composables/useCircuitModel'
import { useUndoHistory } from '@/composables/useUndoHistory'
import { useSelectionController } from '@/composables/useSelectionController'
import { useDragController } from '@/composables/useDragController'
import { useCanvasController } from '@/composables/useCanvasController'

// A drag or a rubber band remembers wires by index from mousedown to mouseup. An edit made from
// the keyboard while the mouse is still held (Delete, Ctrl+X, Ctrl+Z...) used to shift the wire
// list under it, and the rest of the gesture then moved or selected a different wire. The real
// controllers are wired together here the way CircuitCanvas wires them.
const G = 15
const wire = (id, y, x0 = 5, x1 = 15) => ({
  id,
  points: [
    { x: x0, y },
    { x: x1, y }
  ],
  startConnection: { pos: { x: x0, y } },
  endConnection: { pos: { x: x1, y } }
})
const mouse = (gx, gy, extra = {}) => ({
  x: gx * G,
  y: gy * G,
  clientX: gx * G,
  clientY: gy * G,
  button: 0,
  target: null,
  stopPropagation: () => {},
  preventDefault: () => {},
  ...extra
})
const key = (k, mods = {}) => ({ key: k, ctrlKey: false, preventDefault: () => {}, ...mods })

function harness(wireList, { isPlacing = () => false } = {}) {
  const cm = useCircuitModel()
  const circuit = cm.activeCircuit.value
  circuit.wires.push(...wireList)
  const components = computed(() => cm.activeCircuit.value?.components || [])
  const wires = computed(() => cm.activeCircuit.value?.wires || [])
  const junctions = computed(() => cm.activeCircuit.value?.wireJunctions || [])
  const history = useUndoHistory(cm)
  const selection = useSelectionController(
    components,
    wires,
    null,
    ids => ids.forEach(id => cm.removeComponent(id)),
    index => circuit.wires.splice(index, 1)
  )
  const drag = useDragController(
    components,
    wires,
    selection.selectedComponents,
    selection.selectedWires,
    p => p,
    junctions,
    cm
  )
  const undo = vi.fn(() => selection.preservingSelection(() => history.undo()))
  const controller = useCanvasController(
    cm,
    { getMousePos: e => ({ x: e.x, y: e.y }), snapToGrid: p => p, gridSize: ref(G) },
    {
      drawingWire: ref(false),
      currentMousePos: ref(null),
      cancelWireDrawing: vi.fn(),
      startConnection: ref(null)
    },
    selection,
    drag,
    {
      pushSnapshot: () => history.pushSnapshot(),
      undo,
      redo: () => selection.preservingSelection(() => history.redo())
    },
    {},
    { isPlacing }
  )
  const shapes = () => Object.fromEntries(circuit.wires.map(w => [w.id, JSON.stringify(w.points)]))
  const selectedIds = () => [...selection.selectedWires.value].map(i => circuit.wires[i]?.id)
  return { circuit, controller, selection, drag, undo, shapes, selectedIds }
}

describe('keyboard edits during a mouse gesture', () => {
  it('Delete mid wire-drag deletes the dragged wire and leaves the others alone', () => {
    const { controller, selection, shapes } = harness([wire('A', 5), wire('B', 10), wire('C', 15)])
    const before = shapes()
    selection.selectWire(0)
    controller.handleWireMouseDown(0, mouse(8, 5))
    controller.handleMouseMove(mouse(8, 7))
    controller.handleKeyDown(key('Delete'))
    controller.handleMouseMove(mouse(8, 9)) // the user keeps moving the still-held mouse
    controller.handleMouseUp()

    expect(shapes()).toEqual({ B: before.B, C: before.C })
  })

  it('Ctrl+X mid wire-drag cuts the dragged wire and leaves the others alone', () => {
    const { controller, selection, shapes } = harness([wire('A', 5), wire('B', 10, 5, 11)])
    const before = shapes()
    selection.selectWire(0)
    controller.handleWireMouseDown(0, mouse(8, 5))
    controller.handleMouseMove(mouse(8, 7))
    controller.handleKeyDown(key('x', { ctrlKey: true }))
    controller.handleMouseMove(mouse(8, 9))
    controller.handleMouseUp()

    expect(shapes()).toEqual({ B: before.B })
  })

  it('Ctrl+Z twice mid-drag undoes the drag and the edit before it, and moves nothing else', () => {
    const { controller, selection, shapes } = harness([wire('X', 2), wire('A', 5), wire('B', 10)])
    const original = shapes()
    selection.selectWire(0)
    controller.handleKeyDown(key('Delete')) // [A, B]
    selection.selectWire(1) // B
    controller.handleWireMouseDown(1, mouse(8, 10))
    controller.handleMouseMove(mouse(8, 12))
    controller.handleKeyDown(key('z', { ctrlKey: true })) // undo the drag
    controller.handleKeyDown(key('z', { ctrlKey: true })) // undo the delete: X back at index 0
    controller.handleMouseMove(mouse(8, 14))
    controller.handleMouseUp()

    expect(shapes()).toEqual(original)
  })

  it('Delete mid component-drag leaves unselected wires where they were', () => {
    const { circuit, controller, selection, drag, shapes } = harness([wire('A', 5), wire('B', 10)])
    circuit.components.push({ id: 'g', type: 'output', x: 30, y: 30, props: {} })
    const before = shapes()
    selection.selectWire(0)
    selection.selectComponent('g', true)
    drag.startDrag({ id: 'g', offsetX: 0, offsetY: 0, event: {} })
    controller.handleMouseMove(mouse(31, 32))
    controller.handleKeyDown(key('Delete'))
    controller.handleMouseMove(mouse(32, 34))
    controller.handleMouseUp()

    expect(shapes()).toEqual({ B: before.B })
    expect(circuit.components).toEqual([])
  })

  it('Delete mid Shift+rubber-band does not leave another wire selected', () => {
    const { controller, selection, selectedIds } = harness([wire('A', 5), wire('B', 10)])
    selection.selectWire(0)
    const svg = {}
    controller.handleCanvasMouseDown(
      mouse(40, 40, { shiftKey: true, target: svg, currentTarget: svg })
    )
    controller.handleMouseMove(mouse(42, 42))
    controller.handleKeyDown(key('Delete'))
    controller.handleMouseMove(mouse(44, 44))
    controller.handleMouseUp()

    expect(selectedIds()).toEqual([])
  })

  it('editing keys are ignored while a sidebar component is being dragged in', () => {
    const { controller, selection, undo, circuit } = harness([wire('A', 5)])
    selection.selectWire(0)
    const h = harness([wire('A', 5)], { isPlacing: () => true })
    h.selection.selectWire(0)
    h.controller.handleKeyDown(key('z', { ctrlKey: true }))
    h.controller.handleKeyDown(key('Delete'))
    expect(h.undo).not.toHaveBeenCalled()
    expect(h.circuit.wires.map(w => w.id)).toEqual(['A'])

    // ...and work as usual once it is not.
    controller.handleKeyDown(key('Delete'))
    expect(circuit.wires).toEqual([])
    expect(undo).not.toHaveBeenCalled()
  })

  it('a drag whose mouse-up was missed does not swallow Undo', () => {
    const { controller, selection, undo, shapes } = harness([wire('A', 5)])
    const before = shapes()
    selection.selectWire(0)
    controller.handleWireMouseDown(0, mouse(8, 5))
    controller.handleMouseMove(mouse(8, 7)) // released outside the canvas: no mouseup arrives
    controller.handleKeyDown(key('z', { ctrlKey: true }))

    expect(undo).toHaveBeenCalledTimes(1)
    expect(shapes()).toEqual(before)
  })
})

// A PrimeVue dropdown (the inspector's Rotation, say) keeps focus on a span.p-inputtext after a
// choice. That is not a text field, so Ctrl+Z must still undo, not be swallowed until the user
// clicks the canvas. Arrow keys stay with the dropdown: they change its value there.
describe('keys while an inspector dropdown has focus', () => {
  function focusDropdown() {
    const span = document.createElement('span')
    span.className = 'p-select-label p-inputtext'
    span.tabIndex = 0
    document.body.appendChild(span)
    span.focus()
    return () => span.remove()
  }

  it('Ctrl+Z undoes', () => {
    const { controller, undo } = harness([wire('A', 5)])
    const unfocus = focusDropdown()
    controller.handleKeyDown(key('z', { ctrlKey: true }))
    unfocus()
    expect(undo).toHaveBeenCalledTimes(1)
  })

  it('arrow keys do not nudge the selection', () => {
    const { controller, selection, shapes } = harness([wire('A', 5)])
    const before = shapes()
    selection.selectWire(0)
    const unfocus = focusDropdown()
    controller.handleKeyDown(key('ArrowDown'))
    unfocus()
    expect(shapes()).toEqual(before)
  })

  it('Ctrl+Z inside a text field is left to the field', () => {
    const { controller, undo } = harness([wire('A', 5)])
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    controller.handleKeyDown(key('z', { ctrlKey: true }))
    input.remove()
    expect(undo).not.toHaveBeenCalled()
  })
})
