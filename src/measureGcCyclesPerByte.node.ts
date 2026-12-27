import * as v8 from 'v8'
import * as vm from 'vm'
import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from './-test/calcMinifiedSize'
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
    ).toBeLessThanOrEqual(561)
  })

  it('collections that take far more or far fewer cycles than most do not change the result', () => {
    const args = createFakeArgs(
      collectionIndex => [1e9, 1, 500, 500, 500][collectionIndex % 5],
    )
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

  it(
    'brings the young generation to its full size, whatever its size is before',
    { timeout: 30000 },
    () => {
      const args = createNativeArgs()
      // With live objects alone, V8 reaches the full size by chance, in Node.js 24 in 2 of 6 runs by measurement. So a
      // single run could miss the loss of the growth
      for (let i = 0; i < 2; i++) {
        shrinkYoungGeneration(args)
        expect(getYoungGenerationSize()).toBeLessThan(2 * MB)
        measureGcCyclesPerByte(args)
        const size = getYoungGenerationSize()
        // The size was the full one if it stays the same
        growYoungGeneration(args)
        expect(getYoungGenerationSize() / size).toBeCloseTo(1, 1)
      }
    },
  )

  it('is about the price that a loop pays at the full size of the young generation', () => {
    const args = createNativeArgs()
    runInRealtimePriority(() => {
      // Other programs of the computer change the price while the test runs, by up to 2.3 times by measurement
      const ratio = measureGcCyclesPerByte(args) / measureLoopCyclesPerByte()
      expect(ratio).toBeGreaterThan(1 / 4)
      expect(ratio).toBeLessThan(4)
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

function createNativeArgs(): MeasureGcCyclesPerByteArgs {
  return {
    collectYoungGeneration: getGcToolsNative().collectYoungGeneration,
    bytesMark,
    allocatedBytesSinceMark,
    gcLastCycles,
    youngGcCount,
  }
}

const MB = 1024 * 1024
// Holds the created objects, because V8 can leave out the creation of an object that nothing uses
const sink: { value: unknown } = { value: null }

// Shrinks the young generation to its smallest size, 1 MB, by the collection that V8 runs when the memory is short. V8
// grows it again when more bytes than its size have survived since the last growth, also bytes of the tests before. So a
// young collection lets it grow by them first, and after the second shrink this count is below 1 MB
function shrinkYoungGeneration({
  collectYoungGeneration,
}: MeasureGcCyclesPerByteArgs): void {
  const gc = vm.runInNewContext('gc') as NodeJS.GCFunction
  gc({ type: 'major', flavor: 'last-resort' })
  collectYoungGeneration()
  gc({ type: 'major', flavor: 'last-resort' })
}

// Grows the young generation to its full size, unless it has it already. With this flag, V8 does it in one step. Two
// collections count the objects as 64 MB that have survived. This is more than the young generation holds below its full
// size, at most 32 MB in Node.js 24
function growYoungGeneration({
  collectYoungGeneration,
}: MeasureGcCyclesPerByteArgs): void {
  v8.setFlagsFromString('--semi-space-growth-factor=1000')
  sink.value = createObjects(1_000_000)
  collectYoungGeneration()
  collectYoungGeneration()
  v8.setFlagsFromString('--semi-space-growth-factor=2')
}

// The bytes of new objects after which V8 starts a young collection
function getYoungGenerationSize(): number {
  const space = v8
    .getHeapSpaceStatistics()
    .find(o => o.space_name === 'new_space')!
  return space.space_used_size + space.space_available_size
}

// Measures the cycles per byte of the collections that V8 starts in a loop, which creates objects without a pause and
// keeps only the last ones
function measureLoopCyclesPerByte(): number {
  const collectionsCount = 40
  let cycles = 0
  bytesMark()
  for (let i = 0; i < collectionsCount; i++) {
    const collectionsCountBefore = youngGcCount()
    while (youngGcCount() === collectionsCountBefore) {
      sink.value = createObjects(100)
    }
    cycles += gcLastCycles()
  }
  return cycles / allocatedBytesSinceMark()
}

function createObjects(count: number): unknown[] {
  const objects: unknown[] = []
  for (let i = 0; i < count; i++) {
    objects.push({ value: i })
  }
  return objects
}
