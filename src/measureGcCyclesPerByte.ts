import type { GcTools } from './types'

export type MeasureGcCyclesPerByteArgs = Pick<
  GcTools,
  'collectYoungGeneration' | 'bytesMark' | 'allocatedBytesSinceMark'
> & {
  /** Runs a full garbage collection */
  collectAllGenerations: () => void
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
  collectAllGenerations,
  bytesMark,
  allocatedBytesSinceMark,
  gcLastCycles,
  youngGcCount,
}: MeasureGcCyclesPerByteArgs): number {
  growYoungGeneration(collectYoungGeneration)
  // V8 can be in the middle of marking its old objects, the first part of a full collection. During the marking, a young
  // collection takes 2 to 6 times as long, by measurement. V8 also counts all objects as alive that the loop below
  // stores in sink during it. Then it creates the later ones in the old generation, which made the price up to 1.9
  // times as high. This full collection ends the marking, and V8 begins no new one until the old generation has grown
  collectAllGenerations()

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

// Brings the young generation to its full size. V8 doubles it when more bytes have survived its collections than it
// holds, so arrays that stay alive lead there step by step. V8 does not grow it while a program creates less than 1000
// bytes per millisecond. After a wait of a minute, this held for the first 10 of these collections in Node.js 22, by
// measurement
// see: https://github.com/nodejs/node/blob/v26.15.1/deps/v8/src/heap/heap.cc#L3757-L3836
function growYoungGeneration(collectYoungGeneration: () => void): void {
  for (let i = 0; i < LIVE_ARRAYS_COUNT; i++) {
    // Not small objects: when they always survive, V8 creates the later ones in the old generation, where they do not
    // count as survived
    const elements: unknown[] = []
    elements.length = LIVE_ARRAY_LENGTH
    sink.value = elements
    // It counts the array as survived. With some flags, such as --gc-global, V8 runs no young collections, and the loop
    // of the measurement would never end. This call throws then
    collectYoungGeneration()
  }
}

// The objects come in an array, because V8 can decide to create them in the old generation. Then the memory of the
// arrays still fills the young one, and the loop of the measurement ends. With single objects it hung, by measurement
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
// From 1 MB to the full size, at most 22 arrays were needed, in Node.js 24 after a wait of a minute, by measurement
const LIVE_ARRAYS_COUNT = 30
// 4 MB
const LIVE_ARRAY_LENGTH = 500_000
// The objects of one call are alive together, and a collection copies what is alive. So there are few of them: with
// 1000, the collections took a third more cycles, by measurement
const GARBAGE_OBJECTS_COUNT = 100
// Holds the created objects, because V8 can leave out the creation of an object that nothing uses
const sink: { value: unknown } = { value: null }
