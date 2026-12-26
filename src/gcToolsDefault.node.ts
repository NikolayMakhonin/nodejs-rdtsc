import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it, vi } from 'vitest'
import { getGcToolsDefault, setGcToolsDefault } from './gcToolsDefault'
import type { GcTools } from './types'

describe('gcToolsDefault', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./gcToolsDefault.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(120)
  })

  it('getGcToolsDefault returns null, or what the function of setGcToolsDefault returns at each call', () => {
    expect(getGcToolsDefault()).toBeNull()

    const gcTools = {} as GcTools
    const getGcTools = vi.fn(() => gcTools)
    setGcToolsDefault(getGcTools)
    expect(getGcTools).not.toHaveBeenCalled()

    expect(getGcToolsDefault()).toBe(gcTools)
    expect(getGcToolsDefault()).toBe(gcTools)
    expect(getGcTools).toHaveBeenCalledTimes(2)
  })
})
