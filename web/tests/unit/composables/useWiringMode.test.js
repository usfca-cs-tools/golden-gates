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
