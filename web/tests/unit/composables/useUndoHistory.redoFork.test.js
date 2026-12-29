import { describe, it, expect } from 'vitest'
import { useCircuitModel } from '@/composables/useCircuitModel'
import { useUndoHistory } from '@/composables/useUndoHistory'

// Every action snapshots first, before knowing whether it will change anything. Only a real
// change forks the timeline; an action that changed nothing (Ctrl+D with nothing selected, a
// click with a 2px jitter) must leave what you undid available to redo, as in Digital.
describe('redo survives actions that change nothing', () => {
  function undoneEdit() {
    const cm = useCircuitModel()
    const circuit = cm.activeCircuit.value
    const history = useUndoHistory(cm)
    history.pushSnapshot()
    circuit.components.push({ id: 'g', type: 'and-gate', x: 0, y: 0, props: {} })
    history.undo()
    return { circuit, history }
  }

  it('a no-op action keeps redo', () => {
    const { circuit, history } = undoneEdit()
    history.pushSnapshot() // changed nothing
    history.redo()
    expect(circuit.components.map(c => c.id)).toEqual(['g'])
  })

  it('a real edit still forks the timeline', () => {
    const { circuit, history } = undoneEdit()
    history.pushSnapshot()
    circuit.components.push({ id: 'h', type: 'or-gate', x: 5, y: 0, props: {} })
    history.redo()
    expect(circuit.components.map(c => c.id)).toEqual(['h'])
  })

  it('a real edit then undo leaves nothing to redo but that edit', () => {
    const { circuit, history } = undoneEdit()
    history.pushSnapshot()
    circuit.components.push({ id: 'h', type: 'or-gate', x: 5, y: 0, props: {} })
    history.undo()
    expect(circuit.components).toEqual([])
    history.redo()
    expect(circuit.components.map(c => c.id)).toEqual(['h'])
    history.redo()
    expect(circuit.components.map(c => c.id)).toEqual(['h'])
  })

  it('a real edit followed by a no-op push still forks', () => {
    const { circuit, history } = undoneEdit()
    history.pushSnapshot()
    circuit.components.push({ id: 'h', type: 'or-gate', x: 5, y: 0, props: {} })
    history.pushSnapshot() // nothing selected, etc.
    history.redo()
    expect(circuit.components.map(c => c.id)).toEqual(['h'])
  })
})
