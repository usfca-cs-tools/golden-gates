import { ref, computed } from 'vue'

// App-wide wiring-gesture preference: 'goldengates' (the native port-to-port gestures) or
// 'digital' (hneemann/Digital-style: click to place legs, right-click/Esc to stop and leave the
// wire dangling, click a wire to continue or branch it). It only changes how the mouse draws
// wires; the wires it produces are ordinary .ggc wires. Like useViewMode, it is a per-user
// preference: not saved in the .ggc, no undo entry.
const STORAGE_KEY = 'gg.wiringMode'
const MODES = ['goldengates', 'digital']
const DEFAULT_MODE = 'goldengates'

function load() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return MODES.includes(stored) ? stored : DEFAULT_MODE
  } catch {
    return DEFAULT_MODE
  }
}

const wiringMode = ref(load()) // module-level, so the toolbar and every canvas share it
const isDigitalWiring = computed(() => wiringMode.value === 'digital')

export function useWiringMode() {
  function setWiringMode(mode) {
    if (!MODES.includes(mode)) return
    wiringMode.value = mode
    try {
      localStorage.setItem(STORAGE_KEY, mode)
    } catch {
      // storage blocked: the preference lasts for this session only
    }
  }

  function toggleWiringMode() {
    setWiringMode(isDigitalWiring.value ? 'goldengates' : 'digital')
  }

  return { wiringMode, isDigitalWiring, setWiringMode, toggleWiringMode }
}
