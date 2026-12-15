import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'

// Issue #155: while Run Tests is in progress, the indicator says which Test is running. The
// engine emits 'testStart' (outside any batch, so as a direct callback) as each Test begins.

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key) })
}))

vi.mock('@/composables/useFileService', () => ({
  useFileService: () => ({
    buildCircuitData: vi.fn(() => ({ components: [], schematicComponents: {} })),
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

const { useAppController } = await import('@/composables/useAppController')

const testStart = (id, label) => window.__vueUpdateCallback('testStart', id, { label })

describe('useAppController - running test indicator', () => {
  let app
  let canvasRef

  beforeEach(() => {
    mockExecute.mockReset()
    canvasRef = {
      components: [
        { id: 't1', type: 'test', props: { label: 'adds' } },
        { id: 't2', type: 'test', props: { label: 'fib-rec' } },
        { id: 't3', type: 'test', props: {} }
      ],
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

  it('names each Test as it starts, with its place in the run', async () => {
    const seen = []
    mockExecute.mockImplementation(async () => {
      seen.push(app.testProgressMessage.value) // before any Test starts
      testStart('t1', 'adds')
      seen.push(app.testProgressMessage.value)
      testStart('t2', 'fib-rec')
      seen.push(app.testProgressMessage.value)
      testStart('t3', '')
      seen.push(app.testProgressMessage.value)
    })

    await app.runTests(canvasRef)

    expect(seen).toEqual([
      null, // falls back to the generic "Running tests..."
      'simulation.runningTestOf {"name":"adds","current":1,"total":3}',
      'simulation.runningTestOf {"name":"fib-rec","current":2,"total":3}',
      'simulation.runningTestNumber {"current":3,"total":3}' // unlabeled Test
    ])
  })

  it('a single-test run shows just the name', async () => {
    let message
    mockExecute.mockImplementation(async () => {
      testStart('t2', 'fib-rec')
      message = app.testProgressMessage.value
    })
    await app.runSingleTest(canvasRef, 't2')
    expect(message).toBe('simulation.runningTest {"name":"fib-rec"}')
  })

  it('clears when the run ends', async () => {
    mockExecute.mockImplementation(async () => testStart('t1', 'adds'))
    await app.runTests(canvasRef)
    expect(app.testProgressMessage.value).toBeNull()
  })

  it('handles testStart without logging an unknown-event warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockExecute.mockImplementation(async () => testStart('t1', 'adds'))
    await app.runTests(canvasRef)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})
