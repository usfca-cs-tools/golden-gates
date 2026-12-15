<template>
  <div class="live-number-input">
    <div v-if="errorMessage" class="error-tooltip">{{ errorMessage }}</div>
    <InputNumber
      :key="renderKey"
      :modelValue="modelValue"
      :min="min"
      :max="max"
      :showButtons="showButtons"
      :disabled="disabled"
      :placeholder="placeholder"
      :invalid="!!errorMessage"
      @input="onInput"
      @update:modelValue="onCommit"
      @blur="onBlur"
    />
  </div>
</template>

<script>
import InputNumber from 'primevue/inputnumber'

/**
 * A whole-number inspector field that commits as you type, like the other inspector fields.
 * (PrimeVue's InputNumber on its own only commits on blur or Enter, so typing a new bit width
 * changed nothing on the canvas — and Run or Save from the menu used the old value.)
 *
 * Each keystroke that leaves a whole number within [min, max] is committed immediately. Empty or
 * out-of-range text isn't committed: the field shows why, and keeps the last good value. On blur,
 * PrimeVue clamps an out-of-range entry to the nearest limit, and an empty field goes back to the
 * current value. The spinner buttons and arrow keys commit as before.
 */
export default {
  name: 'LiveNumberInput',
  components: { InputNumber },
  props: {
    modelValue: { type: Number, default: null },
    min: { type: Number, default: null },
    max: { type: Number, default: null },
    showButtons: { type: Boolean, default: true },
    disabled: { type: Boolean, default: false },
    placeholder: { type: String, default: undefined }
  },
  emits: ['update:modelValue'],
  data() {
    return {
      errorMessage: '',
      // Remounts the PrimeVue field, to show modelValue again after an abandoned (empty) entry.
      renderKey: 0
    }
  },
  methods: {
    inRange(value) {
      if (this.min != null && value < this.min) return false
      if (this.max != null && value > this.max) return false
      return true
    },
    rangeMessage() {
      if (this.min != null && this.max != null) {
        return this.$t('validation.numberRange', { min: this.min, max: this.max })
      }
      if (this.min != null) return this.$t('validation.numberMin', { min: this.min })
      return this.$t('validation.numberMax', { max: this.max })
    },
    commit(value) {
      if (value !== this.modelValue) this.$emit('update:modelValue', value)
    },
    // Every keystroke: PrimeVue passes the number the text now parses to (null when empty).
    onInput({ value }) {
      if (value == null) {
        this.errorMessage = '' // mid-edit; nothing to commit yet
      } else if (!Number.isInteger(value) || !this.inRange(value)) {
        this.errorMessage = this.rangeMessage()
      } else {
        this.errorMessage = ''
        this.commit(value)
      }
    },
    // Blur, Enter, spinner buttons and arrow keys (PrimeVue has already clamped to [min, max]).
    onCommit(value) {
      this.errorMessage = ''
      if (value == null) {
        this.renderKey++ // abandoned empty entry: show the current value again
        return
      }
      this.commit(value)
    },
    onBlur() {
      this.errorMessage = ''
    }
  }
}
</script>

<style scoped>
.live-number-input {
  position: relative;
}
</style>
