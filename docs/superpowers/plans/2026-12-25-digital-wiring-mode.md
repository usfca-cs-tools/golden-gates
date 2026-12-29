# Digital Wiring Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An opt-in "Digital wiring" mode that lets a user draw, stop, and continue wires the way hneemann/Digital does, without changing the engine, `.ggc` format, or GG-mode behaviour.

**Architecture:** Model = pure functions in `src/utils/digitalWiring.js` that turn one committed polyline into a wire edit (merge with a dangling wire, junction onto a wire path, orientation). Controller = `src/composables/useDigitalWiring.js`, driven from `useCanvasController` only when the mode is on; it reuses `useWireController`'s `drawingWire/wirePoints/wireDirection` state so the existing preview renders unchanged. Preference = `src/composables/useWiringMode.js` (localStorage, like `useViewMode`). View = toolbar toggle.

**Tech Stack:** Vue 3, vitest, vue-i18n.

**Spec:** `docs/superpowers/specs/2026-12-25-digital-wiring-mode-design.md`

## Global Constraints
- No change to ggl-engine, gg-asm, `.ggc` schema, or GG-mode gestures.
- Preference key `gg.wiringMode`, values `'goldengates'` (default) | `'digital'`.
- All new user-visible strings in every locale file under `src/locales/`.
- Commits authored by the user only — no Co-Authored-By trailer. Branch `wire-continuation-67`.
- Every Digital commit is exactly one undo step.

## Review Focus
1. Click that ends a mouse drag (rubber band or wire drag) must not start a wire in Digital mode.
2. Committing onto the free end of a wire that also has a junction dot keeps the dot and its net.
3. Loading/saving a circuit with dangling wires round-trips and runs (engine treats them as unconnected).
4. Toggling mode mid-draw cancels the in-progress draw (no stuck preview).
5. Mirroring sim highlight must not touch circuits drawn entirely in GG mode.

---

### Task 1: Wiring-mode preference + toolbar toggle
**Files:** Create `src/composables/useWiringMode.js`; Modify `src/components/AppToolbar.vue`, `src/locales/*.json|js`; Test `tests/unit/composables/useWiringMode.test.js`
**Produces:** `useWiringMode() → { wiringMode: Ref<'goldengates'|'digital'>, isDigitalWiring: ComputedRef<boolean>, setWiringMode(mode), toggleWiringMode() }` (module-level shared ref).
- [ ] Test: default `'goldengates'`; `setWiringMode('digital')` persists to localStorage `gg.wiringMode`; unknown stored value loads as default; toggle flips.
- [ ] Implement; toolbar button (icon `pi pi-share-alt`, `aria-pressed`, tooltip `ui.digitalWiring` / `ui.digitalWiringOn`).
- [ ] Run vitest on the new test → PASS. Commit.

### Task 2: Model — `commitDigitalWire`
**Files:** Create `src/utils/digitalWiring.js`; Test `tests/unit/utils/digitalWiring.test.js`
**Produces:**
- `buildPortIndex(components, circuitManager) → Map<'x,y', 'input'|'output'>` (absolute grid coords via `computeComponentPorts`).
- `findWireAt(wires, p) → { index, atEnd: 'start'|'end'|null } | null` (first wire whose path covers p).
- `commitDigitalWire({ wires, junctions, points, ports, newId }) → null | { removeIds: string[], wire, addJunctions: Junction[], remapJunctions: Array<{index, connectedWireId}> }`
  rules per spec §Mapping; `null` when normalized length is zero.
- `recomputeJunctionSources(wires, junctions)` mutates `sourceWireIndex` to the first wire covering `pos` other than `connectedWireId`.
- [ ] Tests: dangling (no merge); port→free; continue from free end merges into one polyline with collinear points collapsed; end on input pin orients start=output; started at input pin reversed; end mid-wire adds junction; end at free end shared by 2 wires → no merge, junction dot; both ends on same dangling wire → no merge; junction referencing merged wire id is remapped; zero length → null.
- [ ] Implement; run → PASS. Commit.

### Task 3: Controller — `useDigitalWiring` + canvas wiring
**Files:** Create `src/composables/useDigitalWiring.js`; Modify `src/composables/useWireController.js` (add `applyWireEdit` callback passthrough), `src/composables/useCanvasController.js`, `src/components/CircuitCanvas.vue`; Test `tests/unit/composables/useDigitalWiring.test.js`, extend `tests/unit/composables/useCanvasController.keydown.test.js` only if needed.
**Consumes:** Task 1, Task 2.
**Produces:** `useDigitalWiring({ wireManagement, getWires, getJunctions, getComponents, circuitManager, applyWireEdit }) → { start(gridPos), move(gridPos), commit(gridPos) → 'continue'|'stop', stop(), flip() }`.
- [ ] Tests: start sets `drawingWire`, `wirePoints=[p]`; first move with dx≠0 sets horizontal, dy-only sets vertical; commit calls `applyWireEdit` once and returns `'continue'` on empty grid, `'stop'` on pin or wire; stop clears drawing and calls nothing; flip toggles direction.
- [ ] CircuitCanvas: `applyWireEdit` = one `pushSnapshot`, remove by id, push wire, apply remaps/adds, `recomputeJunctionSources`, mark modified.
- [ ] useCanvasController in Digital mode: pin click → start/commit; canvas click (mouse moved < 4px since mousedown) → start/commit; wire plain click → start/commit at nearest grid point (`findClosestGridPointOnWire`), Ctrl/Cmd/Shift-click → existing select; click right after a moved drag ignored; `contextmenu` → stop + preventDefault; Esc → stop; `f` while drawing → flip; connection preview shows any pin. Toggling mode cancels drawing.
- [ ] Run full vitest → no new failures. Commit.

### Task 4: Sim highlight for feeder wires
**Files:** Create `src/utils/wireNets.js`; Modify `src/composables/useAppController.js` (`handleWireStepUpdate`); Test `tests/unit/utils/wireNets.test.js`
**Produces:** `feederMatesOf(wires, junctions, inputPorts:Set<'x,y'>, wireId) → number[]` indices of wires in the same geometric net with no endpoint on an input port.
- [ ] Tests: GG-shaped circuit → `[]`; output→free + free→input merged returns `[]`; three-way free node returns the feeder index.
- [ ] Mirror step state onto those indices. Run → PASS. Commit.

### Task 5: Verify end-to-end
- [ ] Full vitest; `npx eslint` on changed files; `vite build`.
- [ ] Browser run (dev server) of both modes; adversarial "Digital power user" agents try to break it; fix findings with tests.
- [ ] README usage note. Commit.
