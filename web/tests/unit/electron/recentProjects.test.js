import { describe, it, expect, beforeEach } from 'vitest'
import recentProjects from '../../../electron/recentProjects.cjs'

const { RecentProjects } = recentProjects

// In-memory fs: `files` holds file contents, `dirs` the folders that exist.
function fakeFs({ files = {}, dirs = [] } = {}) {
  const existing = new Set(dirs)
  return {
    files,
    readFileSync: p => {
      if (!(p in files)) throw new Error('ENOENT')
      return files[p]
    },
    writeFileSync: (p, content) => {
      files[p] = content
    },
    statSync: p => {
      if (!existing.has(p)) throw new Error('ENOENT')
      return { isDirectory: () => true }
    },
    existing
  }
}

const STORE = '/userData/recent-projects.json'
const identity = d => d

describe('RecentProjects', () => {
  let fs

  beforeEach(() => {
    fs = fakeFs({ dirs: ['/p/alu', '/p/cpu', '/p/regfile'] })
  })

  const make = (opts = {}) =>
    new RecentProjects({ filePath: STORE, fs, normalize: identity, homeDir: '/home/me', ...opts })

  it('starts empty when nothing is saved', () => {
    expect(make().list()).toEqual([])
  })

  it('lists most recent first, with folder names', () => {
    const r = make()
    r.add('/p/alu')
    r.add('/p/cpu')
    expect(r.list()).toEqual([
      { path: '/p/cpu', name: 'cpu', displayPath: '/p/cpu' },
      { path: '/p/alu', name: 'alu', displayPath: '/p/alu' }
    ])
  })

  it('moves a reopened folder to the front instead of duplicating it', () => {
    const r = make()
    r.add('/p/alu')
    r.add('/p/cpu')
    r.add('/p/alu')
    expect(r.list().map(e => e.path)).toEqual(['/p/alu', '/p/cpu'])
  })

  it('treats paths that normalize the same as one folder', () => {
    const r = make({ normalize: d => d.toLowerCase().replace(/\/$/, '') })
    r.add('/p/alu')
    r.add('/P/ALU/')
    expect(r.dirs).toEqual(['/P/ALU/'])
  })

  it('keeps at most `limit` folders', () => {
    const r = make({ limit: 2 })
    r.add('/p/alu')
    r.add('/p/cpu')
    r.add('/p/regfile')
    expect(r.dirs).toEqual(['/p/regfile', '/p/cpu'])
  })

  it('persists across instances', () => {
    make().add('/p/alu')
    expect(
      make()
        .list()
        .map(e => e.path)
    ).toEqual(['/p/alu'])
  })

  it('removes one folder and clears all', () => {
    const r = make()
    r.add('/p/alu')
    r.add('/p/cpu')
    r.remove('/p/alu')
    expect(r.dirs).toEqual(['/p/cpu'])
    r.clear()
    expect(make().dirs).toEqual([])
  })

  it('hides folders that no longer exist but remembers them', () => {
    const r = make()
    r.add('/p/alu')
    r.add('/p/cpu')
    fs.existing.delete('/p/alu')
    expect(r.list().map(e => e.path)).toEqual(['/p/cpu'])
    fs.existing.add('/p/alu')
    expect(r.list().map(e => e.path)).toEqual(['/p/cpu', '/p/alu'])
  })

  it('ignores a corrupt or non-array store', () => {
    fs.files[STORE] = '{not json'
    expect(make().dirs).toEqual([])
    fs.files[STORE] = '{"a":1}'
    expect(make().dirs).toEqual([])
  })

  it('ignores empty or non-string folders', () => {
    const r = make()
    r.add('')
    r.add(null)
    expect(r.dirs).toEqual([])
  })

  it('shows the home folder as ~ in display paths', () => {
    const r = make()
    expect(r.displayPath('/home/me/cs315/alu')).toBe('~/cs315/alu')
    expect(r.displayPath('/home/me')).toBe('~')
    expect(r.displayPath('/home/meg/alu')).toBe('/home/meg/alu')
    expect(r.displayPath('/p/alu')).toBe('/p/alu')
  })
})
