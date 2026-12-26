import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import AppToolbar from '@/components/AppToolbar.vue'
import { useWiringMode } from '@/composables/useWiringMode'

const mountToolbar = () =>
  mount(AppToolbar, {
    props: { circuitTabs: [], activeTabId: '', circuitManager: {} },
    global: {
      mocks: { $t: k => k },
      directives: { tooltip: {} },
      stubs: {
        Toolbar: { template: '<div><slot name="start" /><slot name="end" /></div>' },
        Button: {
          template: '<button v-bind="$attrs" @click="$emit(\'click\')"><slot /></button>',
          emits: ['click']
        },
        CircuitTabsBar: true
      }
    }
  })

describe('AppToolbar wiring-mode toggle', () => {
  beforeEach(() => {
    useWiringMode().setWiringMode('goldengates')
  })

  it('shows Golden Gates wiring as not pressed by default', () => {
    const toggle = mountToolbar().find('[data-testid="wiring-mode-toggle"]')
    expect(toggle.exists()).toBe(true)
    expect(toggle.attributes('aria-pressed')).toBe('false')
  })

  it('switches to Digital wiring and back on click', async () => {
    const wrapper = mountToolbar()
    const toggle = wrapper.find('[data-testid="wiring-mode-toggle"]')
    await toggle.trigger('click')
    expect(useWiringMode().isDigitalWiring.value).toBe(true)
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(toggle.classes()).toContain('wiring-mode-active')
    await toggle.trigger('click')
    expect(useWiringMode().isDigitalWiring.value).toBe(false)
  })
})
