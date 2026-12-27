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

/**
 * Run `restore` (an undo or redo that replaces the circuit's components) and then put each Input
 * still present back to the value it had before. While the circuit runs, an Input's value is what
 * the user is driving the simulation with and what the engine holds: toggling it is not an undo
 * step (see RUNTIME_ONLY_FIELDS), so undoing a real edit must not silently rewind it either — the
 * canvas would show one value while the engine simulates another.
 */
export function keepingInputValues(getComponents, restore) {
  const before = getComponents()
  const values = new Map()
  for (const c of before) {
    if (c.type === 'input') values.set(c.id, { value: c.props?.value, base: c.props?.base })
  }
  restore()
  const components = getComponents()
  // An undo that switched to another circuit's tab: its inputs aren't the ones being driven.
  if (components !== before) return
  components.forEach((c, i) => {
    const kept = values.get(c.id)
    if (c.type !== 'input' || !kept) return
    if (c.props?.value === kept.value && c.props?.base === kept.base) return
    components.splice(i, 1, { ...c, props: { ...c.props, value: kept.value, base: kept.base } })
  })
}
