import { createCalcPerformanceResult } from './createCalcPerformanceResult'
import type { CyclesRounds } from './createCyclesRounds'
import type { GcChecks } from './createGcChecks'
import { prepareMeasurement } from './prepareMeasurement'
import type { CalcPerformanceArgs, CalcPerformanceResult } from './types'

/** Like calcPerformance, but awaits the result of every call, so the functions can return promises */
export async function calcPerformanceAsync(
  args: CalcPerformanceArgs,
): Promise<CalcPerformanceResult> {
  const { runInRealtimePriority, startCyclesRounds, startGcChecks } =
    prepareMeasurement(args)
  return runInRealtimePriority(async () => {
    const cyclesRounds = startCyclesRounds()
    await runCyclesRounds(cyclesRounds)
    const cycles = cyclesRounds.getMeasurement()

    const gcChecks = startGcChecks()
    if (gcChecks != null) {
      await runGcChecks(gcChecks)
    }
    const gc = gcChecks?.getMeasurement() ?? null

    return createCalcPerformanceResult({ ...cycles, gc })
  })
}

/* eslint-disable no-await-in-loop -- Each call is measured alone, so it has to end before the next one begins */

async function runCyclesRounds({
  funcs,
  markStart,
  markEnd,
  isRoundNeeded,
}: CyclesRounds): Promise<void> {
  do {
    for (let i = 0, len = funcs.length; i < len; i++) {
      const func = funcs[i]
      markStart()
      await func()
      markEnd()
    }
  } while (isRoundNeeded())
}

async function runGcChecks({
  funcs,
  checkStart,
  checkEnd,
  isRoundNeeded,
}: GcChecks): Promise<void> {
  do {
    for (let i = 0, len = funcs.length; i < len; i++) {
      const func = funcs[i]
      checkStart()
      await func()
      checkEnd(i)
    }
  } while (isRoundNeeded())
}
