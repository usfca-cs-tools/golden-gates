import { ref, computed } from 'vue'
import { withoutRunState } from '../utils/componentEdit'

const MAX_HISTORY = 50

/**
 * Snapshot-based undo history for circuit editing.
 *
 * Usage:
 *   const { pushSnapshot, undo, canUndo } = useUndoHistory(circuitManager)
 *
 * Call pushSnapshot() BEFORE any mutating action.
 * Call undo() to restore the most recent snapshot.
 */
export function useUndoHistory(circuitManager) {
  // Stack of { tabId, components, wires, wireJunctions }. `history` is the past (undo);
  // `redoStack` is the future you undid your way out of. Both are bounded by MAX_HISTORY:
  // redoStack can never hold more than you've undone.
  const history = ref([])
  const redoStack = ref([])
  // Key of the run of edits the top snapshot stands for (see pushSnapshot); null when the top
  // snapshot must not absorb further edits.
  let coalesceKey = null
  // True while the top snapshot was pushed with a redo stack still standing: whether that action
  // forked the timeline (a real change) or changed nothing is only known once the circuit can be
  // compared with it, at the next push, undo or redo (see settleFork).
  const forkPending = ref(false)

  function takeSnapshot() {
    const circuit = circuitManager.activeCircuit?.value
    if (!circuit) return null
    return {
      tabId: circuitManager.activeTabId?.value,
      components: JSON.parse(JSON.stringify(circuit.components || [])),
      wires: JSON.parse(JSON.stringify(circuit.wires || [])),
      wireJunctions: JSON.parse(JSON.stringify(circuit.wireJunctions || []))
    }
  }

  /**
   * A Test's pass/fail badge reflects the last run, so any edit to the circuit
   * makes it stale. pushSnapshot() runs before every mutating action, so reset
   * Test badges to 'pending' here — one chokepoint, no per-editor code — which
   * also prevents a stale green check from being mistaken for a current pass.
   */
  function clearTestStatuses() {
    const circuit = circuitManager.activeCircuit?.value
    if (!circuit?.components) return
    for (const comp of circuit.components) {
      if (comp.type === 'test' && comp.props?.status && comp.props.status !== 'pending') {
        comp.props = { ...comp.props, status: 'pending' }
      }
    }
  }

  /**
   * Save a snapshot of the current circuit state onto the history stack.
   *
   * `coalesceKey` folds a run of edits into one undo step: the inspector emits an update per
   * keystroke, so typing "G1" into a label would otherwise take two Ctrl+Z to undo. A push with
   * the same key as the previous push, on the same tab, with nothing else touching the history
   * in between, keeps the snapshot already taken before the first edit of the run.
   */
  function pushSnapshot({ coalesceKey: key = null } = {}) {
    const top = history.value[history.value.length - 1]
    if (key && key === coalesceKey && top?.tabId === circuitManager.activeTabId?.value) {
      clearTestStatuses()
      return
    }
    settleFork()
    const s = takeSnapshot()
    coalesceKey = s ? key : null
    if (!s) return
    history.value.push(s)
    if (history.value.length > MAX_HISTORY) {
      history.value.shift()
    }
    // A fresh edit forks the timeline: whatever you'd undone can no longer be redone. But the
    // snapshot comes before the action, which may change nothing; settleFork decides later.
    forkPending.value = redoStack.value.length > 0
    clearTestStatuses()
  }

  /**
   * What a snapshot looks like for "would restoring it change anything?". Test badges are left out:
   * pushSnapshot resets them after capturing, so they differ even when nothing was edited.
   */
  function contentKey(rawState, ignoreRunState) {
    const state = ignoreRunState ? withoutRunState(rawState) : rawState
    const components = (state.components || []).map(c =>
      c.type === 'test' && c.props?.status ? { ...c, props: { ...c.props, status: undefined } } : c
    )
    return JSON.stringify([components, state.wires || [], state.wireJunctions || []])
  }

  /**
   * Resolve a pending fork: if the circuit no longer matches the snapshot pushed before the last
   * action, that action was a real edit and what you'd undone can no longer be redone. If it still
   * matches, the action changed nothing, and Redo keeps working as in Digital.
   */
  function settleFork() {
    if (!forkPending.value) return
    forkPending.value = false
    if (lastActionChangedCircuit()) redoStack.value = []
  }

  // Whether the circuit has moved on from the snapshot on top of the history.
  function lastActionChangedCircuit() {
    const top = history.value[history.value.length - 1]
    if (!top) return false
    const circuit = top.tabId
      ? circuitManager.allCircuits?.value?.get(top.tabId)
      : circuitManager.activeCircuit?.value
    // What a running simulation writes (Input toggles, Output readings) is not an edit.
    return !circuit || contentKey(top, true) !== contentKey(circuit, true)
  }

  /**
   * Pop snapshots off `from` until one would change its circuit, and return it (or null).
   *
   * Skipped: a snapshot whose circuit no longer exists — its tab was closed, or loading a project
   * replaced every circuit. Splicing an old (often empty) snapshot into whatever circuit is now
   * active would wipe the current one ("open a project, edit, undo -> whole circuit vanishes").
   *
   * Also skipped: a snapshot identical to its circuit as it is now. Snapshots are taken before an
   * action that may then change nothing (Ctrl+D or Delete with nothing selected, pasting an empty
   * clipboard, a drag cancelled with Esc or released where it started). Restoring one is a Ctrl+Z
   * that visibly does nothing; Digital records only real modifications, so skip them.
   */
  function popRestorable(from, ignoreRunState) {
    const circuits = circuitManager.allCircuits?.value
    while (from.value.length > 0) {
      const target = from.value.pop()
      const circuit = target.tabId
        ? circuits?.get(target.tabId)
        : circuitManager.activeCircuit?.value
      if (!circuit) continue
      if (contentKey(target, ignoreRunState) === contentKey(circuit, ignoreRunState)) continue
      return target
    }
    return null
  }

  /**
   * Pop `from`, restore it, and push the pre-restore state onto `to` — the shared body of undo
   * (past -> future) and redo (future -> past). Capturing the current state as we go is what
   * makes the two operations invertible.
   */
  function restoreFrom(from, to, { ignoreRunState = false } = {}) {
    coalesceKey = null
    settleFork()
    const target = popRestorable(from, ignoreRunState)
    if (!target) return

    // Switch to the tab the snapshot was taken on, if different
    if (target.tabId && target.tabId !== circuitManager.activeTabId?.value) {
      circuitManager.navigateToCircuit?.(target.tabId)
    }

    const circuit = circuitManager.activeCircuit?.value
    // Only restore if we're actually on the snapshot's tab (navigate may have no-op'd).
    if (!circuit || (target.tabId && circuitManager.activeTabId?.value !== target.tabId)) return

    // Save the current (pre-restore) state onto the opposite stack so this move can be reversed.
    const current = takeSnapshot()
    if (current) to.value.push(current)

    circuit.components.splice(0, circuit.components.length, ...target.components)
    circuit.wires.splice(0, circuit.wires.length, ...target.wires)
    circuit.wireJunctions.splice(0, circuit.wireJunctions.length, ...target.wireJunctions)
    // The circuit now differs from what was last saved; the save-on-quit prompt and the
    // save-changed-circuits pass both go by this flag.
    circuitManager.markCircuitAsModified?.(circuitManager.activeTabId?.value)
  }

  /** Restore the most recent snapshot from the history stack. */
  function undo(options) {
    restoreFrom(history, redoStack, options)
  }

  /** Re-apply the most recently undone snapshot. */
  function redo(options) {
    restoreFrom(redoStack, history, options)
  }

  /** Discard the most recently pushed snapshot without restoring it. Used to cancel a
   * speculative edit (e.g. a drag-to-place that snapshotted on create but was then aborted)
   * so it leaves no phantom entry on the undo stack. */
  function dropLastSnapshot() {
    coalesceKey = null
    forkPending.value = false
    history.value.pop()
  }

  /** End the current run of coalesced edits, e.g. when the user moves on to another component. */
  function endCoalescing() {
    coalesceKey = null
  }

  /** Drop all history — e.g. when loading a project replaces every circuit, so old snapshots
   * reference tabs that no longer exist. */
  function clear() {
    coalesceKey = null
    forkPending.value = false
    history.value = []
    redoStack.value = []
  }

  /** True when there is at least one snapshot to restore / re-apply. */
  const canUndo = computed(() => history.value.length > 0)
  // A pending fork is settled here too, so canRedo is right before the next history action.
  const canRedo = computed(
    () => redoStack.value.length > 0 && !(forkPending.value && lastActionChangedCircuit())
  )

  return {
    pushSnapshot,
    dropLastSnapshot,
    endCoalescing,
    undo,
    redo,
    clear,
    canUndo,
    canRedo
  }
}
