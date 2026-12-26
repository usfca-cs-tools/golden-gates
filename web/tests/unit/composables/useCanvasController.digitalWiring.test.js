import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { useCanvasController } from '@/composables/useCanvasController'
import { useWireController } from '@/composables/useWireController'
import { useDigitalWiring } from '@/composables/useDigitalWiring'
import { applyWireEdit } from '@/utils/digitalWiring'
import { computeComponentPorts } from '@/utils/portGeometry'
import { gridToPixel } from '@/utils/constants'

const P = (x, y) => ({ x, y })

// Gestures a Digital user makes, driven through the real canvas controller, wire controller and
// Digital controller, against a real (in-memory) circuit model.
const gate = { id: 'and1', type: 'and-gate', x: 20, y: 10, props: {} }
const ports = computeComponentPorts(gate)
const absPort = dir => {
  const p = ports.find(q => q.direction === dir)
  return P(gate.x + p.x, gate.y + p.y)
}
const portIndexOf = dir =>
  ports.filter(q => q.direction === dir).indexOf(ports.find(q => q.direction === dir))

function setup({ digital = true, running = false } = {}) {
  const circuit = ref({ components: [gate], wires: [], wireJunctions: [] })
  const components = ref(circuit.value.components)
  const wires = ref(circuit.value.wires)
  const junctions = ref(circuit.value.wireJunctions)
  const circuitManager = {
    activeCircuit: circuit,
    activeTabId: ref('t'),
    allCircuits: ref(new Map([['t', circuit.value]])),
    markCircuitAsModified: vi.fn()
  }
  const wm = useWireController(components, 20, { wires, wireJunctions: junctions })
  const pushSnapshot = vi.fn()
  const digitalWiring = useDigitalWiring({
    wireManagement: wm,
    getWires: () => wires.value,
    getJunctions: () => junctions.value,
    getComponents: () => components.value,
    applyEdit: edits => {
      pushSnapshot()
      edits.forEach(edit => applyWireEdit(wires.value, junctions.value, edit))
    }
  })
  const selection = {
    clearSelection: vi.fn(),
    selectComponent: vi.fn(),
    selectWire: vi.fn(),
    deleteSelected: vi.fn(),
    checkAndClearJustFinished: vi.fn(() => false),
    isSelecting: ref(false),
    selectedComponents: ref(new Set()),
    selectedWires: ref(new Set()),
    startSelection: vi.fn(),
    updateSelectionEnd: vi.fn(),
    endSelection: vi.fn()
  }
  const isDigitalWiring = ref(digital)
  const isRunning = ref(running)
  const controller = useCanvasController(
    circuitManager,
    {
      // Tests put the pixel position straight on the event.
      getMousePos: ev => ev.px,
      snapToGrid: p => p,
      gridSize: ref(20)
    },
    wm,
    selection,
    {
      isDragging: () => false,
      updateDrag: vi.fn(),
      endDrag: vi.fn(),
      cancelDrag: vi.fn(),
      nudgeSelection: vi.fn(),
      startWireDrag: vi.fn(),
      dragging: ref(null)
    },
    { undo: vi.fn(), redo: vi.fn(), pushSnapshot },
    { digitalWiring, isDigitalWiring, isRunning: () => isRunning.value }
  )
  return {
    controller,
    wm,
    wires,
    junctions,
    selection,
    digitalWiring,
    isDigitalWiring,
    isRunning,
    pushSnapshot
  }
}

const canvasEl = { classList: { contains: () => false } }

// A click on empty canvas at grid point g (mousedown + click at the same spot)
function clickCanvas(c, g, { clientOffset = 0 } = {}) {
  const px = gridToPixel(g)
  c.controller.handleCanvasMouseDown({
    target: canvasEl,
    currentTarget: canvasEl,
    button: 0,
    clientX: 100,
    clientY: 100,
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    preventDefault() {}
  })
  c.controller.handleCanvasClick({
    target: canvasEl,
    currentTarget: canvasEl,
    clientX: 100 + clientOffset,
    clientY: 100,
    px
  })
}

function moveTo(c, g) {
  c.controller.handleMouseMove({ target: canvasEl, px: gridToPixel(g) })
}

function clickPin(c, dir) {
  const target = {
    classList: { contains: cls => cls === 'connection-point' },
    dataset: { componentId: gate.id, port: String(portIndexOf(dir)), type: dir }
  }
  c.controller.handleCanvasMouseDown({
    target,
    currentTarget: canvasEl,
    button: 0,
    clientX: 5,
    clientY: 5
  })
  c.controller.handleCanvasClick({
    target,
    currentTarget: canvasEl,
    clientX: 5,
    clientY: 5,
    px: gridToPixel(absPort(dir))
  })
}

function clickWire(c, index, g, mods = {}) {
  const ev = {
    clientX: 50,
    clientY: 50,
    px: gridToPixel(g),
    stopPropagation: vi.fn(),
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...mods
  }
  c.controller.handleWireMouseDown(index, { ...ev })
  c.controller.handleWireClick(index, ev)
  return ev
}

const key = (k, opts = {}) => {
  const ev = new KeyboardEvent('keydown', { key: k, ...opts })
  ev.preventDefault = () => {}
  return ev
}

describe('Digital wiring through the canvas controller', () => {
  let c
  beforeEach(() => {
    c = setup()
  })

  it('click on empty canvas starts a wire; each click stores a leg; right-click stops', () => {
    clickCanvas(c, P(2, 2))
    expect(c.digitalWiring.isDrawing.value).toBe(true)
    moveTo(c, P(6, 2))
    clickCanvas(c, P(6, 4))
    expect(c.wires.value).toHaveLength(1)
    const ev = { preventDefault: vi.fn() }
    c.controller.handleContextMenu(ev)
    expect(ev.preventDefault).toHaveBeenCalled()
    expect(c.digitalWiring.isDrawing.value).toBe(false)
    expect(c.wires.value).toHaveLength(1) // the placed leg stays
  })

  it('a rubber-band drag on empty canvas does not start a wire', () => {
    clickCanvas(c, P(2, 2), { clientOffset: 40 })
    expect(c.digitalWiring.isDrawing.value).toBe(false)
  })

  it('output pin -> stop mid-air -> click the free end -> input pin builds ONE connected wire', () => {
    const out = absPort('output')
    const inp = absPort('input')
    clickPin(c, 'output')
    moveTo(c, P(out.x + 3, out.y))
    clickCanvas(c, P(out.x + 3, out.y + 6))
    c.controller.handleKeyDown(key('Escape')) // stop, keep the leg
    expect(c.wires.value).toHaveLength(1)

    // continue by clicking the dangling end of the wire
    const free = P(out.x + 3, out.y + 6)
    clickWire(c, 0, free)
    expect(c.digitalWiring.isDrawing.value).toBe(true)
    moveTo(c, P(free.x, inp.y))
    clickCanvas(c, P(inp.x - 3, free.y))
    moveTo(c, P(inp.x - 3, inp.y))
    clickPin(c, 'input')

    expect(c.digitalWiring.isDrawing.value).toBe(false)
    expect(c.wires.value).toHaveLength(1)
    const w = c.wires.value[0]
    expect(w.startConnection.pos).toEqual(out)
    expect(w.endConnection.pos).toEqual(inp)
  })

  it('clicking the middle of a wire branches off it with a junction', () => {
    clickCanvas(c, P(0, 0))
    moveTo(c, P(8, 0))
    clickCanvas(c, P(8, 0))
    c.controller.handleContextMenu({ preventDefault() {} })

    clickWire(c, 0, P(4, 0))
    moveTo(c, P(4, 5))
    clickCanvas(c, P(4, 5))
    expect(c.junctions.value).toHaveLength(1)
    expect(c.junctions.value[0].pos).toEqual(P(4, 0))
  })

  it('Ctrl-click and Shift-click on a wire select it instead of drawing', () => {
    clickCanvas(c, P(0, 0))
    clickCanvas(c, P(8, 0))
    c.controller.handleContextMenu({ preventDefault() {} })

    clickWire(c, 0, P(4, 0), { ctrlKey: true })
    expect(c.selection.selectWire).toHaveBeenCalledWith(0, true)
    clickWire(c, 0, P(4, 0), { shiftKey: true })
    expect(c.selection.selectWire).toHaveBeenCalledWith(0, false)
    expect(c.digitalWiring.isDrawing.value).toBe(false)
  })

  it('a click that ends a wire drag does not start a wire', () => {
    clickCanvas(c, P(0, 0))
    clickCanvas(c, P(8, 0))
    c.controller.handleContextMenu({ preventDefault() {} })

    c.controller.handleWireMouseDown(0, {
      clientX: 10,
      clientY: 10,
      altKey: false,
      stopPropagation() {},
      px: gridToPixel(P(4, 0))
    })
    c.controller.handleWireClick(0, {
      clientX: 60,
      clientY: 10,
      px: gridToPixel(P(4, 0)),
      stopPropagation() {},
      metaKey: false,
      ctrlKey: false,
      shiftKey: false
    })
    expect(c.digitalWiring.isDrawing.value).toBe(false)
  })

  it('clicking a component body does not start a wire', () => {
    const body = { classList: { contains: () => false } }
    c.controller.handleCanvasMouseDown({
      target: body,
      currentTarget: canvasEl,
      button: 0,
      clientX: 1,
      clientY: 1
    })
    c.controller.handleCanvasClick({
      target: body,
      currentTarget: canvasEl,
      clientX: 1,
      clientY: 1,
      px: gridToPixel(P(21, 11))
    })
    expect(c.digitalWiring.isDrawing.value).toBe(false)
  })

  it('a click within half a cell of an off-grid pin lands on the pin', () => {
    const out = absPort('output') // the AND output sits off the whole grid
    clickCanvas(c, P(Math.round(out.x) + 5, out.y))
    // aim at the grid point nearest the pin, not the pin itself
    const nearPx = gridToPixel(P(Math.round(out.x), out.y))
    c.controller.handleCanvasMouseDown({
      target: canvasEl,
      currentTarget: canvasEl,
      button: 0,
      clientX: 1,
      clientY: 1
    })
    c.controller.handleCanvasClick({
      target: canvasEl,
      currentTarget: canvasEl,
      clientX: 1,
      clientY: 1,
      px: nearPx
    })
    expect(c.digitalWiring.isDrawing.value).toBe(false) // landed on a pin -> wire finished
    const w = c.wires.value[0]
    expect(w.startConnection.pos).toEqual(out)
  })

  it('F flips the L while drawing', () => {
    clickCanvas(c, P(2, 2))
    moveTo(c, P(6, 6))
    const before = c.wm.wireDirection.value
    c.controller.handleKeyDown(key('f'))
    expect(c.wm.wireDirection.value).not.toBe(before)
  })

  it('undo while drawing ends the drawing first', () => {
    clickCanvas(c, P(2, 2))
    clickCanvas(c, P(6, 2))
    c.controller.handleKeyDown(key('z', { ctrlKey: true }))
    expect(c.digitalWiring.isDrawing.value).toBe(false)
  })

  it('right mouse button does not start a rubber band', () => {
    c.controller.handleCanvasMouseDown({
      target: canvasEl,
      currentTarget: canvasEl,
      button: 2,
      clientX: 1,
      clientY: 1,
      preventDefault() {}
    })
    expect(c.selection.startSelection).not.toHaveBeenCalled()
  })

  it('switching the toggle off restores Golden Gates gestures', () => {
    c.isDigitalWiring.value = false
    clickCanvas(c, P(2, 2))
    expect(c.wm.drawingWire.value).toBe(false) // GG: empty-canvas click doesn't draw
    const ev = { preventDefault: vi.fn() }
    c.controller.handleContextMenu(ev)
    expect(ev.preventDefault).not.toHaveBeenCalled()
  })
})

describe('Digital wiring while the simulation is running', () => {
  it('a click on a component body (e.g. toggling an Input) never places a leg', () => {
    const c = setup({ running: true })
    clickPin(c, 'output')
    expect(c.digitalWiring.isDrawing.value).toBe(true)
    const body = { classList: { contains: () => false } }
    c.controller.handleCanvasMouseDown({
      target: body,
      currentTarget: canvasEl,
      button: 0,
      clientX: 1,
      clientY: 1
    })
    c.controller.handleCanvasClick({
      target: body,
      currentTarget: canvasEl,
      clientX: 1,
      clientY: 1,
      px: gridToPixel(P(5, 5))
    })
    expect(c.wires.value).toHaveLength(0)
    expect(c.digitalWiring.isDrawing.value).toBe(true)
  })

  it('empty-canvas and wire clicks do not start wires; a wire click selects', () => {
    const c = setup({ running: true })
    clickCanvas(c, P(2, 2))
    expect(c.digitalWiring.isDrawing.value).toBe(false)
    c.wires.value.push({
      id: 'w',
      points: [P(0, 0), P(8, 0)],
      startConnection: { pos: P(0, 0), portType: 'output' },
      endConnection: { pos: P(8, 0), portType: 'input' }
    })
    clickWire(c, 0, P(4, 0))
    expect(c.digitalWiring.isDrawing.value).toBe(false)
    expect(c.selection.selectWire).toHaveBeenCalledWith(0, false)
  })

  it('pins still start and finish wires, as in Golden Gates mode', () => {
    const c = setup({ running: true })
    clickPin(c, 'output')
    clickCanvas(c, P(30, 4))
    expect(c.wires.value).toHaveLength(1)
  })
})

describe('Golden Gates mode is untouched', () => {
  it('plain wire click selects; Esc cancels the whole in-progress wire', () => {
    const c = setup({ digital: false })
    c.wires.value.push({
      id: 'w',
      points: [P(0, 0), P(8, 0)],
      startConnection: { pos: P(0, 0), portType: 'output' },
      endConnection: { pos: P(8, 0), portType: 'input' }
    })
    clickWire(c, 0, P(4, 0))
    expect(c.selection.selectWire).toHaveBeenCalledWith(0, false)

    clickPin(c, 'output')
    expect(c.wm.drawingWire.value).toBe(true)
    clickCanvas(c, P(30, 30)) // GG waypoint, nothing stored
    expect(c.wires.value).toHaveLength(1)
    c.controller.handleKeyDown(key('Escape'))
    expect(c.wm.drawingWire.value).toBe(false)
    expect(c.wires.value).toHaveLength(1)
  })
})
