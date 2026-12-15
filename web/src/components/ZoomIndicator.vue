<template>
  <Transition name="zoom-indicator">
    <div v-if="visible" class="zoom-indicator" role="status" aria-live="polite">{{ percent }}%</div>
  </Transition>
</template>

<script>
// Browser-style zoom readout: pops up showing the zoom % while the user zooms and fades out
// once zooming stops. `pulse` changes on every user zoom (useCanvasViewport.zoomFeedback);
// zoom restored by a tab switch doesn't pulse, so it doesn't flash the readout.
export const ZOOM_INDICATOR_HIDE_DELAY_MS = 1000

export default {
  name: 'ZoomIndicator',
  props: {
    zoom: { type: Number, required: true },
    pulse: { type: Number, default: 0 },
    hideDelay: { type: Number, default: ZOOM_INDICATOR_HIDE_DELAY_MS }
  },
  data() {
    return { visible: false, hideTimer: null }
  },
  computed: {
    percent() {
      return Math.round(this.zoom * 100)
    }
  },
  watch: {
    pulse() {
      this.visible = true
      window.clearTimeout(this.hideTimer)
      this.hideTimer = window.setTimeout(() => {
        this.visible = false
      }, this.hideDelay)
    }
  },
  beforeUnmount() {
    window.clearTimeout(this.hideTimer)
  }
}
</script>

<style scoped>
.zoom-indicator {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 10;
  padding: 4px 10px;
  border: 1px solid var(--color-border-light);
  border-radius: 6px;
  background-color: var(--color-panel-bg);
  box-shadow: var(--shadow-medium);
  color: var(--color-text-primary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.zoom-indicator-enter-active {
  transition: opacity 0.1s ease;
}

.zoom-indicator-leave-active {
  transition: opacity 0.3s ease;
}

.zoom-indicator-enter-from,
.zoom-indicator-leave-to {
  opacity: 0;
}
</style>
