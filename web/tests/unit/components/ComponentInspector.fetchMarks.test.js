import { describe, it, expect, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import ComponentInspector from '@/components/ComponentInspector.vue'
import MemoryDataTable from '@/components/MemoryDataTable.vue'
import AsmSourceView from '@/components/AsmSourceView.vue'
import { fetchHighlights } from '@/utils/fetchHighlights'
import { useViewMode } from '@/composables/useViewMode'
import Checkbox from 'primevue/checkbox'

const { setViewMode } = useViewMode()

// The inspector turns the selected chipsROM's live read into fetch marks once and hands the
// same object to both the words table and the source view.

const WORD_LINES = [1, 1, 2]
const chipsROM = () => ({
  id: 'c1',
  type: 'chipsROM',
  props: {
    label: 'IMEM',
    addressBits: 2,
    sources: [{ name: 'a.s', text: 'li a0, 5\nret\n' }],
    words: [0x13, 0x93, 0x67],
    wordLines: WORD_LINES
  }
})
const rom = () => ({
  id: 'r1',
  type: 'rom',
  props: { label: 'ROM', addressBits: 2, dataBits: 8, data: [1, 2, 3, 4] }
})

const mountInspector = props =>
  shallowMount(ComponentInspector, { props, global: { mocks: { $t: k => k } } })

const table = wrapper => wrapper.findComponent(MemoryDataTable)
const source = wrapper => wrapper.findComponent(AsmSourceView)

describe('ComponentInspector fetch marks', () => {
  // The words table only shows in Separate; Listing hides it (showsListing).
  beforeEach(() => setViewMode('separate'))

  it('passes fetchHighlights(liveRead) to both the table and the source view', () => {
    const liveRead = { address: 2, sel: 1, jumpedFrom: 0 }
    const wrapper = mountInspector({ component: chipsROM(), liveRead })
    const expected = fetchHighlights(liveRead, WORD_LINES, 3)
    expect(table(wrapper).props('fetchMarks')).toEqual(expected)
    expect(source(wrapper).props('fetchMarks')).toEqual(expected)
  })

  it('gives a chipsROM with no reads yet an empty mark set, not null', () => {
    const marks = table(mountInspector({ component: chipsROM() })).props('fetchMarks')
    expect(marks).toEqual(fetchHighlights(null))
    expect(marks.current).toBeNull()
  })

  it('counts padding as past the end (wordCount is words, not the padded table)', () => {
    const liveRead = { address: 3, sel: 1, jumpedFrom: null }
    const marks = table(mountInspector({ component: chipsROM(), liveRead })).props('fetchMarks')
    expect(marks.pastEnd).toBe(true)
    expect(marks.currentLine).toBeNull()
  })

  it('follows a new liveRead', async () => {
    const wrapper = mountInspector({ component: chipsROM(), liveRead: { address: 0, sel: 1, jumpedFrom: null } })
    await wrapper.setProps({ liveRead: { address: 1, sel: 0, jumpedFrom: null } })
    expect(table(wrapper).props('fetchMarks')).toMatchObject({ current: 1, dim: true })
  })

  it('gives a plain ROM no fetch marks, even if a liveRead is passed', () => {
    const wrapper = mountInspector({ component: rom(), liveRead: { address: 1, sel: 1, jumpedFrom: null } })
    expect(table(wrapper).props('fetchMarks')).toBeNull()
  })

  it.each([true, false])('passes fetchHintVisible=%s to the source view', visible => {
    const wrapper = mountInspector({ component: chipsROM(), fetchHintVisible: visible })
    expect(source(wrapper).props('fetchHintVisible')).toBe(visible)
  })

  it('still gives the source view marks in Listing, where the table is hidden', () => {
    setViewMode('listing')
    const liveRead = { address: 1, sel: 1, jumpedFrom: null }
    const wrapper = mountInspector({ component: chipsROM(), liveRead })
    expect(table(wrapper).exists()).toBe(false)
    expect(source(wrapper).props('fetchMarks')).toEqual(fetchHighlights(liveRead, WORD_LINES, 3))
  })
})

// Live fetch pin (§11.7): the inspector shows the checkbox and emits an action; App owns the pin.
describe('ComponentInspector Live fetch toggle', () => {
  // shallowMount stubs Checkbox, and its stub exposes the bound props as attributes.
  const liveFetch = wrapper =>
    wrapper.findAllComponents(Checkbox).find(c => c.attributes('inputid') === 'live-fetch')

  it.each([false, true])('shows the pin state (%s)', pinned => {
    const wrapper = mountInspector({ component: chipsROM(), liveFetchPinned: pinned })
    expect(liveFetch(wrapper).attributes('modelvalue')).toBe(String(pinned))
  })

  it('emits toggleLiveFetch with the component when clicked', async () => {
    const component = chipsROM()
    const wrapper = mountInspector({ component })
    await liveFetch(wrapper).vm.$emit('update:modelValue', true)
    expect(wrapper.emitted('action')).toEqual([[{ action: 'toggleLiveFetch', circuit: null, component }]])
  })

  it('has no Live fetch toggle on a plain ROM', () => {
    expect(liveFetch(mountInspector({ component: rom() }))).toBeUndefined()
  })
})
