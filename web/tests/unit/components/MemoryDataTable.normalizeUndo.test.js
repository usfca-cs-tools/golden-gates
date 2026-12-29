import { describe, it, expect, vi } from 'vitest'
import { mount, shallowMount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: k => k }) }))

import MemoryDataTable from '@/components/MemoryDataTable.vue'
import ComponentInspector from '@/components/ComponentInspector.vue'

// The table fills empty data with zeros when it mounts, and pads it when the address space grows.
// Neither changes what the memory holds (a missing word reads as 0), so neither is a user edit:
// they are tagged { undoable: false } and must not become undo steps. Before the tag, just
// selecting a ROM pushed an undo step, wiped redo, and reset Test badges.
const mountTable = props =>
  mount(MemoryDataTable, {
    props: { modelValue: [], addressBits: 2, dataBits: 8, editable: true, ...props },
    global: {
      mocks: { $t: k => k },
      stubs: { Button: true, BaseSelector: true },
      directives: { tooltip: {} }
    }
  })
const emissions = wrapper => wrapper.emitted('update:modelValue') || []

describe('memory table normalization is not an undo step', () => {
  it('tags the zero fill on mount', () => {
    const wrapper = mountTable()
    expect(emissions(wrapper)).toEqual([[[0, 0, 0, 0], { undoable: false }]])
  })

  it('tags the padding when the address space grows', async () => {
    const wrapper = mountTable({ modelValue: [1, 2, 3, 4] })
    await wrapper.setProps({ addressBits: 3 })
    expect(emissions(wrapper).at(-1)).toEqual([[1, 2, 3, 4, 0, 0, 0, 0], { undoable: false }])
  })

  it('leaves a cell typed by the user untagged', async () => {
    const wrapper = mountTable({ modelValue: [0, 0, 0, 0] })
    await wrapper.findAll('input.cell-input')[1].setValue('7')
    const [value, meta] = emissions(wrapper).at(-1)
    expect(value).toEqual([0, '7', 0, 0])
    expect(meta).toBeUndefined()
  })

  it('the inspector passes the tag on with the component update', () => {
    const rom = { id: 'r1', type: 'rom', props: { addressBits: 2, dataBits: 8, data: [] } }
    const wrapper = shallowMount(ComponentInspector, {
      props: { component: rom },
      global: { mocks: { $t: k => k } }
    })
    const table = wrapper.findComponent(MemoryDataTable)
    table.vm.$emit('update:modelValue', [0, 0, 0, 0], { undoable: false })
    table.vm.$emit('update:modelValue', [5, 0, 0, 0])

    const [tagged, plain] = wrapper.emitted('update:component')
    expect(tagged[0].props.data).toEqual([0, 0, 0, 0])
    expect(tagged[1]).toEqual({ undoable: false })
    expect(plain[0].props.data).toEqual([5, 0, 0, 0])
    expect(plain[1]).toBeUndefined()
  })
})
