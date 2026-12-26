import { getHeapSpaceStatistics } from 'v8'
import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it } from 'vitest'
import {
  allocatedBytesSinceMark,
  bytesMark,
  gcLastCycles,
  youngGcCount,
} from './binding'
import { getGcToolsNative } from './getGcToolsNative'
import {
  measureGcCyclesPerByte,
  type MeasureGcCyclesPerByteArgs,
} from './measureGcCyclesPerByte'
import { runInRealtimePriority } from './runInRealtimePriority'

describe('measureGcCyclesPerByte', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./measureGcCyclesPerByte.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(396)
  })

  it('collections that take far more or far fewer cycles than most do not change the result', () => {
    const args = createFakeArgs(collectionIndex => {
      if (collectionIndex < 5) {
        return 1e9
      }
      return collectionIndex % 4 === 0 ? 1 : 500
    })
    // 500 cycles per 200 bytes
    expect(measureGcCyclesPerByte(args)).toBe(2.5)
  })

  it('throws the error of collectYoungGeneration', () => {
    const args: MeasureGcCyclesPerByteArgs = {
      ...createFakeArgs(() => 500),
      collectYoungGeneration: () => {
        throw new Error('no young collection')
      },
    }
    expect(() => measureGcCyclesPerByte(args)).toThrow('no young collection')
  })

  it('is about the price that a loop pays at the full size of the young generation, whatever its size is before', () => {
    const { collectYoungGeneration } = getGcToolsNative()
    const args: MeasureGcCyclesPerByteArgs = {
      collectYoungGeneration,
      bytesMark,
      allocatedBytesSinceMark,
      gcLastCycles,
      youngGcCount,
    }
    runInRealtimePriority(() => {
      // V8 shrinks the young generation to 1 MB when a program has created fewer than 1000 bytes per millisecond over
      // the last 10 collections
      const pause = new Int32Array(new SharedArrayBuffer(4))
      for (let i = 0; i < 20; i++) {
        Atomics.wait(pause, 0, 0, 1)
        collectYoungGeneration()
      }
      expect(getYoungGenerationSize()).toBeLessThan(2 * MB)

      const cyclesPerByte = measureGcCyclesPerByte(args)
      const loop = measureLoop()
      expect(loop.bytesPerCollection).toBeGreaterThan(8 * MB)
      // Other programs of the computer change the price while the test runs, by up to 2.3 times by measurement
      expect(cyclesPerByte / loop.cyclesPerByte).toBeGreaterThan(1 / 4)
      expect(cyclesPerByte / loop.cyclesPerByte).toBeLessThan(4)
    })
  })
})

// A fake of V8. Before each call of youngGcCount it creates 100 bytes, and before every third call it runs a collection,
// so 200 bytes lie between the mark and the end of a collection
function createFakeArgs(
  getCycles: (collectionIndex: number) => number,
): MeasureGcCyclesPerByteArgs {
  let callsCount = 0
  let callsCountMarked = 0
  function getCollectionsCount(): number {
    return Math.floor(callsCount / 3)
  }
  return {
    collectYoungGeneration: () => {},
    bytesMark: () => {
      callsCountMarked = callsCount
    },
    allocatedBytesSinceMark: () => (callsCount - callsCountMarked) * 100,
    gcLastCycles: () => getCycles(getCollectionsCount() - 1),
    youngGcCount: () => {
      callsCount++
      return getCollectionsCount()
    },
  }
}

const MB = 1024 * 1024
// Holds the created objects, because V8 can leave out the creation of an object that nothing uses
const sink: { value: unknown } = { value: null }

// The bytes of new objects after which V8 starts a young collection
function getYoungGenerationSize(): number {
  const space = getHeapSpaceStatistics().find(
    o => o.space_name === 'new_space',
  )!
  return space.space_used_size + space.space_available_size
}

// Measures the collections that V8 starts in a loop, which creates objects without a pause and keeps only the last ones
function measureLoop(): { cyclesPerByte: number; bytesPerCollection: number } {
  const collectionsCount = 40
  let cycles = 0
  bytesMark()
  for (let i = 0; i < collectionsCount; i++) {
    const collectionsCountBefore = youngGcCount()
    while (youngGcCount() === collectionsCountBefore) {
      const items: unknown[] = []
      for (let k = 0; k < 100; k++) {
        items.push({ value: k })
      }
      sink.value = items
    }
    cycles += gcLastCycles()
  }
  const bytes = allocatedBytesSinceMark()
  return {
    cyclesPerByte: cycles / bytes,
    bytesPerCollection: bytes / collectionsCount,
  }
}
