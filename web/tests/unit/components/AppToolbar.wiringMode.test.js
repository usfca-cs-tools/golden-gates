import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import AppToolbar from '@/components/AppToolbar.vue'

// The wiring-mode toggle lives in the desktop app's Edit menu (Toggle Legacy Wiring), not in the
// toolbar.
const mountToolbar = () =>
  mount(AppToolbar, {
    props: { circuitTabs: [], activeTabId: '', circuitManager: {} },
    global: {
      mocks: { $t: k => k },
      directives: { tooltip: {} },
      stubs: {
        Toolbar: { template: '<div><slot name="start" /><slot name="end" /></div>' },
        Button: { template: '<button v-bind="$attrs"><slot /></button>' },
        CircuitTabsBar: true
      }
    }
  })

describe('AppToolbar', () => {
  it('has no wiring-mode toggle at the top level', () => {
    const wrapper = mountToolbar()
    expect(wrapper.find('[data-testid="wiring-mode-toggle"]').exists()).toBe(false)
    expect(wrapper.html()).not.toMatch(/wiring/i)
  })
})
