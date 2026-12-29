import { ref, computed, watch } from 'vue'

// App-wide wiring-gesture preference: 'goldengates' (the native port-to-port gestures) or
// 'digital' (hneemann/Digital-style: click to place legs, right-click/Esc to stop and leave the
// wire dangling, click a wire to continue or branch it). It only changes how the mouse draws
// wires; the wires it produces are ordinary .ggc wires. Like useViewMode, it is a per-user
// preference: not saved in the .ggc, no undo entry. It is switched from the desktop app's
// Edit menu ("Toggle Legacy Wiring: Off/On", see main.cjs), not from the toolbar.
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

const wiringMode = ref(load()) // module-level, so the menu and every canvas share it
const isDigitalWiring = computed(() => wiringMode.value === 'digital')

// Another window of the app changed the preference: follow it, so every window (and the one
// shared desktop menu) agrees.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === STORAGE_KEY || event.key === null) wiringMode.value = load()
  })
}

/**
 * Connect the preference to the desktop app's Edit menu: its "Toggle Legacy Wiring" item flips
 * the mode, and the menu is told the current mode (now and after every change) so its label
 * reads On or Off. Does nothing in the browser build, which has no menu bar.
 * @param {object} api window.electronAPI
 */
export function connectWiringModeMenu(api) {
  if (!api?.onMenuToggleLegacyWiring || !api?.setLegacyWiringState) return
  const { toggleWiringMode } = useWiringMode()
  api.onMenuToggleLegacyWiring(() => toggleWiringMode())
  watch(isDigitalWiring, on => api.setLegacyWiringState(on), { immediate: true })
}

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
