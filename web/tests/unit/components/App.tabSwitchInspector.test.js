import { describe, it, expect, vi } from 'vitest'

vi.mock('@/composables/usePythonEngine', () => ({
  usePythonEngine: () => ({ updateInput: vi.fn() })
}))

import App from '@/App.vue'

// App needs the whole canvas to mount, so run the real watcher against a bare `this`.
const switchTab = (ctx, newCircuit, oldCircuit) =>
  App.watch.activeCircuit.call(ctx, newCircuit, oldCircuit)

const alu = { id: 'circuit_1', name: 'alu' }
const cpu = { id: 'circuit_2', name: 'cpu' }

describe('inspector follows the active circuit (issue #158)', () => {
  it('drops a component selected in the old circuit and shows the new circuit', () => {
    const ctx = { selectedComponent: { id: 'and_3', type: 'and' }, selectedCircuit: null }
    switchTab(ctx, cpu, alu)
    expect(ctx.selectedComponent).toBeNull()
    expect(ctx.selectedCircuit).toBe(cpu)
  })

  it('shows the new circuit when nothing was selected', () => {
    const ctx = { selectedComponent: null, selectedCircuit: alu }
    switchTab(ctx, cpu, alu)
    expect(ctx.selectedCircuit).toBe(cpu)
  })

  it('keeps a component selected when the same circuit is re-reported', () => {
    const component = { id: 'and_3', type: 'and' }
    const ctx = { selectedComponent: component, selectedCircuit: null }
    switchTab(ctx, { ...alu }, alu)
    expect(ctx.selectedComponent).toBe(component)
    expect(ctx.selectedCircuit).toBeNull()
  })

  it('shows the first circuit on startup', () => {
    const ctx = { selectedComponent: null, selectedCircuit: null }
    switchTab(ctx, alu, undefined)
    expect(ctx.selectedCircuit).toBe(alu)
  })

  it('does nothing when no circuit is active', () => {
    const ctx = { selectedComponent: null, selectedCircuit: alu }
    switchTab(ctx, null, alu)
    expect(ctx.selectedCircuit).toBe(alu)
  })
})
