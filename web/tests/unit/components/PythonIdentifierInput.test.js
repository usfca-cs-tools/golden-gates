import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import PythonIdentifierInput, { identifierError } from '@/components/PythonIdentifierInput.vue'

const mountField = props =>
  mount(PythonIdentifierInput, {
    props: { modelValue: 'alu', required: true, ...props },
    global: { mocks: { $t: (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key) } }
  })

const typeInto = async (wrapper, text) => {
  const input = wrapper.find('input')
  input.element.value = text
  await input.trigger('input')
}

describe('identifierError', () => {
  it('accepts valid names', () => {
    expect(identifierError('alu_4-bit')).toBeNull()
    expect(identifierError('4bit')).toBeNull()
  })

  it('rejects empty (when required), bad characters and keywords', () => {
    expect(identifierError('', { required: true }).key).toBe('identifierInput.required')
    expect(identifierError('', { required: false })).toBeNull()
    expect(identifierError('a b')).toEqual({
      key: 'identifierInput.invalidChar',
      params: { char: ' ' }
    })
    expect(identifierError('-x').key).toBe('identifierInput.invalidChar')
    expect(identifierError('class').key).toBe('identifierInput.keyword')
  })

  it("rejects another circuit's name, ignoring case", () => {
    expect(identifierError('ALU', { takenNames: ['alu', 'cpu'] }).key).toBe(
      'identifierInput.duplicate'
    )
    expect(identifierError('regfile', { takenNames: ['alu', 'cpu'] })).toBeNull()
  })
})

describe('PythonIdentifierInput (circuit Filename)', () => {
  it('does not commit while typing, and shows Done/Cancel once edited', async () => {
    const w = mountField()
    expect(w.find('.identifier-done').exists()).toBe(false)
    await typeInto(w, 'alu2')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.find('.identifier-done').exists()).toBe(true)
    expect(w.find('.identifier-cancel').exists()).toBe(true)
  })

  it('Enter commits the new name', async () => {
    const w = mountField()
    await typeInto(w, 'alu2')
    await w.find('input').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')).toEqual([['alu2']])
  })

  it('the Done button commits the new name', async () => {
    const w = mountField()
    await typeInto(w, 'alu2')
    await w.find('.identifier-done').trigger('click')
    expect(w.emitted('update:modelValue')).toEqual([['alu2']])
  })

  it('Escape and the Cancel button revert the draft', async () => {
    const w = mountField()
    await typeInto(w, 'oops')
    await w.find('input').trigger('keydown', { key: 'Escape' })
    expect(w.find('input').element.value).toBe('alu')
    expect(w.find('.identifier-done').exists()).toBe(false)

    await typeInto(w, 'oops')
    await w.find('.identifier-cancel').trigger('click')
    expect(w.find('input').element.value).toBe('alu')
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('clicking away commits a valid draft', async () => {
    const w = mountField()
    await typeInto(w, 'alu2')
    await w.find('input').trigger('blur')
    expect(w.emitted('update:modelValue')).toEqual([['alu2']])
  })

  it('an invalid draft is not committed: the error shows and Done is disabled', async () => {
    const w = mountField({ takenNames: ['cpu'] })
    await typeInto(w, 'CPU')
    expect(w.find('.error-tooltip').text()).toContain('identifierInput.duplicate')
    expect(w.find('.identifier-done').attributes('disabled')).toBeDefined()

    await w.find('input').trigger('keydown', { key: 'Enter' })
    await w.find('input').trigger('blur')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.find('input').element.value).toBe('CPU') // kept, so it can be fixed
  })

  it('shows no error for the unchanged current name', () => {
    const w = mountField({ modelValue: 'cpu', takenNames: ['cpu'] })
    expect(w.find('.error-tooltip').exists()).toBe(false)
  })

  it('follows the selected circuit when the name changes from outside', async () => {
    const w = mountField()
    await typeInto(w, 'draft')
    await w.setProps({ modelValue: 'regfile' })
    expect(w.find('input').element.value).toBe('regfile')
    expect(w.find('.identifier-done').exists()).toBe(false)
  })
})
