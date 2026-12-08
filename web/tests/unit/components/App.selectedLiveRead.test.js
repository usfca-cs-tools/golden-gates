import { describe, it, expect, vi } from 'vitest'
import { reactive, computed } from 'vue'

vi.mock('@/composables/usePythonEngine', () => ({
  usePythonEngine: () => ({ updateInput: vi.fn() })
}))

import App from '@/App.vue'

// App needs the whole canvas to mount, so run the real computed against a reactive `this`.
const ctx = () =>
  reactive({
    selectedComponent: null,
    pinnedComponent: null,
    liveReads: new Map(),
    get inspectedComponent() {
      return App.computed.inspectedComponent.call(this)
    }
  })
const selectedLiveRead = c => computed(() => App.computed.selectedLiveRead.call(c))
const inspected = c => computed(() => App.computed.inspectedComponent.call(c))

describe('App selectedLiveRead', () => {
  it('is null with nothing selected', () => {
    expect(selectedLiveRead(ctx()).value).toBeNull()
  })

  it('is null for a selected component with no reads', () => {
    const c = ctx()
    c.selectedComponent = { id: 'c1', type: 'chipsROM' }
    expect(selectedLiveRead(c).value).toBeNull()
  })

  it("is the selected component's entry, keyed by id", () => {
    const c = ctx()
    const entry = { address: 3, sel: 1, jumpedFrom: 1 }
    c.liveReads.set('c1', entry)
    c.liveReads.set('c2', { address: 0, sel: 1, jumpedFrom: null })
    c.selectedComponent = { id: 'c1', type: 'chipsROM' }
    expect(selectedLiveRead(c).value).toEqual(entry)
  })

  it('follows new reads and a changed selection', () => {
    const c = ctx()
    c.selectedComponent = { id: 'c1', type: 'chipsROM' }
    const live = selectedLiveRead(c)
    expect(live.value).toBeNull()
    c.liveReads.set('c1', { address: 4, sel: 1, jumpedFrom: null })
    expect(live.value).toMatchObject({ address: 4 })
    c.liveReads.set('c2', { address: 9, sel: 1, jumpedFrom: null })
    c.selectedComponent = { id: 'c2', type: 'chipsROM' }
    expect(live.value).toMatchObject({ address: 9 })
    c.liveReads.clear()
    expect(live.value).toBeNull()
  })
})

// Live fetch pin (§11.7): the pinned chipsROM holds the pane through canvas clicks.
describe('App inspectedComponent', () => {
  const rom = { id: 'c1', type: 'chipsROM' }
  const other = { id: 'and1', type: 'and' }

  it('follows the selection with no pin', () => {
    const c = ctx()
    const shown = inspected(c)
    c.selectedComponent = other
    expect(shown.value).toEqual(other)
    c.selectedComponent = null
    expect(shown.value).toBeNull()
  })

  it('stays on the pinned chipsROM when another component is selected or the canvas is cleared', () => {
    const c = ctx()
    c.selectedComponent = rom
    c.pinnedComponent = rom
    const shown = inspected(c)
    c.selectedComponent = other
    expect(shown.value).toStrictEqual(rom)
    c.selectedComponent = null
    expect(shown.value).toStrictEqual(rom)
  })

  it('returns to the selection when unpinned', () => {
    const c = ctx()
    c.pinnedComponent = rom
    c.selectedComponent = other
    const shown = inspected(c)
    c.pinnedComponent = null
    expect(shown.value).toStrictEqual(other)
  })

  it("reads the pinned ROM's live read, not the selection's", () => {
    const c = ctx()
    c.liveReads.set('c1', { address: 2, sel: 1, jumpedFrom: null })
    c.liveReads.set('and1', { address: 9, sel: 1, jumpedFrom: null })
    c.pinnedComponent = rom
    c.selectedComponent = other
    expect(selectedLiveRead(c).value).toMatchObject({ address: 2 })
  })
})
