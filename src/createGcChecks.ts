import type { CalcPerformanceArgs, GcTools } from './types'
import type { GcMeasurement } from './createCalcPerformanceResult'

/**
 * Measures the bytes that one call of each function takes. A check is one call, made between checkStart and checkEnd. A
 * round is one check of each of funcs, in their order
 */
export type GcChecks = {
  /**
   * An empty function, and then the given functions. What the empty function takes belongs to the code around every
   * call, such as the promise of an await, so getMeasurement leaves it out of the bytes of the others
   */
  funcs: CalcPerformanceArgs['funcs']
  checkStart: () => void
  /**
   * Ends the check of funcs[funcIndex]. Throws if many checks have not shown the bytes of this function, because its
   * calls take different bytes, or because all of them cause a full collection
   */
  checkEnd: (funcIndex: number) => void
  /**
   * Whether another round is needed, because the time is not over, or because the bytes of a function can still turn out
   * to be fewer. Call it after every round
   */
  isRoundNeeded: () => boolean
  /**
   * Returns the bytes of the given functions, and the cycles that a byte costs. Call it when no more rounds are needed.
   * Throws if a function seems to take fewer bytes than the empty one
   */
  getMeasurement: () => GcMeasurement
}

/**
 * Creates the checks of funcs. Their rounds go on for at least `time` milliseconds, counted from the return of this
 * function. Its first call in a thread takes some tenths of a second, because it measures the cycles that a byte costs
 */
export function createGcChecks(
  gcTools: GcTools,
  funcs: CalcPerformanceArgs['funcs'],
  time: number,
): GcChecks {
  const checkedFuncs = [emptyFunc, ...funcs]
  const allocated = createReadings('allocatedBytes', checkedFuncs)
  const uncollected = createReadings('uncollectedBytes', checkedFuncs)
  const allocatedInOldGeneration = createReadings(
    'allocatedInOldGenerationBytes',
    checkedFuncs,
  )
  const readings = [...allocated, ...uncollected, ...allocatedInOldGeneration]
  const cyclesPerByte = gcTools.getCyclesPerByte()
  // Read after getCyclesPerByte, whose first call takes some tenths of a second
  const timeEnd = performance.now() + time
  let fullGcCountBefore = 0

  function checkStart(): void {
    fullGcCountBefore = gcTools.fullGcCount()
    gcTools.bytesMark()
  }

  function checkEnd(funcIndex: number): void {
    const bytes = measureCallBytes(gcTools, fullGcCountBefore)
    addReading(allocated[funcIndex], bytes.allocated)
    addReading(uncollected[funcIndex], bytes.uncollected)
    addReading(
      allocatedInOldGeneration[funcIndex],
      bytes.allocatedInOldGeneration,
    )
  }

  function isRoundNeeded(): boolean {
    return performance.now() < timeEnd || readings.some(o => !o.isMinConfirmed)
  }

  function getMeasurement(): GcMeasurement {
    return {
      allocatedBytes: getFuncsBytes(allocated),
      uncollectedBytes: getFuncsBytes(uncollected),
      allocatedInOldGenerationBytes: getFuncsBytes(allocatedInOldGeneration),
      cyclesPerByte,
    }
  }

  return {
    funcs: checkedFuncs,
    checkStart,
    checkEnd,
    isRoundNeeded,
    getMeasurement,
  }
}

/** The bytes that one call has taken. Null stands for bytes that a full collection has made unknown */
type CallBytes = {
  allocated: number
  uncollected: null | number
  allocatedInOldGeneration: null | number
}

// Measures the call that has run since gcTools.bytesMark. At that moment, the number of full collections was
// fullGcCountBefore
function measureCallBytes(
  gcTools: GcTools,
  fullGcCountBefore: number,
): CallBytes {
  // Read before the collections, because the calls of gc allocate bytes of their own
  const allocated = gcTools.allocatedBytesSinceMark()
  const allocatedInOldGeneration =
    gcTools.allocatedInOldGenerationBytesSinceMark()
  // Two young collections empty the young generation: they free what nothing uses, and move the rest to the old
  // generation. The check before has emptied it too, so what they move is what this call has left in use. The size of
  // the young generation cannot tell this: after some collections, V8 counts up to 32 KB of unused space there as used,
  // by measurement
  gcTools.collectYoungGeneration()
  gcTools.collectYoungGeneration()
  // A full collection also frees old objects, so the size of the old generation no longer tells what the call has added
  const hasFullGc = gcTools.fullGcCount() !== fullGcCountBefore
  return {
    allocated,
    uncollected: hasFullGc ? null : gcTools.promotedBytesSinceMark(),
    allocatedInOldGeneration: hasFullGc ? null : allocatedInOldGeneration,
  }
}

/** What the checks of one function have read for one of the three kinds of bytes */
type Readings = {
  /** The kind of bytes and the function, for messages, such as allocatedBytes of funcs[0] */
  name: string
  /** Number of checks, also of those that could not read these bytes */
  checksCount: number
  /** The last reading, NaN before the first one */
  last: number
  /** The smallest number that two readings in a row gave, Infinity until then */
  min: number
  /** Whether a later reading was not smaller than min, so that no more rounds are needed */
  isMinConfirmed: boolean
}

// Creates the readings of one kind of bytes for each of the checked functions, the first of which is the empty one
function createReadings(
  bytesName: string,
  checkedFuncs: CalcPerformanceArgs['funcs'],
): Readings[] {
  return checkedFuncs.map((_, i) => {
    const funcName = i === 0 ? 'the empty function' : `funcs[${i - 1}]`
    return {
      name: `${bytesName} of ${funcName}`,
      checksCount: 0,
      // NaN and Infinity also make V8 store the numbers of these two fields in the object itself. In a field that began
      // with null, a number above 2^31 would be an object of its own, whose 16 bytes the next check would count, by
      // measurement
      last: NaN,
      min: Infinity,
      isMinConfirmed: false,
    }
  })
}

// Adds the reading of one check, or null if the check has none. The bytes of a call are the smallest number that two
// readings in a row gave. The smallest, because a reading can be too large: V8 adds bytes of its own, such as compiled
// code, and the first check also counts the objects that earlier code has left. Two in a row, because a reading can be
// too small as well: during a collection, V8 frees the unused rest of the allocation buffers of its background threads,
// which it has counted as used before
function addReading(readings: Readings, bytes: null | number): void {
  readings.checksCount++
  if (bytes != null) {
    // By measurement, the first check of a function reads too much, and sometimes the second one too. So two equal
    // readings can still be too large, and the rounds go on until a later one is not smaller
    if (bytes >= readings.min) {
      readings.isMinConfirmed = true
    }
    if (bytes === readings.last) {
      readings.min = Math.min(readings.min, bytes)
    }
    readings.last = bytes
  }
  if (
    readings.min === Infinity &&
    readings.checksCount === CHECKS_WITHOUT_REPEAT_MAX
  ) {
    const reason = Number.isNaN(readings.last)
      ? `each of ${CHECKS_WITHOUT_REPEAT_MAX} calls caused a full collection;` +
        ' with timeGc null, calcPerformance measures only the cycles'
      : `${CHECKS_WITHOUT_REPEAT_MAX} calls never showed the same number twice in a row;` +
        ' a measured function has to do the same work on every call'
    throw new Error(`[checkEnd] ${readings.name} cannot be measured: ${reason}`)
  }
}

// A function that does the same work on every call repeats a reading long before this many checks. By measurement, 96 to
// 100% of its readings are equal, and fewer than a fifth of its checks have a full collection, also if every call
// creates 128 MB. So the chance that 20 checks show no two equal readings in a row is below 1 in 100 million. If a
// quarter of the readings were disturbed, it would be 1 in 2700
const CHECKS_WITHOUT_REPEAT_MAX = 20

function emptyFunc(): void {
  // Does nothing, so a check of it shows the bytes that the code around a call takes
}

// Returns the bytes of the given functions without those of the empty function, which the code around every call takes
function getFuncsBytes([
  emptyFuncReadings,
  ...funcsReadings
]: Readings[]): number[] {
  return funcsReadings.map(o => {
    const bytes = o.min - emptyFuncReadings.min
    if (bytes < 0) {
      throw new Error(
        `[getMeasurement] ${o.name} (${bytes}) are below those of the empty function`,
      )
    }
    return bytes
  })
}
