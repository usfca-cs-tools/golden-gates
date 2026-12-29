import { describe, it, expect } from 'vitest'
import { useCircuitModel } from '@/composables/useCircuitModel'
import { useUndoHistory } from '@/composables/useUndoHistory'

// pushSnapshot({ coalesceKey }) folds a run of edits with the same key (one keystroke each, from
// the inspector) into the single snapshot taken before the first of them, so one Ctrl+Z undoes
// the whole run. Anything else that touches the history ends the run.
function harness() {
  const cm = useCircuitModel()
  const circuit = cm.activeCircuit.value
  circuit.components.push({ id: 'g1', type: 'and-gate', x: 0, y: 0, props: { label: '' } })
  const history = useUndoHistory(cm)
  const label = () => circuit.components[0].props.label
  const type = text => {
    history.pushSnapshot({ coalesceKey: 'g1|props.label' })
    circuit.components[0].props = { ...circuit.components[0].props, label: text }
  }
  return { cm, circuit, history, label, type }
}

describe('undo history coalescing', () => {
  it('one undo reverts a whole run of keystrokes in one field', () => {
    const { history, label, type } = harness()
    type('G')
    type('G1')
    expect(label()).toBe('G1')
    history.undo()
    expect(label()).toBe('')
    expect(history.canUndo.value).toBe(false)
  })

  it('an ordinary snapshot in between starts a new step', () => {
    const { circuit, history, label, type } = harness()
    type('G')
    history.pushSnapshot()
    circuit.components.push({ id: 'o', type: 'output', x: 3, y: 3, props: {} })
    type('G1')

    history.undo()
    expect(label()).toBe('G')
    expect(circuit.components).toHaveLength(2)
    history.undo()
    expect(circuit.components).toHaveLength(1)
    history.undo()
    expect(label()).toBe('')
  })

  it('a different key starts a new step', () => {
    const { circuit, history, label, type } = harness()
    type('G')
    history.pushSnapshot({ coalesceKey: 'g1|x' })
    circuit.components[0].x = 5
    history.undo()
    expect(circuit.components[0].x).toBe(0)
    expect(label()).toBe('G')
  })

  it('typing again after an undo or redo is a new step', () => {
    const { history, label, type } = harness()
    type('G')
    history.undo()
    type('H')
    history.redo() // nothing to redo: the new edit forked the timeline
    expect(label()).toBe('H')
    history.undo()
    expect(label()).toBe('')

    history.redo()
    expect(label()).toBe('H')
    type('HI')
    history.undo()
    expect(label()).toBe('H')
  })

  it('endCoalescing() makes the next edit with the same key its own step', () => {
    const { history, label, type } = harness()
    type('G')
    history.endCoalescing()
    type('G1')
    history.undo()
    expect(label()).toBe('G')
  })

  it('an edit on another tab never folds into this one', () => {
    const { cm, history, type } = harness()
    type('G')
    const other = cm.createCircuit('second', { id: 'second' })
    cm.openTab('second')
    other.components.push({ id: 'g1', type: 'and-gate', x: 0, y: 0, props: { label: '' } })
    history.pushSnapshot({ coalesceKey: 'g1|props.label' })
    other.components[0].props = { label: 'X' }

    history.undo()
    expect(other.components[0].props.label).toBe('')
    expect(history.canUndo.value).toBe(true)
  })

  it('dropLastSnapshot and clear end the run', () => {
    const { history, label, type } = harness()
    type('G')
    history.clear()
    type('G1')
    history.undo()
    expect(label()).toBe('G')
    type('G2')
    history.dropLastSnapshot()
    type('G3')
    history.undo()
    expect(label()).toBe('G2')
  })
})
