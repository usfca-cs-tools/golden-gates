import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import SchematicComponent from '@/components/SchematicComponent.vue'
import { COLORS } from '@/utils/constants'
import { DARK_TEXT, LIGHT_TEXT } from '@/utils/colorContrast'

// Issue #160: port labels on a custom-colored subcircuit body must stay readable in either theme.
const mountWithColor = color => {
  const circuit = {
    components: [
      { id: 'i1', type: 'input', x: 0, y: 0, props: { label: 'A' } },
      { id: 'o1', type: 'output', x: 4, y: 0, props: { label: 'Y' } }
    ],
    properties: color ? { color } : {}
  }
  return mount(SchematicComponent, {
    props: { id: 's', circuitId: 'c1', circuitManager: { getCircuit: () => circuit } }
  })
}

const portLabelFills = wrapper =>
  wrapper.findAll('text.component-label').map(t => t.element.style.fill)

describe('SchematicComponent port label color', () => {
  it('uses dark labels on a bright body (e.g. orange)', () => {
    const fills = portLabelFills(mountWithColor('f0a030'))
    expect(fills).toHaveLength(2)
    expect(fills.every(f => f === 'rgb(30, 41, 59)' || f === DARK_TEXT)).toBe(true)
  })

  it('uses light labels on a dark body (e.g. navy)', () => {
    const fills = portLabelFills(mountWithColor('1e3a8a'))
    expect(fills.every(f => f === 'rgb(248, 250, 252)' || f === LIGHT_TEXT)).toBe(true)
  })

  it('keeps the theme label color on the default body', () => {
    const fills = portLabelFills(mountWithColor(null))
    expect(fills.every(f => f === COLORS.componentText)).toBe(true)
  })

  it('leaves the filename caption (on the canvas) in the theme color', () => {
    const caption = mountWithColor('f0a030').find('text.component-caption')
    expect(caption.attributes('fill')).toBe(COLORS.componentText)
  })
})
