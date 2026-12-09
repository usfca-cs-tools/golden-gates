import { describe, it, expect } from 'vitest'
import { fetchHighlights, addressClass, lineClass } from '@/utils/fetchHighlights'

// 4 words; words 0 and 1 are one `li` pseudo-instruction on line 2.
const WORD_LINES = [2, 2, 5, 6]
const COUNT = 4

const read = (address, { sel = 1, jumpedFrom = null } = {}) => ({ address, sel, jumpedFrom })

describe('fetchHighlights', () => {
  it('marks nothing before the first read', () => {
    expect(fetchHighlights(undefined, WORD_LINES, COUNT)).toEqual({
      current: null, jumpedFrom: null, currentLine: null, jumpedLine: null, dim: false, pastEnd: false
    })
  })

  it('sel = 1, address in program: solid current mark and its source line', () => {
    expect(fetchHighlights(read(2), WORD_LINES, COUNT)).toEqual({
      current: 2, jumpedFrom: null, currentLine: 5, jumpedLine: null, dim: false, pastEnd: false
    })
  })

  it('sel = 0: dimmed at the address', () => {
    const h = fetchHighlights(read(3, { sel: 0 }), WORD_LINES, COUNT)
    expect(h.dim).toBe(true)
    expect(h.current).toBe(3)
    expect(h.currentLine).toBe(6)
  })

  it('address past program: pastEnd, padding cell still current, no source line', () => {
    const h = fetchHighlights(read(5), WORD_LINES, COUNT)
    expect(h).toMatchObject({ current: 5, currentLine: null, pastEnd: true })
  })

  it('address at exactly wordCount is past end', () => {
    expect(fetchHighlights(read(4), WORD_LINES, COUNT).pastEnd).toBe(true)
    expect(fetchHighlights(read(3), WORD_LINES, COUNT).pastEnd).toBe(false)
  })

  it('non-sequential step: jumped-from address and its source line', () => {
    const h = fetchHighlights(read(0, { jumpedFrom: 3 }), WORD_LINES, COUNT)
    expect(h).toMatchObject({ current: 0, jumpedFrom: 3, currentLine: 2, jumpedLine: 6 })
  })

  it('jumped-from on the same source line as current: line shows current only', () => {
    // jump back from the ↳ word of the li to its first word
    const h = fetchHighlights(read(0, { jumpedFrom: 1 }), WORD_LINES, COUNT)
    expect(h).toMatchObject({ current: 0, jumpedFrom: 1, currentLine: 2, jumpedLine: null })
  })

  it('jump out of padding: jumped-from cell kept, no jumped-from line', () => {
    const h = fetchHighlights(read(0, { jumpedFrom: 7 }), WORD_LINES, COUNT)
    expect(h).toMatchObject({ jumpedFrom: 7, jumpedLine: null, currentLine: 2 })
  })

  it('1.7 file (no wordLines): cell marks only, not past end inside the program', () => {
    const h = fetchHighlights(read(2, { jumpedFrom: 0 }), [], COUNT)
    expect(h).toEqual({
      current: 2, jumpedFrom: 0, currentLine: null, jumpedLine: null, dim: false, pastEnd: false
    })
  })

  it('defaults treat a missing program as empty', () => {
    expect(fetchHighlights(read(0))).toMatchObject({ current: 0, currentLine: null, pastEnd: true })
  })
})

describe('addressClass / lineClass', () => {
  const marks = (over = {}) => ({ ...fetchHighlights(read(3, { jumpedFrom: 1 }), WORD_LINES, COUNT), ...over })

  it('marks the current address and line solid', () => {
    expect(addressClass(marks(), 3)).toBe('fetch-current')
    expect(lineClass(marks(), 6)).toBe('fetch-current')
  })

  it('marks the jumped-from address and line', () => {
    expect(addressClass(marks(), 1)).toBe('fetch-jumped-from')
    expect(lineClass(marks(), 2)).toBe('fetch-jumped-from')
  })

  it('sel = 0 turns current into the dim outline, leaving jumped-from alone', () => {
    const m = marks({ dim: true })
    expect(addressClass(m, 3)).toBe('fetch-dim')
    expect(lineClass(m, 6)).toBe('fetch-dim')
    expect(addressClass(m, 1)).toBe('fetch-jumped-from')
  })

  it('current wins when one address or line is both', () => {
    expect(addressClass(marks({ jumpedFrom: 3 }), 3)).toBe('fetch-current')
    expect(lineClass(marks({ jumpedLine: 6 }), 6)).toBe('fetch-current')
  })

  it('leaves everything else unmarked', () => {
    expect(addressClass(marks(), 0)).toBeNull()
    expect(lineClass(marks(), 5)).toBeNull()
  })

  it('marks nothing with null marks (RAM/ROM) or before the first read', () => {
    expect(addressClass(null, 0)).toBeNull()
    expect(lineClass(null, 1)).toBeNull()
    expect(addressClass(fetchHighlights(null), 0)).toBeNull()
    expect(lineClass(fetchHighlights(null), 1)).toBeNull()
  })
})
