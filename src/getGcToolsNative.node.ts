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
    ).toBeLessThanOrEqual(923)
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

  it('collectYoungGeneration runs one young collection, also where V8 answers a request with a full one', () => {
    const { collectYoungGeneration } = getGcToolsNative()
    const sink: { value: unknown } = { value: null }
    for (let i = 0; i < 300; i++) {
      // Two young collections move the array to the old generation, where only a full collection frees it. So the
      // arrays pile up, and V8 has to run full collections. It ran 6 to 8 of them in place of a requested young one in
      // Node.js 22, and 60 to 75 in Node.js 26, by measurement
      sink.value = new Uint8Array(8 * 1024 * 1024)
      const youngGcCountBefore = youngGcCount()
      collectYoungGeneration()
      collectYoungGeneration()
      expect(youngGcCount()).toBe(youngGcCountBefore + 2)
    }
  })

  it('collectYoungGeneration throws if V8 runs only full collections', () => {
    const { collectYoungGeneration, fullGcCount } = getGcToolsNative()
    const fullGcCountBefore = fullGcCount()
    v8.setFlagsFromString('--gc-global')
    try {
      expect(collectYoungGeneration).toThrow(
        "[collectYoungGeneration] gc({type: 'minor'}) ran no young collection",
      )
    } finally {
      v8.setFlagsFromString('--no-gc-global')
    }
    // One for each of its two requests
    expect(fullGcCount()).toBe(fullGcCountBefore + 2)
  })
})
