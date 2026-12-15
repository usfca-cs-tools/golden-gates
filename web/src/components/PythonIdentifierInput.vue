<template>
  <div class="python-identifier-input">
    <div class="error-tooltip" v-if="error">{{ $t(error.key, error.params) }}</div>
    <div class="identifier-row">
      <!--
        NOTE: Unusual readonly approach to prevent macOS autocomplete

        macOS Safari/WebKit aggressively shows autocomplete suggestions from Contacts
        even with autocomplete="off". The readonly trick prevents this:

        1. Field starts as readonly (prevents autocomplete from showing)
        2. On focus: remove readonly so user can type
        3. On blur: restore readonly to prevent future autocomplete

        Additional attributes help prevent autocomplete:
        - autocomplete="nope" (invalid value browsers respect)
        - name="xkslrklrkuutyxu" (random string that won't match patterns)
        - spellcheck now inherited from ComponentInspector parent
      -->
      <input
        ref="input"
        type="text"
        :value="draft"
        @input="handleInput"
        @keydown.enter.prevent="commit"
        @keydown.esc.prevent.stop="cancel"
        @blur="handleBlur"
        :class="['p-inputtext', 'p-component', { 'p-filled': draft, 'p-invalid': !!error }]"
        :placeholder="placeholder"
        autocomplete="nope"
        name="xkslrklrkuutyxu"
        role="textbox"
        readonly
        @focus="makeEditable"
      />
      <!-- Shown only while the draft differs from the current name. mousedown.prevent keeps the
           input focused, so clicking a button doesn't first trigger the blur-commit. -->
      <template v-if="isDirty">
        <button
          type="button"
          class="identifier-button identifier-done"
          :disabled="!!error"
          :title="$t('identifierInput.done')"
          :aria-label="$t('identifierInput.done')"
          @mousedown.prevent
          @click="commit"
        >
          <i class="pi pi-check"></i>
        </button>
        <button
          type="button"
          class="identifier-button identifier-cancel"
          :title="$t('identifierInput.cancel')"
          :aria-label="$t('identifierInput.cancel')"
          @mousedown.prevent
          @click="cancel"
        >
          <i class="pi pi-times"></i>
        </button>
      </template>
    </div>
  </div>
</template>

<script>
// Circuit name: a letter or digit, then letters, digits, underscores or hyphens.
const IDENTIFIER_PATTERN = /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/

// Reserved Python keywords
const PYTHON_KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield'
])

/**
 * Why `name` can't be a circuit name: { key, params } for an i18n message, or null if it's fine.
 * `takenNames` are the other circuits' names; names compare case-insensitively because the
 * macOS and Windows filesystems do (two circuits named "ALU" and "alu" would share one file).
 */
export function identifierError(name, { required = false, takenNames = [] } = {}) {
  if (!name) return required ? { key: 'identifierInput.required' } : null
  for (let i = 0; i < name.length; i++) {
    const ok = i === 0 ? /[a-zA-Z0-9_]/.test(name[i]) : /[a-zA-Z0-9_-]/.test(name[i])
    if (!ok) return { key: 'identifierInput.invalidChar', params: { char: name[i] } }
  }
  if (PYTHON_KEYWORDS.has(name)) return { key: 'identifierInput.keyword', params: { name } }
  if (!IDENTIFIER_PATTERN.test(name)) return { key: 'identifierInput.invalid' }
  const lower = name.toLowerCase()
  if (takenNames.some(taken => String(taken).toLowerCase() === lower)) {
    return { key: 'identifierInput.duplicate', params: { name } }
  }
  return null
}

/**
 * The circuit Filename field. Renaming a circuit renames its .ggc file, so unlike the other
 * inspector fields it is NOT committed per keystroke (each keystroke would rename the circuit,
 * and a half-typed name could be invalid or collide with another circuit). Instead it edits a
 * draft, like renaming a file in Finder:
 *   - Enter or ✓ commits; Esc or ✕ reverts
 *   - clicking away commits a valid draft; an invalid draft stays, with its error, until fixed
 *     or cancelled
 * The ✓/✕ buttons appear only while there's an uncommitted change, so it's visible that the
 * edit hasn't taken effect yet.
 */
export default {
  name: 'PythonIdentifierInput',
  props: {
    modelValue: { type: String, default: '' },
    placeholder: { type: String, default: 'Enter name' },
    required: { type: Boolean, default: false },
    // Names already in use by other circuits in the project
    takenNames: { type: Array, default: () => [] }
  },
  emits: ['update:modelValue'],
  data() {
    return { draft: this.modelValue }
  },
  computed: {
    isDirty() {
      return this.draft !== this.modelValue
    },
    error() {
      // An unchanged name is never an error (an existing circuit keeps working as-is).
      if (!this.isDirty) return null
      return identifierError(this.draft, { required: this.required, takenNames: this.takenNames })
    }
  },
  watch: {
    // A different circuit was selected, or the name changed elsewhere: show it.
    modelValue(value) {
      this.draft = value
    }
  },
  methods: {
    handleInput(event) {
      this.draft = event.target.value
    },
    commit() {
      if (!this.isDirty || this.error) return
      this.$emit('update:modelValue', this.draft)
    },
    cancel() {
      this.draft = this.modelValue
    },
    handleBlur(event) {
      this.commit()
      // IMPORTANT: Re-enable readonly to prevent macOS autocomplete from showing
      // This is part of the readonly trick - see template comment for details
      event.target.readOnly = true
    },
    makeEditable(event) {
      // IMPORTANT: Remove readonly when user focuses so they can type
      // This is part of the readonly trick - see template comment for details
      event.target.readOnly = false
    }
  }
}
</script>

<style scoped>
.python-identifier-input {
  width: 100%;
  position: relative;
}

.identifier-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.identifier-row input {
  flex: 1;
  min-width: 0;
  width: 100%;
}

.identifier-button {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-border-light);
  border-radius: 4px;
  background: var(--color-component-fill);
  color: var(--color-text-secondary);
  cursor: pointer;
}

.identifier-button .pi {
  font-size: 11px;
}

.identifier-button:hover:not(:disabled) {
  background: var(--color-component-hover-fill);
  color: var(--color-text-primary);
}

.identifier-done:not(:disabled) {
  background: var(--color-button-primary);
  border-color: var(--color-button-primary);
  color: #ffffff;
}

.identifier-done:hover:not(:disabled) {
  background: var(--color-button-primary-hover);
  color: #ffffff;
}

.identifier-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
