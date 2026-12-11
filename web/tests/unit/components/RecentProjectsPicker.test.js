import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import RecentProjectsPicker from '@/components/RecentProjectsPicker.vue'

const projects = [
  { path: '/Users/me/cs315/alu', name: 'alu', displayPath: '~/cs315/alu' },
  { path: '/Users/me/cs315/cpu', name: 'cpu', displayPath: '~/cs315/cpu' },
  { path: '/Users/me/cs221/regfile', name: 'regfile', displayPath: '~/cs221/regfile' }
]

let api

beforeEach(() => {
  let list = [...projects]
  api = {
    listRecentProjects: vi.fn(async () => list),
    removeRecentProject: vi.fn(async dir => (list = list.filter(p => p.path !== dir))),
    clearRecentProjects: vi.fn(async () => (list = [])),
    openProjectInNewWindow: vi.fn(async () => true)
  }
  window.electronAPI = api
})

afterEach(() => {
  delete window.electronAPI
})

async function mountPicker(props = {}) {
  const w = mount(RecentProjectsPicker, {
    props: { visible: true, currentProjectDir: '', ...props },
    global: { mocks: { $t: k => k } }
  })
  await flushPromises()
  return w
}

const names = w => w.findAll('.recent-name').map(n => n.text())
const press = (w, key, opts = {}) => w.find('.recent-picker').trigger('keydown', { key, ...opts })

describe('RecentProjectsPicker', () => {
  it('lists recent folders with name and ~ path, most recent first', async () => {
    const w = await mountPicker()
    expect(names(w)).toEqual(['alu', 'cpu', 'regfile'])
    expect(w.findAll('.recent-path')[0].text()).toBe('~/cs315/alu')
  })

  it('leaves out the folder already open in this window', async () => {
    const w = await mountPicker({ currentProjectDir: '/Users/me/cs315/cpu' })
    expect(names(w)).toEqual(['alu', 'regfile'])
  })

  it('filters as you type', async () => {
    const w = await mountPicker()
    await w.find('input').setValue('cs221')
    expect(names(w)).toEqual(['regfile'])
    await w.find('input').setValue('nothing')
    expect(w.find('.recent-empty').text()).toBe('recentProjects.noMatch')
  })

  it('says so when there are no recent projects', async () => {
    api.listRecentProjects.mockResolvedValue([])
    const w = await mountPicker()
    expect(w.find('.recent-empty').text()).toBe('recentProjects.empty')
  })

  it('Enter opens the selected folder in this window and closes', async () => {
    const w = await mountPicker()
    await press(w, 'ArrowDown')
    await press(w, 'Enter')
    expect(w.emitted('open')).toEqual([['/Users/me/cs315/cpu']])
    expect(w.emitted('update:visible')).toEqual([[false]])
  })

  it('arrow keys wrap around', async () => {
    const w = await mountPicker()
    await press(w, 'ArrowUp')
    await press(w, 'Enter')
    expect(w.emitted('open')).toEqual([['/Users/me/cs221/regfile']])
  })

  it('Cmd/Ctrl+Enter opens in a new window', async () => {
    const w = await mountPicker()
    await press(w, 'Enter', { metaKey: true })
    expect(api.openProjectInNewWindow).toHaveBeenCalledWith('/Users/me/cs315/alu')
    expect(w.emitted('open')).toBeUndefined()
  })

  it('clicking a row opens it', async () => {
    const w = await mountPicker()
    await w.findAll('.recent-row')[2].trigger('click')
    expect(w.emitted('open')).toEqual([['/Users/me/cs221/regfile']])
  })

  it('Escape closes without opening', async () => {
    const w = await mountPicker()
    await press(w, 'Escape')
    expect(w.emitted('update:visible')).toEqual([[false]])
    expect(w.emitted('open')).toBeUndefined()
  })

  it('× removes a folder from the list without opening it', async () => {
    const w = await mountPicker()
    await w.findAll('.recent-remove')[0].trigger('click')
    await flushPromises()
    expect(api.removeRecentProject).toHaveBeenCalledWith('/Users/me/cs315/alu')
    expect(names(w)).toEqual(['cpu', 'regfile'])
    expect(w.emitted('open')).toBeUndefined()
  })

  it('Clear Recent empties the list', async () => {
    const w = await mountPicker()
    await w.find('.recent-clear').trigger('click')
    await flushPromises()
    expect(names(w)).toEqual([])
    expect(w.find('.recent-clear').exists()).toBe(false)
  })

  it('renders nothing while hidden', async () => {
    const w = await mountPicker({ visible: false })
    expect(w.find('.recent-picker').exists()).toBe(false)
  })
})
