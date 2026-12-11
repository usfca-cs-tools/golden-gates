import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: key => key })
}))

vi.mock('@/composables/useFileService', () => ({
  useFileService: () => ({
    buildCircuitData: vi.fn(),
    saveCircuit: vi.fn(),
    openProject: vi.fn(),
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

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

describe('useAppController - showConfirmation', () => {
  let controller

  beforeEach(async () => {
    const circuitManager = {
      currentProjectDir: ref(null),
      allCircuits: ref(new Map()),
      availableComponents: ref(new Map()),
      openTabs: ref([]),
      activeCircuit: ref(null)
    }
    const { useAppController } = await import('@/composables/useAppController')
    controller = useAppController(circuitManager)
  })

  afterEach(() => {
    delete window.electronAPI
    vi.clearAllMocks()
  })

  describe('in the browser', () => {
    it('shows the in-page dialog', () => {
      const onAccept = vi.fn()
      controller.showConfirmation({ title: 'T', message: 'M', onAccept })
      expect(controller.showConfirmDialog.value).toBe(true)
      expect(controller.confirmDialog.value.title).toBe('T')
      expect(controller.confirmDialog.value.acceptCallback).toBe(onAccept)
    })
  })

  describe('in the desktop app', () => {
    const useNativeResponse = response => {
      const showMessageBox = vi.fn().mockResolvedValue(response)
      window.electronAPI = { showMessageBox }
      return showMessageBox
    }

    it('uses a native message box instead of the in-page dialog', async () => {
      const showMessageBox = useNativeResponse(0)
      const onAccept = vi.fn()
      controller.showConfirmation({
        title: 'Clear?',
        message: 'Details',
        acceptLabel: 'Clear',
        onAccept
      })
      await flush()

      expect(controller.showConfirmDialog.value).toBe(false)
      expect(showMessageBox).toHaveBeenCalledWith({
        type: 'warning',
        message: 'Clear?',
        detail: 'Details',
        buttons: ['Clear', 'commonButtons.cancel'],
        defaultId: 1,
        cancelId: 1
      })
      expect(onAccept).toHaveBeenCalled()
    })

    it('calls onReject when the user cancels', async () => {
      useNativeResponse(1)
      const onAccept = vi.fn()
      const onReject = vi.fn()
      controller.showConfirmation({ title: 'T', message: 'M', onAccept, onReject })
      await flush()
      expect(onAccept).not.toHaveBeenCalled()
      expect(onReject).toHaveBeenCalled()
    })

    it('shows a single OK-style button for info without cancel', async () => {
      const showMessageBox = useNativeResponse(0)
      controller.showConfirmation({ title: 'T', message: 'M', type: 'info', showCancel: false })
      await flush()
      expect(showMessageBox).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'info',
          buttons: ['dialogs.yes'],
          defaultId: 0,
          cancelId: 0
        })
      )
    })

    it('falls back to the in-page dialog if the native box fails', async () => {
      window.electronAPI = { showMessageBox: vi.fn().mockRejectedValue(new Error('boom')) }
      vi.spyOn(console, 'error').mockImplementation(() => {})
      controller.showConfirmation({ title: 'T', message: 'M' })
      await flush()
      expect(controller.showConfirmDialog.value).toBe(true)
    })

    describe('with a save option (closing a tab with unsaved changes)', () => {
      const saveOptions = (onSave, onAccept, onReject) => ({
        title: 'T',
        message: 'M',
        onAccept,
        onReject,
        save: { message: 'Save changes?', detail: 'Unsaved', onSave }
      })

      it('offers Save / Don’t Save / Cancel', async () => {
        const showMessageBox = useNativeResponse(2)
        controller.showConfirmation(saveOptions(vi.fn(), vi.fn(), vi.fn()))
        await flush()
        expect(showMessageBox).toHaveBeenCalledWith({
          type: 'warning',
          message: 'Save changes?',
          detail: 'Unsaved',
          buttons: ['dialogs.save', 'dialogs.dontSave', 'commonButtons.cancel'],
          defaultId: 0,
          cancelId: 2
        })
      })

      it('Save saves, then continues', async () => {
        useNativeResponse(0)
        const onSave = vi.fn().mockResolvedValue(true)
        const onAccept = vi.fn()
        controller.showConfirmation(saveOptions(onSave, onAccept, vi.fn()))
        await flush()
        expect(onSave).toHaveBeenCalled()
        expect(onAccept).toHaveBeenCalled()
      })

      it('Save does not continue if saving failed', async () => {
        useNativeResponse(0)
        const onAccept = vi.fn()
        const onReject = vi.fn()
        controller.showConfirmation(
          saveOptions(vi.fn().mockResolvedValue(false), onAccept, onReject)
        )
        await flush()
        expect(onAccept).not.toHaveBeenCalled()
        expect(onReject).toHaveBeenCalled()
      })

      it('Don’t Save continues without saving', async () => {
        useNativeResponse(1)
        const onSave = vi.fn()
        const onAccept = vi.fn()
        controller.showConfirmation(saveOptions(onSave, onAccept, vi.fn()))
        await flush()
        expect(onSave).not.toHaveBeenCalled()
        expect(onAccept).toHaveBeenCalled()
      })

      it('Cancel does nothing but reject', async () => {
        useNativeResponse(2)
        const onSave = vi.fn()
        const onAccept = vi.fn()
        const onReject = vi.fn()
        controller.showConfirmation(saveOptions(onSave, onAccept, onReject))
        await flush()
        expect(onSave).not.toHaveBeenCalled()
        expect(onAccept).not.toHaveBeenCalled()
        expect(onReject).toHaveBeenCalled()
      })
    })
  })
})
