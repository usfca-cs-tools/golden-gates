import { describe, it, expect } from 'vitest'
import { componentRegistry } from '@/utils/componentRegistry'

// Issue #149: the number output is "num" (was "inum"). These names are saved in each .ggc's
// ports and become the engine's port names (output("num")), so they must match plexers.py.
describe('priority encoder port names', () => {
  it('names its outputs num and any', () => {
    const { outputs } = componentRegistry['priorityEncoder'].getConnections({ selectorBits: 2 })
    expect(outputs.map(o => o.name)).toEqual(['num', 'any'])
  })
})
