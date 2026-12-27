import { inspect } from 'util'
import { createTestVariants } from '@flemist/test-variants'
import { beforeAll, describe, expect, it } from 'vitest'
import { calcPerformance } from './calcPerformance'
import { calcPerformanceAsync } from './calcPerformanceAsync'
import { setGcToolsDefault } from './gcToolsDefault'
import { getGcToolsNative } from './getGcToolsNative'
import { rdtscNative } from './rdtscNative'
import { runInRealtimePriority } from './runInRealtimePriority'

describe('calcPerformance, calcPerformanceAsync', () => {
  beforeAll(() => {
    setGcToolsDefault(getGcToolsNative)
    // The first call with timeGc also measures cyclesPerByte, which takes some tenths of a second. It is done here, so
    // that it does not count as time of a variant
    getGcToolsNative().getCyclesPerByte()
  })

  // How much longer than time and timeGc a call may take. The measurement of the memory ends only after a whole round,
  // at least three of them, and the shared runners of the CI pause the thread. This took up to 165 ms on the macOS
  // runners of the CI, while a regression that makes calls take seconds still fails
  const MAX_TIME_EXCESS = 1000

  const testVariants = createTestVariants(
    async ({
      isAsync,
      timeGc,
      time,
      funcsSize1,
      funcsSize2,
      funcsSize3,
      funcsSize4,
    }: {
      isAsync: boolean
      timeGc: null | number
      time: number
      funcsSize1: number
      funcsSize2: null | number
      funcsSize3: null | number
      funcsSize4: null | number
    }) => {
      const funcs = [funcsSize1, funcsSize2, funcsSize3, funcsSize4]
        .filter(o => o != null)
        .map(size => () => {
          for (let i = 0; i < size; i++) {
            Object.keys(Math)
          }
        })
      const args = { rdtsc: rdtscNative, time, timeGc, funcs }
      const timeStart = performance.now()
      const result = isAsync
        ? await calcPerformanceAsync(args)
        : calcPerformance(args)
      const elapsedTime = performance.now() - timeStart
      expect(elapsedTime).toBeGreaterThanOrEqual(time)
      expect(elapsedTime).toBeLessThan(time + (timeGc ?? 0) + MAX_TIME_EXCESS)

      const { calcInfo, cycles, gc } = result
      const funcsCount = funcs.length
      expect(calcInfo.funcsCount).toBe(funcsCount)
      expect(calcInfo.iterations).toBeGreaterThan(0)
      expect(calcInfo.iterations % funcsCount).toBe(0)
      expect(cycles.values).toHaveLength(funcsCount)
      expect(gc?.allocatedBytes.values.length).toBe(
        timeGc == null ? undefined : funcsCount,
      )

      // Every call took at least the fewest cycles of its function, so all rounds of these cycles cannot exceed the cycles
      // of all iterations
      let cyclesMinSum = 0
      for (const value of gc?.logic.values ?? cycles.values) {
        // 0 where one step of the counter is longer than a call of the function, as on arm64
        expect(value).toBeGreaterThanOrEqual(0n)
        cyclesMinSum += Number(value)
      }
      const roundsCount = calcInfo.iterations / funcsCount
      expect(
        cyclesMinSum * roundsCount,
        inspect(result, { depth: null }),
      ).toBeLessThan(calcInfo.iterationCycles * calcInfo.iterations)
    },
  )

  // The limit catches a call that never returns
  it('variants', { timeout: 120000 }, async () => {
    await runInRealtimePriority(
      testVariants({
        isAsync: [false, true],
        timeGc: [null, 10],
        time: [1, 10],
        funcsSize1: [0, 1, 2, 3],
        funcsSize2: [null, 0, 2, 3],
        funcsSize3: ({ funcsSize2 }) =>
          funcsSize2 == null ? [null] : [null, 0, 1, 3],
        funcsSize4: ({ funcsSize3 }) =>
          funcsSize3 == null ? [null] : [null, 0, 1, 2],
      }),
    )
  })
})
