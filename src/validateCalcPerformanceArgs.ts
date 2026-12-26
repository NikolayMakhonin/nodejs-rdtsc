import type { CalcPerformanceArgs } from './types'

/**
 * Throws if a time is not a finite number in its range. With such a time, a measurement could run without an end, or
 * call each function only once. Every other wrong argument throws in the measurement itself
 */
export function validateCalcPerformanceArgs({
  time,
  timeGc,
}: CalcPerformanceArgs): void {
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
