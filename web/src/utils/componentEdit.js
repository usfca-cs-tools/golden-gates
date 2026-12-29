// What an inspector edit to a component changed, for the undo history. Each field the inspector
// writes is either a top-level component field (x, y, ...) or one of its props.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** The fields that differ between two versions of a component, e.g. ['props.label', 'x']. */
export function changedFields(before, after) {
  const changed = []
  const topKeys = new Set([...Object.keys(before), ...Object.keys(after)])
  topKeys.delete('props')
  for (const key of topKeys) {
    if (!same(before[key], after[key])) changed.push(key)
  }
  const beforeProps = before.props || {}
  const afterProps = after.props || {}
  for (const key of new Set([...Object.keys(beforeProps), ...Object.keys(afterProps)])) {
    if (!same(beforeProps[key], afterProps[key])) changed.push(`props.${key}`)
  }
  return changed.sort()
}

// Setting an input's value (and the base it is shown in) while the circuit runs drives the
// simulation; it is not an edit to undo, and an undo step per toggle would push real edits out of
// the 50-step history.
const RUNTIME_ONLY_FIELDS = new Set(['props.value', 'props.base'])

/**
 * Groups inspector edits into undo steps. The inspector emits an update per keystroke, so
 * `keyFor` gives successive edits the same key while they stay on one component and keep touching
 * a field the run has already changed: typing "0x3C" into a value changes {base, value}, then just
 * {value}, and is still one step. An edit to a field the run hasn't touched starts a new run.
 * Pass the key to the undo history's pushSnapshot({ coalesceKey }).
 */
export function createEditCoalescer() {
  let run = null // { id, fields: Set, key }
  let runCount = 0

  /**
   * The undo key for replacing `before` with `after`, or null if it is not an undo step.
   * `undoable: false` marks an update a field made by itself (a ROM table padding its data).
   */
  function keyFor(before, after, { isRunning = false, undoable = true } = {}) {
    if (!undoable || !before || !after) return null
    const changed = changedFields(before, after)
    if (changed.length === 0) return null
    if (isRunning && changed.every(field => RUNTIME_ONLY_FIELDS.has(field))) return null

    if (run && run.id === after.id && changed.some(field => run.fields.has(field))) {
      changed.forEach(field => run.fields.add(field))
      return run.key
    }
    run = { id: after.id, fields: new Set(changed), key: `${after.id}|${++runCount}` }
    return run.key
  }

  /** End the current run: the next edit starts a new undo step. */
  function end() {
    run = null
  }

  return { keyFor, end }
}

// What a running simulation writes onto the circuit, by component type: Inputs are what the user
// drives it with, the rest is what the engine reports back. Mirrors what saving strips as run
// state (useFileService buildCircuitData). Any component can also carry a run error.
const RUN_STATE_PROPS = {
  input: ['value', 'base', 'lastUpdate'],
  output: ['value', 'lastUpdate'],
  probe: ['value', 'lastUpdate'],
  ram: ['data', 'lastMemoryUpdate'],
  test: ['status', 'lastUpdate']
}
const RUN_ERROR_PROPS = ['hasError', 'hasWarning', 'errorMessageId', 'errorDetails']
const WIRE_RUN_STATE = ['value', 'stepActive', 'stepStyle']

const pick = (obj, keys) => Object.fromEntries(keys.map(k => [k, obj?.[k]]))
const runPropsOf = c => [...(RUN_STATE_PROPS[c.type] || []), ...RUN_ERROR_PROPS]

// Put `kept` back on each item of `list` with the same id whose run state the restore changed.
function restoreRunState(list, kept, keysOf, apply) {
  list.forEach((item, i) => {
    const before = kept.get(item.id)
    if (!before) return
    const now = pick(apply === 'props' ? item.props : item, keysOf(item))
    if (JSON.stringify(now) === JSON.stringify(before)) return
    list.splice(
      i,
      1,
      apply === 'props' ? { ...item, props: { ...item.props, ...before } } : { ...item, ...before }
    )
  })
}

/**
 * Run `restore` (an undo or redo that replaces the circuit's components and wires) while the
 * simulation runs, and then put back what the run has written onto each component and wire still
 * present. That state is not an edit: toggling an Input is not an undo step (see
 * RUNTIME_ONLY_FIELDS), and an Output shows what the engine computed. Rewinding it would leave the
 * canvas showing one value while the simulation holds another.
 */
export function keepingRunState({ getComponents, getWires }, restore) {
  const components = getComponents()
  const wires = getWires()
  const keptComponents = new Map(components.map(c => [c.id, pick(c.props, runPropsOf(c))]))
  const keptWires = new Map(wires.filter(w => w.id).map(w => [w.id, pick(w, WIRE_RUN_STATE)]))
  restore()
  // An undo that switched to another circuit's tab: that circuit's state isn't the one running.
  if (getComponents() !== components) return
  restoreRunState(components, keptComponents, runPropsOf, 'props')
  restoreRunState(wires, keptWires, () => WIRE_RUN_STATE, 'wire')
}

/**
 * A circuit state ({ components, wires, wireJunctions }) with everything a run writes removed:
 * what is left is the design. Undo compares states this way while the simulation runs, since a
 * step that differs only in run state would restore nothing (keepingRunState puts it back).
 */
export function withoutRunState(state) {
  const omit = (obj, keys) => {
    const copy = { ...obj }
    for (const k of keys) delete copy[k]
    return copy
  }
  return {
    ...state,
    components: (state.components || []).map(c => ({ ...c, props: omit(c.props, runPropsOf(c)) })),
    wires: (state.wires || []).map(w => omit(w, WIRE_RUN_STATE))
  }
}
