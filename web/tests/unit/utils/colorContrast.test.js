import { describe, it, expect } from 'vitest'
import {
  parseHexColor,
  contrastRatio,
  readableTextColor,
  DARK_TEXT,
  LIGHT_TEXT
} from '@/utils/colorContrast'

describe('parseHexColor', () => {
  it('reads #rrggbb, bare rrggbb and #rgb', () => {
    expect(parseHexColor('#f0a030')).toEqual([240, 160, 48])
    expect(parseHexColor('F0A030')).toEqual([240, 160, 48])
    expect(parseHexColor('#fa3')).toEqual([255, 170, 51])
  })

  it('returns null for anything else', () => {
    expect(parseHexColor(null)).toBeNull()
    expect(parseHexColor('')).toBeNull()
    expect(parseHexColor('var(--color-component-fill)')).toBeNull()
    expect(parseHexColor('#12345')).toBeNull()
  })
})

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for a color on itself', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrastRatio('#f0a030', '#f0a030')).toBeCloseTo(1)
  })
})

describe('readableTextColor', () => {
  it('uses dark text on light and bright bodies', () => {
    expect(readableTextColor('#f0a030')).toBe(DARK_TEXT) // the orange from issue #160
    expect(readableTextColor('#ffffff')).toBe(DARK_TEXT)
    expect(readableTextColor('#facc15')).toBe(DARK_TEXT) // yellow
  })

  it('uses light text on dark bodies', () => {
    expect(readableTextColor('#1e3a8a')).toBe(LIGHT_TEXT) // navy
    expect(readableTextColor('#14532d')).toBe(LIGHT_TEXT) // dark green
    expect(readableTextColor('#000000')).toBe(LIGHT_TEXT)
  })

  it('always picks text with at least WCAG AA large-text contrast (3:1)', () => {
    for (const bg of ['#f0a030', '#6466f1', '#ef4444', '#10b981', '#808080', '#1e3a8a']) {
      expect(contrastRatio(bg, readableTextColor(bg))).toBeGreaterThanOrEqual(3)
    }
  })

  it('returns null without a usable color, so the theme color applies', () => {
    expect(readableTextColor(null)).toBeNull()
    expect(readableTextColor('not-a-color')).toBeNull()
  })
})
