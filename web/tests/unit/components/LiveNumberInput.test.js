import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import LiveNumberInput from '@/components/LiveNumberInput.vue'

// Stand-in for PrimeVue's InputNumber: these tests cover the wrapper's commit logic, driven by
// the events InputNumber emits.
const InputNumber = {
  name: 'InputNumber',
  props: ['modelValue', 'min', 'max', 'showButtons', 'disabled', 'placeholder', 'invalid'],
  emits: ['input', 'update:modelValue', 'blur'],
  template: '<input class="num" />'
}

const mountInput = props =>
  mount(LiveNumberInput, {
    props: { modelValue: 8, min: 1, max: 64, ...props },
    global: {
      stubs: { InputNumber },
      mocks: { $t: (key, args) => `${key} ${JSON.stringify(args)}` }
    }
  })

// What PrimeVue's InputNumber emits: 'input' on every keystroke, 'update:modelValue' on blur,
// Enter, spinner buttons and arrow keys.
const type = (wrapper, value) => wrapper.findComponent(InputNumber).vm.$emit('input', { value })
const settle = (wrapper, value) =>
  wrapper.findComponent(InputNumber).vm.$emit('update:modelValue', value)

describe('LiveNumberInput', () => {
  it('commits each keystroke that leaves a valid number (no blur needed)', async () => {
    const w = mountInput()
    await type(w, 1)
    await type(w, 16)
    expect(w.emitted('update:modelValue')).toEqual([[1], [16]])
    expect(w.find('.error-tooltip').exists()).toBe(false)
  })

  it('does not commit an empty field mid-edit', async () => {
    const w = mountInput()
    await type(w, null)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.find('.error-tooltip').exists()).toBe(false)
  })

  it('does not commit an out-of-range value, and says why', async () => {
    const w = mountInput()
    await type(w, 99)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.find('.error-tooltip').text()).toContain('validation.numberRange')
    expect(w.find('.error-tooltip').text()).toContain('"max":64')

    await type(w, 0)
    expect(w.emitted('update:modelValue')).toBeUndefined()

    // Back in range: commits and clears the message.
    await type(w, 32)
    expect(w.emitted('update:modelValue')).toEqual([[32]])
    expect(w.find('.error-tooltip').exists()).toBe(false)
  })

  it('words the message for a minimum-only range', async () => {
    const w = mountInput({ max: null, min: 4 })
    await type(w, 2)
    expect(w.find('.error-tooltip').text()).toContain('validation.numberMin')
  })

  it('does not re-commit the value it already has', async () => {
    const w = mountInput({ modelValue: 8 })
    await type(w, 8)
    await settle(w, 8)
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('commits spinner / Enter / blur values (already clamped by PrimeVue)', async () => {
    const w = mountInput()
    await settle(w, 9)
    expect(w.emitted('update:modelValue')).toEqual([[9]])
  })

  it('restores the current value when the field is left empty', async () => {
    const w = mountInput({ modelValue: 8 })
    const before = w.findComponent(InputNumber).vm
    await type(w, null)
    await settle(w, null)
    expect(w.emitted('update:modelValue')).toBeUndefined()
    // The PrimeVue field was remounted, so it shows modelValue (8) again.
    expect(w.findComponent(InputNumber).vm).not.toBe(before)
    expect(w.findComponent(InputNumber).props('modelValue')).toBe(8)
  })

  it('clears the message on blur', async () => {
    const w = mountInput()
    await type(w, 99)
    expect(w.find('.error-tooltip').exists()).toBe(true)
    await w.findComponent(InputNumber).vm.$emit('blur', {})
    expect(w.find('.error-tooltip').exists()).toBe(false)
  })
})
