import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it } from 'vitest'
import { createCalcPerformanceResult } from './createCalcPerformanceResult'

describe('createCalcPerformanceResult', () => {
  const calcInfo = {
    iterationCycles: 1,
    iterations: 2,
    funcsCount: 3,
    testTime: 4,
  }

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createCalcPerformanceResult.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(628)
  })

  it('cycles', () => {
    function test(
      values: bigint[],
      absoluteDiff: undefined | number[],
      relativeDiff: undefined | number[],
    ): void {
      expect(
        createCalcPerformanceResult({
          calcInfo,
          logicCycles: values,
          gc: null,
        }),
      ).toStrictEqual({
        calcInfo,
        cycles: { values, absoluteDiff, relativeDiff },
        gc: null,
      })
    }

    test([5n], undefined, undefined)
    test([5n, 7n], [2], undefined)
    test([5n, 7n, 15n], [2, 10], [5])
    test([5n, 7n, 15n, 3n], [2, 10, -2], [5, -1])
    // The other differences are related to the first one, which has to be positive for that
    test([5n, 5n, 15n], [0, 10], undefined)
    test([5n, 4n, 15n], [-1, 10], undefined)
  })

  it('cycles include the memory, which costs whole cycles', () => {
    expect(
      createCalcPerformanceResult({
        calcInfo,
        logicCycles: [10n, 20n, 30n],
        gc: {
          allocatedBytes: [0, 100, 250],
          uncollectedBytes: [0, 16, 32],
          allocatedInOldGenerationBytes: [0, 0, 8],
          cyclesPerByte: 0.05,
        },
      }),
    ).toStrictEqual({
      calcInfo,
      cycles: {
        values: [10n, 25n, 43n],
        absoluteDiff: [15, 33],
        relativeDiff: [33 / 15],
      },
      gc: {
        logic: {
          values: [10n, 20n, 30n],
          absoluteDiff: [10, 20],
          relativeDiff: [2],
        },
        memory: {
          values: [0n, 5n, 13n],
          absoluteDiff: [5, 13],
          relativeDiff: [13 / 5],
        },
        allocatedBytes: {
          values: [0, 100, 250],
          absoluteDiff: [100, 250],
          relativeDiff: [2.5],
        },
        uncollectedBytes: {
          values: [0, 16, 32],
          absoluteDiff: [16, 32],
          relativeDiff: [2],
        },
        allocatedInOldGenerationBytes: {
          values: [0, 0, 8],
          absoluteDiff: [0, 8],
          relativeDiff: undefined,
        },
        cyclesPerByte: 0.05,
      },
    })
  })
})
