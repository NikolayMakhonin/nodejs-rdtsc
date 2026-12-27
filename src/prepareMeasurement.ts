import { createCyclesRounds, type CyclesRounds } from './createCyclesRounds'
import { createGcChecks, type GcChecks } from './createGcChecks'
import { getGcToolsDefault } from './gcToolsDefault'
import { getRdtscDefault } from './rdtscDefault'
import type { CalcPerformanceArgs, RunInRealtimePriority } from './types'
import { validateCalcPerformanceArgs } from './validateCalcPerformanceArgs'

/** The parts of a measurement that do not call the measured functions */
export type PreparedMeasurement = {
  /** Runs func at the highest priority that the counter gives, or at the current one if it gives none */
  runInRealtimePriority: RunInRealtimePriority
  startCyclesRounds: () => CyclesRounds
  /** Returns null if the memory is not measured, because timeGc is null, or because the runtime cannot measure it */
  startGcChecks: () => null | GcChecks
}

/** Checks the arguments of a measurement and picks its tools. Throws if an argument is wrong, or if there is no counter */
export function prepareMeasurement(
  args: CalcPerformanceArgs,
): PreparedMeasurement {
  validateCalcPerformanceArgs(args)
  const { time, timeGc, funcs } = args
  const counter = args.rdtsc ?? getRdtscDefault()
  const gcTools = timeGc == null ? null : getGcToolsDefault()

  function startCyclesRounds(): CyclesRounds {
    return createCyclesRounds(counter, funcs, time)
  }

  function startGcChecks(): null | GcChecks {
    return gcTools == null || timeGc == null
      ? null
      : createGcChecks(gcTools, funcs, timeGc)
  }

  return {
    runInRealtimePriority:
      counter.runInRealtimePriority ?? runInCurrentPriority,
    startCyclesRounds,
    startGcChecks,
  }
}

function runInCurrentPriority<T>(func: () => T): T {
  return func()
}
