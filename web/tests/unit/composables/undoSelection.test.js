import { describe, it, expect } from 'vitest'
import { computed } from 'vue'
import { useCircuitModel } from '@/composables/useCircuitModel'
import { useUndoHistory } from '@/composables/useUndoHistory'
import { useSelectionController } from '@/composables/useSelectionController'

// Wire selection is by index. Undo/redo replace the wire list wholesale, so a selected index can
// end up naming a different wire, and Delete then removes the wrong one. The canvas runs undo/redo
// through selection.preservingSelection, which carries the selection across by wire id.
const wire = (id, y) => ({
  id,
  points: [
    { x: 0, y },
    { x: 5, y }
  ]
})

function harness(wireList = [wire('A', 1), wire('B', 2), wire('C', 3)]) {
  const cm = useCircuitModel()
  const circuit = cm.activeCircuit.value
  circuit.wires.push(...wireList)
  circuit.components.push({ id: 'g1', type: 'and-gate', x: 10, y: 10, props: {} })
  const wires = computed(() => cm.activeCircuit.value?.wires || [])
  const components = computed(() => cm.activeCircuit.value?.components || [])
  const history = useUndoHistory(cm)
  const selection = useSelectionController(
    components,
    wires,
    null,
    ids => ids.forEach(id => cm.removeComponent(id)),
    index => circuit.wires.splice(index, 1)
  )
  const undo = () => selection.preservingSelection(() => history.undo())
  const redo = () => selection.preservingSelection(() => history.redo())
  const selectedIds = () => [...selection.selectedWires.value].map(i => circuit.wires[i]?.id)
  return { cm, circuit, history, selection, undo, redo, selectedIds }
}

describe('selection survives undo/redo by identity', () => {
  it('Delete after undo removes the wire the user selected, not the one at its old index', () => {
    const { circuit, history, selection, undo, selectedIds } = harness()
    selection.selectWire(0) // A
    history.pushSnapshot()
    selection.deleteSelected() // [B, C]
    selection.selectWire(1) // C
    undo() // [A, B, C]: C is now index 2

    expect(selectedIds()).toEqual(['C'])
    selection.deleteSelected()
    expect(circuit.wires.map(w => w.id)).toEqual(['A', 'B'])
  })

  it('drops a selected wire that the undo removes', () => {
    const { circuit, history, selection, undo } = harness()
    history.pushSnapshot()
    circuit.wires.push(wire('D', 4))
    selection.selectWire(3) // D
    undo() // D never existed

    expect(selection.selectedWires.value.size).toBe(0)
    selection.deleteSelected()
    expect(circuit.wires.map(w => w.id)).toEqual(['A', 'B', 'C'])
  })

  it('follows a wire across redo too', () => {
    const { circuit, history, selection, undo, redo, selectedIds } = harness()
    selection.selectWire(0)
    history.pushSnapshot()
    selection.deleteSelected() // [B, C]
    undo() // [A, B, C]
    selection.selectWire(2) // C
    redo() // [B, C]: C is index 1

    expect(selectedIds()).toEqual(['C'])
    selection.deleteSelected()
    expect(circuit.wires.map(w => w.id)).toEqual(['B'])
  })

  it('keeps a multi-selection of wires and components', () => {
    const { history, selection, undo, selectedIds } = harness()
    history.pushSnapshot()
    selection.selectWire(0)
    selection.selectWire(2, true)
    selection.selectComponent('g1', true)
    undo() // same content; the selection should stay put

    expect(selectedIds().sort()).toEqual(['A', 'C'])
    expect([...selection.selectedComponents.value]).toEqual(['g1'])
  })

  it('drops a selected component the undo removes', () => {
    const { cm, history, selection, undo } = harness()
    history.pushSnapshot()
    cm.activeCircuit.value.components.push({ id: 'g2', type: 'or-gate', x: 0, y: 0, props: {} })
    selection.selectComponent('g2')
    undo()

    expect(selection.selectedComponents.value.size).toBe(0)
  })

  it('never guesses between wires that share an id, or wires with no id', () => {
    const { circuit, history, selection, undo } = harness([
      wire('dup', 1),
      wire('dup', 2),
      {
        points: [
          { x: 0, y: 3 },
          { x: 5, y: 3 }
        ]
      },
      wire('E', 4)
    ])
    history.pushSnapshot()
    selection.selectWire(0)
    selection.selectWire(2, true)
    selection.selectWire(3, true)
    undo()

    // Only the unambiguous wire is still selected.
    expect([...selection.selectedWires.value].map(i => circuit.wires[i].id)).toEqual(['E'])
  })

  it('an undo with nothing to restore leaves the selection alone', () => {
    const { history, selection, undo, selectedIds } = harness()
    expect(history.canUndo.value).toBe(false)
    selection.selectWire(1)
    undo()
    expect(selectedIds()).toEqual(['B'])
  })
})
