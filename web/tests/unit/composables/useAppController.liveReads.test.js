import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'

// The chipsROM live fetch seam: the engine sends 'read' events ({address, sel}) while a Manual
// clock is stepped; the controller keeps them in liveReads (never in component props) and
// clears them when the run ends.

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: key => key })
}))

let runModel = { components: [], schematicComponents: {} }

vi.mock('@/composables/useFileService', () => ({
  useFileService: () => ({
    buildCircuitData: vi.fn(() => runModel),
    saveCircuit: vi.fn(),
    openProject: vi.fn(),
    readCircuitFile: vi.fn(),
    parseAndValidateJSON: vi.fn()
  }),
  stripWireRuntime: w => w
}))

const mockExecute = vi.fn()

vi.mock('@/composables/usePythonEngine', () => ({
  usePythonEngine: () => ({
    initialize: vi.fn(),
    runPython: vi.fn(),
    isLoading: ref(false),
    isReady: ref(true),
    error: ref(null),
    pyodide: ref(null),
    executePythonProgram: mockExecute,
    generateProgramFromModel: vi.fn(async () => 'program'),
    stopSimulation: vi.fn(),
    stepClock: vi.fn()
  })
}))

const { hasAutoClock, nextLiveRead, useAppController } = await import(
  '@/composables/useAppController'
)

const clock = mode => ({ id: 'clk', type: 'clock', props: mode ? { mode } : {} })
const sub = circuitId => ({
  id: `s_${circuitId}`,
  type: 'schematic-component',
  props: { circuitId }
})

describe('hasAutoClock', () => {
  it('is false with no clock, or only Manual clocks', () => {
    expect(hasAutoClock({ components: [] })).toBe(false)
    expect(hasAutoClock({ components: [clock('manual')] })).toBe(false)
  })

  it('is true for an Auto clock, and for a clock with no mode (the engine default)', () => {
    expect(hasAutoClock({ components: [clock('auto')] })).toBe(true)
    expect(hasAutoClock({ components: [clock()] })).toBe(true)
  })

  it('looks inside instantiated subcircuits, recursively', () => {
    const model = {
      components: [clock('manual'), sub('outer')],
      schematicComponents: {
        outer: { circuit: { components: [sub('inner')] } },
        inner: { circuit: { components: [clock('auto')] } }
      }
    }
    expect(hasAutoClock(model)).toBe(true)
  })

  it('ignores subcircuit definitions that are not placed', () => {
    const model = {
      components: [clock('manual')],
      schematicComponents: { unused: { circuit: { components: [clock('auto')] } } }
    }
    expect(hasAutoClock(model)).toBe(false)
  })

  it('terminates on a self-referencing subcircuit', () => {
    const model = {
      components: [sub('loop')],
      schematicComponents: { loop: { circuit: { components: [sub('loop')] } } }
    }
    expect(hasAutoClock(model)).toBe(false)
  })
})

describe('nextLiveRead', () => {
  it('starts with no jumped-from mark', () => {
    expect(nextLiveRead(undefined, { address: 0, sel: 1 })).toEqual({
      address: 0,
      sel: 1,
      jumpedFrom: null
    })
  })

  it('leaves no trail on a sequential step', () => {
    const prev = { address: 4, sel: 1, jumpedFrom: 1 }
    expect(nextLiveRead(prev, { address: 5, sel: 1 }).jumpedFrom).toBeNull()
  })

  it('marks the instruction jumped from on a non-sequential step (forward, back, wrap)', () => {
    const at = address => ({ address, sel: 1, jumpedFrom: null })
    expect(nextLiveRead(at(1), { address: 3, sel: 1 }).jumpedFrom).toBe(1)
    expect(nextLiveRead(at(7), { address: 2, sel: 1 }).jumpedFrom).toBe(7)
    expect(nextLiveRead(at(63), { address: 0, sel: 1 }).jumpedFrom).toBe(63)
  })

  it('keeps the jumped-from mark when only sel changes', () => {
    const prev = { address: 3, sel: 1, jumpedFrom: 1 }
    expect(nextLiveRead(prev, { address: 3, sel: 0 })).toEqual({
      address: 3,
      sel: 0,
      jumpedFrom: 1
    })
  })
})

describe('useAppController - liveReads', () => {
  let app
  let canvasRef
  const chips = { id: 'chips_1', type: 'chipsROM', props: { label: 'IMEM', words: [19, 19] } }
  const ram = { id: 'ram_1', type: 'ram', props: { label: 'RAM' } }

  // Deliver one engine batch through the real Python->Vue callback.
  const sendBatch = updates => window.__vueUpdateCallback('batch', null, JSON.stringify(updates))

  beforeEach(() => {
    mockExecute.mockReset()
    runModel = { components: [clock('manual')], schematicComponents: {} }
    canvasRef = {
      components: [chips, ram, { id: 't1', type: 'test', props: {} }],
      wires: [],
      wireJunctions: [],
      updateComponent: vi.fn(),
      clearAllNotifications: vi.fn(),
      showErrorNotification: vi.fn()
    }
    app = useAppController({
      allCircuits: ref(new Map()),
      availableComponents: ref(new Map()),
      activeTabId: ref('circuit_1'),
      activeCircuit: ref(null),
      currentProjectDir: ref(null),
      openTabs: ref([]),
      getCircuit: vi.fn(),
      exportState: () => ({ nextCircuitId: 1 }),
      projectCircuitFiles: ref([])
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('turns read events on for a Manual-clock run', async () => {
    await app.runCircuitSimulationWithHierarchy(canvasRef, 'run')
    expect(mockExecute.mock.calls[0][1]).toMatchObject({ readHighlighting: true })
  })

  it('turns read events off for an Auto-clock run and for a test run', async () => {
    runModel = { components: [clock('auto')], schematicComponents: {} }
    await app.runCircuitSimulationWithHierarchy(canvasRef, 'run')
    runModel = { components: [clock('manual')], schematicComponents: {} }
    await app.runCircuitSimulationWithHierarchy(canvasRef, 'test')
    expect(mockExecute.mock.calls.map(c => c[1].readHighlighting)).toEqual([false, false])
  })

  it('stores reads in liveReads, tracking the jumped-from mark, not in component props', async () => {
    const seen = []
    mockExecute.mockImplementation(async () => {
      sendBatch([['read', 'chips_1', { address: 0, sel: 1 }]])
      sendBatch([['read', 'chips_1', { address: 1, sel: 1 }]])
      sendBatch([['read', 'chips_1', { address: 3, sel: 1 }]])
      seen.push({ ...app.liveReads.get('chips_1') })
      sendBatch([['read', 'chips_1', { address: 4, sel: 1 }]])
      seen.push({ ...app.liveReads.get('chips_1') })
    })

    await app.runCircuitSimulationWithHierarchy(canvasRef, 'run')

    expect(seen).toEqual([
      { address: 3, sel: 1, jumpedFrom: 1 },
      { address: 4, sel: 1, jumpedFrom: null }
    ])
    expect(canvasRef.updateComponent).not.toHaveBeenCalled()
    expect(chips.props).toEqual({ label: 'IMEM', words: [19, 19] })
  })

  it('ignores a read for a non-chipsROM or an unknown id, without logging', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    let size
    mockExecute.mockImplementation(async () => {
      sendBatch([
        ['read', 'ram_1', { address: 2, sel: 1 }],
        ['read', 'nested_chips', { address: 2, sel: 1 }]
      ])
      size = app.liveReads.size
    })

    await app.runCircuitSimulationWithHierarchy(canvasRef, 'run')

    expect(size).toBe(0)
    expect(warn).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalledWith(expect.stringContaining('nested_chips'))
  })

  it('clears liveReads when the run ends, including on a run-time error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let during
    mockExecute.mockImplementation(async () => {
      sendBatch([['read', 'chips_1', { address: 2, sel: 1 }]])
      during = app.liveReads.size
      throw new Error('boom')
    })

    await app.runCircuitSimulationWithHierarchy(canvasRef, 'run')

    expect(during).toBe(1)
    expect(app.liveReads.size).toBe(0)
  })
})
