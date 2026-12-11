import { describe, it, expect, vi } from 'vitest'
import { useRecentProjects, filterRecentProjects } from '@/composables/useRecentProjects'

const projects = [
  { path: '/Users/me/cs315/alu', name: 'alu', displayPath: '~/cs315/alu' },
  {
    path: '/Users/me/cs315/single-cycle-cpu',
    name: 'single-cycle-cpu',
    displayPath: '~/cs315/single-cycle-cpu'
  },
  { path: '/Users/me/cs221/regfile', name: 'regfile', displayPath: '~/cs221/regfile' }
]

describe('filterRecentProjects', () => {
  it('returns everything for an empty query', () => {
    expect(filterRecentProjects(projects, '')).toBe(projects)
    expect(filterRecentProjects(projects, '   ')).toBe(projects)
  })

  it('matches the folder name case-insensitively', () => {
    expect(filterRecentProjects(projects, 'CPU').map(p => p.name)).toEqual(['single-cycle-cpu'])
  })

  it('matches the path too', () => {
    expect(filterRecentProjects(projects, 'cs315').map(p => p.name)).toEqual([
      'alu',
      'single-cycle-cpu'
    ])
  })

  it('requires every term to match, keeping recency order', () => {
    expect(filterRecentProjects(projects, 'cs315 alu').map(p => p.name)).toEqual(['alu'])
    expect(filterRecentProjects(projects, 'cs221 alu')).toEqual([])
  })
})

describe('useRecentProjects', () => {
  const makeApi = () => ({
    listRecentProjects: vi.fn().mockResolvedValue(projects),
    removeRecentProject: vi.fn().mockResolvedValue(projects.slice(1)),
    clearRecentProjects: vi.fn().mockResolvedValue([]),
    openProjectInNewWindow: vi.fn().mockResolvedValue(true)
  })

  it('loads, removes and clears through the main-process API', async () => {
    const api = makeApi()
    const recent = useRecentProjects(api)
    expect(recent.isAvailable).toBe(true)

    await recent.refresh()
    expect(recent.projects.value).toEqual(projects)

    await recent.remove('/Users/me/cs315/alu')
    expect(api.removeRecentProject).toHaveBeenCalledWith('/Users/me/cs315/alu')
    expect(recent.projects.value).toEqual(projects.slice(1))

    await recent.clear()
    expect(recent.projects.value).toEqual([])
  })

  it('opens a folder in a new window', () => {
    const api = makeApi()
    useRecentProjects(api).openInNewWindow('/Users/me/cs315/alu')
    expect(api.openProjectInNewWindow).toHaveBeenCalledWith('/Users/me/cs315/alu')
  })

  it('is empty and inert in the browser', async () => {
    const recent = useRecentProjects(null)
    expect(recent.isAvailable).toBe(false)
    await recent.refresh()
    await recent.remove('/x')
    await recent.clear()
    expect(recent.projects.value).toEqual([])
  })
})
