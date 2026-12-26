import * as v8 from 'v8'
import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it } from 'vitest'
import { youngGcCount } from './binding'
import { getGcToolsNative } from './getGcToolsNative'

describe('getGcToolsNative', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./getGcToolsNative.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(896)
  })

  it('returns the same tools at each call', () => {
    expect(getGcToolsNative()).toBe(getGcToolsNative())
  })

  it('getCyclesPerByte measures a price above 0, and only once', () => {
    const { getCyclesPerByte } = getGcToolsNative()
    const cyclesPerByte = getCyclesPerByte()
    expect(cyclesPerByte).toBeGreaterThan(0)
    expect(getCyclesPerByte()).toBe(cyclesPerByte)
  })

  it('collectYoungGeneration runs a young collection, and throws if V8 runs a full one instead', () => {
    const { collectYoungGeneration, fullGcCount } = getGcToolsNative()
    const youngGcCountBefore = youngGcCount()
    collectYoungGeneration()
    expect(youngGcCount()).toBe(youngGcCountBefore + 1)

    const fullGcCountBefore = fullGcCount()
    v8.setFlagsFromString('--gc-global')
    try {
      expect(collectYoungGeneration).toThrow(
        "[collectYoungGeneration] gc({type: 'minor'}) ran no young collection",
      )
    } finally {
      v8.setFlagsFromString('--no-gc-global')
    }
    expect(fullGcCount()).toBe(fullGcCountBefore + 1)
  })
})
