# Digital-style wiring mode — design

## Intent
Students who learned on hneemann/Digital expect its wiring gestures. Golden Gates (GG) only lets a
wire be created port-to-port in one go; Esc throws the whole wire away, and a wire can't be left
dangling and continued later. Add an opt-in **Digital wiring** mode that changes only how wires are
drawn. The engine, `.ggc` format, and every GG rule stay unchanged; GG mode stays byte-for-byte the
same behaviour.

## Digital behaviour being mirrored (from `CircuitComponent.java`, MouseControllerWireRect)
- Left-click on a pin, on empty canvas, or on a wire starts a wire at that grid point.
- Moving shows an L-shaped two-leg preview; the first leg's axis is chosen by the first direction
  the mouse moves past a small threshold.
- Left-click commits the legs drawn so far. If the click point is a pin or lies on a wire, drawing
  stops; otherwise drawing continues from that point.
- Right-click or Esc stops drawing; already-committed legs stay (dangling wire).
- Zero-length legs are dropped.

## Mapping onto GG's model (no backend change)
ggl.view resolves connectivity purely from geometry: wires that share an endpoint coordinate, or that
a junction point lies on, are one net; ports match on wire endpoints. So a dangling wire is legal
data. On each commit (pure function `commitDigitalWire`, `src/utils/digitalWiring.js`):
1. Normalize the new polyline (drop duplicate/collinear points). Nothing if zero length.
2. For each end: if it's on a component port → port end. Else if exactly one existing wire has a
   free (non-port) endpoint there → **merge** that wire into the new one (one polyline, like a GG
   wire). Else if it lies on an existing wire's path → add a **junction** record (dot), like GG's
   Alt-junction. Otherwise it's left dangling.
3. Orient the result: an output-port end becomes `startConnection` (portType 'output'), an
   input-port end becomes `endConnection`.
4. Junctions that referenced a merged-away wire id are remapped to the new id.
All of it is applied as one undo step.

Same-type port clashes are not blocked at draw time (Digital doesn't either); the engine's existing
`netMultipleDrivers` / `inputNotConnected` errors report them on Run, exactly as for any GG circuit.

## UI
- Toolbar toggle "Digital wiring" (i18n), app-wide preference in localStorage (`gg.wiringMode`),
  not saved in `.ggc`, no undo entry.
- Digital mode: plain click on a wire starts/continues a wire from the nearest grid point
  (Ctrl/Cmd/Shift-click selects, as Digital uses a modifier to grab wires); drag on empty canvas is
  still rubber-band select; drag of a selected wire still moves it; context menu suppressed on the
  canvas; Esc/right-click stop drawing; `F` flips the L orientation while drawing (Digital's flip).
- Sim highlight: a wire that reaches no input port (a Digital feeder leg) mirrors the step state of
  a net-mate wire, computed in the frontend from the same geometry rules. GG-drawn wires always end on
  an input port, so their highlighting is unaffected.

## Non-goals
Diagonal wires (GG is orthogonal-only), splitting existing wires, changes to ggl / gg-asm, changes to
GG-mode gestures.

## Approaches considered
- **Chosen: Digital gestures + normalize into GG-shaped wires (merge chains, junction T-taps).** Keeps
  saved files indistinguishable in shape from GG-drawn circuits; drag/clipboard/highlight keep working.
- Store every Digital segment as its own wire. Simplest, valid for the engine, but drag-stretch,
  highlight, and selection treat each leg separately — feels broken in GG.
- New wire data type. Rejected: needs engine/format change.
