import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref } from 'vue'
import { useWireController } from '@/composables/useWireController'
import { useDigitalWiring } from '@/composables/useDigitalWiring'
import { applyWireEdit } from '@/utils/digitalWiring'

const P = (x, y) => ({ x, y })

// An AND gate whose ports we can aim at. Its absolute port positions are read back from the same
// registry geometry the controller uses, so the test doesn't hard-code gate dimensions.
import { computeComponentPorts } from '@/utils/portGeometry'
const gate = { id: 'and1', type: 'and-gate', x: 20, y: 10, props: {} }
const gatePorts = computeComponentPorts(gate)
const gateInput = (() => {
  const p = gatePorts.find(q => q.direction === 'input')
  return P(gate.x + p.x, gate.y + p.y)
})()
const gateOutput = (() => {
  const p = gatePorts.find(q => q.direction === 'output')
  return P(gate.x + p.x, gate.y + p.y)
})()

describe('useDigitalWiring', () => {
  let components, wires, junctions, wm, digital, applyEdit

  beforeEach(() => {
    components = ref([gate])
    wires = ref([])
    junctions = ref([])
    wm = useWireController(components, 20, { wires, wireJunctions: junctions })
    applyEdit = vi.fn(edits => edits.forEach(e => applyWireEdit(wires.value, junctions.value, e)))
    digital = useDigitalWiring({
      wireManagement: wm,
      getWires: () => wires.value,
      getJunctions: () => junctions.value,
      getComponents: () => components.value,
      circuitManager: null,
      applyEdit
    })
  })

  it('start anchors a drawing at the point, reusing the wire preview state', () => {
    digital.start(P(2, 2))
    expect(wm.drawingWire.value).toBe(true)
    expect(wm.wirePoints.value).toEqual([P(2, 2)])
    expect(digital.isDrawing.value).toBe(true)
  })

  it('the first move decides which leg of the L comes first', () => {
    digital.start(P(2, 2))
    digital.move(P(2, 6)) // vertical first
    expect(wm.wireDirection.value).toBe('vertical')
    digital.move(P(8, 6)) // already decided — stays vertical
    expect(wm.wireDirection.value).toBe('vertical')

    digital.stop()
    digital.start(P(2, 2))
    digital.move(P(5, 2))
    expect(wm.wireDirection.value).toBe('horizontal')
  })

  it('a move that does not leave the anchor decides nothing', () => {
    digital.start(P(2, 2))
    digital.move(P(2, 2))
    digital.move(P(2, 5))
    expect(wm.wireDirection.value).toBe('vertical')
  })

  it('commit on empty grid stores the leg and continues from its end', () => {
    digital.start(P(2, 2))
    digital.move(P(6, 2))
    expect(digital.commit(P(6, 4))).toBe('continue')
    expect(applyEdit).toHaveBeenCalledTimes(1)
    expect(wires.value).toHaveLength(1)
    expect(wires.value[0].points).toEqual([P(2, 2), P(6, 2), P(6, 4)])
    expect(wm.drawingWire.value).toBe(true)
    expect(wm.wirePoints.value).toEqual([P(6, 4)])
  })

  it('successive commits build ONE wire (merged), one edit per click', () => {
    digital.start(P(2, 2))
    digital.move(P(6, 2))
    digital.commit(P(6, 2))
    digital.move(P(6, 5))
    digital.commit(P(6, 5))
    expect(applyEdit).toHaveBeenCalledTimes(2)
    expect(wires.value).toHaveLength(1)
    expect(wires.value[0].points).toEqual([P(2, 2), P(6, 2), P(6, 5)])
  })

  it('commit on a pin stops drawing', () => {
    digital.start(P(2, gateInput.y))
    digital.move(P(3, gateInput.y))
    expect(digital.commit(gateInput)).toBe('stop')
    expect(wm.drawingWire.value).toBe(false)
    expect(digital.isDrawing.value).toBe(false)
    expect(wires.value[0].endConnection.pos).toEqual(gateInput)
  })

  it('commit onto an existing wire stops drawing and adds a junction', () => {
    wires.value.push({
      id: 'trunk',
      points: [P(0, 0), P(10, 0)],
      startConnection: { pos: P(0, 0), portType: 'output' },
      endConnection: { pos: P(10, 0), portType: 'input' }
    })
    digital.start(P(5, 5))
    digital.move(P(5, 3))
    expect(digital.commit(P(5, 0))).toBe('stop')
    expect(junctions.value).toHaveLength(1)
    expect(junctions.value[0].pos).toEqual(P(5, 0))
  })

  it('a zero-length commit stores nothing and keeps drawing', () => {
    digital.start(P(2, 2))
    expect(digital.commit(P(2, 2))).toBe('continue')
    expect(applyEdit).not.toHaveBeenCalled()
    expect(wm.drawingWire.value).toBe(true)
  })

  it('stop keeps what was committed and discards only the preview', () => {
    digital.start(P(2, 2))
    digital.move(P(6, 2))
    digital.commit(P(6, 2))
    digital.stop()
    expect(wires.value).toHaveLength(1)
    expect(wm.drawingWire.value).toBe(false)
    expect(applyEdit).toHaveBeenCalledTimes(1)
  })

  it('clicking the free end of a stopped wire continues it into the same wire', () => {
    digital.start(gateOutput)
    digital.move(P(gateOutput.x + 3, gateOutput.y))
    digital.commit(P(gateOutput.x + 3, gateOutput.y))
    digital.stop()

    const end = P(gateOutput.x + 3, gateOutput.y)
    digital.start(end)
    digital.move(P(end.x, end.y + 4))
    digital.commit(P(end.x, end.y + 4))
    expect(wires.value).toHaveLength(1)
    expect(wires.value[0].points[0]).toEqual(gateOutput)
    expect(wires.value[0].points[wires.value[0].points.length - 1]).toEqual(P(end.x, end.y + 4))
  })

  it('flip swaps which leg comes first', () => {
    digital.start(P(2, 2))
    digital.move(P(6, 6))
    const before = wm.wireDirection.value
    digital.flip()
    expect(wm.wireDirection.value).not.toBe(before)
    digital.move(P(7, 7)) // the flip sticks
    expect(wm.wireDirection.value).not.toBe(before)
  })

  it('is no longer drawing once the shared drawing is cancelled elsewhere (e.g. Esc)', () => {
    digital.start(P(2, 2))
    wm.cancelWireDrawing()
    expect(digital.isDrawing.value).toBe(false)
    expect(digital.commit(P(5, 5))).toBe('stop')
    expect(applyEdit).not.toHaveBeenCalled()
  })

  it('an L whose corner lands on a pin connects there: two wires, one undo step', () => {
    // from below the AND input, go up first then left: the L's corner is exactly the pin
    digital.start(P(gateInput.x, gateInput.y + 4))
    digital.move(P(gateInput.x, gateInput.y + 3))
    expect(wm.wireDirection.value).toBe('vertical')
    expect(digital.commit(P(gateInput.x - 5, gateInput.y))).toBe('continue')
    expect(applyEdit).toHaveBeenCalledTimes(1)
    expect(wires.value).toHaveLength(2)
    const ends = wires.value.flatMap(w => [w.points[0], w.points[w.points.length - 1]])
    expect(ends.filter(e => e.x === gateInput.x && e.y === gateInput.y)).toHaveLength(2)
  })

  it('gives every committed wire a unique wire_ id', () => {
    digital.start(P(0, 0))
    digital.commit(P(3, 0))
    digital.stop()
    digital.start(P(0, 5))
    digital.commit(P(3, 5))
    const ids = wires.value.map(w => w.id)
    expect(new Set(ids).size).toBe(2)
    ids.forEach(id => expect(id.startsWith('wire_')).toBe(true))
  })
})
