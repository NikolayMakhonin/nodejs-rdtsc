import * as v8 from 'v8'
import type { GcTools } from './types'

export type MeasureGcCyclesPerByteArgs = Pick<
  GcTools,
  'collectYoungGeneration' | 'bytesMark' | 'allocatedBytesSinceMark'
> & {
  /** Cycles of the last garbage collection */
  gcLastCycles: () => number
  /** Number of young garbage collections so far */
  youngGcCount: () => number
}

/**
 * Measures the cycles that young garbage collections take per byte of new objects when the young generation has its
 * full size, by default 16 MB in Node.js 22, 64 MB in Node.js 24, and 32 MB in Node.js 26. V8 grows it to this size
 * within seconds in a program that creates many objects and keeps some of them for a while. Until then V8 collects more
 * often, so a byte costs more, by measurement 2 to 25 times as much at the smallest size, 1 MB. The result does not
 * depend on the size at the time of the call. It leaves out the copying of objects that stay alive, because that
 * depends on the program. The measurement takes some tenths of a second
 */
export function measureGcCyclesPerByte({
  collectYoungGeneration,
  bytesMark,
  allocatedBytesSinceMark,
  gcLastCycles,
  youngGcCount,
}: MeasureGcCyclesPerByteArgs): number {
  growYoungGeneration(collectYoungGeneration)

  const values: number[] = []
  for (let i = 0; i < COLLECTIONS_COUNT; i++) {
    const collectionsCountBefore = youngGcCount()
    bytesMark()
    // V8 starts this collection itself, as in a program. A collection that is forced right after another one takes
    // less than half of the cycles, by measurement
    while (youngGcCount() === collectionsCountBefore) {
      sink.value = createObjects(GARBAGE_OBJECTS_COUNT)
    }
    values.push(gcLastCycles() / allocatedBytesSinceMark())
  }
  // The median, because other programs of the computer make single collections cost up to twice as much, by measurement
  values.sort((a, b) => (a > b ? 1 : a < b ? -1 : 0))
  // eslint-disable-next-line no-magic-numbers -- It takes the middle of the sorted values
  return values[COLLECTIONS_COUNT / 2]
}

// Brings the young generation to its full size. V8 makes it larger when more bytes have survived its collections than it
// holds, so objects that all stay alive lead there
// see: https://github.com/nodejs/node/blob/v26.15.1/deps/v8/src/heap/heap.cc#L3757-L3836
function growYoungGeneration(collectYoungGeneration: () => void): void {
  // V8 multiplies the size by this factor. With 2, its default, a million live objects led to only half of the full size
  // in most runs of Node.js 24 and 26, by measurement
  v8.setFlagsFromString('--semi-space-growth-factor=1000')
  try {
    sink.value = createObjects(LIVE_OBJECTS_COUNT)
    // Both collections count the live objects as survived. With some flags, such as --gc-global, V8 runs no young
    // collections, and the loop of the measurement would never end. These calls throw then
    collectYoungGeneration()
    collectYoungGeneration()
  } finally {
    v8.setFlagsFromString('--semi-space-growth-factor=2')
  }
}

function createObjects(count: number): unknown[] {
  const objects: unknown[] = []
  for (let i = 0; i < count; i++) {
    objects.push({ value: i })
  }
  return objects
}

// In 30 measurements each, the medians of 10 collections deviated by 8 percent in Node.js 24 and by 12 percent in
// Node.js 26. The medians of 40, which take three times as long, deviated by 7 and 10 percent
const COLLECTIONS_COUNT = 10
// 32 MB. Two collections count them twice, as 64 MB. The young generation grows if this is more than it holds, and below
// its full size it holds at most 32 MB, in Node.js 24
const LIVE_OBJECTS_COUNT = 1_000_000
// The objects of one call are alive together, and a collection copies what is alive. So there are few of them: with
// 1000, the collections took a third more cycles, by measurement
const GARBAGE_OBJECTS_COUNT = 100
// Holds the created objects, because V8 can leave out the creation of an object that nothing uses
const sink: { value: unknown } = { value: null }
