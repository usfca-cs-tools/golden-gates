import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: k => k }) }))

import MemoryDataTable from '@/components/MemoryDataTable.vue'
import { fetchHighlights } from '@/utils/fetchHighlights'

// chipsROM live fetch marks on the words table: one class on the cell at each marked address.

const WORDS = [0x13, 0x93, 0x67, 0]

const mountTable = props =>
  mount(MemoryDataTable, {
    props: { modelValue: WORDS, addressBits: 2, dataBits: 32, editable: false, ...props },
    global: {
      mocks: { $t: k => k },
      stubs: { Button: true, BaseSelector: true },
      directives: { tooltip: {} }
    }
  })

// Class per cell in address order, or '' for an unmarked cell. The grid can draw more cells
// than 2^addressBits, so check that the extras are never marked and return the real ones.
const cellMarks = wrapper => {
  const all = wrapper.findAll('td.memory-cell').map(td => td.classes().find(c => c.startsWith('fetch-')) ?? '')
  expect(all.slice(4).every(m => m === '')).toBe(true)
  return all.slice(0, 4)
}

const marks = (address, { sel = 1, jumpedFrom = null } = {}) =>
  fetchHighlights({ address, sel, jumpedFrom }, [], 3)

describe('MemoryDataTable fetch marks', () => {
  it('marks no cell without fetchMarks (RAM/ROM)', () => {
    expect(cellMarks(mountTable())).toEqual(['', '', '', ''])
  })

  it('marks no cell before the first read', () => {
    expect(cellMarks(mountTable({ fetchMarks: fetchHighlights(null) }))).toEqual(['', '', '', ''])
  })

  it('marks the current cell and the jumped-from cell', () => {
    expect(cellMarks(mountTable({ fetchMarks: marks(2, { jumpedFrom: 0 }) }))).toEqual([
      'fetch-jumped-from', '', 'fetch-current', ''
    ])
  })

  it('dims the current cell when sel = 0', () => {
    expect(cellMarks(mountTable({ fetchMarks: marks(1, { sel: 0 }) }))).toEqual(['', 'fetch-dim', '', ''])
  })

  it('marks a padding cell past the program', () => {
    expect(cellMarks(mountTable({ fetchMarks: marks(3) }))).toEqual(['', '', '', 'fetch-current'])
  })

  it('moves the mark when fetchMarks changes', async () => {
    const wrapper = mountTable({ fetchMarks: marks(0) })
    await wrapper.setProps({ fetchMarks: marks(1) })
    expect(cellMarks(wrapper)).toEqual(['', 'fetch-current', '', ''])
  })
})
