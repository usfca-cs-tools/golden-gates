// Edit → "Toggle Legacy Wiring: Off/On". Golden Gates wiring is the default, so the item reads Off
// until the user turns Legacy wiring on. The renderer owns the setting (it is saved in the
// window's localStorage); the click only asks the focused window to flip it, and the window
// reports the new state back so the label can be rebuilt.

const LEGACY_WIRING_TOGGLE_ID = 'toggle-legacy-wiring'
const MENU_TOGGLE_CHANNEL = 'menu-toggle-legacy-wiring'
const STATE_CHANNEL = 'legacy-wiring-state'

function legacyWiringMenuLabel(on) {
  return `Toggle Legacy Wiring: ${on ? 'On' : 'Off'}`
}

/**
 * The Edit menu item. `onClick` is the menu click handler (Electron passes it the item and the
 * window the click applies to).
 */
function legacyWiringMenuItem(on, onClick) {
  return {
    id: LEGACY_WIRING_TOGGLE_ID,
    label: legacyWiringMenuLabel(on),
    click: onClick
  }
}

module.exports = {
  LEGACY_WIRING_TOGGLE_ID,
  MENU_TOGGLE_CHANNEL,
  STATE_CHANNEL,
  legacyWiringMenuLabel,
  legacyWiringMenuItem
}
