/**
 * Runs func at the highest priority that the runtime can give, and returns its result. If func returns a promise, the
 * priority lasts until the promise settles
 */
export type RunInRealtimePriority = {
  // The second signature alone would infer the same types. The other two accept the type of the result at an async call,
  // such as runInRealtimePriority<number>(async () => 1)
  <T>(func: () => Promise<T>): Promise<T>
  <T>(func: () => T): T
  <T>(func: () => Promise<T> | T): Promise<T> | T
}

/**
 * A counter that measures several functions in turn and keeps the fewest cycles of each. The caller calls markStart
 * before and markEnd after every call of a function. The first pair of marks belongs to the first function, the next
 * pair to the second one, and after the last function the first one comes again
 */
export type Rdtsc = {
  /** Starts a new measurement of funcsCount functions. Throws if funcsCount is not a positive integer */
  init: (funcsCount: number) => void
  markStart: () => void
  /** Measures the call that began at the last markStart. Throws if init has never been called in this thread */
  markEnd: () => void
  /**
   * Returns, for each function, the fewest cycles that one of its calls has taken since init. Throws if no call of a
   * function has been measured since then
   */
  minCycles: () => bigint[]
  /** Returns the current value of the counter, whose unit and start differ from counter to counter */
  rdtsc: () => bigint
  /** A counter that cannot raise the priority leaves this out. Its measurements then run at the current priority */
  runInRealtimePriority?: null | RunInRealtimePriority
}

/** Functions of the runtime for measuring garbage collection */
export type GcTools = {
  /**
   * Saves the current byte counters; the three ...SinceMark functions return the change since this call. All four throw
   * after a collection that they cannot count, such as one by the young mark-sweep of V8 (node --minor-ms)
   */
  bytesMark: () => void
  /** Bytes allocated in the young generation since bytesMark, including those that collections already removed */
  allocatedBytesSinceMark: () => number
  /**
   * Cycles of young garbage collection per allocated byte. The first call measures them, which takes some tenths of a
   * second, and every later call returns the same value
   */
  getCyclesPerByte: () => number
  /**
   * Runs a young garbage collection, and throws if the runtime runs none. A full one can come before it, which
   * fullGcCount then counts
   */
  collectYoungGeneration: () => void
  /**
   * Bytes that young collections moved from the young generation to the old one since bytesMark, less the unused rest
   * of the allocation buffers of the background threads of V8, which the collections free
   */
  promotedBytesSinceMark: () => number
  /** Bytes that V8 created directly in the old generation since bytesMark */
  allocatedInOldGenerationBytesSinceMark: () => number
  /** Number of full garbage collections so far */
  fullGcCount: () => number
}

export type CalcPerformanceArgs = {
  /** The counter. By default, Node.js uses the native one, and browsers use rdtscJs, whose cycles are nanoseconds */
  rdtsc?: null | Rdtsc
  /** Time in milliseconds for measuring the cycles of the functions */
  time: number
  /**
   * Time in milliseconds for measuring the memory, which is the field gc of the result, after the cycles. It can take
   * longer, because the calls go on until the bytes that each function takes repeat and no longer get smaller.
   * With null, the memory is not measured, and gc of the result is null.
   * calcPerformance throws where it cannot trust a value of the memory.
   * The first call with timeGc in a thread also measures cyclesPerByte of the result, which takes some tenths of a
   * second more. In Node.js, it also runs v8.setFlagsFromString('--expose-gc') for the whole process, to be able to
   * force collections. After that, every new vm context has the global function gc
   */
  timeGc: null | number
  /** The functions to measure, called in turn. absoluteDiff of the result compares the others with the first one */
  funcs: (() => unknown)[]
}

export type CalcPerformanceResult = {
  /** How the cycles were measured, in iterations, each of which is one call of one function */
  calcInfo: {
    /** Average cycles of an iteration, with the code of the measurement around the call */
    iterationCycles: number
    /** Number of iterations, those of all functions together */
    iterations: number
    /** Number of functions */
    funcsCount: number
    /** The argument time, in milliseconds */
    testTime: number
  }
  /**
   * The fewest cycles that one call of each function has taken. If gc is not null, they include the cost of garbage
   * collection, gc.memory
   */
  cycles: CalcPerformanceValues<bigint>
  /**
   * The bytes of memory, and the cycles split into those of the functions and those of garbage collection. It is null
   * if timeGc is null, or if the runtime cannot measure memory, which canMeasureMemory tells
   */
  gc: null | CalcPerformanceGc
}

/** Values of one call of each function and their differences from the first function */
export type CalcPerformanceValues<Value extends bigint | number> = {
  /** Value of one call of each function */
  values: Value[]
  /** For each function after the first: values[i] - values[0]; absent if there is only one function */
  absoluteDiff?: number[]
  /**
   * For each function after the second: absoluteDiff[i] / absoluteDiff[0]; absent if there are fewer than
   * 3 functions or absoluteDiff[0] <= 0
   */
  relativeDiff?: number[]
}

/**
 * The memory that one call of each function takes, and its cost. calcPerformance throws if a full collection happens in
 * every call of a function, because it also frees old objects, so the bytes of the old generation cannot be counted
 */
export type CalcPerformanceGc = {
  /** Cycles of the function's own code, without garbage collection. They include the creation of its objects */
  logic: CalcPerformanceValues<bigint>
  /** Cycles of the young garbage collections that the objects of the call cause: allocatedBytes * cyclesPerByte */
  memory: CalcPerformanceValues<bigint>
  /**
   * Bytes that one call allocates in the young generation. The data of an ArrayBuffer, and of a typed array or a Buffer
   * of more than 64 bytes, is not included, because V8 keeps it outside of its heap
   */
  allocatedBytes: CalcPerformanceValues<number>
  /**
   * The part of allocatedBytes that is still alive after young collections right after the call, because the call keeps
   * it, for example in a variable or an array
   */
  uncollectedBytes: CalcPerformanceValues<number>
  /**
   * Bytes that one call allocates directly in the old generation, as V8 does with the strings of fractional numbers,
   * such as Math.random() + ''. allocatedBytes and memory do not include them, because they cost time in full
   * collections, which are not measured
   */
  allocatedInOldGenerationBytes: CalcPerformanceValues<number>
  /**
   * Cost of young garbage collection per allocated byte, in cycles, in a program that has created many objects for some
   * seconds. V8 has then grown the young generation to its full size, 16 MB by default. Before that, V8 collects more
   * often, so a byte costs more. At the smallest size, 1 MB, it costs 5 to 12 times as much, by measurement. All results
   * of a thread have the same value
   */
  cyclesPerByte: number
}
