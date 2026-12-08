import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import AsmListingView from '@/components/AsmListingView.vue'
import { fetchHighlights } from '@/utils/fetchHighlights'

// chipsROM live fetch marks on the listing: rows are marked by address, and A past the
// program adds a "past end of program" row.

// Words 0-1: `li` pseudo on line 2 (word 1 is the ↳ row); word 2: `ret` on line 3.
const SOURCE = { name: 'a.s', text: 'loop:\nli a0, 0x12345\nret\n', labels: [['loop', 0]] }
const WORDS = [0x37, 0x13, 0x67]
const WORD_LINES = [2, 2, 3]

const mountListing = fetchMarks =>
  mount(AsmListingView, {
    props: { source: SOURCE, words: WORDS, wordLines: WORD_LINES, addressBits: 2, fetchMarks },
    global: { mocks: { $t: k => k } }
  })

const marks = (address, { sel = 1, jumpedFrom = null } = {}) =>
  fetchHighlights({ address, sel, jumpedFrom }, WORD_LINES, WORDS.length)

const markOf = tr => tr.classes().find(c => c.startsWith('fetch-')) ?? ''
const rowMarks = wrapper => wrapper.findAll('tr').map(tr => [tr.classes()[0], markOf(tr)])

describe('AsmListingView fetch marks', () => {
  it('marks no row without fetchMarks', () => {
    expect(rowMarks(mountListing(null)).every(([, m]) => m === '')).toBe(true)
  })

  it('marks the row at the current address, including a ↳ row', () => {
    expect(rowMarks(mountListing(marks(1)))).toEqual([
      ['row-header', ''],
      ['row-label', ''],
      ['row-instruction', ''],
      ['row-continuation', 'fetch-current'],
      ['row-instruction', '']
    ])
  })

  it('marks the jumped-from row beside the current one', () => {
    const rows = rowMarks(mountListing(marks(0, { jumpedFrom: 2 })))
    expect(rows[2]).toEqual(['row-instruction', 'fetch-current'])
    expect(rows[4]).toEqual(['row-instruction', 'fetch-jumped-from'])
  })

  it('dims the current row when sel = 0', () => {
    expect(rowMarks(mountListing(marks(2, { sel: 0 })))[4]).toEqual(['row-instruction', 'fetch-dim'])
  })

  it('never marks header or label rows', () => {
    for (const address of [0, 1, 2]) {
      const rows = rowMarks(mountListing(marks(address)))
      expect(rows[0][1]).toBe('')
      expect(rows[1][1]).toBe('')
    }
  })

  it('shows no past-end row inside the program', () => {
    expect(mountListing(marks(2)).find('.row-past-end').exists()).toBe(false)
  })

  it('adds a marked past-end row when A is past the program', () => {
    const wrapper = mountListing(marks(3, { jumpedFrom: 2 }))
    const row = wrapper.find('.row-past-end')
    expect(row.exists()).toBe(true)
    expect(row.classes()).toContain('fetch-current')
    expect(row.findAll('td').map(td => td.text())).toEqual(['3', '00000000', 'chipsROM.pastEnd'])
    expect(rowMarks(wrapper)[4]).toEqual(['row-instruction', 'fetch-jumped-from'])
  })
})
