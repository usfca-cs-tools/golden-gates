import { describe, it, expect } from 'vitest'
import { contentBounds } from '@/utils/contentBounds'

const getDimensions = c => ({ width: c.w, height: c.h })

describe('contentBounds', () => {
  it('is null for an empty circuit', () => {
    expect(contentBounds({ gridSize: 15, getDimensions })).toBeNull()
  })

  it('covers components (with their size), wire points and junctions, in pixels', () => {
    const bounds = contentBounds({
      components: [
        { x: 2, y: 3, w: 60, h: 30 },
        { x: 10, y: 1, w: 30, h: 30 }
      ],
      wires: [
        {
          points: [
            { x: 0, y: 5 },
            { x: 4, y: 12 }
          ]
        }
      ],
      wireJunctions: [{ pos: { x: 20, y: 6 } }, {}],
      gridSize: 15,
      getDimensions
    })
    expect(bounds).toEqual({ minX: 0, minY: 15, maxX: 300, maxY: 180 })
  })
})
