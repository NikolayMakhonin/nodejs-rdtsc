import type { CalcPerformanceArgs } from './types'

/**
 * Throws if a time is not a finite number in its range, or if there are no functions. With such arguments, a measurement
 * could run without an end, call each function only once, or measure nothing. Every other wrong argument throws in the
 * measurement itself
 */
export function validateCalcPerformanceArgs({
  time,
  timeGc,
  funcs,
}: CalcPerformanceArgs): void {
  if (funcs.length === 0) {
    throw new Error('[validateCalcPerformanceArgs] funcs is empty')
  }
  if (!Number.isFinite(time) || time <= 0) {
    throw new Error(
      `[validateCalcPerformanceArgs] time (${time}) is not a positive finite number`,
    )
  }
  if (timeGc != null && (!Number.isFinite(timeGc) || timeGc < 0)) {
    throw new Error(
      `[validateCalcPerformanceArgs] timeGc (${timeGc}) is not a finite number of 0 or more`,
    )
  }
}
