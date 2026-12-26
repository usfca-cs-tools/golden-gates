import { describe, it, expect } from 'vitest'
import { useCircuitModel } from '@/composables/useCircuitModel'
import { useUndoHistory } from '@/composables/useUndoHistory'

// Undo and redo change the circuit, so they must mark it unsaved: the save-on-quit prompt and the
// "save changed circuits" pass both skip a circuit whose hasUnsavedChanges is false.
describe('undo/redo mark the circuit as modified', () => {
  function savedAfterEdit() {
    const cm = useCircuitModel()
    const circuit = cm.activeCircuit.value
    const history = useUndoHistory(cm)
    history.pushSnapshot()
    circuit.components.push({ id: 'g', type: 'and-gate', x: 0, y: 0, props: {} })
    cm.markCircuitAsSaved(cm.activeTabId.value)
    return { cm, circuit, history }
  }

  it('after save, undo leaves the circuit unsaved', () => {
    const { circuit, history } = savedAfterEdit()
    history.undo()
    expect(circuit.components).toHaveLength(0)
    expect(circuit.hasUnsavedChanges).toBe(true)
  })

  it('after save, redo leaves the circuit unsaved', () => {
    const { cm, circuit, history } = savedAfterEdit()
    history.undo()
    cm.markCircuitAsSaved(cm.activeTabId.value)
    history.redo()
    expect(circuit.components).toHaveLength(1)
    expect(circuit.hasUnsavedChanges).toBe(true)
  })

  it('an undo with nothing to restore leaves a saved circuit saved', () => {
    const cm = useCircuitModel()
    const history = useUndoHistory(cm)
    cm.markCircuitAsSaved(cm.activeTabId.value)
    history.undo()
    expect(cm.activeCircuit.value.hasUnsavedChanges).toBe(false)
  })
})
