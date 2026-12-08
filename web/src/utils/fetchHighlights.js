const NO_HIGHLIGHTS = Object.freeze({
  current: null,      // address to mark solid (or null)
  jumpedFrom: null,   // address to mark with the jumped-from colour (or null)
  currentLine: null,  // source line for current (null if past end or 1.7 file)
  jumpedLine: null,   // source line for jumpedFrom (null if same line as current)
  dim: false,         // sel === 0 → outline only
  pastEnd: false      // current >= wordCount → listing shows "past end of program"
})

/**
 * Helper function that turns a ROM's raw read into a format that specifies what to highlight and how
 * depending on the view type (listing or source). This will allow us to map flags to CSS classes
 */
export function fetchHighlights(entry, wordLines = [], wordCount = 0) {
  if (!entry) return NO_HIGHLIGHTS
  const sourceLine = a => (a !== null && a < wordLines.length ? wordLines[a] : null)
  const currentLine = sourceLine(entry.address)
  const jumpedLine = sourceLine(entry.jumpedFrom)
  return {
    current: entry.address,
    jumpedFrom: entry.jumpedFrom,
    currentLine,
    jumpedLine: jumpedLine === currentLine ? null : jumpedLine,
    dim: entry.sel === 0,
    pastEnd: entry.address >= wordCount
  }
}

// One class per highlight
function markClass(marks, isCurrent, isJumped) {
  if (!marks) return null
  if (isCurrent) return marks.dim ? 'fetch-dim' : 'fetch-current'
  if (isJumped) return 'fetch-jumped-from'
  return null
}

// Words table cells and listing rows keyed by address.
export const addressClass = (marks, address) =>
  markClass(marks, marks?.current === address, marks?.jumpedFrom === address)

// Separate view source lines keyed by line number.
export const lineClass = (marks, line) =>
  markClass(marks, marks?.currentLine === line, marks?.jumpedLine === line)
