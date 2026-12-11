// Recently opened project folders for File > Open Recent. No Electron imports, so it can be
// unit-tested under vitest; main.cjs owns the instance and exposes it to the renderer over IPC.
//
// Golden Gates works on folders, and the OS recent-documents lists (macOS Open Recent, Windows
// Jump List) only track files of a registered type, so the app keeps its own list, most recent
// first, persisted to a small JSON file in userData.

const fs = require('fs')
const os = require('os')
const path = require('path')
const { normalizeProjectDir } = require('./windowRegistry.cjs')

const DEFAULT_LIMIT = 10

class RecentProjects {
  /**
   * @param {object} opts
   * @param {string} opts.filePath  where the list is persisted (JSON array of folder paths)
   * @param {number} [opts.limit]   how many folders to remember
   * @param {object} [opts.fs]      fs implementation (tests)
   * @param {function} [opts.normalize] folder-identity function (tests); see normalizeProjectDir
   * @param {string} [opts.homeDir] shown as ~ in display paths
   */
  constructor({
    filePath,
    limit = DEFAULT_LIMIT,
    fs: fsImpl = fs,
    normalize = normalizeProjectDir,
    homeDir = os.homedir()
  }) {
    this.filePath = filePath
    this.homeDir = homeDir
    this.limit = limit
    this.fs = fsImpl
    this.normalize = normalize
    this.dirs = this.load()
  }

  load() {
    try {
      const data = JSON.parse(this.fs.readFileSync(this.filePath, 'utf8'))
      return Array.isArray(data)
        ? data.filter(d => typeof d === 'string' && d).slice(0, this.limit)
        : []
    } catch {
      return []
    }
  }

  save() {
    try {
      this.fs.writeFileSync(this.filePath, JSON.stringify(this.dirs, null, 2))
    } catch {
      // Best-effort: a read-only profile just means recents aren't remembered across runs.
    }
  }

  sameFolder(a, b) {
    return this.normalize(a) === this.normalize(b)
  }

  /** Move `dir` to the front of the list (adding it if new). */
  add(dir) {
    if (typeof dir !== 'string' || !dir) return
    this.dirs = [dir, ...this.dirs.filter(d => !this.sameFolder(d, dir))].slice(0, this.limit)
    this.save()
  }

  remove(dir) {
    const before = this.dirs.length
    this.dirs = this.dirs.filter(d => !this.sameFolder(d, dir))
    if (this.dirs.length !== before) this.save()
  }

  clear() {
    this.dirs = []
    this.save()
  }

  /** `dir` with the home folder shown as ~ ("/Users/me/cs315/alu" -> "~/cs315/alu"). */
  displayPath(dir) {
    const home = this.homeDir
    if (home && (dir === home || dir.startsWith(home + path.sep)))
      return '~' + dir.slice(home.length)
    return dir
  }

  /**
   * The list for display: { path, name, displayPath }, most recent first. Folders that no longer exist are
   * left out but kept in the file, so a project on an unplugged drive comes back when it does.
   */
  list() {
    return this.dirs
      .filter(d => {
        try {
          return this.fs.statSync(d).isDirectory()
        } catch {
          return false
        }
      })
      .map(d => ({ path: d, name: path.basename(d) || d, displayPath: this.displayPath(d) }))
  }
}

module.exports = { RecentProjects, DEFAULT_LIMIT }
