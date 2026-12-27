import type { Rdtsc } from './types'

/**
 * A counter for browsers, which counts nanoseconds by performance.now(). On a page without cross-origin isolation,
 * Chromium moves this clock in steps of 0.1 ms, and Firefox and WebKit in steps of 1 ms, by measurement. So a call
 * shorter than a step shows 0, and a longer one up to a step less than it takes
 */
export const rdtscJs: Rdtsc = {
  init,
  markStart,
  markEnd,
  minCycles,
  rdtsc,
}

// The time of the shortest call of each function since init, in milliseconds
let funcsMinTime: number[] = []
// The function that the next markEnd belongs to
let funcIndex = 0
let timeMarkStart = 0

function init(funcsCount: number): void {
  if (!Number.isInteger(funcsCount) || funcsCount <= 0) {
    throw new Error('[init] funcsCount is not a positive integer')
  }
  funcsMinTime = Array.from({ length: funcsCount }, () => Infinity)
  funcIndex = 0
}

function markStart(): void {
  timeMarkStart = performance.now()
}

function markEnd(): void {
  // Read first, so that the rest of this function does not count as time of the call
  const callTime = performance.now() - timeMarkStart
  if (funcsMinTime.length === 0) {
    throw new Error('[markEnd] init has not been called')
  }
  if (callTime < funcsMinTime[funcIndex]) {
    funcsMinTime[funcIndex] = callTime
  }
  funcIndex++
  if (funcIndex === funcsMinTime.length) {
    funcIndex = 0
  }
}

function minCycles(): bigint[] {
  return funcsMinTime.map((o, i) => {
    if (o === Infinity) {
      throw new Error(`[minCycles] function ${i} has not been measured`)
    }
    return toNanoseconds(o)
  })
}

function rdtsc(): bigint {
  return toNanoseconds(performance.now())
}

function toNanoseconds(milliseconds: number): bigint {
  return BigInt(Math.round(milliseconds * NANOSECONDS_PER_MILLISECOND))
}

const NANOSECONDS_PER_MILLISECOND = 1e6
