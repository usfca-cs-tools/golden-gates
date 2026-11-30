// Configuration for component properties shown in the inspector
// Each entry defines the properties available for a component type

import { showsListing } from '../composables/useViewMode'

// Common property definitions that can be reused across components
const commonProperties = {
  label: {
    name: 'label',
    type: 'text',
    label: 'Label'
  },
  bits: {
    name: 'bits',
    type: 'number',
    label: 'Bits',
    default: 1,
    min: 1,
    max: 64,
    showButtons: true
  },
  rotation: {
    name: 'rotation',
    type: 'rotation-selector',
    label: 'Rotation',
    default: 0
  },
  numInputs: {
    name: 'numInputs',
    type: 'number',
    label: 'Number of Inputs',
    default: 2,
    min: 2,
    max: 8,
    showButtons: true
  },
  invertedInputs: {
    name: 'invertedInputs',
    type: 'inverted-inputs-selector',
    label: 'Inverted Inputs',
    default: []
  },
  selectorBits: {
    name: 'selectorBits',
    type: 'number',
    label: 'Selector Bits',
    default: 2,
    min: 1,
    max: 8,
    showButtons: true
  }
}

export const componentPropertySchema = {
  // Input node properties
  input: {
    title: 'Input Properties',
    properties: [
      { ...commonProperties.label, default: 'IN' },
      {
        name: 'base',
        type: 'number',
        label: 'Base',
        default: 10,
        hidden: true // Hidden from inspector, managed internally
      },
      commonProperties.bits,
      {
        name: 'value',
        type: 'number',
        label: 'Value',
        default: 0,
        min: 0,
        maxFormula: props => Math.pow(2, props.bits || 1) - 1,
        showButtons: true
      },
      commonProperties.rotation
    ]
  },

  // Output node properties
  output: {
    title: 'Output Properties',
    properties: [
      { ...commonProperties.label, default: 'OUT' },
      commonProperties.bits,
      {
        name: 'base',
        type: 'base-selector',
        label: 'Base',
        default: 10
      },
      {
        name: 'color',
        type: 'color',
        label: 'Color',
        default: null
      },
      commonProperties.rotation
    ]
  },

  // Probe node properties -- a diagnostic tap, so no color override (unlike Output,
  // it isn't a circuit interface with a user-branded appearance)
  probe: {
    title: 'Probe Properties',
    properties: [
      { ...commonProperties.label, default: 'PROBE' },
      commonProperties.bits,
      {
        name: 'base',
        type: 'base-selector',
        label: 'Number Format',
        default: 10,
        includeAscii: true
      },
      commonProperties.rotation
    ]
  },

  // Constant node properties
  constant: {
    title: 'Constant Properties',
    properties: [
      { ...commonProperties.label, default: 'CONST' },
      {
        name: 'base',
        type: 'base-selector',
        label: 'Base',
        default: 10
      },
      commonProperties.bits,
      {
        name: 'value',
        type: 'number',
        label: 'Value',
        default: 0,
        min: 0,
        maxFormula: props => Math.pow(2, props.bits || 1) - 1,
        showButtons: true
      },
      commonProperties.rotation
    ]
  },

  // Clock node properties
  clock: {
    title: 'Clock Properties',
    properties: [
      { ...commonProperties.label, default: 'CLK' },
      {
        name: 'frequency',
        type: 'number',
        label: 'Frequency (Hz)',
        default: 1,
        min: 1,
        max: 1000,
        step: 1,
        showButtons: true
      },
      {
        name: 'mode',
        type: 'dropdown',
        label: 'Clock Mode',
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Manual', value: 'manual' }
        ]
      },
      commonProperties.rotation
    ]
  },

  // AND gate properties
  'and-gate': {
    title: 'AND Gate Properties',
    properties: [
      { ...commonProperties.label, default: 'AND' },
      commonProperties.numInputs,
      commonProperties.invertedInputs,
      commonProperties.bits,
      commonProperties.rotation
    ]
  },

  // OR gate properties
  'or-gate': {
    title: 'OR Gate Properties',
    properties: [
      { ...commonProperties.label, default: 'OR' },
      commonProperties.numInputs,
      commonProperties.invertedInputs,
      commonProperties.bits,
      commonProperties.rotation
    ]
  },

  // XOR gate properties
  'xor-gate': {
    title: 'XOR Gate Properties',
    properties: [
      { ...commonProperties.label, default: 'XOR' },
      commonProperties.numInputs,
      commonProperties.invertedInputs,
      commonProperties.bits,
      commonProperties.rotation
    ]
  },

  // NOT gate properties
  'not-gate': {
    title: 'NOT Gate Properties',
    properties: [
      { ...commonProperties.label, default: 'NOT' },
      commonProperties.bits,
      commonProperties.rotation
    ]
  },

  // NAND gate properties
  'nand-gate': {
    title: 'NAND Gate Properties',
    properties: [
      { ...commonProperties.label, default: 'NAND' },
      commonProperties.numInputs,
      commonProperties.invertedInputs,
      commonProperties.bits,
      commonProperties.rotation
    ]
  },

  // NOR gate properties
  'nor-gate': {
    title: 'NOR Gate Properties',
    properties: [
      { ...commonProperties.label, default: 'NOR' },
      commonProperties.numInputs,
      commonProperties.invertedInputs,
      commonProperties.bits,
      commonProperties.rotation
    ]
  },

  // XNOR gate properties
  'xnor-gate': {
    title: 'XNOR Gate Properties',
    properties: [
      { ...commonProperties.label, default: 'XNOR' },
      commonProperties.numInputs,
      commonProperties.invertedInputs,
      commonProperties.bits,
      commonProperties.rotation
    ]
  },

  // Splitter properties
  splitter: {
    title: 'Splitter Properties',
    properties: [
      {
        name: 'inputBits',
        type: 'number',
        label: 'Bits in',
        default: 8,
        min: 1,
        max: 64,
        showButtons: true
      },
      {
        name: 'ranges',
        type: 'bit-range-table',
        label: 'Outputs'
      },
      commonProperties.rotation
    ]
  },

  // Merger properties
  merger: {
    title: 'Merger Properties',
    properties: [
      {
        name: 'outputBits',
        type: 'number',
        label: 'Bits out',
        default: 8,
        min: 1,
        max: 64,
        showButtons: true
      },
      {
        name: 'ranges',
        type: 'bit-range-table',
        label: 'Inputs'
      },
      commonProperties.rotation
    ]
  },
  // Tunnel properties
  tunnel: {
    title: 'Tunnel Properties',
    properties: [
      {
        name: 'label',
        type: 'text',
        label: 'Label',
        default: ''
      },
      // No Bits control: a tunnel is a named wire and has no width of its own — it carries
      // whatever the net's driver produces. No Direction control either: the direction is
      // inferred from what it's wired to (a tunnel fed by a driver publishes to the net; one
      // that drives a sink reads from it). ggl.view derives both at run time.
      commonProperties.rotation
    ]
  },

  // Multiplexer properties
  multiplexer: {
    title: 'Multiplexer Properties',
    properties: [
      { ...commonProperties.label, default: 'MUX' },
      commonProperties.selectorBits,
      commonProperties.bits,
      {
        name: 'selectorPosition',
        type: 'dropdown',
        label: 'Selector Position',
        default: 'bottom',
        options: [
          { label: 'Top', value: 'top' },
          { label: 'Bottom', value: 'bottom' }
        ]
      },
      commonProperties.rotation
    ]
  },

  // Decoder properties
  decoder: {
    title: 'Decoder Properties',
    properties: [
      { ...commonProperties.label, default: 'DEC' },
      commonProperties.selectorBits,
      {
        name: 'selectorPosition',
        type: 'dropdown',
        label: 'Selector Position',
        default: 'bottom',
        options: [
          { label: 'Top', value: 'top' },
          { label: 'Bottom', value: 'bottom' }
        ],
        reactive: true
      },
      commonProperties.rotation
    ]
  },

  // Priority Encoder properties
  priorityEncoder: {
    title: 'Priority Encoder Properties',
    properties: [
      { ...commonProperties.label, default: 'PE' },
      commonProperties.selectorBits,
      commonProperties.rotation
    ]
  },

  // Register properties
  register: {
    title: 'Register Properties',
    properties: [{ ...commonProperties.label, default: 'REG' }, commonProperties.bits]
  },

  // Adder properties
  adder: {
    title: 'Adder Properties',
    properties: [
      { ...commonProperties.label, default: '+' },
      { ...commonProperties.bits, default: 8 },
      commonProperties.rotation
    ]
  },

  // Subtract properties
  subtract: {
    title: 'Subtract Properties',
    properties: [
      { ...commonProperties.label, default: '-' },
      { ...commonProperties.bits, default: 8 },
      commonProperties.rotation
    ]
  },

  // Multiply properties
  multiply: {
    title: 'Multiply Properties',
    properties: [
      { ...commonProperties.label, default: '×' },
      { ...commonProperties.bits, default: 8 },
      commonProperties.rotation
    ]
  },

  // Divide properties
  divide: {
    title: 'Divide Properties',
    properties: [
      { ...commonProperties.label, default: '÷' },
      { ...commonProperties.bits, default: 8 },
      commonProperties.rotation
    ]
  },

  // Shift properties
  shift: {
    title: 'Shift Properties',
    properties: [
      { ...commonProperties.label, default: '<<' },
      { ...commonProperties.bits, default: 8 },
      {
        name: 'mode',
        type: 'dropdown',
        label: 'Mode',
        default: 'logical_left',
        options: [
          { label: 'Logical Left', value: 'logical_left' },
          { label: 'Logical Right', value: 'logical_right' },
          { label: 'Arithmetic Right', value: 'arithmetic_right' }
        ]
      },
      commonProperties.rotation
    ]
  },

  // Compare properties
  compare: {
    title: 'Compare Properties',
    properties: [
      { ...commonProperties.label, default: '=' },
      { ...commonProperties.bits, default: 8 },
      commonProperties.rotation
    ]
  },
  // Sign extender properties (distinct input/output widths, so two numeric fields)
  signExtend: {
    title: 'Sign Extender Properties',
    properties: [
      { ...commonProperties.label, default: 'SE' },
      {
        name: 'inBits',
        type: 'number',
        label: 'Input Bits',
        default: 8,
        min: 1,
        max: 64,
        showButtons: true
      },
      {
        name: 'outBits',
        type: 'number',
        label: 'Output Bits',
        default: 16,
        min: 1,
        max: 64,
        showButtons: true
      },
      commonProperties.rotation
    ]
  },
  // ROM properties
  rom: {
    title: 'ROM Properties',
    properties: [
      { ...commonProperties.label, default: 'ROM' },
      {
        name: 'addressBits',
        type: 'number',
        label: 'Address Bits',
        default: 4,
        min: 1,
        max: 16,
        showButtons: true
      },
      {
        name: 'dataBits',
        type: 'number',
        label: 'Data Bits',
        default: 8,
        min: 1,
        max: 64,
        showButtons: true
      },
      {
        name: 'data',
        type: 'memory-data-table',
        label: 'Memory Contents'
      }
    ]
  },
  // CHIPS ROM properties
  chipsROM: {
    title: 'CHIPS ROM Properties',
    properties: [
      {...commonProperties.label, default: 'ChipsROM'},
      {
        name: 'addressBits',
        type: 'number',
        label: 'Address Bits',
        default: 6,
        min: 1,
        max: 16,
        showButtons: true
      },
      {
        name: 'dataBits',
        type: 'number',
        label: 'Data Bits',
        default: 32,
        disabled: true,
        showButtons: false
      },
      {
        name: 'sources',
        label: 'Program',
        type: 'asm-source'
      },
      {
        name: 'words',
        type: 'memory-data-table',
        label: 'Instruction Words',
        editable: false,
        dataBits: 32,
        padToAddressSpace: true,
        columns: { collapsed: 2, expanded: 4 },
        hiddenWhen: showsListing
      }
    ]
  },
  // RAM properties
  ram: {
    title: 'RAM Properties',
    properties: [
      { ...commonProperties.label, default: 'RAM' },
      {
        name: 'addressBits',
        type: 'number',
        label: 'Address Bits',
        default: 4,
        min: 1,
        max: 16,
        showButtons: true
      },
      {
        name: 'dataBits',
        type: 'number',
        label: 'Data Bits',
        default: 8,
        min: 1,
        max: 64,
        showButtons: true
      },
      {
        name: 'data',
        type: 'memory-data-table',
        label: 'Memory Contents',
        editable: false // RAM memory is not directly editable
      }
    ]
  },

  // Test properties (verification directive - a truth table over named I/O)
  test: {
    title: 'Test',
    properties: [
      { ...commonProperties.label, default: 'TEST' },
      { name: 'table', type: 'truth-table', label: 'Truth table' },
      {
        name: 'stop_enabled',
        type: 'boolean',
        label: 'Stop when output reaches value (clocked)'
      },
      { name: 'stop_output_name', type: 'text', label: 'Stop output' },
      // wide-number: exact up to 64 bits (stored as a decimal string when large), so a stop value
      // like 0xFFFFFFFFFFFFFFFF (-1) survives; a plain 'number' field caps and rounds it.
      {
        name: 'stop_output_value',
        type: 'wide-number',
        bits: 64,
        label: 'Stop value',
        default: 1
      },
      {
        name: 'max_cycles',
        type: 'number',
        label: 'Max clock cycles',
        default: 1000,
        min: 1
      },
      {
        name: 'reset_enabled',
        type: 'boolean',
        label: 'Pulse a reset input before running (clocked)'
      },
      { name: 'reset_input_name', type: 'text', label: 'Reset input' }
    ]
  },

  // Text annotation properties (no simulation role — pure canvas label)
  text: {
    title: 'Text Properties',
    properties: [
      {
        name: 'text',
        type: 'textarea',
        label: 'Text',
        default: 'Text'
      },
      {
        name: 'fontSize',
        type: 'number',
        label: 'Font Size',
        default: 14,
        min: 8,
        max: 72,
        showButtons: true
      }
    ]
  },

  // Circuit properties
  circuit: {
    title: 'Circuit Properties',
    properties: [
      {
        name: 'name',
        label: 'Filename',
        type: 'text',
        required: true,
        help: 'Rename here, not in Finder/Explorer. The app tracks circuits by filename.'
      },
      // The circuit "label" is retired — no separate Display Label field; the subcircuit shows
      // its filename as a caption.
      // Per-definition appearance: color + optional manual size. These ride on every placement of
      // the circuit as a subcircuit component, so organization (color) and uniform sizing (e.g.
      // pipeline registers) live in one place.
      {
        name: 'color',
        label: 'Color',
        // Display-only default: the picker shows white (close to the resting light-mode fill)
        // instead of ColorPicker's built-in red. Nothing is stored until the user actually picks a
        // color, so the real body keeps the theme default fill (see SchematicComponent.bodyColor).
        type: 'color',
        default: 'ffffff',
        help: 'Body color wherever this circuit is placed as a component.'
      },
      {
        name: 'sizeMode',
        label: 'Size',
        type: 'dropdown',
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Manual', value: 'manual' }
        ],
        help: 'Auto sizes the box to its ports; Manual sets a fixed width/height.'
      },
      {
        name: 'width',
        label: 'Width (grid units)',
        type: 'number',
        default: 6,
        min: 4,
        hiddenWhen: props => props.sizeMode !== 'manual'
      },
      {
        name: 'height',
        label: 'Height (grid units)',
        type: 'number',
        default: 4,
        min: 4,
        help: 'Grows the frame; bottom-edge ports track it, side ports stay put. Gives top/bottom labels room and lets related blocks share a height.',
        hiddenWhen: props => props.sizeMode !== 'manual'
      }
    ],
    actions: [
      {
        name: 'saveAsComponent',
        label: 'Save as Component',
        type: 'button',
        help: 'Save this circuit as a reusable component'
      },
      {
        name: 'deleteComponent',
        label: 'Delete Component',
        type: 'button',
        help: 'Remove this circuit from available components'
      }
    ]
  }
}

// Helper function to get properties for a component type
export function getComponentProperties(type) {
  return componentPropertySchema[type] || null
}

// Helper function to get circuit properties
export function getCircuitProperties() {
  return componentPropertySchema['circuit']
}

// Helper function to get default props for a component type
export function getDefaultProps(type) {
  const schema = componentPropertySchema[type]
  if (!schema) return {}

  const defaults = {}
  schema.properties.forEach(prop => {
    defaults[prop.name] = prop.default
  })
  return defaults
}

// Helper function to validate a property value
export function validatePropertyValue(type, propName, value, allProps) {
  const schema = componentPropertySchema[type]
  if (!schema) return true

  const propDef = schema.properties.find(p => p.name === propName)
  if (!propDef) return true

  if (propDef.type === 'number') {
    const min = propDef.min || -Infinity
    const max = propDef.maxFormula ? propDef.maxFormula(allProps) : propDef.max || Infinity
    return value >= min && value <= max
  }

  return true
}
