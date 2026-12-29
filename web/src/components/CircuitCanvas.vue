<template>
  <div
    class="circuit-canvas-container"
    ref="container"
    :class="{ dragging: isDragging() || isSelecting }"
  >
    <!-- Error notifications -->
    <div class="error-notifications">
      <Message
        v-for="notification in errorNotifications"
        :key="notification.id"
        :severity="notification.severity || 'error'"
        :closable="true"
        @close="removeNotification(notification.id)"
        class="error-notification"
        icon=" "
      >
        <template #messageicon>
          <!-- Empty template to hide the icon -->
        </template>
        <div style="padding-left: 12px">{{ notification.message }}</div>
      </Message>
    </div>

    <!-- Scrollable canvas container -->
    <div class="canvas-scroll-container" ref="scrollContainer">
      <!-- Grid background - large grid that covers entire scrollable area -->
      <svg
        class="grid-canvas"
        :width="Math.max(canvasWidth * zoom, 10000)"
        :height="Math.max(canvasHeight * zoom, 10000)"
      >
        <defs>
          <pattern
            id="grid"
            :width="gridSize * zoom"
            :height="gridSize * zoom"
            patternUnits="userSpaceOnUse"
          >
            <rect
              :x="gridSize * zoom - (dotSize * zoom) / 2"
              :y="gridSize * zoom - (dotSize * zoom) / 2"
              :width="dotSize * zoom"
              :height="dotSize * zoom"
              :fill="actualGridDotColor"
            />
          </pattern>
        </defs>
        <!-- Rect that always covers entire SVG area -->
        <rect x="0" y="0" width="100%" height="100%" fill="url(#grid)" />
      </svg>

      <!-- Circuit elements -->
      <svg
        class="circuit-canvas"
        :class="{
          dragging: isDragging() || isSelecting,
          'wire-drawing': drawingWire,
          'junction-mode': isJunctionMode,
          'digital-wiring': isDigitalWiring
        }"
        :width="Math.max(canvasWidth * zoom, 10000)"
        :height="Math.max(canvasHeight * zoom, 10000)"
        @click="handleCanvasClick"
        @mousedown="onCanvasMouseDown"
        @mousemove="onCanvasMouseMove"
        @mouseup="handleMouseUp"
        @contextmenu="handleContextMenu"
        @keydown="handleKeyDown"
        @keyup="handleKeyUp"
        tabindex="0"
        ref="canvasSvg"
      >
        <g :transform="`scale(${zoom})`">
          <!-- Wires -->
          <Wire
            v-for="(wire, index) in wires"
            :key="`wire-${index}`"
            :points="wire.points"
            :selected="selectedWires.has(index)"
            :step-active="wire.stepActive || false"
            :step-style="wire.stepStyle || 'processing'"
            :value="wire.value ?? null"
            :bits="wire.bits || 1"
            :data-wire-index="index"
            @click="handleWireClick(index, $event)"
            @mousedown="handleWireMouseDown(index, $event)"
            @value-hover="showWireValueTooltip"
            @value-hover-end="hideWireValueTooltip"
          />

          <!-- Wire pieces a selection rectangle caught (Delete removes them, a drag moves them) -->
          <g class="wire-piece-selection">
            <Wire
              v-for="(piece, i) in selectedWireSegments"
              :key="`piece-${i}`"
              :points="[piece.a, piece.b]"
              :selected="true"
            />
          </g>

          <!-- Wire preview during drawing -->
          <Wire
            v-if="drawingWire && wirePoints.length > 0"
            :points="previewPoints"
            :preview="true"
          />

          <!-- Junction points -->
          <circle
            v-for="(junction, index) in wireJunctions"
            :key="`junction-${index}`"
            :cx="gridToPixel(junction.pos).x"
            :cy="gridToPixel(junction.pos).y"
            :r="CONNECTION_DOT_RADIUS"
            :fill="COLORS.connectionFill"
            class="wire-junction"
            pointer-events="none"
          />

          <!-- Junction preview point when Alt is held -->
          <circle
            v-if="junctionPreview"
            :cx="gridToPixel(junctionPreview).x"
            :cy="gridToPixel(junctionPreview).y"
            :r="CONNECTION_DOT_RADIUS + 2"
            fill="#3b82f6"
            stroke="white"
            stroke-width="2"
            class="junction-preview"
            pointer-events="none"
          >
            <animate attributeName="r" values="4;8;4" dur="1.5s" repeatCount="indefinite" />
          </circle>

          <!-- Connection preview point when hovering during wire drawing -->
          <circle
            v-if="connectionPreview"
            :cx="connectionPreview.x"
            :cy="connectionPreview.y"
            :r="CONNECTION_DOT_RADIUS + 2"
            fill="#3b82f6"
            stroke="white"
            stroke-width="2"
            class="connection-preview"
            pointer-events="none"
          >
            <animate attributeName="r" values="4;8;4" dur="1.5s" repeatCount="indefinite" />
          </circle>

          <!-- Components -->
          <component
            v-for="comp in components"
            :key="comp.id"
            :ref="el => setComponentRef(comp.id, el)"
            :is="getComponentType(comp.type)"
            :id="comp.id"
            :x="comp.x"
            :y="comp.y"
            :selected="selectedComponents.has(comp.id)"
            :circuitManager="comp.type === 'schematic-component' ? circuitManager : undefined"
            v-bind="comp.props"
            @startDrag="handleStartDrag"
            @editSubcircuit="handleEditSubcircuit"
          />

          <!-- Rubber-band selection rectangle -->
          <rect
            v-if="isSelecting && selectionRect"
            :x="selectionRect.x"
            :y="selectionRect.y"
            :width="selectionRect.width"
            :height="selectionRect.height"
            fill="rgba(59, 130, 246, 0.1)"
            stroke="rgb(59, 130, 246)"
            stroke-width="1"
            stroke-dasharray="4 2"
            pointer-events="none"
          />
        </g>
      </svg>
    </div>

    <!-- Zoom % readout: appears while zooming, fades out after -->
    <ZoomIndicator :zoom="zoom" :pulse="zoomFeedback" />

    <!-- Bus-value hover tooltip (issue #133): follows the cursor over a multi-bit wire -->
    <div
      v-if="wireValueTooltip.visible"
      class="wire-value-tooltip"
      :style="{ left: `${wireValueTooltip.x + 14}px`, top: `${wireValueTooltip.y + 14}px` }"
    >
      {{ wireValueTooltip.text }}
    </div>
  </div>
</template>

<script>
import { ref, computed, onMounted, onUnmounted, watch, nextTick, getCurrentInstance } from 'vue'

// Simple debounce utility
function debounce(func, wait) {
  let timeout
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout)
      func.apply(this, args)
    }
    clearTimeout(timeout)
    timeout = setTimeout(later, wait)
  }
}
import { componentRegistry } from '../utils/componentRegistry'
import {
  DOT_SIZE,
  COLORS,
  CONNECTION_DOT_RADIUS,
  GRID_SIZE,
  gridToPixel,
  pixelToGrid
} from '../utils/constants'
import Wire from './Wire.vue'

// Composables
import { useCanvasViewport } from '../composables/useCanvasViewport'
import { useZoomGestures } from '../composables/useZoomGestures'
import { contentBounds } from '../utils/contentBounds'
import ZoomIndicator from './ZoomIndicator.vue'
import { useWireController } from '../composables/useWireController'
import { useSelectionController } from '../composables/useSelectionController'
import { useDragController } from '../composables/useDragController'
import { useCanvasController } from '../composables/useCanvasController'
import { useUndoHistory } from '../composables/useUndoHistory'
import { useDigitalWiring } from '../composables/useDigitalWiring'
import { useWiringMode } from '../composables/useWiringMode'
import { applyWireEdit } from '../utils/digitalWiring'
import { createEditCoalescer, keepingRunState } from '../utils/componentEdit'

export default {
  name: 'CircuitCanvas',
  components: {
    Wire,
    ZoomIndicator
  },
  props: {
    circuitManager: {
      type: Object,
      required: true
    },
    autosave: {
      type: Object,
      required: false,
      default: null
    },
    // Advance a manual clock one edge; invoked when a running manual clock is clicked.
    stepClock: {
      type: Function,
      required: false,
      default: null
    },
    // Toggle a 1-bit input's value; invoked when a running 1-bit input is clicked.
    toggleInput: {
      type: Function,
      required: false,
      default: null
    },
    // Whether the simulation is running. While running, a manual clock / 1-bit input is a
    // click-to-operate control (not selectable or draggable) so operating it doesn't swap the
    // inspector away from whatever the user is watching (e.g. a RAM's contents).
    isRunning: {
      type: Boolean,
      required: false,
      default: false
    }
  },
  emits: ['selectionChanged', 'editSubcircuit'],
  setup(props, { emit }) {
    const container = ref(null)
    const scrollContainer = ref(null)
    const componentRefs = ref({})

    // The focusable SVG. focusCanvas() lets the parent hand keyboard focus back to the
    // canvas (e.g. after editing a property in the inspector — issue #132) so single-key
    // shortcuts like R/T work again instead of typing into the input.
    const canvasSvg = ref(null)
    const focusCanvas = () => {
      // preventScroll so focusing the large SVG never jumps the scroll position.
      canvasSvg.value?.focus({ preventScroll: true })
    }

    // Bus-value hover tooltip (issue #133): shown at the cursor while hovering a multi-bit
    // wire. Wire.vue emits the already-formatted text + viewport point; we position a
    // fixed overlay there so pan/zoom transforms don't affect it.
    const wireValueTooltip = ref({ visible: false, text: '', x: 0, y: 0 })
    const showWireValueTooltip = ({ text, x, y }) => {
      wireValueTooltip.value = { visible: true, text, x, y }
    }
    const hideWireValueTooltip = () => {
      wireValueTooltip.value = { ...wireValueTooltip.value, visible: false }
    }

    // Undo history — snapshot-based, max 50 entries
    const undoHistory = useUndoHistory(props.circuitManager)
    // Groups inspector keystrokes into undo steps (see updateComponent).
    const inspectorEdits = createEditCoalescer()

    // Canvas operations
    const {
      containerWidth,
      containerHeight,
      canvasWidth,
      canvasHeight,
      gridSize,
      zoom,
      minZoom,
      maxZoom,
      zoomFeedback,
      zoomBy,
      zoomIn,
      zoomOut,
      resetZoom,
      zoomToFit: zoomToBounds,
      snapToGrid,
      getMousePos,
      setupResizeObserver,
      updateCanvasDimensions
    } = useCanvasViewport({ scrollContainer })

    // Zoom to Fit: frame everything in the active circuit. (Defined before the circuit state
    // below, so it reads activeCircuit lazily; getComponentDimensions is filled in once the
    // canvas controller exists.)
    let getDimensionsForFit = () => ({ width: 0, height: 0 })
    function zoomToFit() {
      const circuit = props.circuitManager.activeCircuit?.value
      zoomToBounds(
        contentBounds({
          components: circuit?.components || [],
          wires: circuit?.wires || [],
          wireJunctions: circuit?.wireJunctions || [],
          gridSize: gridSize.value,
          getDimensions: c => getDimensionsForFit(c)
        })
      )
    }

    // One entry point for the View menu (desktop) and Cmd/Ctrl shortcuts (browser).
    const zoomActions = { in: zoomIn, out: zoomOut, reset: resetZoom, fit: zoomToFit }
    function zoomAction(action) {
      zoomActions[action]?.()
    }

    // Pinch-to-zoom (trackpad, touchscreen) and Ctrl/Cmd + wheel, anchored at the pointer (#150).
    // In the browser the Cmd/Ctrl zoom keys are handled here; the desktop app's View menu has them.
    useZoomGestures({
      target: scrollContainer,
      zoomBy,
      onShortcut: typeof window !== 'undefined' && window.electronAPI ? null : zoomAction
    })

    // Use the passed circuit manager instead of creating our own
    const {
      activeCircuit,
      addComponent: addComponentBase,
      removeComponent: removeComponentBase,
      updateComponent: updateComponentBase,
      clearCurrentCircuit: clearCurrentCircuitBase,
      navigateToCircuit
    } = props.circuitManager

    // Wrap circuit modification functions with autosaves
    const addComponent = component => {
      if (props.autosave) {
        props.autosave.immediateAutosave()
      }
      return addComponentBase(component)
    }

    const removeComponent = componentId => {
      if (props.autosave) {
        props.autosave.immediateAutosave()
      }
      return removeComponentBase(componentId)
    }

    const updateComponent = (component, options = {}) => {
      // Transient simulation writebacks shouldn't churn autosave (or mark dirty — see
      // updateComponentInCircuit): they carry no change worth persisting or restoring.
      if (!options.transient) {
        // An inspector edit is an undo step; keystrokes in one field fold into one step.
        const before = components.value.find(c => c.id === component.id)
        const coalesceKey = inspectorEdits.keyFor(before, component, {
          isRunning: props.isRunning,
          undoable: options.undoable !== false
        })
        if (coalesceKey) undoHistory.pushSnapshot({ coalesceKey })
        if (props.autosave) props.autosave.immediateAutosave()
      }
      return updateComponentBase(component, options)
    }

    const clearCurrentCircuit = () => {
      if (props.autosave) {
        props.autosave.immediateAutosave()
      }
      return clearCurrentCircuitBase()
    }

    // Use current circuit components and wires directly
    const components = computed(() => activeCircuit.value?.components || [])
    const wires = computed(() => activeCircuit.value?.wires || [])
    const wireJunctions = computed(() => activeCircuit.value?.wireJunctions || [])

    // Error notifications
    const errorNotifications = ref([])
    let notificationIdCounter = 0

    // Wire management - pass the shared model functions
    const wireManagement = useWireController(
      components,
      gridSize.value,
      {
        wires: wires,
        wireJunctions: wireJunctions,
        addWire: wire => {
          undoHistory.pushSnapshot()
          if (props.autosave) {
            props.autosave.immediateAutosave()
          }
          const circuit = props.circuitManager.getCircuit(props.circuitManager.activeTabId.value)
          if (circuit?.wires) {
            circuit.wires.push(wire)
            // Wire drawing bypasses the circuitManager mutators, so mark dirty here — the
            // save-on-quit prompt relies on hasUnsavedChanges being reliable (data integrity).
            props.circuitManager.markCircuitAsModified(props.circuitManager.activeTabId.value)
          }
        },
        removeWire: index => {
          if (props.autosave) {
            props.autosave.immediateAutosave()
          }
          const circuit = props.circuitManager.getCircuit(props.circuitManager.activeTabId.value)
          if (circuit?.wires) {
            circuit.wires.splice(index, 1)
            props.circuitManager.markCircuitAsModified(props.circuitManager.activeTabId.value)
          }
        },
        addWireJunction: junction => {
          const circuit = props.circuitManager.getCircuit(props.circuitManager.activeTabId.value)
          if (circuit?.wireJunctions) {
            circuit.wireJunctions.push(junction)
            props.circuitManager.markCircuitAsModified(props.circuitManager.activeTabId.value)
          }
        },
        removeWireJunction: index => {
          const circuit = props.circuitManager.getCircuit(props.circuitManager.activeTabId.value)
          if (circuit?.wireJunctions) {
            circuit.wireJunctions.splice(index, 1)
            props.circuitManager.markCircuitAsModified(props.circuitManager.activeTabId.value)
          }
        },
        // A wire joined to partly deleted wires (or drawn from a wire's loose end) is stored the
        // way Legacy wiring stores its legs: merged into the wires it continues.
        applyEdit: edit => applyWireEdits([edit])
      },
      props.circuitManager
    )
    const {
      selectedWires,
      drawingWire,
      wirePoints,
      currentMousePos,
      previewPoints,
      startConnection,
      startWireDrawing,
      addWireWaypoint,
      completeWire,
      cancelWireDrawing,
      findClosestGridPointOnWire,
      startWireFromJunction,
      completeWireAtJunction
    } = wireManagement

    // Selection management
    const selection = useSelectionController(
      components,
      wires,
      wireManagement.cleanupJunctionsForDeletedWires,
      componentIds => {
        // Delete components via circuit manager
        componentIds.forEach(id => removeComponent(id))
      },
      index => {
        // Delete wires via circuit manager - access raw circuit data
        const circuit = props.circuitManager.getCircuit(props.circuitManager.activeTabId.value)
        if (circuit?.wires) {
          circuit.wires.splice(index, 1)
          props.circuitManager.markCircuitAsModified(props.circuitManager.activeTabId.value)
        }
      },
      // The rectangle catches wire pieces (see wiresInRect), split at the junction dots.
      { getJunctions: () => wireJunctions.value }
    )
    const {
      selectedComponents,
      selectedWireSegments,
      isSelecting,
      selectionRect,
      startSelection,
      updateSelectionEnd,
      endSelection,
      selectComponent,
      selectWire,
      clearSelection,
      deleteSelected,
      checkAndClearJustFinished
    } = selection

    // Note: selectedWires is managed by both wireManagement and selection composables
    // We use selection.selectedWires for component selection logic

    // Drag and drop
    const dragAndDrop = useDragController(
      components,
      wires,
      selectedComponents,
      selection.selectedWires,
      snapToGrid,
      wireJunctions,
      props.circuitManager, // needed so schematic-component (subcircuit) ports resolve for connected drag
      // Digital wiring connects a wire end moved onto another wire, as Digital does.
      { connectEnds: () => isDigitalWiring.value }
    )
    const { dragging, startDrag, startWireDrag, updateDrag, endDrag, nudgeSelection, isDragging } =
      dragAndDrop

    // Undo/redo replace the wire list wholesale; wires are selected by index, so carry the
    // selection across by id, or Delete right after an undo could remove a different wire.
    // Undo/redo keep the selection on the same items and, while the circuit runs, what the run
    // has written onto the circuit: Input values, Output readings (see keepingRunState).
    const runState = { getComponents: () => components.value, getWires: () => wires.value }
    const restoring = step => () =>
      selection.preservingSelection(() =>
        props.isRunning ? keepingRunState(runState, step) : step()
      )
    // While running, a step that differs only in run state changes nothing: skip it too.
    const runOptions = () => ({ ignoreRunState: !!props.isRunning })
    const undoKeepingSelection = restoring(() => undoHistory.undo(runOptions()))
    const redoKeepingSelection = restoring(() => undoHistory.redo(runOptions()))

    // Digital-style wiring (toolbar toggle). Each click is one undo step: snapshot, then
    // merge/append the wire(s) and junctions in the active circuit's model in one go.
    const { isDigitalWiring } = useWiringMode()
    const digitalWiring = useDigitalWiring({
      wireManagement,
      getWires: () => wires.value,
      getJunctions: () => wireJunctions.value,
      getComponents: () => components.value,
      circuitManager: props.circuitManager,
      applyEdit: applyWireEdits
    })
    // Store edits from commitDigitalWire (in either wiring mode) as one undo step.
    function applyWireEdits(edits) {
      const circuit = props.circuitManager.getCircuit(props.circuitManager.activeTabId.value)
      if (!circuit?.wires) return
      undoHistory.pushSnapshot()
      if (props.autosave) {
        props.autosave.immediateAutosave()
      }
      if (!circuit.wireJunctions) circuit.wireJunctions = []
      // Merging removes wires, which shifts every later wire's index; selection is by index.
      if (edits.some(edit => edit.removeIds.length)) selection.clearSelection()
      edits.forEach(edit => applyWireEdit(circuit.wires, circuit.wireJunctions, edit))
      props.circuitManager.markCircuitAsModified(props.circuitManager.activeTabId.value)
    }
    // Switching modes, or tabs, mid-draw ends the drawing (Digital keeps the legs already placed).
    watch(isDigitalWiring, () => {
      if (drawingWire.value) cancelWireDrawing()
      // Caught wire pieces from the other mode's last rectangle are dropped with the switch.
      selectedWireSegments.value = []
    })
    watch(
      () => props.circuitManager.activeTabId.value,
      () => {
        // A wire being drawn holds its start pin's coordinates on the tab it began on.
        if (digitalWiring.isDrawing.value) digitalWiring.stop()
        if (drawingWire.value) cancelWireDrawing()
      }
    )

    // Canvas interactions (controller layer) - must come after selection and dragAndDrop
    const canvasInteractions = useCanvasController(
      props.circuitManager,
      { getMousePos, snapToGrid, gridSize },
      wireManagement,
      selection,
      dragAndDrop,
      {
        pushSnapshot: () => undoHistory.pushSnapshot(),
        undo: undoKeepingSelection,
        redo: redoKeepingSelection
      },
      { digitalWiring, isDigitalWiring, isRunning: () => props.isRunning },
      { isPlacing: () => placement !== null }
    )

    const {
      lastComponentPosition,
      isJunctionMode,
      junctionPreview,
      connectionPreview,
      handleCanvasClick,
      handleCanvasMouseDown,
      handleMouseMove,
      handleMouseUp,
      handleKeyDown: handleInteractionKeyDown,
      handleKeyUp: handleInteractionKeyUp,
      handleWindowBlur,
      handleWireClick,
      handleWireMouseDown,
      isStretching,
      handleContextMenu,
      addComponentAtSmartPosition,
      addComponentAtPosition,
      getComponentDimensions
    } = canvasInteractions
    getDimensionsForFit = getComponentDimensions

    // Clicking empty canvas starts a selection box and calls preventDefault() on the
    // mousedown, which suppresses the browser's native focus-on-click of the SVG — so
    // keyboard focus would stay stuck in an inspector input (e.g. Circuit Name/Label).
    // Focus the canvas explicitly so a canvas click reliably returns focus (issue #132),
    // matching what already happens when clicking on a component.
    const onCanvasMouseDown = event => {
      // Commit any focused inspector field BEFORE clearing the selection. Most fields apply
      // edits live, but a PrimeVue InputNumber only commits on blur/enter; handleCanvasMouseDown
      // deselects the component, so without this the field's blur-commit would fire after the
      // component is gone and the edit would be lost (previously you had to press Tab).
      document.activeElement?.blur?.()
      handleCanvasMouseDown(event)
      focusCanvas()
    }

    // Insert a component at the center of the currently-visible canvas, cascading slightly on
    // repeated inserts so they don't stack exactly. Deliberately does NOT scroll the viewport —
    // the new component appears in view without the canvas jumping (which was disorienting).
    const lastInsertGrid = ref(null)
    const insertComponentInView = (type, customProps = {}) => {
      undoHistory.pushSnapshot()
      const newComponent = addComponentAtSmartPosition(type, customProps)
      if (newComponent && scrollContainer.value) {
        const sc = scrollContainer.value
        const g = gridSize.value * zoom.value // screen px per grid unit
        const visible = v =>
          v &&
          v.x * g >= sc.scrollLeft &&
          v.x * g <= sc.scrollLeft + sc.clientWidth &&
          v.y * g >= sc.scrollTop &&
          v.y * g <= sc.scrollTop + sc.clientHeight

        let px = Math.round((sc.scrollLeft + sc.clientWidth / 2) / g)
        let py = Math.round((sc.scrollTop + sc.clientHeight / 2) / g)
        const prev = lastInsertGrid.value
        if (visible(prev) && visible({ x: prev.x + 2, y: prev.y + 2 })) {
          px = prev.x + 2
          py = prev.y + 2
        }

        // Mutate the component in the reactive array (find() returns the proxy) so the move sticks.
        const placed = components.value.find(c => c.id === newComponent.id)
        if (placed) {
          placed.x = px
          placed.y = py
        }
        newComponent.x = px
        newComponent.y = py
        lastInsertGrid.value = { x: px, y: py }
      }
      return newComponent
    }

    // --- Drag-to-place from the sidebar --------------------------------------------------------
    // Driven by POINTER events (from App), not native HTML5 drag-and-drop: Chromium throttles
    // repaints during a native drag, so a DnD-driven preview lags ~1s behind the cursor. Pointer
    // moves aren't throttled, matching normal component dragging. App calls beginPlacement() with
    // the "what to create" payload, placeAt() on each pointer move over the canvas (creates the
    // real component on first call, then moves it — so the preview IS the actual component with
    // its ports), then commitPlacement() on release over the canvas or cancelPlacement() otherwise.
    let placement = null // { payload, componentId, offset } while a sidebar drag is in flight

    function beginPlacement(payload) {
      placement = { payload, componentId: null, offset: { x: 0, y: 0 } }
    }

    // True when a client point is within the visible canvas viewport (used by App to decide
    // whether a pointer move/release should place, and whether a release commits or cancels).
    function isPointInCanvas(clientX, clientY) {
      const sc = scrollContainer.value
      if (!sc) return false
      const r = sc.getBoundingClientRect()
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom
    }

    function placeAt(clientX, clientY) {
      if (!placement) return
      // Reuse getMousePos's proven screen->canvas transform by handing it a minimal event.
      const cursor = pixelToGrid(getMousePos({ currentTarget: canvasSvg.value, clientX, clientY }))
      if (!placement.componentId) {
        // First placement: snapshot pre-add state, then create the real component.
        undoHistory.pushSnapshot()
        const created = addComponentAtPosition(
          placement.payload.type,
          cursor,
          placement.payload.customProps || {}
        )
        placement.componentId = created?.id || null
        if (!placement.componentId) {
          // Creation failed (e.g. unknown type) — don't leave a phantom snapshot behind.
          undoHistory.dropLastSnapshot()
          return
        }
        // Grab the component from its middle, not its top-left corner: offset the anchor by half
        // its size (grid units) so the cursor sits at the component's center as it follows.
        const dims = getComponentDimensions(created)
        placement.offset = {
          x: Math.round(dims.width / GRID_SIZE / 2),
          y: Math.round(dims.height / GRID_SIZE / 2)
        }
      }
      const c = components.value.find(x => x.id === placement.componentId)
      if (c) {
        c.x = cursor.x - placement.offset.x
        c.y = cursor.y - placement.offset.y
      }
    }

    // Keep the placed component (release over the canvas). Returns true if something was placed.
    function commitPlacement() {
      const created = !!placement?.componentId
      if (created) {
        props.circuitManager.markCircuitAsModified(props.circuitManager.activeTabId.value)
      }
      placement = null
      return created
    }

    // Abort (release off-canvas / Escape): remove the preview and discard its snapshot.
    function cancelPlacement() {
      if (placement && placement.componentId) {
        const idx = components.value.findIndex(c => c.id === placement.componentId)
        if (idx !== -1) components.value.splice(idx, 1)
        undoHistory.dropLastSnapshot()
      }
      placement = null
    }

    // --- Autoscroll when a drag OR a rubber-band selection reaches the viewport edge (#3) ---
    // Hold the cursor, scroll the canvas under it, and re-run the pointer handler with the same
    // client point: getMousePos maps through the SVG CTM, so it yields a further-out canvas
    // coordinate and the drag (or the selection rectangle) extends into the revealed area.
    let autoScrollFrame = null
    let lastPointer = null // { clientX, clientY, svg }
    const isManipulating = () => isDragging() || isSelecting.value || isStretching()

    function dragScrollVelocity(clientX, clientY) {
      const sc = scrollContainer.value
      if (!sc) return { vx: 0, vy: 0 }
      const r = sc.getBoundingClientRect()
      const zone = 48 // px from an edge where autoscroll engages
      const maxSpeed = 24 // px/frame at the very edge
      const speed = dist => Math.max(0, Math.min(1, (zone - dist) / zone)) * maxSpeed
      let vx = 0
      let vy = 0
      if (clientX < r.left + zone) vx = -speed(clientX - r.left)
      else if (clientX > r.right - zone) vx = speed(r.right - clientX)
      if (clientY < r.top + zone) vy = -speed(clientY - r.top)
      else if (clientY > r.bottom - zone) vy = speed(r.bottom - clientY)
      return { vx, vy }
    }

    function autoScrollStep() {
      autoScrollFrame = null
      const sc = scrollContainer.value
      if (!sc || !isManipulating() || !lastPointer) return
      const { vx, vy } = dragScrollVelocity(lastPointer.clientX, lastPointer.clientY)
      if (vx === 0 && vy === 0) return
      sc.scrollLeft = Math.max(0, sc.scrollLeft + vx)
      sc.scrollTop = Math.max(0, sc.scrollTop + vy)
      // Cursor is held in place; the canvas just scrolled under it, so re-running the pointer
      // handler moves the drag / extends the selection. Synthesize a minimal event with the SVG
      // as target for getMousePos.
      handleMouseMove({
        clientX: lastPointer.clientX,
        clientY: lastPointer.clientY,
        currentTarget: lastPointer.svg,
        target: lastPointer.svg
      })
      autoScrollFrame = requestAnimationFrame(autoScrollStep)
    }

    function stopAutoScroll() {
      lastPointer = null
      if (autoScrollFrame !== null) {
        cancelAnimationFrame(autoScrollFrame)
        autoScrollFrame = null
      }
    }

    // Wraps the canvas mousemove: run the normal handler, then drive autoscroll while dragging
    // items or rubber-band selecting.
    const onCanvasMouseMove = event => {
      handleMouseMove(event)
      if (isManipulating()) {
        lastPointer = { clientX: event.clientX, clientY: event.clientY, svg: event.currentTarget }
        const { vx, vy } = dragScrollVelocity(event.clientX, event.clientY)
        if ((vx !== 0 || vy !== 0) && autoScrollFrame === null) {
          autoScrollFrame = requestAnimationFrame(autoScrollStep)
        }
      } else {
        stopAutoScroll()
      }
    }

    // Global key handlers for when canvas doesn't have focus
    onMounted(() => {
      const handleGlobalKeyDown = event => {
        handleInteractionKeyDown(event)
      }

      const handleGlobalKeyUp = event => {
        handleInteractionKeyUp(event)
      }

      window.addEventListener('keydown', handleGlobalKeyDown)
      window.addEventListener('keyup', handleGlobalKeyUp)
      window.addEventListener('blur', handleWindowBlur)
      // The canvas only hears a mouse-up over itself. Released anywhere else (the sidebar, the
      // tab bar, outside the window), a drag or rubber band would stay open and keep following the
      // pointer with no button held; end it wherever the button comes up, as Digital does.
      const handleGlobalMouseUp = event => {
        if (!isManipulating()) return
        handleMouseUp()
        stopAutoScroll()
        // Ending a rubber band flags the click that follows the release so it doesn't deselect
        // what was just selected. Released off the canvas, that click never reaches it: clear the
        // flag, or it would swallow the user's next real click on the canvas.
        if (!canvasSvg.value?.contains(event.target)) checkAndClearJustFinished()
      }
      window.addEventListener('mouseup', handleGlobalMouseUp)

      onUnmounted(() => {
        window.removeEventListener('mouseup', handleGlobalMouseUp)
        window.removeEventListener('keydown', handleGlobalKeyDown)
        window.removeEventListener('keyup', handleGlobalKeyUp)
        window.removeEventListener('blur', handleWindowBlur)
        stopAutoScroll()
      })
    })

    // Constants
    const dotSize = ref(DOT_SIZE)

    // Set up resize observer
    setupResizeObserver(container)

    // Methods
    function getComponentType(type) {
      return componentRegistry[type]?.component
    }

    function setComponentRef(id, el) {
      if (el) {
        componentRefs.value[id] = el
      } else {
        delete componentRefs.value[id]
      }
    }

    function handleStartDrag(dragInfo) {
      // While the sim runs, a manual clock and a 1-bit input are click-to-operate controls: operate
      // them here and leave the current selection intact, rather than selecting them and swapping
      // the inspector. This lets a student watching a RAM's contents keep manually clocking without
      // losing the inspector. They aren't draggable while running — stop the sim to move them.
      if (props.isRunning) {
        const comp = components.value.find(c => c.id === dragInfo.id)
        if (comp?.type === 'clock' && comp.props?.mode === 'manual') {
          props.stepClock?.()
          return
        }
        if (comp?.type === 'input' && (comp.props?.bits ?? 1) === 1) {
          props.toggleInput?.(comp)
          return
        }
      }

      // No snapshot here: mousedown on a component also fires for a plain click (select) that
      // changes nothing. The undo snapshot is taken on the first actual move instead (see
      // handleMouseMove in useCanvasController).
      startDrag(dragInfo)
    }

    function handleEditSubcircuit(circuitId) {
      emit('editSubcircuit', circuitId)
    }

    // Computed property to get component instances
    const componentInstances = computed(() => {
      const instances = {}
      Object.keys(componentRefs.value).forEach(id => {
        const ref = componentRefs.value[id]
        if (ref) {
          instances[id] = ref
        }
      })

      return instances
    })

    // Watch for selection changes and emit event
    watch(
      [selectedComponents, selection.selectedWires],
      () => {
        // Moving on to something else ends a run of inspector keystrokes (see updateComponent).
        inspectorEdits.end()
        undoHistory.endCoalescing()
        emit('selectionChanged', {
          components: selectedComponents.value,
          wires: selection.selectedWires.value
        })
      },
      { deep: true }
    )

    // Watch for dragging state and manage body class
    watch(
      () => isDragging() || isSelecting,
      isDraggingOrSelecting => {
        if (isDraggingOrSelecting) {
          document.body.classList.add('dragging-mode')
        } else {
          document.body.classList.remove('dragging-mode')
        }
      },
      { immediate: true }
    )

    // Watch for circuit element changes and update canvas dimensions
    watch(
      [components, wires, wireJunctions],
      () => {
        updateCanvasDimensions(components.value, wires.value, wireJunctions.value)
      },
      { deep: true, immediate: true }
    )

    // Save and restore scroll position
    const SCROLL_POSITION_KEY = 'golden-gates-scroll-position'

    function saveScrollPosition() {
      if (scrollContainer.value) {
        const scrollData = {
          scrollLeft: scrollContainer.value.scrollLeft,
          scrollTop: scrollContainer.value.scrollTop,
          timestamp: Date.now()
        }
        localStorage.setItem(SCROLL_POSITION_KEY, JSON.stringify(scrollData))
      }
    }

    function restoreScrollPosition() {
      try {
        const savedData = localStorage.getItem(SCROLL_POSITION_KEY)
        if (savedData && scrollContainer.value) {
          const { scrollLeft, scrollTop } = JSON.parse(savedData)
          scrollContainer.value.scrollLeft = scrollLeft
          scrollContainer.value.scrollTop = scrollTop
        }
      } catch (error) {
        console.warn('Failed to restore scroll position:', error)
      }
    }

    // Debounced scroll position saving
    const debouncedSaveScroll = debounce(saveScrollPosition, 500)

    onMounted(() => {
      // Restore scroll position after canvas is ready
      setTimeout(restoreScrollPosition, 100)

      // Save scroll position when user scrolls
      if (scrollContainer.value) {
        scrollContainer.value.addEventListener('scroll', debouncedSaveScroll)

        // Cleanup on unmount
        onUnmounted(() => {
          if (scrollContainer.value) {
            scrollContainer.value.removeEventListener('scroll', debouncedSaveScroll)
          }
          // Clean up body class
          document.body.classList.remove('dragging-mode')
        })
      }
    })

    // Per-circuit viewport memory. The scroll position, zoom, and pan are otherwise shared across
    // every tab, so jumping from a large circuit (register file, decoder) to a small one strands the
    // small circuit off-screen — it looks empty when it's just scrolled out of view. Each circuit
    // now remembers its own viewport; a circuit visited for the first time is framed on its content.
    const viewportByCircuit = new Map()

    function captureViewport() {
      if (!scrollContainer.value) return null
      return {
        scrollLeft: scrollContainer.value.scrollLeft,
        scrollTop: scrollContainer.value.scrollTop,
        zoom: zoom.value
      }
    }

    function applyViewport(vp) {
      zoom.value = vp.zoom
      // Restore scroll after the DOM reflows to the incoming circuit's (possibly different) size.
      nextTick(() => {
        if (!scrollContainer.value) return
        scrollContainer.value.scrollLeft = vp.scrollLeft
        scrollContainer.value.scrollTop = vp.scrollTop
      })
    }

    function frameContent() {
      // First visit to a circuit: scroll so its content's top-left sits just inside the viewport,
      // rather than inheriting the previous circuit's scroll and appearing blank.
      nextTick(() => {
        if (!scrollContainer.value) return
        const comps = components.value
        const minX = comps.length ? Math.min(...comps.map(c => c.x)) : 0
        const minY = comps.length ? Math.min(...comps.map(c => c.y)) : 0
        const margin = 40
        scrollContainer.value.scrollLeft = Math.max(0, minX * gridSize.value * zoom.value - margin)
        scrollContainer.value.scrollTop = Math.max(0, minY * gridSize.value * zoom.value - margin)
      })
    }

    watch(
      () => activeCircuit.value?.id,
      (newId, oldId) => {
        // The initial circuit is left to onMounted's restore (reopen-where-you-left-off); only
        // remember/restore across an actual tab switch.
        if (!oldId) return
        // The selection is shared by all circuits, so it belongs to the circuit being left: clear
        // it, or the inspector keeps showing a component from the old tab (issue #158), and Delete
        // or a nudge could act on ids that don't belong to the new circuit.
        clearSelection()
        const snapshot = captureViewport()
        if (snapshot) viewportByCircuit.set(oldId, snapshot)
        if (!newId) return
        const saved = viewportByCircuit.get(newId)
        if (saved) applyViewport(saved)
        else frameContent()
      }
    )

    // Add wire directly (for loading from file)
    function addWire(wireData) {
      if (props.autosave) {
        props.autosave.immediateAutosave()
      }
      activeCircuit.value?.wires.push(wireData)
    }

    // Add wire junction directly (for loading from file)
    function addWireJunction(junctionData) {
      if (props.autosave) {
        props.autosave.immediateAutosave()
      }
      activeCircuit.value?.wireJunctions.push(junctionData)
    }

    // Notification management. Same toast stack for errors and positive/info messages;
    // `severity` (PrimeVue Message) drives the color.
    function showNotification(message, severity = 'error') {
      const notification = {
        id: ++notificationIdCounter,
        message,
        severity
      }
      errorNotifications.value.push(notification)

      // Auto-dismiss after 10 seconds
      window.setTimeout(() => {
        removeNotification(notification.id)
      }, 10000)
    }

    function showErrorNotification(message) {
      showNotification(message, 'error')
    }

    function showInfoNotification(message) {
      showNotification(message, 'success')
    }

    function clearAllNotifications() {
      errorNotifications.value = []
    }

    function removeNotification(notificationId) {
      const index = errorNotifications.value.findIndex(n => n.id === notificationId)
      if (index !== -1) {
        errorNotifications.value.splice(index, 1)
      }
    }

    // Load component directly from saved data (preserves ID and props)
    function loadComponent(componentData) {
      // Directly add the component without calling onCreate or generating new ID
      const component = {
        id: componentData.id,
        type: componentData.type,
        x: componentData.x,
        y: componentData.y,
        props: componentData.props || {}
      }
      addComponent(component)
    }

    // Clear current circuit
    function clearCircuit() {
      undoHistory.pushSnapshot()
      clearCurrentCircuit()
      clearSelection()
    }

    // Set loading state (for external control during circuit loading - prevents autosave)
    function setLoadingState(loading) {
      if (props.autosave) {
        props.autosave.setLoadingState(loading)
      }
    }

    // Computed property to get the actual grid dot color
    const actualGridDotColor = computed(() => {
      if (typeof document !== 'undefined') {
        const computedStyle = getComputedStyle(document.documentElement)
        const color = computedStyle.getPropertyValue('--color-grid-dot').trim()
        return color || '#94a3b8'
      }
      return '#94a3b8'
    })

    return {
      // Template refs
      container,
      scrollContainer,
      canvasSvg,
      focusCanvas,

      // Bus-value hover tooltip (issue #133)
      wireValueTooltip,
      showWireValueTooltip,
      hideWireValueTooltip,

      // State
      containerWidth,
      containerHeight,
      canvasWidth,
      canvasHeight,
      gridSize,
      zoom,
      minZoom,
      maxZoom,
      dotSize,
      components,
      wires,
      selectedComponents,
      selectedWireSegments,
      selectedWires: selection.selectedWires,
      isSelecting,
      selectionRect,
      drawingWire,
      wirePoints,
      previewPoints,
      wireJunctions,
      isJunctionMode,
      junctionPreview,
      connectionPreview,

      // Hierarchical circuit state
      activeCircuit,

      // Error notifications
      errorNotifications,
      showErrorNotification,
      showInfoNotification,
      removeNotification,
      clearAllNotifications,

      // Constants
      COLORS,
      CONNECTION_DOT_RADIUS,
      gridToPixel,
      actualGridDotColor,

      // Methods
      getComponentType,
      setComponentRef,
      handleCanvasClick,
      handleCanvasMouseDown,
      onCanvasMouseDown,
      handleMouseMove,
      onCanvasMouseMove,
      handleMouseUp,
      handleKeyDown: handleInteractionKeyDown,
      handleKeyUp: handleInteractionKeyUp,
      handleStartDrag,
      handleEditSubcircuit,
      handleWireClick,
      handleWireMouseDown,
      handleContextMenu,
      isDigitalWiring,
      addComponentAtSmartPosition: insertComponentInView,
      beginPlacement,
      placeAt,
      commitPlacement,
      cancelPlacement,
      isPointInCanvas,
      clearCircuit,
      setLoadingState,
      updateComponent,
      loadComponent,
      addWire,
      addWireJunction,
      isDragging,
      getMousePos,
      zoomFeedback,
      zoomAction,

      // Circuit hierarchy methods
      navigateToCircuit,

      // Undo / redo
      undo: undoKeepingSelection,
      redo: redoKeepingSelection,
      resetUndoHistory: () => undoHistory.clear()
    }
  }
}
</script>

<style scoped>
.circuit-canvas-container {
  position: relative;
  width: 100%;
  height: 100%;
  background-color: var(--color-canvas-bg);
  overflow: hidden;
}

/* Bus-value hover tooltip (issue #133). Fixed to the viewport (positioned from the
   cursor's clientX/clientY) so canvas pan/zoom transforms never shift it; never
   intercepts pointer events so it can't flicker the underlying wire's hover. */
.wire-value-tooltip {
  position: fixed;
  z-index: 1000;
  pointer-events: none;
  padding: 2px 6px;
  font-family: ui-monospace, SFMono-Regular, 'SF Mono', Consolas, monospace;
  font-size: 12px;
  white-space: nowrap;
  color: #f8fafc;
  background: rgba(15, 23, 42, 0.92);
  border-radius: 4px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
}

.canvas-scroll-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: auto;
  /* One finger scrolls natively; pinch is handled by useZoomGestures, not page zoom */
  touch-action: pan-x pan-y;
}

.grid-canvas,
.circuit-canvas {
  position: absolute;
  top: 0;
  left: 0;
}

.grid-canvas {
  pointer-events: none;
  z-index: 1;
}

.circuit-canvas {
  z-index: 2;
  cursor: default;
  background-color: transparent;
}

.circuit-canvas.dragging {
  cursor: move;
}

/* Digital wiring: empty canvas is a wire-drawing surface, as in Digital */
.circuit-canvas.digital-wiring:not(.dragging) {
  cursor: crosshair;
}

/* Prevent text selection globally when dragging or selecting */
.circuit-canvas-container.dragging {
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
}

/* Add global style when dragging to prevent text selection on body */
body {
  transition: user-select 0s;
}

body.dragging-mode {
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
}

.error-notifications {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1000;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 500px;
  width: auto;
}

.error-notification {
  box-shadow:
    0 4px 6px -1px rgba(0, 0, 0, 0.1),
    0 2px 4px -1px rgba(0, 0, 0, 0.06);
  border-radius: 6px;
}

/* Clean styling for error notifications */
.error-notification .p-message-icon {
  display: none !important;
}
</style>
