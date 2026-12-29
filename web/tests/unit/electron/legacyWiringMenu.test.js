import { describe, it, expect } from 'vitest'
import legacyWiringMenu from '../../../electron/legacyWiringMenu.cjs'

const { legacyWiringMenuLabel, legacyWiringMenuItem, LEGACY_WIRING_TOGGLE_ID } = legacyWiringMenu

describe('Edit > Toggle Legacy Wiring', () => {
  it('reads Off for Golden Gates wiring and On for Legacy wiring', () => {
    expect(legacyWiringMenuLabel(false)).toBe('Toggle Legacy Wiring: Off')
    expect(legacyWiringMenuLabel(true)).toBe('Toggle Legacy Wiring: On')
  })

  it('builds the menu item with its id, label and click handler', () => {
    const click = () => {}
    expect(legacyWiringMenuItem(false, click)).toEqual({
      id: LEGACY_WIRING_TOGGLE_ID,
      label: 'Toggle Legacy Wiring: Off',
      click
    })
  })
})
