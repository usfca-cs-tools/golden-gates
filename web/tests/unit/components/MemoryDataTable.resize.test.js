import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: k => k }) }))

import MemoryDataTable from '@/components/MemoryDataTable.vue'

const mountTable = props =>
  mount(MemoryDataTable, {
    props: { modelValue: [], addressBits: 2, dataBits: 8, editable: true, ...props },
    global: {
      mocks: { $t: k => k },
      stubs: { Button: true, BaseSelector: true },
      directives: { tooltip: {} }
    }
  })

const lastEmitted = wrapper => {
  const emissions = wrapper.emitted('update:modelValue') || []
  return emissions.length ? emissions[emissions.length - 1][0] : undefined
}

describe('MemoryDataTable address-space resize', () => {
  it('pads with zeros when the address space grows', async () => {
    const wrapper = mountTable({ modelValue: [1, 2, 3, 4] })
    await wrapper.setProps({ addressBits: 3 })
    expect(lastEmitted(wrapper)).toEqual([1, 2, 3, 4, 0, 0, 0, 0])
  })

  it('keeps words past the end when it shrinks, instead of deleting them', async () => {
    const wrapper = mountTable({ modelValue: [1, 2, 3, 4] })
    await wrapper.setProps({ addressBits: 1 })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined() // nothing stored changes
  })

  it('shrinking then growing back restores the original contents', async () => {
    // Typing "3" over "2" never passes through a smaller value, but typing "12" over "10" passes
    // through "1"; a spinner click down and back up does the same.
    const wrapper = mountTable({ modelValue: [10, 20, 30, 40] })
    await wrapper.setProps({ addressBits: 1 })
    await wrapper.setProps({ addressBits: 2 })
    const cells = wrapper.findAll('input.cell-input').map(c => c.element.value)
    expect(cells.slice(0, 4)).toEqual(['0A', '14', '1E', '28'])
  })

  it('never leaves holes when writing past the end of short data', async () => {
    const wrapper = mountTable({ modelValue: [], addressBits: 2 })
    await wrapper.findAll('input.cell-input')[3].setValue('7')
    expect(lastEmitted(wrapper)).toEqual([0, 0, 0, '7'])
  })
})
