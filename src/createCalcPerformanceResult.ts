import type { CalcPerformanceResult, CalcPerformanceValues } from './types'

/** Cycles measured by calcPerformance */
export type CyclesMeasurement = {
  calcInfo: CalcPerformanceResult['calcInfo']
  /** The fewest cycles of one call of each function, without garbage collection */
  logicCycles: bigint[]
}

/** Memory measured by calcPerformance: the bytes of one call of each function, and the cost of one byte in cycles */
export type GcMeasurement = {
  allocatedBytes: number[]
  uncollectedBytes: number[]
  allocatedInOldGenerationBytes: number[]
  cyclesPerByte: number
}

export type CreateCalcPerformanceResultArgs = CyclesMeasurement & {
  /** Null if memory was not measured */
  gc: null | GcMeasurement
}

/** Builds the result of calcPerformance from what it measured */
export function createCalcPerformanceResult({
  calcInfo,
  logicCycles,
  gc,
}: CreateCalcPerformanceResultArgs): CalcPerformanceResult {
  if (gc == null) {
    return {
      calcInfo,
      cycles: createCalcPerformanceValues(logicCycles),
      gc: null,
    }
  }

  // Rounded to whole cycles, so that cycles = logic + memory exactly
  const memoryCycles = gc.allocatedBytes.map(o =>
    BigInt(Math.round(o * gc.cyclesPerByte)),
  )
  return {
    calcInfo,
    cycles: createCalcPerformanceValues(
      logicCycles.map((o, i) => o + memoryCycles[i]),
    ),
    gc: {
      logic: createCalcPerformanceValues(logicCycles),
      memory: createCalcPerformanceValues(memoryCycles),
      allocatedBytes: createCalcPerformanceValues(gc.allocatedBytes),
      uncollectedBytes: createCalcPerformanceValues(gc.uncollectedBytes),
      allocatedInOldGenerationBytes: createCalcPerformanceValues(
        gc.allocatedInOldGenerationBytes,
      ),
      cyclesPerByte: gc.cyclesPerByte,
    },
  }
}

function createCalcPerformanceValues<Value extends bigint | number>(
  values: Value[],
): CalcPerformanceValues<Value> {
  const diffs = values.slice(1).map(o => Number(o) - Number(values[0]))
  return {
    values,
    absoluteDiff: diffs.length > 0 ? diffs : undefined,
    relativeDiff:
      diffs.length > 1 && diffs[0] > 0
        ? diffs.slice(1).map(o => o / diffs[0])
        : undefined,
  }
}
