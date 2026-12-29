import { ref, computed } from 'vue'
import { componentRegistry } from '../utils/componentRegistry'
import { GRID_SIZE } from '../utils/constants'
import { wiresInRect as digitalWiresInRect } from '../utils/digitalWiring'

export function useSelectionController(
  components,
  wires,
  onWiresDeleted = null,
  onComponentsDeleted = null,
  onWireDelete = null,
  // getJunctions: () => Array — the junction dots, which split wires into pieces.
  { getJunctions = () => [] } = {}
) {
  // Selection state
  const selectedComponents = ref(new Set())
  const selectedWires = ref(new Set())
  // Parts of wires a selection rectangle caught (see digitalWiring wiresInRect), as
  // { wireId, a, b } grid-unit end points: Delete removes just these pieces. Kept by position, not
  // by index, so a piece that has since changed simply no longer matches anything.
  const selectedWireSegments = ref([])

  // Rubber-band selection state
  const isSelecting = ref(false)
  const selectionStart = ref(null)
  const selectionEnd = ref(null)
  const justFinishedSelecting = ref(false)
  const isMultiSelectMode = ref(false)
  const selectionSnapshot = ref(null)

  // Computed selection rectangle
  const selectionRect = computed(() => {
    if (!isSelecting.value || !selectionStart.value || !selectionEnd.value) return null

    const x1 = Math.min(selectionStart.value.x, selectionEnd.value.x)
    const y1 = Math.min(selectionStart.value.y, selectionEnd.value.y)
    const x2 = Math.max(selectionStart.value.x, selectionEnd.value.x)
    const y2 = Math.max(selectionStart.value.y, selectionEnd.value.y)

    return {
      x: x1,
      y: y1,
      width: x2 - x1,
      height: y2 - y1
    }
  })

  // Start rubber-band selection
  function startSelection(pos, clearExisting = true) {
    isSelecting.value = true
    selectionStart.value = pos
    selectionEnd.value = pos
    isMultiSelectMode.value = !clearExisting

    if (clearExisting) {
      selectedComponents.value.clear()
      selectedWires.value.clear()
      selectedWireSegments.value = []
      selectionSnapshot.value = null
    } else {
      // In multi-select mode, capture current selection as snapshot
      selectionSnapshot.value = {
        components: new Set(selectedComponents.value),
        wires: new Set(selectedWires.value),
        segments: [...selectedWireSegments.value]
      }
    }
  }

  // Update selection during drag
  function updateSelectionEnd(pos) {
    if (!isSelecting.value) return
    selectionEnd.value = pos
    updateSelection()
  }

  // Finish selection
  function endSelection() {
    if (!isSelecting.value) return

    isSelecting.value = false
    justFinishedSelecting.value = true
    updateSelection()

    // Clean up selection state
    selectionStart.value = null
    selectionEnd.value = null
    isMultiSelectMode.value = false
    selectionSnapshot.value = null
  }

  // Update which components/wires are selected based on selection rectangle
  function updateSelection() {
    if (!selectionRect.value) return

    const rect = selectionRect.value

    // Don't update if the rectangle is too small
    if (rect.width < 5 && rect.height < 5) return

    // Find components currently within the selection rectangle
    const componentsInRect = new Set()
    components.value.forEach(comp => {
      const config = componentRegistry[comp.type]
      if (!config) return

      // Get the visual center from the component registry
      let center
      if (config.getCenter) {
        // Use dynamic center if available
        center = config.getCenter(comp.props)
      } else {
        // Use static center
        center = config.center || { x: 0, y: 0 }
      }
      // Convert component position from grid units to pixels, then add pixel-based center offset
      const checkX = comp.x * GRID_SIZE + center.x
      const checkY = comp.y * GRID_SIZE + center.y

      // Check if the component's visual center is within the selection rectangle
      if (
        checkX >= rect.x &&
        checkX <= rect.x + rect.width &&
        checkY >= rect.y &&
        checkY <= rect.y + rect.height
      ) {
        componentsInRect.add(comp.id)
      }
    })

    // Find wires currently within the selection rectangle
    const wiresInRect = new Set()
    // In both wiring modes a wire is selected whole only when all of it is inside; of the other
    // wires, the box catches the pieces it touches (see digitalWiring wiresInRect), so Delete or a
    // drag acts on just those pieces.
    const caught = digitalWiresInRect(
      wires.value,
      getJunctions() || [],
      { x: rect.x / GRID_SIZE, y: rect.y / GRID_SIZE },
      { x: (rect.x + rect.width) / GRID_SIZE, y: (rect.y + rect.height) / GRID_SIZE }
    )
    caught.wholeWires.forEach(index => wiresInRect.add(index))
    const segmentsInRect = caught.segments

    if (isMultiSelectMode.value && selectionSnapshot.value) {
      // Multi-select mode: combine previous selection with current rectangle selection
      const newSelectedComponents = new Set(selectionSnapshot.value.components)
      const newSelectedWires = new Set(selectionSnapshot.value.wires)

      // Add items that are in the current rectangle
      componentsInRect.forEach(id => newSelectedComponents.add(id))
      wiresInRect.forEach(index => newSelectedWires.add(index))

      selectedComponents.value = newSelectedComponents
      selectedWires.value = newSelectedWires
      selectedWireSegments.value = uniqueSegments([
        ...(selectionSnapshot.value.segments || []),
        ...segmentsInRect
      ])
    } else {
      // Single-select mode: selection is exactly what's in the rectangle
      selectedComponents.value = componentsInRect
      selectedWires.value = wiresInRect
      selectedWireSegments.value = segmentsInRect
    }
  }

  // Select/deselect a single component
  function selectComponent(componentId, isMultiSelect = false) {
    if (!isMultiSelect) {
      selectedComponents.value.clear()
      selectedWires.value.clear()
      selectedWireSegments.value = []
    }

    if (selectedComponents.value.has(componentId)) {
      selectedComponents.value.delete(componentId)
    } else {
      selectedComponents.value.add(componentId)
    }
  }

  // Select/deselect a single wire
  function selectWire(wireIndex, isMultiSelect = false) {
    if (!isMultiSelect) {
      selectedComponents.value.clear()
      selectedWires.value.clear()
      selectedWireSegments.value = []
    }

    if (selectedWires.value.has(wireIndex)) {
      selectedWires.value.delete(wireIndex)
    } else {
      selectedWires.value.add(wireIndex)
    }
  }

  /**
   * Ctrl/Cmd-click on a wire: add just this piece of it to the selection, or take it out if it is
   * already there. The rest of the selection stays, as with Ctrl/Cmd-click on a component. A wire
   * selected whole narrows to the clicked piece.
   * @param {number} wireIndex the wire the piece belongs to
   * @param {{wireId, a, b}} piece see digitalWiring pieceAt
   */
  function toggleWireSegment(wireIndex, piece) {
    if (!piece) return
    if (selectedWires.value.has(wireIndex)) {
      selectedWires.value.delete(wireIndex)
      selectedWireSegments.value = uniqueSegments([
        ...selectedWireSegments.value.filter(s => s.wireId !== piece.wireId),
        piece
      ])
      return
    }
    const key = segmentKey(piece)
    const rest = selectedWireSegments.value.filter(s => segmentKey(s) !== key)
    selectedWireSegments.value =
      rest.length < selectedWireSegments.value.length ? rest : [...rest, piece]
  }

  // Clear all selections
  function clearSelection() {
    selectedComponents.value.clear()
    selectedWires.value.clear()
    selectedWireSegments.value = []
  }

  // Index of every wire whose id is unique in the list. A wire with no id, or one sharing its id,
  // can't be told apart from another after the list is replaced, so it isn't in the map.
  function uniqueWireIndexById() {
    const indexById = new Map()
    const repeated = new Set()
    wires.value.forEach((wire, index) => {
      const id = wire?.id
      if (id == null) return
      if (indexById.has(id)) repeated.add(id)
      else indexById.set(id, index)
    })
    repeated.forEach(id => indexById.delete(id))
    return indexById
  }

  /**
   * Run `replaceCircuit` (undo, redo: anything that swaps the wire list wholesale) and carry the
   * selection across by identity. Wires are selected by index, so without this a selected index
   * would name whichever wire now sits there, and Delete would remove it. Wires and components
   * that no longer exist, or whose wire id is missing or not unique, drop out of the selection.
   */
  function preservingSelection(replaceCircuit) {
    const indexBefore = uniqueWireIndexById()
    const wireIds = []
    for (const [id, index] of indexBefore) {
      if (selectedWires.value.has(index)) wireIds.push(id)
    }
    const componentIds = [...selectedComponents.value]

    const result = replaceCircuit()

    const indexAfter = uniqueWireIndexById()
    const liveComponentIds = new Set(components.value.map(component => component.id))
    selectedWires.value = new Set(
      wireIds.filter(id => indexAfter.has(id)).map(id => indexAfter.get(id))
    )
    selectedComponents.value = new Set(componentIds.filter(id => liveComponentIds.has(id)))
    // Undo/redo reshape wires; pieces picked out of the old shapes would delete the wrong parts.
    selectedWireSegments.value = []
    return result
  }

  // Delete selected items
  function deleteSelected() {
    // Delete selected components via callback
    if (onComponentsDeleted && selectedComponents.value.size > 0) {
      const componentIdsToDelete = Array.from(selectedComponents.value)
      onComponentsDeleted(componentIdsToDelete)
    }

    // Delete selected wires (in reverse order to maintain indices)
    const wireIndicesToDelete = Array.from(selectedWires.value).sort((a, b) => b - a)

    if (wireIndicesToDelete.length > 0) {
      // Get wire IDs before deletion if callback provided
      const deletedWireIds = onWiresDeleted
        ? wireIndicesToDelete.map(index => wires.value[index]?.id).filter(id => id)
        : []

      // Delete wires via callback if provided
      if (onWireDelete) {
        wireIndicesToDelete.forEach(index => {
          onWireDelete(index)
        })
      }

      // Call the callback to handle junction cleanup
      if (onWiresDeleted) {
        onWiresDeleted(wireIndicesToDelete, deletedWireIds)
      }
    }

    clearSelection()
  }

  // Check if we just finished selecting (for click handling)
  function checkAndClearJustFinished() {
    if (justFinishedSelecting.value) {
      justFinishedSelecting.value = false
      return true
    }
    return false
  }

  return {
    // State
    selectedComponents,
    selectedWires,
    selectedWireSegments,
    isSelecting,
    selectionRect,
    justFinishedSelecting,

    // Methods
    startSelection,
    updateSelectionEnd,
    endSelection,
    selectComponent,
    selectWire,
    toggleWireSegment,
    clearSelection,
    preservingSelection,
    deleteSelected,
    checkAndClearJustFinished
  }
}

// A wire piece's identity, whichever way round its ends were listed.
function segmentKey(s) {
  const ends = [`${s.a.x},${s.a.y}`, `${s.b.x},${s.b.y}`].sort().join('|')
  return `${s.wireId}|${ends}`
}

// One entry per wire piece, whichever way round its ends were listed.
function uniqueSegments(segments) {
  const seen = new Set()
  return segments.filter(s => {
    const key = segmentKey(s)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
