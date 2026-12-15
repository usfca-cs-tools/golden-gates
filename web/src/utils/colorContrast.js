// Readable text on a user-chosen background color (e.g. a subcircuit's body color, issue #160).
// The theme's component text color is tuned for the theme's own component fill, so on a custom
// color it can vanish (light gray on bright orange in dark mode). Instead, pick dark or light text
// by contrast with the actual background, which works for any color in either theme.

// Text colors to choose between: near-black and near-white, matching the app's primary text in
// light and dark mode.
export const DARK_TEXT = '#1e293b'
export const LIGHT_TEXT = '#f8fafc'

/** [r, g, b] (0-255) from "#rgb", "#rrggbb", "rgb" or "rrggbb"; null if it isn't a hex color. */
export function parseHexColor(color) {
  const hex = String(color ?? '')
    .trim()
    .replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return [...hex].map(d => parseInt(d + d, 16))
  }
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16))
  }
  return null
}

/** WCAG relative luminance (0 = black, 1 = white) of an [r, g, b] color. */
export function relativeLuminance([r, g, b]) {
  const linear = c => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG contrast ratio (1 to 21) between two hex colors. */
export function contrastRatio(colorA, colorB) {
  const a = relativeLuminance(parseHexColor(colorA))
  const b = relativeLuminance(parseHexColor(colorB))
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/**
 * DARK_TEXT or LIGHT_TEXT, whichever reads better on `background` (a hex color). Returns null
 * for a missing or unparsable color, so the caller can fall back to the theme's text color.
 */
export function readableTextColor(background) {
  if (!parseHexColor(background)) return null
  return contrastRatio(background, DARK_TEXT) >= contrastRatio(background, LIGHT_TEXT)
    ? DARK_TEXT
    : LIGHT_TEXT
}
