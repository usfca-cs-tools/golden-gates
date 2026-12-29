import { describe, it, expect } from 'vitest'
import { useCircuitModel } from '@/composables/useCircuitModel'
import { useUndoHistory } from '@/composables/useUndoHistory'

// A snapshot pushed before an action that then changed nothing (Ctrl+D with nothing selected,
// paste of an empty clipboard, a drag cancelled with Esc) is a step that restores the circuit to
// how it already is. Ctrl+Z must skip such steps, so each press undoes something visible.
describe('undo skips steps that would change nothing', () => {
  function setup() {
    const cm = useCircuitModel()
    const circuit = cm.activeCircuit.value
    const history = useUndoHistory(cm)
    return { cm, circuit, history }
  }

  it('one Ctrl+Z undoes the real edit behind a no-op step', () => {
    const { circuit, history } = setup()
    history.pushSnapshot()
    circuit.components.push({ id: 'g', type: 'and-gate', x: 0, y: 0, props: {} })
    history.pushSnapshot() // e.g. Ctrl+D with nothing selected
    history.undo()
    expect(circuit.components).toHaveLength(0)
    expect(history.canUndo.value).toBe(false)
  })

  it('redo after skipping re-applies the real edit in one step', () => {
    const { circuit, history } = setup()
    history.pushSnapshot()
    circuit.components.push({ id: 'g', type: 'and-gate', x: 0, y: 0, props: {} })
    history.pushSnapshot()
    history.undo()
    history.redo()
    expect(circuit.components).toHaveLength(1)
    expect(history.canRedo.value).toBe(false)
  })

  it('a history of only no-op steps leaves the circuit saved', () => {
    const { cm, circuit, history } = setup()
    history.pushSnapshot()
    history.pushSnapshot()
    cm.markCircuitAsSaved(cm.activeTabId.value)
    history.undo()
    expect(history.canUndo.value).toBe(false)
    expect(circuit.hasUnsavedChanges).toBe(false)
  })

  it('a Test badge reset by the snapshot does not make a no-op step look like a change', () => {
    const { circuit, history } = setup()
    circuit.components.push({ id: 't', type: 'test', x: 0, y: 0, props: { status: 'passed' } })
    history.pushSnapshot()
    circuit.components.push({ id: 'g', type: 'and-gate', x: 0, y: 0, props: {} })
    history.pushSnapshot()
    history.undo()
    expect(circuit.components.map(c => c.id)).toEqual(['t'])
  })

  it('while running, skips a step that differs only in what the run wrote', () => {
    const { circuit, history } = setup()
    history.pushSnapshot()
    circuit.components.push({ id: 'i', type: 'input', x: 0, y: 0, props: { value: 0 } })
    history.pushSnapshot() // e.g. Ctrl+D with nothing selected, mid-run
    circuit.components.splice(0, 1, { id: 'i', type: 'input', x: 0, y: 0, props: { value: 1 } })
    history.undo({ ignoreRunState: true })
    expect(circuit.components).toHaveLength(0)
  })
})
