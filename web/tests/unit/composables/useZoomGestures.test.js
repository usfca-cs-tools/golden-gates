import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useZoomGestures, wheelZoomFactor, zoomShortcutAction } from '@/composables/useZoomGestures'

describe('wheelZoomFactor', () => {
  it('pinching out (negative deltaY) zooms in, pinching in zooms out', () => {
    expect(wheelZoomFactor({ deltaY: -5, deltaMode: 0 })).toBeGreaterThan(1)
    expect(wheelZoomFactor({ deltaY: 5, deltaMode: 0 })).toBeLessThan(1)
  })

  it('small trackpad deltas give small, smooth changes', () => {
    const f = wheelZoomFactor({ deltaY: -2, deltaMode: 0 })
    expect(f).toBeGreaterThan(1)
    expect(f).toBeLessThan(1.03)
  })

  it('caps a mouse-wheel notch to about one button step', () => {
    const notch = wheelZoomFactor({ deltaY: -100, deltaMode: 0 })
    expect(notch).toBeCloseTo(wheelZoomFactor({ deltaY: -1000, deltaMode: 0 }))
    expect(notch).toBeLessThan(1.3)
  })

  it('treats line-mode deltas (Firefox) as pixels', () => {
    expect(wheelZoomFactor({ deltaY: 1, deltaMode: 1 })).toBeCloseTo(
      wheelZoomFactor({ deltaY: 16, deltaMode: 0 })
    )
  })
})

describe('zoomShortcutAction', () => {
  const key = (code, mods = {}) => ({ code, ctrlKey: false, metaKey: false, ...mods })

  it('maps Cmd/Ctrl + = - 0 and Shift+0', () => {
    expect(zoomShortcutAction(key('Equal', { metaKey: true }))).toBe('in')
    expect(zoomShortcutAction(key('Equal', { ctrlKey: true, shiftKey: true }))).toBe('in') // Ctrl +
    expect(zoomShortcutAction(key('Minus', { ctrlKey: true }))).toBe('out')
    expect(zoomShortcutAction(key('Digit0', { metaKey: true }))).toBe('reset')
    expect(zoomShortcutAction(key('Digit0', { metaKey: true, shiftKey: true }))).toBe('fit')
    expect(zoomShortcutAction(key('NumpadAdd', { ctrlKey: true }))).toBe('in')
  })

  it('ignores keys without Cmd/Ctrl, with Alt, or unrelated keys', () => {
    expect(zoomShortcutAction(key('Equal'))).toBeNull()
    expect(zoomShortcutAction(key('Minus', { metaKey: true, altKey: true }))).toBeNull()
    expect(zoomShortcutAction(key('KeyS', { metaKey: true }))).toBeNull()
  })
})

describe('useZoomGestures', () => {
  let el
  let zoomBy
  let frames
  let wrapper

  // Run queued animation frames (the composable coalesces zooms to one per frame).
  const runFrames = () => {
    const pending = frames
    frames = []
    pending.forEach(fn => fn())
  }

  beforeEach(() => {
    el = document.createElement('div')
    el.scrollLeft = 0
    el.scrollTop = 0
    document.body.appendChild(el)
    zoomBy = vi.fn()
    frames = []
    const Host = defineComponent({
      setup() {
        useZoomGestures({ target: ref(el), zoomBy, schedule: fn => frames.push(fn) })
        return () => h('div')
      }
    })
    wrapper = mount(Host)
  })

  afterEach(() => {
    wrapper.unmount()
    el.remove()
  })

  const wheel = init => {
    const event = new WheelEvent('wheel', { cancelable: true, deltaMode: 0, ...init })
    el.dispatchEvent(event)
    return event
  }

  it('zooms on a trackpad pinch (ctrl + wheel), anchored at the pointer', () => {
    const event = wheel({ deltaY: -10, ctrlKey: true, clientX: 120, clientY: 80 })
    expect(event.defaultPrevented).toBe(true)
    runFrames()
    expect(zoomBy).toHaveBeenCalledTimes(1)
    const [factor, anchor] = zoomBy.mock.calls[0]
    expect(factor).toBeGreaterThan(1)
    expect(anchor).toEqual({ clientX: 120, clientY: 80 })
  })

  it('zooms on Cmd + wheel', () => {
    wheel({ deltaY: 10, metaKey: true })
    runFrames()
    expect(zoomBy.mock.calls[0][0]).toBeLessThan(1)
  })

  it('leaves plain scrolling alone', () => {
    const event = wheel({ deltaY: 40 })
    expect(event.defaultPrevented).toBe(false)
    runFrames()
    expect(zoomBy).not.toHaveBeenCalled()
  })

  it('coalesces a burst of pinch events into one zoom per frame', () => {
    wheel({ deltaY: -4, ctrlKey: true, clientX: 1, clientY: 1 })
    wheel({ deltaY: -4, ctrlKey: true, clientX: 2, clientY: 2 })
    wheel({ deltaY: 4, ctrlKey: true, clientX: 3, clientY: 3 })
    expect(frames).toHaveLength(1)
    runFrames()
    expect(zoomBy).toHaveBeenCalledTimes(1)
    const [factor, anchor] = zoomBy.mock.calls[0]
    expect(factor).toBeCloseTo(wheelZoomFactor({ deltaY: -4, deltaMode: 0 }))
    expect(anchor).toEqual({ clientX: 3, clientY: 3 })
  })

  it('handles Safari gesture events by scale ratio', () => {
    const gesture = (type, scale) => {
      const event = new Event(type, { cancelable: true })
      Object.assign(event, { scale, clientX: 50, clientY: 60 })
      el.dispatchEvent(event)
      return event
    }
    expect(gesture('gesturestart', 1).defaultPrevented).toBe(true)
    gesture('gesturechange', 1.5)
    runFrames()
    gesture('gesturechange', 3)
    runFrames()
    expect(zoomBy.mock.calls[0][0]).toBeCloseTo(1.5)
    expect(zoomBy.mock.calls[1][0]).toBeCloseTo(2)
    expect(zoomBy.mock.calls[1][1]).toEqual({ clientX: 50, clientY: 60 })
  })

  describe('touchscreen', () => {
    const touchEvent = (type, points) => {
      const event = new Event(type, { cancelable: true })
      event.touches = points.map(([clientX, clientY]) => ({ clientX, clientY }))
      el.dispatchEvent(event)
      return event
    }

    it('two-finger pinch zooms about the fingers’ midpoint', () => {
      expect(
        touchEvent('touchstart', [
          [100, 100],
          [200, 100]
        ]).defaultPrevented
      ).toBe(true)
      touchEvent('touchmove', [
        [50, 100],
        [250, 100]
      ])
      runFrames()
      expect(zoomBy).toHaveBeenCalledWith(2, { clientX: 150, clientY: 100 })
    })

    it('two-finger drag scrolls the canvas with the fingers', () => {
      el.scrollLeft = 500
      el.scrollTop = 500
      touchEvent('touchstart', [
        [100, 100],
        [200, 100]
      ])
      touchEvent('touchmove', [
        [130, 120],
        [230, 120]
      ])
      expect(el.scrollLeft).toBe(470)
      expect(el.scrollTop).toBe(480)
      runFrames()
      expect(zoomBy).not.toHaveBeenCalled() // same finger spacing: no zoom
    })

    it('ignores single-finger touches (native scrolling)', () => {
      const event = touchEvent('touchstart', [[100, 100]])
      expect(event.defaultPrevented).toBe(false)
      touchEvent('touchmove', [[150, 150]])
      runFrames()
      expect(zoomBy).not.toHaveBeenCalled()
    })

    it('stops when a finger lifts', () => {
      touchEvent('touchstart', [
        [100, 100],
        [200, 100]
      ])
      touchEvent('touchend', [[100, 100]])
      touchEvent('touchmove', [
        [50, 100],
        [250, 100]
      ])
      runFrames()
      expect(zoomBy).not.toHaveBeenCalled()
    })
  })

  it('removes its listeners on unmount', () => {
    wrapper.unmount()
    wheel({ deltaY: -10, ctrlKey: true })
    runFrames()
    expect(zoomBy).not.toHaveBeenCalled()
    wrapper = mount(defineComponent({ render: () => h('div') }))
  })

  describe('keyboard shortcuts (browser build)', () => {
    const press = init => {
      const event = new KeyboardEvent('keydown', { cancelable: true, ...init })
      window.dispatchEvent(event)
      return event
    }

    it('are off unless onShortcut is given', () => {
      expect(press({ code: 'Equal', metaKey: true }).defaultPrevented).toBe(false)
    })

    it('call onShortcut and stop the browser zooming the page', () => {
      const onShortcut = vi.fn()
      const Host = defineComponent({
        setup() {
          useZoomGestures({ target: ref(el), zoomBy, onShortcut, schedule: fn => frames.push(fn) })
          return () => h('div')
        }
      })
      const w = mount(Host)
      const event = press({ code: 'Digit0', ctrlKey: true, shiftKey: true })
      expect(event.defaultPrevented).toBe(true)
      expect(onShortcut).toHaveBeenCalledWith('fit')
      press({ code: 'KeyA', ctrlKey: true })
      expect(onShortcut).toHaveBeenCalledTimes(1)
      w.unmount()
      press({ code: 'Equal', ctrlKey: true })
      expect(onShortcut).toHaveBeenCalledTimes(1)
    })
  })
})
