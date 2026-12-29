// preload.js is the security bridge. It exposes only the specific 
// functions you want. The Vue app can't access all of Node.js, 
// just what you explicitly allow here.

const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  // Project-based operations
  // options: { forSave: true } lets the user create a new folder in the picker (Save As).
  pickProjectDirectory: (options = {}) => ipcRenderer.invoke('pick-project-directory', options),
  openProject: (dirPath) => ipcRenderer.invoke('open-project', dirPath),
  // Real filesystem path of a dropped File/folder. Electron removed File.path, so a dropped
  // .ggc / folder is resolved to its directory to reuse the open-project loader.
  getPathForFile: (file) => webUtils.getPathForFile(file),
  readCircuitFile: (dirPath, filename) => ipcRenderer.invoke('read-circuit-file', { dirPath, filename }),
  writeCircuitFile: (dirPath, filename, content) => ipcRenderer.invoke('write-circuit-file', { dirPath, filename, content }),
  deleteCircuitFile: (dirPath, filename) => ipcRenderer.invoke('delete-circuit-file', { dirPath, filename }),

  // Multiple windows: a project folder may be open in only one window at a time.
  // checkProjectDirAvailable resolves false (after main shows "Folder already open") if another
  // window has the folder; reportProjectDir tells main which folder this window now has open.
  checkProjectDirAvailable: (dirPath) => ipcRenderer.invoke('check-project-dir-available', dirPath),
  reportProjectDir: (dirPath) => ipcRenderer.send('report-project-dir', dirPath),

  // Open Recent: recently opened project folders ([{ path, name }], most recent first).
  listRecentProjects: () => ipcRenderer.invoke('recent-projects-list'),
  removeRecentProject: (dirPath) => ipcRenderer.invoke('recent-projects-remove', dirPath),
  clearRecentProjects: () => ipcRenderer.invoke('recent-projects-clear'),
  openProjectInNewWindow: (dirPath) => ipcRenderer.invoke('open-project-in-new-window', dirPath),

  // Native message box; resolves to the chosen button's index.
  // options: { type, message, detail, buttons, defaultId, cancelId }
  showMessageBox: (options) => ipcRenderer.invoke('show-message-box', options),

  // Fallback save-as for no-project state
  saveCircuitAs: (content, defaultName) => ipcRenderer.invoke('save-circuit', { content, defaultName }),

  // Events from main process
  onOpenProject: (callback) => ipcRenderer.on('open-project', (_event, payload) => callback(payload)),
  onMenuNewCircuit: (callback) => ipcRenderer.on('menu-new-circuit', () => callback()),
  onMenuSaveCircuit: (callback) => ipcRenderer.on('menu-save-circuit', () => callback()),
  onMenuSaveCircuitAs: (callback) => ipcRenderer.on('menu-save-circuit-as', () => callback()),
  onMenuOpenRecent: (callback) => ipcRenderer.on('menu-open-recent', () => callback()),
  // View menu zoom: callback('in' | 'out' | 'reset' | 'fit')
  onMenuZoom: (callback) => ipcRenderer.on('menu-zoom', (_event, action) => callback(action)),
  onMenuClearCircuit: (callback) => ipcRenderer.on('menu-clear-circuit', () => callback()),
  onMenuRun: (callback) => ipcRenderer.on('menu-run', () => callback()),
  onMenuStepClock: (callback) => ipcRenderer.on('menu-step-clock', () => callback()),
  onMenuStop: (callback) => ipcRenderer.on('menu-stop', () => callback()),
  onMenuRunTests: (callback) => ipcRenderer.on('menu-run-tests', () => callback()),
  // Edit → Toggle Legacy Wiring: the renderer flips the mode, then reports it back with
  // setLegacyWiringState so the menu label reads On or Off.
  onMenuToggleLegacyWiring: (callback) => ipcRenderer.on('menu-toggle-legacy-wiring', () => callback()),
  setLegacyWiringState: (on) => ipcRenderer.send('legacy-wiring-state', !!on)
})