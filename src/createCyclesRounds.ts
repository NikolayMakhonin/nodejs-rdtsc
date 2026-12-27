import type { CyclesMeasurement } from './createCalcPerformanceResult'
import type { CalcPerformanceArgs, Rdtsc } from './types'

/**
 * Measures the cycles that one call of each function takes. A round is one call of each of funcs, in their order, every
 * call between markStart and markEnd.
 * The loop that runs the rounds takes cycles too, and a slow call of markEnd even counts as time of the function. So
 * take the marks out of this object before the loop, and let the loop run nothing else. By measurement, an iteration
 * took 11% more cycles when the loop read the marks as properties, and 43% more after the same loop had also run
 * GcChecks
 */
export type CyclesRounds = Pick<Rdtsc, 'markStart' | 'markEnd'> & {
  funcs: CalcPerformanceArgs['funcs']
  /** Whether another round is needed, because the time is not over. Call it after every round, because it counts them */
  isRoundNeeded: () => boolean
  /** Returns what the rounds have measured. Call it right after the last round, because it ends the count of the cycles */
  getMeasurement: () => CyclesMeasurement
}

/** Starts to measure funcs by the counter. The rounds go on for at least `time` milliseconds */
export function createCyclesRounds(
  counter: Rdtsc,
  funcs: CalcPerformanceArgs['funcs'],
  time: number,
): CyclesRounds {
  const { markStart, markEnd } = counter
  let roundsCount = 0
  // The number of rounds after which isRoundNeeded reads the clock
  let clockRoundsCount = 1
  counter.init(funcs.length)
  const timeStart = performance.now()
  const cyclesStart = counter.rdtsc()

  function isRoundNeeded(): boolean {
    roundsCount++
    if (roundsCount === clockRoundsCount) {
      const elapsedTime = performance.now() - timeStart
      if (elapsedTime >= time) {
        return false
      }
      // Reading the clock is slow, so it is read only a few dozen times. The next reading is planned for the middle of
      // the remaining time, by the speed so far. But it comes at the latest when the number of rounds has doubled, so
      // that functions that get slower cannot run far past the end
      const remainingRounds = roundsCount * (time / elapsedTime - 1)
      // eslint-disable-next-line no-magic-numbers -- It takes the middle of the remaining rounds
      const halfwayRounds = Math.ceil(remainingRounds / 2)
      clockRoundsCount += Math.min(roundsCount, halfwayRounds)
    }
    return true
  }

  function getMeasurement(): CyclesMeasurement {
    const cycles = Number(counter.rdtsc() - cyclesStart)
    const iterations = roundsCount * funcs.length
    return {
      calcInfo: {
        iterationCycles: cycles / iterations,
        iterations,
        funcsCount: funcs.length,
        testTime: time,
      },
      logicCycles: counter.minCycles(),
    }
  }

  return { funcs, markStart, markEnd, isRoundNeeded, getMeasurement }
}
