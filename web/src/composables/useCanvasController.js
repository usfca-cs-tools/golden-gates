import { ref, computed, watch } from 'vue'
import { useComponentController } from './useComponentController'
import { useWireStretch } from './useWireStretch'
import { pieceNear } from '../utils/wireStretch'
import { useClipboard } from './useClipboard'
import { GRID_SIZE, gridToPixel, pixelToGrid } from '../utils/constants'
import {
  listPorts,
  nearestPort,
  recomputeJunctionSources,
  deleteWireSegments,
  detachCutBranches,
  pieceAt
} from '../utils/digitalWiring'

/**
 * Canvas Interactions - UI interaction logic for circuit canvas
 * Provides controller layer functionality for canvas user interactions
 */
export function useCanvasController(
  circuitManager,
  canvasOperations,
  wireManagement,
  selection,
  dragAndDrop,
  undoCallbacks = {},
  // Digital-style wiring (optional): { digitalWiring: useDigitalWiring instance,
  // isDigitalWiring: Ref<boolean> }. When the ref is false — or absent — every handler below
  // behaves exactly as Golden Gates wiring always has.
  wiringOptions = {},
  // { isPlacing: () => boolean }: true while a component is being dragged in from the sidebar.
  gestureOptions = {}
) {
  const { isPlacing = () => false } = gestureOptions
  const { getMousePos, snapToGrid, gridSize } = canvasOperations
  const { clearSelection, selectComponent, deleteSelected, checkAndClearJustFinished } = selection
  const { startWireDrawing, completeWire, addWireWaypoint, cancelWireDrawing, drawingWire } =
    wireManagement
  const { isDragging, updateDrag, endDrag, cancelDrag, nudgeSelection } = dragAndDrop
  const { activeCircuit } = circuitManager

  // Component controller for component-related logic
  const componentController = useComponentController(circuitManager, canvasOperations)
  const {
    lastComponentPosition,
    addComponentAtSmartPosition,
    addComponentAtPosition,
    getComponentConnections,
    getComponentDimensions,
    updateLastComponentPosition
  } = componentController

  // Clipboard controller for copy/paste operations
  const clipboardController = useClipboard()

  // Junction mode tracking for Alt key feedback
  const isJunctionMode = ref(false)
  const junctionPreview = ref(null)
  const connectionPreview = ref(null)

  // Store the last hovered wire for re-evaluation when mode changes
  let lastHoveredWireIndex = null

  // ---- Digital-style wiring -------------------------------------------------------------------
  const { digitalWiring = null, isDigitalWiring = null, isRunning = () => false } = wiringOptions
  const digitalMode = () => !!(digitalWiring && isDigitalWiring?.value)
  const digitalDrawing = () => digitalMode() && digitalWiring.isDrawing.value
  // Dragging the wire pieces a selection rectangle caught (either wiring mode): they move, and
  // the wires out of the selection stretch to follow (useWireStretch).
  const wireStretch = useWireStretch({
    getCircuit: () => activeCircuit.value,
    circuitManager,
    selection,
    pushSnapshot: () => undoCallbacks.pushSnapshot?.(),
    getTabId: () => circuitManager.activeTabId.value,
    markModified: tabId => circuitManager.markCircuitAsModified(tabId)
  })
  const isStretching = () => wireStretch.isStretching()
  // The ring that marks the pin a wire would end on belongs to the wire being drawn: drop it the
  // moment drawing ends (finished on a pin, Esc, undo), not on the next mouse move.
  watch(
    () => drawingWire.value || digitalDrawing(),
    drawing => {
      if (!drawing) connectionPreview.value = null
    }
  )

  // Digital tells a click from a drag by how far the pointer travelled since the button went down;
  // a click that ends a rubber-band or a wire drag must not start or extend a wire.
  const CLICK_SLOP_PX = 4
  let pointerDownAt = null
  // Set when a press lands on a caught wire piece (which starts a stretch): the click that follows
  // must not change the selection in Golden Gates wiring.
  let pressedOnPiece = false
  function notePointerDown(event) {
    pointerDownAt = { x: event.clientX, y: event.clientY }
    pressedOnPiece = false
  }
  function consumePieceClick() {
    const was = pressedOnPiece
    pressedOnPiece = false
    return was
  }
  function movedSincePointerDown(event) {
    if (!pointerDownAt || event.clientX === undefined) return false
    return (
      Math.abs(event.clientX - pointerDownAt.x) > CLICK_SLOP_PX ||
      Math.abs(event.clientY - pointerDownAt.y) > CLICK_SLOP_PX
    )
  }

  // Absolute grid position of the pin a connection-point element stands for.
  function pinPosition(target) {
    const component = activeCircuit.value?.components.find(c => c.id === target.dataset.componentId)
    if (!component) return null
    const connections = getComponentConnections(component)
    const list = target.dataset.type === 'output' ? connections.outputs : connections.inputs
    const port = list?.[parseInt(target.dataset.port)]
    return port ? { x: component.x + port.x, y: component.y + port.y } : null
  }

  // Nearest grid point — or a pin, when one is within half a cell. Some pins sit off the grid
  // (an AND output is at x = n + 2/3); in Digital every pin is on it, so clicking the nearest grid
  // point always hits the pin. Without this a near miss would leave an invisible gap.
  function snappedGridPosition(event) {
    const grid = pixelToGrid(getMousePos(event))
    const pin = nearestPort(listPorts(activeCircuit.value?.components, circuitManager), grid)
    return pin || { x: Math.round(grid.x), y: Math.round(grid.y) }
  }

  // Left-click at p: start a wire there, or store the leg drawn so far (Digital stops on a pin or
  // a wire, otherwise carries on from p).
  function digitalClickAt(p) {
    if (!p) return
    if (digitalWiring.isDrawing.value) {
      digitalWiring.commit(p)
    } else {
      clearSelection()
      digitalWiring.start(p)
    }
  }

  function handleDigitalCanvasClick(event) {
    const wasDrag = movedSincePointerDown(event)
    checkAndClearJustFinished() // a zero-size rubber band from the same click
    if (wasDrag) return

    const target = event.target
    if (target.classList.contains('connection-point')) {
      digitalClickAt(pinPosition(target))
      return
    }
    const onEmptyCanvas = target === event.currentTarget
    if (isRunning()) {
      // While the sim runs, component clicks operate inputs/clocks, so they never place a leg,
      // and a stray canvas click doesn't start a wire. A wire already being drawn can carry on.
      if (onEmptyCanvas && digitalWiring.isDrawing.value) {
        digitalClickAt(snappedGridPosition(event))
      }
      return
    }
    // A plain click on a component body selects/moves it (handled on mousedown), as in Digital;
    // only empty canvas starts a wire. While drawing, any click places the next leg.
    if (digitalWiring.isDrawing.value || onEmptyCanvas) {
      digitalClickAt(snappedGridPosition(event))
    }
  }

  // Right-click: Digital stops the wire being drawn, keeping every leg already placed.
  function handleContextMenu(event) {
    if (!digitalMode()) return
    event.preventDefault()
    if (digitalWiring.isDrawing.value) digitalWiring.stop()
  }

  // Debounce mechanism to prevent duplicate operations
  const OPERATION_DEBOUNCE_MS = 100
  const lastOperationTimes = {
    paste: 0,
    duplicate: 0
  }

  /**
   * Check if operation should be debounced
   */
  function shouldDebounceOperation(operationType) {
    const currentTime = Date.now()
    if (currentTime - lastOperationTimes[operationType] < OPERATION_DEBOUNCE_MS) {
      return true
    }
    lastOperationTimes[operationType] = currentTime
    return false
  }

  /**
   * Select components and wires from given elements
   */
  function selectElements(elements) {
    clearSelection()

    // Select components
    elements.components.forEach(component => {
      selection.selectedComponents.value.add(component.id)
    })

    // Select wires
    elements.wires.forEach(wire => {
      const circuit = activeCircuit.value
      if (circuit) {
        const wireIndex = circuit.wires.findIndex(w => w.id === wire.id)
        if (wireIndex !== -1) {
          selection.selectedWires.value.add(wireIndex)
        }
      }
    })
  }

  /**
   * Get selected circuit elements for clipboard operations
   */
  function getSelectedElements() {
    const circuit = activeCircuit.value
    if (!circuit) return { components: [], wires: [], junctions: [] }

    // Get selected components
    const selectedComponents = circuit.components.filter(comp =>
      selection.selectedComponents.value.has(comp.id)
    )

    // Get selected wires
    const selectedWires = Array.from(selection.selectedWires.value)
      .map(index => circuit.wires[index])
      .filter(wire => wire) // Filter out undefined wires

    // Get junctions associated with selected wires
    const selectedWireIds = new Set(selectedWires.map(wire => wire.id))
    const selectedJunctions = circuit.wireJunctions.filter(junction =>
      selectedWireIds.has(junction.connectedWireId)
    )

    return {
      components: selectedComponents,
      wires: selectedWires,
      junctions: selectedJunctions
    }
  }

  /**
   * What copy and cut put on the clipboard: the selection, plus each wire piece a selection
   * rectangle caught, as a wire of its own.
   */
  function getClipboardElements() {
    const elements = getSelectedElements()
    const pieces = (selection.selectedWireSegments?.value || []).map((seg, i) => ({
      id: `piece_${i}`,
      points: [{ ...seg.a }, { ...seg.b }],
      startConnection: { pos: { ...seg.a }, portType: 'output' },
      endConnection: { pos: { ...seg.b }, portType: 'input' }
    }))
    return { ...elements, wires: [...elements.wires, ...pieces] }
  }

  /**
   * Copy selected elements to clipboard
   */
  async function copySelected() {
    const selectedElements = getClipboardElements()

    if (selectedElements.components.length === 0 && selectedElements.wires.length === 0) {
      console.warn('No elements selected for copy')
      return false
    }

    try {
      clipboardController.copyToClipboard(selectedElements)

      // Also copy to OS clipboard as JSON
      const osClipboardData = clipboardController.getClipboardDataForOS()
      if (osClipboardData) {
        await copyToOSClipboard(osClipboardData)
      }

      // User feedback
      const stats = clipboardController.getClipboardStats()
      console.log(`Copied ${stats.components} components and ${stats.wires} wires to clipboard`)

      return true
    } catch (error) {
      console.error('Failed to copy to clipboard:', error)
      return false
    }
  }

  /**
   * Cut selected elements to clipboard
   */
  async function cutSelected() {
    const selectedElements = getClipboardElements()

    if (selectedElements.components.length === 0 && selectedElements.wires.length === 0) {
      console.warn('No elements selected for cut')
      return false
    }

    try {
      // Copy to clipboard
      clipboardController.cutToClipboard(selectedElements)

      // Remove selected elements
      deleteSelectedElements()

      // Also copy to OS clipboard as JSON
      const osClipboardData = clipboardController.getClipboardDataForOS()
      if (osClipboardData) {
        await copyToOSClipboard(osClipboardData)
      }

      // User feedback
      const stats = clipboardController.getClipboardStats()
      console.log(`Cut ${stats.components} components and ${stats.wires} wires to clipboard`)

      return true
    } catch (error) {
      console.error('Failed to cut to clipboard:', error)
      return false
    }
  }

  /**
   * Paste elements from clipboard
   */
  async function pasteFromClipboard() {
    // Debounce to prevent duplicate paste operations
    if (shouldDebounceOperation('paste')) {
      return false
    }

    // Save state before paste so it can be undone
    undoCallbacks.pushSnapshot?.()

    // Prefer the OS clipboard. Each desktop window has its own internal clipboard, so a copy made
    // in another Golden Gates window only reaches this one through the OS clipboard; reading the
    // internal one first would paste this window's older copy instead. Text that isn't Golden
    // Gates clipboard data (e.g. a copied label) is ignored and the internal clipboard is used.
    const osData = await getFromOSClipboard()
    const loadedFromOS = isGoldenGatesClipboardText(osData)
      ? clipboardController.setClipboardDataFromOS(osData)
      : false

    if (!loadedFromOS && !clipboardController.hasClipboardData.value) {
      console.warn(osData ? 'No valid clipboard data available' : 'No clipboard data available')
      return false
    }

    try {
      // Calculate paste position (vertically below selected components)
      const pastePosition = calculateNewComponentPosition()

      // Paste elements
      const pastedElements = clipboardController.pasteFromClipboard(pastePosition)

      if (!pastedElements) {
        console.warn('Failed to paste from clipboard')
        return false
      }

      // Add pasted components to the circuit
      pastedElements.components.forEach(component => {
        circuitManager.addComponent(component)
      })

      // Add pasted wires to the circuit
      pastedElements.wires.forEach(wire => {
        circuitManager.addWire(wire)
      })

      // Add pasted junctions to the circuit
      if (pastedElements.junctions) {
        const circuit = activeCircuit.value
        if (circuit && circuit.wireJunctions) {
          // The copied index names the ORIGINAL trunk; resolve the pasted one by geometry.
          pastedElements.junctions.forEach(junction => {
            circuit.wireJunctions.push({ ...junction, sourceWireIndex: -1 })
          })
          recomputeJunctionSources(circuit.wires, circuit.wireJunctions)
        }
      }

      // Update selection to show pasted elements
      selectElements(pastedElements)

      return true
    } catch (error) {
      console.error('Failed to paste from clipboard:', error)
      return false
    }
  }

  /**
   * Duplicate selected elements
   */
  function duplicateSelected() {
    // Debounce to prevent duplicate operations
    if (shouldDebounceOperation('duplicate')) {
      return false
    }

    // Save state before duplication so it can be undone
    undoCallbacks.pushSnapshot?.()

    const selectedElements = getSelectedElements()

    if (selectedElements.components.length === 0 && selectedElements.wires.length === 0) {
      console.warn('No elements selected for duplicate')
      return false
    }

    try {
      // Calculate duplicate position (vertically below selected components)
      const duplicatePosition = calculateNewComponentPosition(selectedElements)

      // Serialize and deserialize to create copies
      const serializedData = clipboardController.serializeElements(selectedElements)
      const duplicatedElements = clipboardController.deserializeElements(
        serializedData,
        duplicatePosition
      )

      // Add duplicated components to the circuit
      duplicatedElements.components.forEach(component => {
        circuitManager.addComponent(component)
      })

      // Add duplicated wires to the circuit
      duplicatedElements.wires.forEach(wire => {
        circuitManager.addWire(wire)
      })

      // Add duplicated junctions to the circuit
      if (duplicatedElements.junctions) {
        const circuit = activeCircuit.value
        if (circuit && circuit.wireJunctions) {
          duplicatedElements.junctions.forEach(junction => {
            circuit.wireJunctions.push({ ...junction, sourceWireIndex: -1 })
          })
          recomputeJunctionSources(circuit.wires, circuit.wireJunctions)
        }
      }

      // Update selection to show duplicated elements
      selectElements(duplicatedElements)

      return true
    } catch (error) {
      console.error('Failed to duplicate selection:', error)
      return false
    }
  }

  /**
   * Delete selected elements
   */
  function deleteSelectedElements() {
    const selectedElements = getSelectedElements()
    // Pieces of wires a Digital-style rectangle caught (the rest of each wire stays).
    const segments = selection.selectedWireSegments?.value || []

    if (
      selectedElements.components.length === 0 &&
      selectedElements.wires.length === 0 &&
      segments.length === 0
    ) {
      return false
    }

    // Save state before deletion so it can be undone
    undoCallbacks.pushSnapshot?.()

    try {
      // Delete selected components
      selectedElements.components.forEach(component => {
        circuitManager.removeComponent(component.id)
      })

      // Get the indices and IDs of wires to be deleted
      const circuit = activeCircuit.value
      // A junction's sourceWireIndex goes stale whenever an earlier wire is removed; re-resolve
      // any stale ones by geometry first, so the cleanup below removes the right junctions.
      // (Indices that still point at a wire covering the junction are left untouched.)
      if (circuit?.wireJunctions?.length) {
        recomputeJunctionSources(circuit.wires, circuit.wireJunctions)
      }
      const deletedWireIds = []
      const deletedWireIndices = []

      selectedElements.wires.forEach(wire => {
        if (wire && wire.id) {
          deletedWireIds.push(wire.id)
          const index = circuit.wires.findIndex(w => w.id === wire.id)
          if (index !== -1) {
            deletedWireIndices.push(index)
          }
        } else {
          console.warn(`Wire has no ID:`, wire)
        }
      })

      // Delete selected wires
      deletedWireIds.forEach(wireId => {
        circuitManager.removeWire(wireId)
      })

      // Clean up junctions associated with deleted wires
      if (circuit && circuit.wireJunctions && deletedWireIds.length > 0) {
        const junctionsToRemove = []

        circuit.wireJunctions.forEach((junction, index) => {
          // Remove junctions that were created from deleted wires
          const isSourceDeleted = deletedWireIndices.includes(junction.sourceWireIndex)
          // Remove junctions that connect to deleted wires
          const isConnectedDeleted = deletedWireIds.includes(junction.connectedWireId)

          if (isSourceDeleted || isConnectedDeleted) {
            junctionsToRemove.push(index)
          }
        })

        // Remove junctions in reverse order to avoid index shifting
        junctionsToRemove
          .sort((a, b) => b - a)
          .forEach(index => {
            circuit.wireJunctions.splice(index, 1)
          })
        // Remaining wires shifted down; keep the surviving junctions pointing at their wires.
        recomputeJunctionSources(circuit.wires, circuit.wireJunctions)
        // A branch off a deleted trunk no longer reaches the trunk's source: it must stop
        // claiming that source's pin, or it would stay connected to it, unseen.
        detachCutBranches(circuit.wires, circuit.wireJunctions)
      }

      // Then the caught pieces of wires that weren't deleted whole: each wire keeps what lies
      // outside them, split into separate wires where a piece is cut out of its middle.
      const remainingSegments = segments.filter(seg => !deletedWireIds.includes(seg.wireId))
      if (circuit && remainingSegments.length > 0) {
        let n = 0
        deleteWireSegments(
          circuit.wires,
          circuit.wireJunctions,
          remainingSegments,
          () => `wire_${Date.now()}_cut${n++}`
        )
        circuitManager.markCircuitAsModified(circuitManager.activeTabId.value)
      }

      // Clear selection after deletion
      clearSelection()

      return true
    } catch (error) {
      console.error('Failed to delete selection:', error)
      return false
    }
  }

  /**
   * Calculate position for new components (paste/duplicate)
   * Places components vertically below selected components with no horizontal offset
   * Returns absolute coordinates where the top-left of the pasted selection should appear
   */
  function calculateNewComponentPosition(sourceElements = null) {
    // If we have selected components, position relative to the selection
    if (selection.selectedComponents.value.size > 0) {
      const circuit = activeCircuit.value
      if (circuit) {
        const selectedComponents = circuit.components.filter(comp =>
          selection.selectedComponents.value.has(comp.id)
        )

        if (selectedComponents.length > 0) {
          // Calculate bounds of selected components
          const bounds = clipboardController.calculateBounds(selectedComponents, [])

          // Position directly below the selection with 3 grid units spacing
          return {
            x: bounds.minX, // Keep horizontal alignment with selection
            y: bounds.maxY + 3 // Position below selection
          }
        }
      }
    }

    // If we have source elements (for duplicate), calculate offset based on their bounds
    if (sourceElements) {
      const bounds = clipboardController.calculateBounds(
        sourceElements.components,
        sourceElements.wires || []
      )

      // Position directly below the original elements with 3 grid units spacing
      return {
        x: bounds.minX, // Keep horizontal alignment
        y: bounds.maxY + 3 // Position below
      }
    }

    // Fallback to using last component position
    return {
      x: lastComponentPosition.value.x,
      y: lastComponentPosition.value.y + 3
    }
  }

  /**
   * Cheap pre-check that OS clipboard text is a Golden Gates clipboard payload (a JSON object
   * with `version` and `elements`), so ordinary copied text doesn't get parsed and warned about.
   */
  function isGoldenGatesClipboardText(text) {
    if (typeof text !== 'string' || !text.trimStart().startsWith('{')) return false
    try {
      const parsed = JSON.parse(text)
      return !!(parsed && parsed.version && parsed.elements)
    } catch {
      return false
    }
  }

  /**
   * Copy data to OS clipboard
   */
  async function copyToOSClipboard(data) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(data)
        return true
      } else {
        // Fallback for older browsers
        return copyToClipboardFallback(data)
      }
    } catch (error) {
      console.warn('Failed to copy to OS clipboard:', error)
      return copyToClipboardFallback(data)
    }
  }

  /**
   * Get data from OS clipboard
   */
  async function getFromOSClipboard() {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        return await navigator.clipboard.readText()
      }
    } catch (error) {
      console.warn('Failed to read from OS clipboard:', error)
    }
    return null
  }

  /**
   * Fallback clipboard copy using execCommand
   */
  function copyToClipboardFallback(data) {
    const textarea = document.createElement('textarea')
    textarea.value = data
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()

    try {
      const success = document.execCommand('copy')
      document.body.removeChild(textarea)
      return success
    } catch (error) {
      console.error('Fallback clipboard copy failed:', error)
      document.body.removeChild(textarea)
      return false
    }
  }

  /**
   * Handle canvas click events
   */
  function handleCanvasClick(event) {
    if (digitalMode()) {
      handleDigitalCanvasClick(event)
      return
    }

    // Ignore clicks if we just finished selecting
    if (checkAndClearJustFinished()) {
      return
    }
    // ...or pressed on a caught wire piece to move it (the click lands on the canvas when the
    // button is released off the wire).
    if (consumePieceClick()) return

    const target = event.target

    // Check if we clicked on a connection point
    if (target.classList.contains('connection-point')) {
      const componentId = target.dataset.componentId
      const portIndex = parseInt(target.dataset.port)
      const portType = target.dataset.type // 'input' or 'output'
      const pos = getMousePos(event)

      if (!drawingWire.value) {
        // Clear selection when starting to draw a wire
        clearSelection()
        // Start drawing a wire (pos is in pixels, which is what startWireDrawing expects)
        startWireDrawing(componentId, portIndex, portType, pos)
      } else {
        // Complete the wire if clicking on a compatible connection
        completeWire(componentId, portIndex, portType)
      }
      return
    }

    // If drawing a wire and clicked elsewhere, add a waypoint
    if (drawingWire.value) {
      const pos = getMousePos(event) // Use pixel coordinates for waypoint calculation
      addWireWaypoint(pos)
      return
    }

    // Otherwise, clicking on canvas deselects all
    if (target === event.currentTarget) {
      clearSelection()
    }
  }

  /**
   * Handle canvas mouse down events
   */
  function handleCanvasMouseDown(event) {
    notePointerDown(event)
    // Digital mode: only the primary button rubber-bands (right-click is "stop wire").
    if (digitalMode() && event.button !== undefined && event.button !== 0) return
    // Only start selection on the canvas itself, not on components
    if (event.target === event.currentTarget && !drawingWire.value) {
      const pos = getMousePos(event)
      const clearExisting = !event.shiftKey && !event.metaKey && !event.ctrlKey
      selection.startSelection(pos, clearExisting)
      event.preventDefault()
    }
  }

  /**
   * Handle mouse move events
   */
  function handleMouseMove(event) {
    // Always update current mouse position for wire preview
    const pos = getMousePos(event)
    wireManagement.currentMousePos.value = pixelToGrid(pos) // Convert to grid units for wire system
    if (digitalDrawing()) digitalWiring.move(wireManagement.currentMousePos.value)

    // Track which wire is being hovered for junction mode
    const target = event.target
    if (target && target.classList.contains('wire-segment')) {
      const wireElement = target.closest('[data-wire-index]')
      if (wireElement) {
        lastHoveredWireIndex = parseInt(wireElement.dataset.wireIndex)
      }
    } else {
      lastHoveredWireIndex = null
    }

    // Handle junction preview when Alt is held
    if (isJunctionMode.value) {
      updateJunctionPreview(event, pos) // Use pixel coordinates for junction finding
      connectionPreview.value = null // Clear connection preview in junction mode
    } else {
      junctionPreview.value = null

      // Handle connection preview when drawing a wire
      if (drawingWire.value) {
        updateConnectionPreview(event, pos) // Use pixel coordinates for connection finding
      } else {
        connectionPreview.value = null
      }
    }

    // Handle rubber-band selection
    if (selection.isSelecting.value) {
      selection.updateSelectionEnd(pos)
      return
    }

    if (isStretching()) {
      // The simulation started mid-drag (its shortcut): keep what was dragged, edit no further.
      if (isRunning()) wireStretch.end()
      else wireStretch.update(pixelToGrid(pos))
      return
    }

    // Handle dragging. Shift locks the move to the dominant axis (live — checked each move).
    if (isDragging()) {
      // Snapshot the pre-move state on the FIRST move of a drag, not at mousedown. A plain
      // click-to-select never reaches here, so it no longer pushes a redundant snapshot that
      // would make undo "do nothing" and then over-shoot. updateDrag sets hasMoved, so this
      // fires exactly once per drag, while the components are still at their original positions.
      if (!dragAndDrop.dragging.value?.hasMoved) {
        undoCallbacks.pushSnapshot?.()
        // Caught wire pieces don't travel with a move; drop them so no stale highlight remains.
        if (selection.selectedWireSegments) selection.selectedWireSegments.value = []
      }
      updateDrag(pos, { axisLock: event.shiftKey })
    }
  }

  /**
   * Handle mouse up events
   */
  function handleMouseUp() {
    if (isStretching()) {
      wireStretch.end()
      return
    }
    // End dragging
    if (isDragging()) {
      const wasComponentDrag = !dragAndDrop.dragging.value?.isWireDrag
      const moved = endDrag(snapToGrid)
      if (moved) {
        // A drag that actually moved something is an edit; mark dirty so the save-on-quit
        // prompt is reliable (drag-move otherwise bypasses the circuitManager mutators).
        circuitManager.markCircuitAsModified(circuitManager.activeTabId.value)
      }
      // A no-move click that operates a running control (manual clock step / 1-bit input toggle)
      // is handled at mousedown in CircuitCanvas.handleStartDrag, which skips the drag entirely so
      // the click doesn't steal the selection/inspector.

      // Update last component position if we were dragging components
      if (wasComponentDrag && selection.selectedComponents.value.size > 0) {
        // Use the position of any selected component as the new reference
        const selectedId = Array.from(selection.selectedComponents.value)[0]
        const selectedComponent = activeCircuit.value?.components.find(c => c.id === selectedId)
        if (selectedComponent) {
          updateLastComponentPosition(selectedComponent.x, selectedComponent.y)
        }
      }
    }

    // End rubber-band selection
    if (selection.isSelecting.value) {
      selection.endSelection()
    }
  }

  // Either wiring mode: arrow keys move caught wire pieces the way dragging them does.
  function stretchNudge(dir, event) {
    if (isRunning() || !selection.selectedWireSegments?.value?.length) {
      return false
    }
    event.preventDefault()
    const step = event.shiftKey ? 10 : 1
    if (wireStretch.begin({ x: 0, y: 0 })) {
      wireStretch.update({ x: dir.x * step, y: dir.y * step })
      wireStretch.end()
    }
    return true
  }

  // Stop drawing a wire, in either wiring mode, keeping what is already committed.
  function endWireDrawing() {
    if (digitalDrawing()) digitalWiring.stop()
    if (drawingWire.value) cancelWireDrawing()
  }

  /**
   * Handle key down events
   */
  function handleKeyDown(event) {
    // This is wired to BOTH the canvas element's @keydown and a window-level keydown listener
    // (a fallback for when the canvas doesn't have focus). When the canvas IS focused — which it
    // is right after any click on it — a single keypress reaches both, so every shortcut would
    // run twice: most visibly Cmd-Z undoing two steps at once (deleting a step you wanted to
    // keep). Both invocations receive the same event object, so a flag on it collapses them to
    // one handling.
    if (event.__ggCanvasKeyHandled) return
    event.__ggCanvasKeyHandled = true

    // Handle Alt key for junction mode
    if (event.altKey && !isJunctionMode.value) {
      isJunctionMode.value = true
      updatePreviewsOnModeChange()
    }

    // Check if an input field is focused
    const activeElement = document.activeElement
    const isTextEntry =
      activeElement &&
      (activeElement.tagName === 'INPUT' ||
        activeElement.tagName === 'TEXTAREA' ||
        activeElement.contentEditable === 'true' ||
        activeElement.classList.contains('p-inputnumber-input'))
    // A PrimeVue dropdown keeps focus on a styled span (p-inputtext) after a choice. Its keys (the
    // arrows pick an option) belong to it, but it has no text to undo, so Ctrl+Z / Ctrl+Y still
    // undo and redo the circuit rather than doing nothing until the canvas is clicked.
    const isUndoRedo =
      (event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key?.toLowerCase())
    const isWidgetFocused = !!activeElement?.classList?.contains('p-inputtext')
    const isInputFocused = isTextEntry || (isWidgetFocused && !isUndoRedo)

    // Only handle keyboard shortcuts if not typing in an input
    if (!isInputFocused) {
      const isCtrlOrCmd = event.ctrlKey || event.metaKey

      // A key that changes the circuit while the mouse is still held. A drag or rubber band
      // remembers wires by index until mouse-up, so an edit under it would make the rest of the
      // gesture move or select a different wire: finish the gesture first, as a mouse-up would.
      // A sidebar drag-to-place holds the top undo snapshot until it drops, so edits wait for it.
      if (editsCircuit(event, isCtrlOrCmd)) {
        if (isPlacing()) {
          event.preventDefault()
          return
        }
        if (isDragging() || selection.isSelecting?.value || isStretching()) handleMouseUp()
      }

      // Undo / Redo. Shift+Z is Redo (event.key is 'Z' when Shift is held, so lower-case it);
      // Ctrl/Cmd+Y is the Windows-style Redo.
      if (isCtrlOrCmd && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        // The anchor may sit on a leg or pin the undo removes; end any wire being drawn first.
        endWireDrawing()
        if (event.shiftKey) undoCallbacks.redo?.()
        else undoCallbacks.undo?.()
        return
      }
      if (isCtrlOrCmd && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        endWireDrawing()
        undoCallbacks.redo?.()
        return
      }

      // Clipboard operations
      if (isCtrlOrCmd && event.key === 'c') {
        event.preventDefault()
        copySelected()
        return
      }

      if (isCtrlOrCmd && event.key === 'x') {
        event.preventDefault()
        cutSelected()
        return
      }

      if (isCtrlOrCmd && event.key === 'v') {
        event.preventDefault()
        pasteFromClipboard()
        return
      }

      if (isCtrlOrCmd && event.key === 'd') {
        event.preventDefault()
        duplicateSelected()
        return
      }

      // Digital's flip: swap which leg of the L comes first while drawing.
      if (!isCtrlOrCmd && !event.altKey && event.key.toLowerCase() === 'f' && digitalDrawing()) {
        event.preventDefault()
        digitalWiring.flip()
        return
      }

      // Delete selected components and wires
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        deleteSelectedElements()
        return
      }

      // Arrow-key nudge: move the selection by whole grid cells (Shift = a larger step). Wires
      // follow/stretch via the same connected-move logic as dragging.
      const NUDGE = {
        ArrowLeft: { x: -1, y: 0 },
        ArrowRight: { x: 1, y: 0 },
        ArrowUp: { x: 0, y: -1 },
        ArrowDown: { x: 0, y: 1 }
      }
      if (NUDGE[event.key] && !drawingWire.value && stretchNudge(NUDGE[event.key], event)) return
      if (NUDGE[event.key] && !drawingWire.value) {
        const hasSelection =
          selection.selectedComponents.value.size > 0 || selection.selectedWires.value.size > 0
        if (!hasSelection) return
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1
        const dir = NUDGE[event.key]
        undoCallbacks.pushSnapshot?.()
        if (selection.selectedWireSegments) selection.selectedWireSegments.value = []
        if (nudgeSelection({ x: dir.x * step, y: dir.y * step })) {
          circuitManager.markCircuitAsModified(circuitManager.activeTabId.value)
        }
        return
      }
    }

    // Escape cancels an in-progress wire drawing or drag (restoring pre-drag positions).
    if (event.key === 'Escape') {
      if (digitalDrawing()) {
        // Digital: stop here, keeping the legs already placed.
        digitalWiring.stop()
      } else if (drawingWire.value) {
        cancelWireDrawing()
      } else if (isDragging()) {
        cancelDrag()
      } else if (isStretching()) {
        wireStretch.cancel()
      }
    }
  }

  const EDIT_SHORTCUT_KEYS = new Set(['z', 'y', 'x', 'v', 'd'])
  const EDIT_KEYS = new Set([
    'Delete',
    'Backspace',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown'
  ])
  function editsCircuit(event, isCtrlOrCmd) {
    if (EDIT_KEYS.has(event.key)) return true
    return isCtrlOrCmd && EDIT_SHORTCUT_KEYS.has(event.key.toLowerCase())
  }

  /**
   * Handle key up events
   */
  function handleKeyUp(event) {
    // Handle Alt key for junction mode
    if (!event.altKey && isJunctionMode.value) {
      isJunctionMode.value = false
      updatePreviewsOnModeChange()
    }
  }

  // Reset junction mode when window loses focus to prevent stuck alt key state
  function handleWindowBlur() {
    if (isJunctionMode.value) {
      isJunctionMode.value = false
      updatePreviewsOnModeChange()
    }
  }

  /**
   * Update junction preview
   */
  function updateJunctionPreview(event, mousePos) {
    // Check if hovering over a wire
    const target = event.target
    if (target && target.classList.contains('wire-segment')) {
      // Find which wire is being hovered
      const wireElement = target.closest('[data-wire-index]')
      if (wireElement) {
        const wireIndex = parseInt(wireElement.dataset.wireIndex)
        const junctionPos = wireManagement.findClosestGridPointOnWire(wireIndex, mousePos)
        if (junctionPos) {
          junctionPreview.value = junctionPos // Already in grid units
          return
        }
      }
    }

    // If not hovering over a wire, clear preview
    junctionPreview.value = null
  }

  /**
   * Update connection preview
   */
  function updateConnectionPreview(event, mousePos) {
    // Check if hovering over a connection point
    const target = event.target
    if (target && target.classList.contains('connection-point')) {
      const componentId = target.dataset.componentId
      const portIndex = parseInt(target.dataset.port)
      const portType = target.dataset.type

      // Check if this is a valid connection (different port type than what we started with)
      if (
        digitalDrawing() ||
        (wireManagement.startConnection.value &&
          wireManagement.startConnection.value.portType !== portType)
      ) {
        // Find the component to get the connection position
        const component = activeCircuit.value?.components.find(c => c.id === componentId)
        if (component) {
          const connections = getComponentConnections(component)

          const connectionPoint =
            portType === 'output'
              ? connections.outputs?.[portIndex]
              : connections.inputs?.[portIndex]

          if (connectionPoint) {
            // Convert grid coordinates to pixels for rendering
            const gridPosition = {
              x: component.x + connectionPoint.x,
              y: component.y + connectionPoint.y
            }
            connectionPreview.value = gridToPixel(gridPosition)
            return
          }
        }
      }
    }

    // If not hovering over a valid connection point, clear preview
    connectionPreview.value = null
  }

  /**
   * Update previews when junction mode changes while mouse is stationary
   */
  function updatePreviewsOnModeChange() {
    if (wireManagement.currentMousePos.value) {
      if (isJunctionMode.value && lastHoveredWireIndex !== null) {
        // Convert grid coordinates back to pixels for junction finding
        const pixelPos = gridToPixel(wireManagement.currentMousePos.value)
        const junctionPos = wireManagement.findClosestGridPointOnWire(
          lastHoveredWireIndex,
          pixelPos
        )
        if (junctionPos) {
          junctionPreview.value = junctionPos // Already in grid units
        }
        connectionPreview.value = null
      } else {
        junctionPreview.value = null
        connectionPreview.value = null
      }
    }
  }

  /**
   * Handle wire click events
   */
  function handleWireClick(index, event) {
    if (digitalMode()) {
      handleDigitalWireClick(index, event)
      return
    }
    // A press on a caught wire piece moves the pieces; it doesn't select the whole wire.
    if (consumePieceClick()) {
      event.stopPropagation()
      return
    }
    // If we're drawing a wire and Alt is held, complete it with a junction
    if (drawingWire.value && event.altKey) {
      const pos = getMousePos(event) // Use pixel coordinates for junction finding
      // Near a wire's end, use the end itself (it may sit off the grid on a pin).
      const junctionPos =
        wireEndNear(index, pos) || wireManagement.findClosestGridPointOnWire(index, pos)

      if (junctionPos) {
        // Complete the wire at this junction
        wireManagement.completeWireAtJunction(index, junctionPos)
      }
    }
    // If not drawing and Alt is held, start from junction
    else if (!drawingWire.value && event.altKey) {
      const pos = getMousePos(event) // Use pixel coordinates for junction finding
      const junctionPos =
        wireEndNear(index, pos) || wireManagement.findClosestGridPointOnWire(index, pos)

      if (junctionPos) {
        // Start drawing a new wire from this junction
        wireManagement.startWireFromJunction(index, junctionPos)
      }
    } else if (event.metaKey || event.ctrlKey) {
      // Ctrl/Cmd-click picks out just the piece of wire under the pointer (between corners, dots
      // and points where another wire meets it), adding it to the selection or taking it out.
      // The exact pointer position, not rounded to the grid: rounded, a click near a corner or dot
      // would land on it and could pick the neighbouring piece.
      const circuit = activeCircuit.value
      const mouse = getMousePos(event)
      const at = { x: mouse.x / GRID_SIZE, y: mouse.y / GRID_SIZE }
      const piece = circuit && pieceAt(circuit.wires, circuit.wireJunctions || [], index, at)
      selection.toggleWireSegment?.(index, piece)
    } else {
      // A plain click selects the whole wire; Shift-click adds it to the selection or takes it out.
      selection.selectWire(index, !!event.shiftKey)
    }
    // Stop propagation to prevent canvas click handler
    event.stopPropagation()
  }

  /**
   * Handle wire mouse down events
   */
  // Digital mode: a plain click on a wire starts a wire there (continuing it from a free end, or
  // branching off with a junction), or ends the wire being drawn on it. Ctrl/Cmd/Shift-click
  // selects instead (Digital grabs wires with a modifier), so wires can still be moved and deleted.
  // A wire's own end point when the click is within ~half a cell of it. Ends can sit on half-grid
  // pins, which findClosestGridPointOnWire (whole grid points only) would miss.
  function wireEndNear(index, mousePx) {
    const wire = activeCircuit.value?.wires[index]
    if (!wire?.points?.length) return null
    const m = pixelToGrid(mousePx)
    for (const end of [wire.points[0], wire.points[wire.points.length - 1]]) {
      if (Math.abs(end.x - m.x) <= 0.6 && Math.abs(end.y - m.y) <= 0.6)
        return { x: end.x, y: end.y }
    }
    return null
  }

  function handleDigitalWireClick(index, event) {
    event.stopPropagation()
    const wasDrag = movedSincePointerDown(event)
    if (wasDrag) return
    const isSelectClick = event.metaKey || event.ctrlKey || event.shiftKey
    // While the sim runs, a wire click only selects (as in Golden Gates mode) unless a wire is
    // already being drawn.
    const selectOnly = isRunning() && !digitalWiring.isDrawing.value
    if ((isSelectClick || selectOnly) && !digitalWiring.isDrawing.value) {
      selection.selectWire(index, event.metaKey || event.ctrlKey)
      return
    }
    const mouse = getMousePos(event)
    digitalClickAt(
      wireEndNear(index, mouse) || wireManagement.findClosestGridPointOnWire(index, mouse)
    )
  }

  function handleWireMouseDown(wireIndex, event) {
    notePointerDown(event)
    // Either wiring mode: pressing on a caught wire piece drags the selection, stretching the
    // wires to follow. In Golden Gates wiring a Ctrl/Cmd press is a click that picks the piece out
    // of the selection instead, and a Shift press one that adds the whole wire.
    const pickingPiece = !digitalMode() && (event.metaKey || event.ctrlKey)
    if (
      !event.altKey &&
      !pickingPiece &&
      !(event.shiftKey && !digitalMode()) &&
      !isJunctionMode.value &&
      (event.button === undefined || event.button === 0) &&
      !digitalDrawing() &&
      !drawingWire.value &&
      !isRunning()
    ) {
      const at = pixelToGrid(getMousePos(event))
      if (pieceNear(selection.selectedWireSegments?.value, at) && wireStretch.begin(at)) {
        pressedOnPiece = true
        event.stopPropagation()
        event.preventDefault()
        return
      }
    }
    // A Ctrl/Cmd press picks a piece on click; it never drags the whole wire.
    if (pickingPiece) return
    // Skip drag behavior if Alt is held (junction mode)
    if (event.altKey || isJunctionMode.value) {
      return // Let the click handler deal with junction creation
    }

    // Only start drag if the wire is selected
    if (!selection.selectedWires.value.has(wireIndex)) return

    event.stopPropagation()

    // Get mouse position
    const pos = getMousePos(event)
    const wire = activeCircuit.value?.wires[wireIndex]
    if (!wire || wire.points.length === 0) return

    dragAndDrop.startWireDrag(wireIndex, {
      id: `wire_drag_${wireIndex}`,
      offsetX: pos.x - wire.points[0].x * GRID_SIZE,
      offsetY: pos.y - wire.points[0].y * GRID_SIZE
    })
  }

  /**
   * Add component at smart position with selection handling
   */
  function addComponentAtSmartPositionWithSelection(type, customProps = {}) {
    const newComponent = addComponentAtSmartPosition(type, customProps)

    if (newComponent) {
      // Clear existing selection and select the new component
      clearSelection()
      selectComponent(newComponent.id)
    }

    return newComponent
  }

  /**
   * Add a component at an explicit grid position with selection handling (drag-to-place).
   */
  function addComponentAtPositionWithSelection(type, position, customProps = {}) {
    const newComponent = addComponentAtPosition(type, position, customProps)

    if (newComponent) {
      clearSelection()
      selectComponent(newComponent.id)
    }

    return newComponent
  }

  return {
    // State
    lastComponentPosition,
    isJunctionMode,
    junctionPreview,
    connectionPreview,

    // Event handlers
    handleCanvasClick,
    handleCanvasMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleKeyDown,
    handleKeyUp,
    handleWindowBlur,
    handleWireClick,
    handleWireMouseDown,
    isStretching,
    handleContextMenu,

    // Component operations
    addComponentAtSmartPosition: addComponentAtSmartPositionWithSelection,
    addComponentAtPosition: addComponentAtPositionWithSelection,
    getComponentDimensions,

    // Clipboard operations
    copySelected,
    cutSelected,
    pasteFromClipboard,
    duplicateSelected,

    // Delete operations
    deleteSelectedElements,

    // Controllers for external access
    clipboardController
  }
}
