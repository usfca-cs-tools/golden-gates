import { describe, it, expect } from 'vitest'
import { changedFields, createEditCoalescer, keepingRunState } from '@/utils/componentEdit'

// Decides whether an inspector edit is an undo step, and which earlier edit it folds into: the
// inspector emits an update per keystroke, and typing "G1" into a label should undo as one step.
const gate = (props = {}, extra = {}) => ({
  id: 'g1',
  type: 'and-gate',
  x: 4,
  y: 6,
  props: { label: '', numInputs: 2, ...props },
  ...extra
})
const input = (value, base = 10, extra = {}) => ({
  id: 'in',
  type: 'input',
  x: 0,
  y: 0,
  props: { value, base, bits: 8, ...extra }
})

describe('changedFields', () => {
  it('lists changed top-level fields and props, sorted', () => {
    expect(changedFields(gate(), gate({ numInputs: 3, label: 'X' }, { y: 1 }))).toEqual([
      'props.label',
      'props.numInputs',
      'y'
    ])
  })

  it('compares nested values by content and counts added or removed props', () => {
    expect(changedFields(gate({ words: [1, 2] }), gate({ words: [1, 2] }))).toEqual([])
    expect(changedFields(gate({ words: [1, 2] }), gate({ words: [1, 3] }))).toEqual(['props.words'])
    expect(changedFields(gate(), gate({ color: 'red' }))).toEqual(['props.color'])
    const { label, ...rest } = gate().props
    expect(label).toBe('')
    expect(changedFields(gate(), { ...gate(), props: rest })).toEqual(['props.label'])
  })
})

describe('createEditCoalescer', () => {
  it('folds successive keystrokes in one field into one run', () => {
    const c = createEditCoalescer()
    const first = c.keyFor(gate(), gate({ label: 'G' }))
    expect(first).toBeTruthy()
    expect(c.keyFor(gate({ label: 'G' }), gate({ label: 'G1' }))).toBe(first)
  })

  it('keeps a value typed with a base prefix in one run although the base changes midway', () => {
    const c = createEditCoalescer()
    const k1 = c.keyFor(input(42, 10), input(0, 16)) // "0x"
    const k2 = c.keyFor(input(0, 16), input(3, 16)) // "0x3"
    const k3 = c.keyFor(input(3, 16), input(60, 16)) // "0x3C"
    expect(new Set([k1, k2, k3]).size).toBe(1)
  })

  it('starts a new run for a field the run has not touched, or another component', () => {
    const c = createEditCoalescer()
    const label = c.keyFor(gate(), gate({ label: 'G' }))
    const inputs = c.keyFor(gate({ label: 'G' }), gate({ label: 'G', numInputs: 3 }))
    const labelAgain = c.keyFor(gate({ numInputs: 3 }), gate({ numInputs: 3, label: 'H' }))
    const other = c.keyFor({ ...gate(), id: 'g2' }, { ...gate({ label: 'G' }), id: 'g2' })
    expect(new Set([label, inputs, labelAgain, other]).size).toBe(4)
  })

  it('end() makes the next edit start a new run even in the same field', () => {
    const c = createEditCoalescer()
    const first = c.keyFor(gate(), gate({ label: 'G' }))
    c.end()
    expect(c.keyFor(gate({ label: 'G' }), gate({ label: 'G1' }))).not.toBe(first)
  })

  it('is null when nothing changed or the component is unknown, without ending the run', () => {
    const c = createEditCoalescer()
    const first = c.keyFor(gate(), gate({ label: 'G' }))
    expect(c.keyFor(gate({ label: 'G' }), gate({ label: 'G' }))).toBeNull()
    expect(c.keyFor(undefined, gate({ label: 'G' }))).toBeNull()
    expect(c.keyFor(gate({ label: 'G' }), gate({ label: 'G1' }))).toBe(first)
  })

  it('while running, setting an input value (and its display base) is not an undo step', () => {
    const c = createEditCoalescer()
    expect(c.keyFor(input(0), input(1), { isRunning: true })).toBeNull()
    expect(c.keyFor(input(77, 10), input(42, 16), { isRunning: true })).toBeNull()
    // The same edits while stopped are, and a real edit during a run is too.
    expect(c.keyFor(input(77, 10), input(42, 16), { isRunning: false })).toBeTruthy()
    expect(c.keyFor(input(1), input(1, 10, { label: 'A' }), { isRunning: true })).toBeTruthy()
  })

  it('an update tagged undoable: false is not a step and does not end the run', () => {
    const c = createEditCoalescer()
    const rom = data => ({ id: 'r', type: 'rom', props: { addressBits: 2, data } })
    const bits = (b, data) => ({ ...rom(data), props: { addressBits: b, data } })
    const first = c.keyFor(bits(2, [1]), bits(3, [1]))
    expect(
      c.keyFor(bits(3, [1]), bits(3, [1, 0, 0, 0, 0, 0, 0, 0]), { undoable: false })
    ).toBeNull()
    expect(c.keyFor(bits(3, [1]), bits(4, [1]))).toBe(first)
  })
})

describe('keepingRunState', () => {
  // A restore stands in for undo: it replaces the circuit's arrays' contents in place.
  function circuit(components, wires = []) {
    return { components, wires, deps: { getComponents: () => components, getWires: () => wires } }
  }
  const replaceAll = (list, items) => () => list.splice(0, list.length, ...items)

  it('keeps the running value of an Input the restore would rewind', () => {
    const c = circuit([{ id: 'i', type: 'input', props: { value: 1, base: 10, label: 'A' } }])
    keepingRunState(
      c.deps,
      replaceAll(c.components, [
        { id: 'i', type: 'input', props: { value: 0, base: 10, label: 'B' } }
      ])
    )
    expect(c.components[0].props).toEqual({ value: 1, base: 10, label: 'B' })
  })

  it('keeps what the engine shows on an Output and on a wire', () => {
    const c = circuit(
      [{ id: 'o', type: 'output', props: { value: 0, label: 'Y' } }],
      [{ id: 'w', points: [], value: 0, stepActive: true }]
    )
    keepingRunState(c.deps, () => {
      c.components.splice(0, 1, { id: 'o', type: 'output', props: { value: 1, label: 'Z' } })
      c.wires.splice(0, 1, { id: 'w', points: [{ x: 1, y: 1 }], value: 1, stepActive: false })
    })
    expect(c.components[0].props).toEqual({ value: 0, label: 'Z' })
    expect(c.wires[0]).toEqual({ id: 'w', points: [{ x: 1, y: 1 }], value: 0, stepActive: true })
  })

  it('leaves design values and items the restore brings back alone', () => {
    const c = circuit([{ id: 'k', type: 'constant', props: { value: 3 } }])
    keepingRunState(
      c.deps,
      replaceAll(c.components, [
        { id: 'k', type: 'constant', props: { value: 5 } },
        { id: 'new', type: 'input', props: { value: 1 } }
      ])
    )
    expect(c.components.map(x => x.props.value)).toEqual([5, 1])
  })
})
