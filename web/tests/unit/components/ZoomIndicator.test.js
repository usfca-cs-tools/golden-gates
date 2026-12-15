import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import ZoomIndicator from '@/components/ZoomIndicator.vue'

describe('ZoomIndicator', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const mountIndicator = props =>
    mount(ZoomIndicator, {
      props: { zoom: 1, pulse: 0, ...props },
      global: { stubs: { transition: false } }
    })

  it('is hidden until the user zooms', () => {
    expect(mountIndicator().find('.zoom-indicator').exists()).toBe(false)
  })

  it('appears with the zoom % when zooming, and hides once zooming stops', async () => {
    const w = mountIndicator()
    await w.setProps({ zoom: 1.5625, pulse: 1 })
    expect(w.find('.zoom-indicator').text()).toBe('156%')

    // Continued zooming keeps it up...
    vi.advanceTimersByTime(800)
    await w.setProps({ zoom: 2, pulse: 2 })
    vi.advanceTimersByTime(800)
    await w.vm.$nextTick()
    expect(w.find('.zoom-indicator').text()).toBe('200%')

    // ...and it goes away a moment after the last zoom.
    vi.advanceTimersByTime(300)
    await w.vm.$nextTick()
    expect(w.find('.zoom-indicator').exists()).toBe(false)
  })
})
