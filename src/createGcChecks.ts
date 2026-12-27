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
  const readings = checkedFuncs.map((_, i) =>
    createReadings(i === 0 ? 'the empty function' : `funcs[${i - 1}]`),
  )
  const cyclesPerByte = gcTools.getCyclesPerByte()
  // Read after getCyclesPerByte, whose first call takes some tenths of a second
  const timeEnd = performance.now() + time
  let fullGcCountBefore = 0

  function checkStart(): void {
    fullGcCountBefore = gcTools.fullGcCount()
    gcTools.bytesMark()
  }

  function checkEnd(funcIndex: number): void {
    addReading(
      readings[funcIndex],
      measureCallBytes(gcTools, fullGcCountBefore),
    )
  }

  function isRoundNeeded(): boolean {
    return performance.now() < timeEnd || readings.some(o => !o.isMinConfirmed)
  }

  function getMeasurement(): GcMeasurement {
    return {
      allocatedBytes: getFuncsBytes(readings, 'allocated'),
      uncollectedBytes: getFuncsBytes(readings, 'uncollected'),
      allocatedInOldGenerationBytes: getFuncsBytes(
        readings,
        'allocatedInOldGeneration',
      ),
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

/** The bytes that one call has taken */
type CallBytes = {
  allocated: number
  uncollected: number
  allocatedInOldGeneration: number
}

// Measures the call that has run since gcTools.bytesMark. At that moment, the number of full collections was
// fullGcCountBefore. Returns null if a full collection has run since then
function measureCallBytes(
  gcTools: GcTools,
  fullGcCountBefore: number,
): null | CallBytes {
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
  if (gcTools.fullGcCount() !== fullGcCountBefore) {
    return null
  }
  return {
    allocated,
    uncollected: gcTools.promotedBytesSinceMark(),
    allocatedInOldGeneration,
  }
}

/** What the checks of one function have read */
type Readings = {
  /** The function, for messages, such as funcs[0] */
  funcName: string
  /** Number of checks, also of those that had a full collection and read nothing */
  checksCount: number
  /** The bytes of the last check that has read any, Infinity before the first such check */
  last: CallBytes
  /** The fewest bytes that two such checks in a row have read, Infinity until then */
  min: CallBytes
  /** Whether a later check has not read fewer bytes than min, so that no more rounds are needed */
  isMinConfirmed: boolean
}

function createReadings(funcName: string): Readings {
  return {
    funcName,
    checksCount: 0,
    last: createInfiniteCallBytes(),
    min: createInfiniteCallBytes(),
    isMinConfirmed: false,
  }
}

// Infinity also makes V8 store the later numbers of these fields in the object itself. In a field that began with null,
// a number above 2^31 would be an object of its own, whose 16 bytes the next check would count, by measurement
function createInfiniteCallBytes(): CallBytes {
  return {
    allocated: Infinity,
    uncollected: Infinity,
    allocatedInOldGeneration: Infinity,
  }
}

// Adds what one check has read, or null if it has read nothing. The bytes of a call are the fewest that two checks in a
// row have read. The fewest, because a check can read too much: V8 adds bytes of its own, such as compiled code, and the
// first check also counts the objects that earlier code has left. Two in a row, because a check can read too little as
// well: during a collection, V8 frees the unused rest of the allocation buffers of its background threads, which it has
// counted as used before
function addReading(readings: Readings, bytes: null | CallBytes): void {
  readings.checksCount++
  if (bytes != null) {
    // By measurement, the first check of a function reads too much, and sometimes the second one too. So two equal
    // checks can still have read too much, and the rounds go on until a later one has not read less
    if (compareBytes(bytes, readings.min) >= 0) {
      readings.isMinConfirmed = true
    } else if (compareBytes(bytes, readings.last) === 0) {
      copyBytes(bytes, readings.min)
    }
    // An object that the readings kept would count in the next check, so only its numbers are kept
    copyBytes(bytes, readings.last)
  }
  if (
    readings.min.allocated === Infinity &&
    readings.checksCount === CHECKS_WITHOUT_REPEAT_MAX
  ) {
    const reason =
      readings.last.allocated === Infinity
        ? `each of ${CHECKS_WITHOUT_REPEAT_MAX} calls caused a full collection;` +
          ' with timeGc null, calcPerformance measures only the cycles'
        : `${CHECKS_WITHOUT_REPEAT_MAX} calls never took the same bytes twice in a row;` +
          ' a measured function has to do the same work on every call'
    throw new Error(
      `[checkEnd] the bytes of ${readings.funcName} cannot be measured: ${reason}`,
    )
  }
}

// A function that does the same work on every call repeats its bytes long before this many checks. In 1500 checks of
// each of 14 functions in Node.js 22, 24, and 26, at most 5 passed without two equal ones in a row. Checks with a full
// collection come on top of them, in the worst measured case one for every check without one
const CHECKS_WITHOUT_REPEAT_MAX = 20

// Returns a number below 0 if check a has read fewer bytes than check b, and 0 if both have read the same. V8 can begin
// to create the objects of a function in the old generation while the checks run. The sum of both generations stays the
// same then, so it comes first. With equal sums, the check with fewer bytes in the old generation counts, because the
// checks themselves can lead V8 there. V8 creates objects there when its collections find most of the earlier ones
// alive. The checks force collections right after each call, when objects are still in use that would soon be garbage
// in a program
function compareBytes(a: CallBytes, b: CallBytes): number {
  return (
    compareNumbers(
      a.allocated + a.allocatedInOldGeneration,
      b.allocated + b.allocatedInOldGeneration,
    ) ||
    compareNumbers(a.allocatedInOldGeneration, b.allocatedInOldGeneration) ||
    compareNumbers(a.uncollected, b.uncollected)
  )
}

function compareNumbers(a: number, b: number): number {
  return a > b ? 1 : a < b ? -1 : 0
}

function copyBytes(from: CallBytes, to: CallBytes): void {
  to.allocated = from.allocated
  to.uncollected = from.uncollected
  to.allocatedInOldGeneration = from.allocatedInOldGeneration
}

function emptyFunc(): void {
  // Does nothing, so a check of it shows the bytes that the code around a call takes
}

// Returns one kind of bytes of the given functions, without those of the empty function, which the code around every
// call takes
function getFuncsBytes(
  [emptyFuncReadings, ...funcsReadings]: Readings[],
  kind: keyof CallBytes,
): number[] {
  return funcsReadings.map(({ funcName, min }) => {
    const bytes = min[kind] - emptyFuncReadings.min[kind]
    if (bytes < 0) {
      throw new Error(
        `[getMeasurement] ${kind}Bytes of ${funcName} (${bytes}) are below those of the empty function`,
      )
    }
    return bytes
  })
}
