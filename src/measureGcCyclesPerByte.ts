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
 * full size, 16 MB by default. V8 grows it to this size within seconds in a program that creates many objects. Until
 * then V8 collects more often, so a byte costs more. At the smallest size, 1 MB, it costs 5 to 12 times as much, by
 * measurement. The result does not depend on the size at the time of the call. It leaves out the copying of objects
 * that stay alive, because that depends on the program. The measurement takes some tenths of a second
 */
export function measureGcCyclesPerByte({
  collectYoungGeneration,
  bytesMark,
  allocatedBytesSinceMark,
  gcLastCycles,
  youngGcCount,
}: MeasureGcCyclesPerByteArgs): number {
  // With some flags, such as --gc-global, V8 runs no young collections, and the loop below would never end. This call
  // throws then
  collectYoungGeneration()

  // V8 doubles the young generation when more bytes have survived its collections than it holds. In a program that
  // creates many objects, this leads to the full size within seconds. Objects that all stay alive lead there at once
  // see: https://github.com/nodejs/node/blob/v22.22.2/deps/v8/src/heap/heap.cc#L3855-L3876
  sink.value = createObjects(LIVE_OBJECTS_COUNT)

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
  // The median, because the first of these collections still copy the live objects from above, so they take hundreds of
  // times more cycles per byte than the others
  values.sort((a, b) => (a > b ? 1 : a < b ? -1 : 0))
  // eslint-disable-next-line no-magic-numbers -- It takes the middle of the sorted values
  return values[COLLECTIONS_COUNT / 2]
}

function createObjects(count: number): unknown[] {
  const objects: unknown[] = []
  for (let i = 0; i < count; i++) {
    objects.push({ value: i })
  }
  return objects
}

// The medians of 40 collections deviated by 5 percent on a computer with a steady load, and those of 80, which take
// twice the time, by 4 percent, by measurement
const COLLECTIONS_COUNT = 40
// 32 MB. By measurement, a quarter of these objects grew the young generation from 1 MB, its smallest size, to 8 MB,
// and half of them to 16 MB, its full size by default
const LIVE_OBJECTS_COUNT = 1_000_000
// The objects of one call are alive together, and a collection copies what is alive. So there are few of them: with
// 1000, the collections took a third more cycles, by measurement
const GARBAGE_OBJECTS_COUNT = 100
// Holds the created objects, because V8 can leave out the creation of an object that nothing uses
const sink: { value: unknown } = { value: null }
