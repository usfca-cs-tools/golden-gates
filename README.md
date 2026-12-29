# Golden Gates

[![Frontend Tests](https://github.com/usfca-cs-tools/golden-gates/actions/workflows/test-frontend.yml/badge.svg)](https://github.com/usfca-cs-tools/golden-gates/actions/workflows/test-frontend.yml)

![1bit-full-adder](./fa-1bit.png)

## Background

### What is it?

Golden Gates is a schematic circuit design tool intended to support CS 315 - Computer Architecture, at the University of San Francisco.

### Do we need another circuit simulator? 

1. We understand that many HDL projects exist, though most (Verilog, etc.) are more EE/CE-oriented than we intend. 
1. We intend to provide a modern, accessible tool to demystify the chain from compiler to microarchitecture, for an audience of Computer Science students. (that is, we don't calculate propagation delay)

### Long-term vision

1. We would like to visually illustrate the path from C source code to microarchitecture. 
1. In Spring 2027, we take a step towards that goal by integrating the [gg-asm](https://github.com/usfca-cs-tools/gg-asm) RISC-V assembler with our ROM component
1. We would like to keep the door open to sythesizing student designs onto an FPGA. However, our current class projects are too complex to synthesize onto a reasonably-priced FPGA. 

## Usage

### The User Interface

1. Use the left sidebar to insert a new component into the circuit canvas
2. Use the right sidebar to edit the properties of a selected component.
3. Click on the pins around each component to draw wires. Wires may be selected to delete and redraw if needed. Moving components selected by wires tries to keep wires connected.
1. You can use the clipboard to cut, copy, paste, and duplicate selected circuit components, using the standard keyboard shortcuts on your computer. Duplicate is Cmd-D on MacOS and Ctrl-D on Windows.
1. New subcircuits will appear as tabs in the the toolbar. For example, you can create subcircuits for an SR-Latch, save that as a Component, and then create a D-latch, where you can insert SR-Latches as subcircuits.
1. You can scroll/pan the circuit viewport using two-finger drag (if you have a trackpad) or scroll-wheel drag (if you have a mouse).
2. You can pinch to zoom the circuit canvas in or out.

### Creating a Circuit

1. Start with Input and Output components to design your circuit
1. You can use any combination of logic gates, I/O, plexers, wires, memory, or arithmetic components to develop your circuit. We assume the specifications of your circuits are covered in a classroom similar to USF's Computer Architecture course.
1. Circuit components must be connected with wires between the output port(s) of one component and the input port(s) of other components.
1. You can create a junction (a wire whose source is another wire) by using the Option (on MacOS) or Alt (on Windows) key. Hold down that key and click on a wire to form a junction and start drawing the new wire.

### Editing parts of wires

You don't have to delete and redraw a whole wire to try a different connection. This works the same with or without Legacy wiring (below), except for clicking a wire: in Legacy wiring a click on a wire draws from it, and Ctrl/Cmd-click or Shift-click selects the whole wire.

1. Click a wire to select all of it. Ctrl-click (Cmd-click on MacOS) a wire to select just the piece you clicked: the straight run between its corners, junction dots and the points where other wires meet it. Ctrl/Cmd-click more pieces to add them, or a selected piece to take it out again. Shift-click adds a whole wire to the selection.
1. Drag a box over part of a wire: the pieces of wire the box touches are highlighted (a wire is selected whole only when all of it is inside the box). Press `Delete` to remove just those pieces (or the pieces you Ctrl/Cmd-clicked); the rest of the wire stays.
1. Drag a highlighted piece (or use the arrow keys) to move it: the wires on either side stretch to follow, staying on their pins and keeping their connections, and stop one grid step short of the pin or corner they run to. Press `Esc` while dragging to put it back.
1. To connect what is left of a wire, Option-click (MacOS) or Alt-click (Windows) its loose end and then click a pin, or start at a pin and Option/Alt-click the loose end. The two become one wire again. Option/Alt-clicking two loose ends one after the other joins them.
1. Option/Alt-clicking the middle of a wire works from an output pin too, and from a wire with no source yet: the new wire taps it with a junction dot.

### Legacy wiring

If you learned on [Digital](https://github.com/hneemann/Digital), choose **Edit > Toggle Legacy Wiring** in the menu bar of the desktop app; it works the way Digital does. The item reads `Off` while you use the standard Golden Gates wiring (the default) and `On` once Legacy wiring is turned on; choose it again to switch back. It only changes how the mouse draws wires; circuits, files, and simulation are exactly the same. The setting is remembered on this computer.

1. Click a pin, an empty spot on the canvas, or a wire to start a wire. Move the mouse: the first direction you move picks which leg of the L-shaped wire comes first. Press `F` to flip it.
1. Each click places the wire drawn so far and keeps going from that point. Clicking a pin or a wire finishes the wire there (clicking the middle of a wire adds a junction dot).
1. Right-click or press `Esc` to stop drawing. Everything already placed stays, even if it is not connected yet.
1. Click the loose end of a wire to keep extending it, or click anywhere along a wire to branch off it.
1. Ctrl-click (Cmd-click on MacOS) or Shift-click a wire to select it, then drag or delete it as usual. Dragging on empty canvas still selects a box.
1. Each placed leg is one Undo step.
1. Drag a box over part of a wire and press `Delete`: only the wire pieces the box touches are removed (a box around a corner takes the two legs that meet there; a small box across the middle of a leg takes just that leg); the rest of the wire stays.
1. Drag a highlighted piece (or use the arrow keys) to move it: the wires running out of the selection stretch to follow, staying on their pins and keeping their connections. A piece can be pulled up to one grid step from the pin or corner it runs to, never past it. Press `Esc` while dragging to put it back.

### Running a Simulation

1. To run a simulation on a circuit you have drawn, choose the Run item from the Simulation menu.
1. Your output components will glow blue to indicate they have a value

### Working with Files

Golden Gates works primarily with projects (folders) which contain multiple circuits (files). Circuit (.ggc) files are stored on the local disk drive, and are suitable to be uploaded to GitHub for class assignments.

### Working with Memory

Golden Gates contains Register components and these memory components:
1. ROM (read-only memory) components whose contents can be loaded from a .hex file
1. RAM (random-access memory) can be accessed if your circuit implements Load or Store instructions
1. RISC-V instruction ROM whose contents are RISC-V machine code instruction words generated by our integrated gg-asm RISC-V assembler

## Development

If you want to develop for Golden Gates, the tool chain works like this:

### Front-End

1. The front-end is a [Vue.js](https://vuejs.org) app. You should be able to run it by
    1. Install node.js, and `npm install`
    1. run `npm run dev` to install the packages in the lockfile
    1. browse to localhost:3000 to run the single-page app
1. Changes to some JS/CSS components can be hot-reloaded using [vite](https://vite.dev). However, changes to GGL Python code require a page reload.
1. Unit test cases are developed using [vitest](https://vitest.dev), and can be run automatically during development using `npm run test`
1. Human-readable strings are managed using `i18n` and locale files. New translations are welcome.
1. The Vue web app and GGL simulation engine (see below) are packaged into an [Electron](https://www.electronjs.org/) app for MacOS and Windows.


### GGL

1. The simulation engine, GGL (Golden Gates Language) is a subset of Python, where the implementation supports the logical (non-presentation) part of circuit simulation
1. GGL lives in its own repository ([usfca-cs-tools/ggl](https://github.com/usfca-cs-tools/ggl)) and is included here as a git submodule at `web/ggl-engine` so the engine can be shared with other repos. The Vue app serves it to Pyodide at `/ggl/` via `vite-plugin-static-copy` (see `web/vite.config.js`).
    1. After cloning, populate the submodule with `git submodule update --init`.
1. GGL was derived by feeding the spec for [Digital](https://github.com/hneemann/digital) through OpenAI O3 to get a [Python spec](https://github.com/phpeterson-usf/golden-gates/blob/main/gglang/design/ggl-design-o3-deep-research-v2.md)
1. Our GGL implementation can be unit-tested using [pytest](https://docs.pytest.org/en/stable/)
1. The execution environment for Python is [pyodide](https://pyodide.org/en/stable/).

### GG-ASM
1. gg-asm is a simplified riscv64 assembler. It emits machine code instruction words for the subset of the ISA we teach in class. 
2. gg-asm does not support privileged instructions, cross-module jumps or emit ELF executables.
2. Just like ggl, gg-asm is implemented in python, runs in pyodide, and is integrated into Golden Gates as a git submodule

### Desktop app

GitHub builds the Electron desktop app using the
[`Build Desktop App`](.github/workflows/build-desktop.yml) workflow in two channels:

- **Rolling (development).** Every push to `main` (and manual *Run
  workflow*) rebuilds and republishes the
  [`latest`](https://github.com/usfca-cs-tools/golden-gates/releases/tag/latest)
  prerelease — always the newest build, at a stable URL. These are unvetted;
  the app's About box labels them a development build.
- **Tagged releases (stable).** Pushing a semver tag cuts a permanent, named
  release with its own entry on the Releases page. Cut one whenever a build is
  known good:

  ```sh
  git tag v2026.8.2        # or a milestone like v1.0.0 — must be valid semver
  git push origin v2026.8.2
  ```

Artifacts:

- **macOS** (Apple Silicon): `GoldenGates-<version>-macos-arm64.dmg` / `.zip`
- **Windows** (x64): `GoldenGates-<version>-windows-x64.exe` (installer)

where `<version>` is the tag for a tagged release (e.g. `2026.8.2`) or
`0.0.0-dev.<run>` for a rolling build. Each build also embeds the workflow run
number as a build number (Windows file version / macOS `CFBundleVersion`).

**Which build is this?** *Golden Gates → About Golden Gates* (macOS) or *Help →
About Golden Gates* (Windows) shows the build identifier and states plainly
whether it's a tagged release or a rolling development build.

These builds are ad-hoc signed, so the OS blocks them on
first launch. After that, they open normally.

- **macOS**: open the `.dmg` and drag the app to Applications, then launch it.
  When macOS blocks it, go to **System Settings → Privacy & Security**, scroll
  to the bottom, and click **Open Anyway** 
- **Windows**: on the SmartScreen prompt, click **More info → Run anyway**.

#### Code signing

1. MacOS builds are signed and notarized using an Apple Developer certificate.
1. Windows builds are not signed.
1. Cutting a tag (`git tag v… && git push`) produces a signed,
  notarized, stapled build — installs with no prompt. Only tagged (stable)
  releases are signed/notarized; rolling `latest` dev builds stay ad-hoc.
1. Auto-update then follows automatically: tagged builds check the
  GitHub releases via `electron-updater` and update themselves between tags
  (rolling prereleases are ignored). Windows auto-update
  works even unsigned; only the first install trips SmartScreen.

To build locally:

```bash
cd web
npm run build            # vite build (needs the ggl-engine submodule)
npm run icon             # generate the Windows icon from assets/icon.svg
npx electron-builder --mac   # or --win
```

### Distribution

Golden Gates ships as the Electron desktop app described above — end users
download the release builds, and collaborators run the app locally with
`npm run` (see [`web/README.md`](web/README.md)) or build locally.
