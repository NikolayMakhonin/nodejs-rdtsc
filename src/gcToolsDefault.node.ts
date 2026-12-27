import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it, vi } from 'vitest'
import {
  getGcToolsDefault,
  isGcToolsSupported,
  setGcToolsDefault,
} from './gcToolsDefault'
import type { GcTools } from './types'

describe('gcToolsDefault', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./gcToolsDefault.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(172)
  })

  it('isGcToolsSupported only tells whether setGcToolsDefault has set a function, which getGcToolsDefault calls each time', () => {
    expect(isGcToolsSupported()).toBe(false)
    expect(getGcToolsDefault()).toBeNull()

    const gcTools = {} as GcTools
    const getGcTools = vi.fn(() => gcTools)
    setGcToolsDefault(getGcTools)
    expect(isGcToolsSupported()).toBe(true)
    expect(getGcTools).not.toHaveBeenCalled()

    expect(getGcToolsDefault()).toBe(gcTools)
    expect(getGcToolsDefault()).toBe(gcTools)
    expect(getGcTools).toHaveBeenCalledTimes(2)
  })
})
