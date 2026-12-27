import { createCalcPerformanceResult } from './createCalcPerformanceResult'
import type { CyclesRounds } from './createCyclesRounds'
import type { GcChecks } from './createGcChecks'
import { prepareMeasurement } from './prepareMeasurement'
import type { CalcPerformanceArgs, CalcPerformanceResult } from './types'

/**
 * Measures the cycles that one call of each function takes, and with args.timeGc also the memory. It blocks the thread
 * for about args.time + args.timeGc milliseconds, at the highest priority that the counter can give
 */
export function calcPerformance(
  args: CalcPerformanceArgs,
): CalcPerformanceResult {
  const { runInRealtimePriority, startCyclesRounds, startGcChecks } =
    prepareMeasurement(args)
  return runInRealtimePriority(() => {
    const cyclesRounds = startCyclesRounds()
    runCyclesRounds(cyclesRounds)
    const cycles = cyclesRounds.getMeasurement()

    const gcChecks = startGcChecks()
    if (gcChecks != null) {
      runGcChecks(gcChecks)
    }
    const gc = gcChecks?.getMeasurement() ?? null

    return createCalcPerformanceResult({ ...cycles, gc })
  })
}

function runCyclesRounds({
  funcs,
  markStart,
  markEnd,
  isRoundNeeded,
}: CyclesRounds): void {
  do {
    for (let i = 0, len = funcs.length; i < len; i++) {
      const func = funcs[i]
      markStart()
      func()
      markEnd()
    }
  } while (isRoundNeeded())
}

function runGcChecks({
  funcs,
  checkStart,
  checkEnd,
  isRoundNeeded,
}: GcChecks): void {
  do {
    for (let i = 0, len = funcs.length; i < len; i++) {
      const func = funcs[i]
      checkStart()
      func()
      checkEnd(i)
    }
  } while (isRoundNeeded())
}
