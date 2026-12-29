import { describe, it, expect, beforeEach, vi } from 'vitest'

// The preference is a module-level ref (shared app-wide), so each test re-imports a fresh module.
async function freshModule() {
  vi.resetModules()
  return import('@/composables/useWiringMode')
}

describe('useWiringMode', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('defaults to Golden Gates wiring', async () => {
    const { useWiringMode } = await freshModule()
    const { wiringMode, isDigitalWiring } = useWiringMode()
    expect(wiringMode.value).toBe('goldengates')
    expect(isDigitalWiring.value).toBe(false)
  })

  it('persists the Digital choice to localStorage', async () => {
    const { useWiringMode } = await freshModule()
    useWiringMode().setWiringMode('digital')
    expect(localStorage.getItem('gg.wiringMode')).toBe('digital')

    const reloaded = await freshModule()
    expect(reloaded.useWiringMode().isDigitalWiring.value).toBe(true)
  })

  it('treats an unknown stored value as the default', async () => {
    localStorage.setItem('gg.wiringMode', 'logisim')
    const { useWiringMode } = await freshModule()
    expect(useWiringMode().wiringMode.value).toBe('goldengates')
  })

  it('ignores an unknown mode passed to setWiringMode', async () => {
    const { useWiringMode } = await freshModule()
    const { wiringMode, setWiringMode } = useWiringMode()
    setWiringMode('bogus')
    expect(wiringMode.value).toBe('goldengates')
  })

  it('toggles between the two modes, shared across callers', async () => {
    const { useWiringMode } = await freshModule()
    const a = useWiringMode()
    const b = useWiringMode()
    a.toggleWiringMode()
    expect(b.wiringMode.value).toBe('digital')
    b.toggleWiringMode()
    expect(a.wiringMode.value).toBe('goldengates')
  })
})

describe('connectWiringModeMenu (Edit > Toggle Legacy Wiring)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  function fakeApi() {
    const api = { states: [], toggle: null }
    api.onMenuToggleLegacyWiring = cb => (api.toggle = cb)
    api.setLegacyWiringState = on => api.states.push(on)
    return api
  }

  it('reports Off at start, the Golden Gates default', async () => {
    const { connectWiringModeMenu } = await freshModule()
    const api = fakeApi()
    connectWiringModeMenu(api)
    expect(api.states).toEqual([false])
  })

  it('reports On at start when Legacy wiring was left on', async () => {
    localStorage.setItem('gg.wiringMode', 'digital')
    const { connectWiringModeMenu } = await freshModule()
    const api = fakeApi()
    connectWiringModeMenu(api)
    expect(api.states).toEqual([true])
  })

  it('each menu click flips the mode and reports the new state', async () => {
    const { connectWiringModeMenu, useWiringMode } = await freshModule()
    const api = fakeApi()
    connectWiringModeMenu(api)
    api.toggle()
    await Promise.resolve()
    expect(useWiringMode().isDigitalWiring.value).toBe(true)
    expect(localStorage.getItem('gg.wiringMode')).toBe('digital')
    api.toggle()
    await Promise.resolve()
    expect(useWiringMode().isDigitalWiring.value).toBe(false)
    expect(api.states).toEqual([false, true, false])
  })

  it('does nothing in the browser build, which has no menu bar', async () => {
    const { connectWiringModeMenu, useWiringMode } = await freshModule()
    expect(() => connectWiringModeMenu(undefined)).not.toThrow()
    expect(() => connectWiringModeMenu({})).not.toThrow()
    expect(useWiringMode().wiringMode.value).toBe('goldengates')
  })

  it('follows a change made in another window', async () => {
    const { useWiringMode } = await freshModule()
    localStorage.setItem('gg.wiringMode', 'digital')
    window.dispatchEvent(new StorageEvent('storage', { key: 'gg.wiringMode' }))
    expect(useWiringMode().isDigitalWiring.value).toBe(true)
  })
})
