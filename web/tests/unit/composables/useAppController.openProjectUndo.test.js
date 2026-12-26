import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'

// Opening a project replaces every circuit. Circuit ids come from file names, so the snapshots
// left from the previous project can carry the same tab ids as the new one ("main") and would pass
// undo's "does this tab still exist" guard: Ctrl+Z would paste the old project into the new one.
// The open must drop the undo history, as the web drop path already does.
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: key => key }) }))
const openProjectDir = vi.fn()
vi.mock('@/composables/useFileService', () => ({
  useFileService: () => ({
    buildCircuitData: vi.fn(),
    saveCircuit: vi.fn(),
    openProject: openProjectDir,
    readCircuitFile: vi.fn(),
    parseAndValidateJSON: vi.fn()
  }),
  stripWireRuntime: wire => wire
}))
vi.mock('@/composables/usePythonEngine', () => ({
  usePythonEngine: () => ({
    initialize: vi.fn(),
    runPython: vi.fn(),
    isLoading: ref(false),
    isReady: ref(true),
    error: ref(null),
    pyodide: ref(null),
    executeHierarchicalCircuit: vi.fn(),
    stopSimulation: vi.fn()
  })
}))

describe('desktop Open Project', () => {
  it('drops the undo history of the work it replaced', async () => {
    const { useCircuitModel } = await import('@/composables/useCircuitModel')
    const { useAppController } = await import('@/composables/useAppController')
    const circuitManager = useCircuitModel()
    const controller = useAppController(circuitManager)
    openProjectDir.mockResolvedValue({ dirPath: '/p', topLevelFilename: 'main.ggc', allFiles: [] })
    const canvasRef = {
      components: [],
      wires: [],
      clearCircuit: vi.fn(),
      resetUndoHistory: vi.fn()
    }

    await controller.openProject(canvasRef)

    expect(canvasRef.clearCircuit).toHaveBeenCalled()
    expect(canvasRef.resetUndoHistory).toHaveBeenCalled()
    // ...after the clear, whose own snapshot belongs to the replaced work.
    expect(canvasRef.resetUndoHistory.mock.invocationCallOrder[0]).toBeGreaterThan(
      canvasRef.clearCircuit.mock.invocationCallOrder[0]
    )
  })
})
