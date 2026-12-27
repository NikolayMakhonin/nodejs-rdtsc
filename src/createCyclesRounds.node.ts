import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCyclesRounds, type CyclesRounds } from './createCyclesRounds'
import type { Rdtsc } from './types'

describe('createCyclesRounds', () => {
  const TIME_START = 1024
  // The present time in milliseconds
  let time = TIME_START
  const readClock = vi.fn(() => time)
  const counter = {
    init: vi.fn(),
    mark0: () => {},
    mark1: () => {},
    minCycles: () => [5n, 7n],
    // Counts 100 cycles per millisecond
    rdtsc: () => BigInt(Math.round(time * 100)),
    runInRealtimePriority: (func: () => unknown) => func(),
  } as unknown as Rdtsc

  beforeEach(() => {
    // Also gives readClock its first implementation back, which a test can replace
    vi.resetAllMocks()
    time = TIME_START
    vi.spyOn(performance, 'now').mockImplementation(readClock)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createCyclesRounds.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(489)
  })

  it('measures the calls of the functions by the counter', () => {
    const funcs = [
      () => {
        time += 1
      },
      () => {
        time += 2
      },
    ]
    const cyclesRounds = createCyclesRounds(counter, funcs, 10)
    expect(counter.init).toHaveBeenCalledExactlyOnceWith(2)
    expect(cyclesRounds.funcs).toBe(funcs)
    expect(cyclesRounds.mark0).toBe(counter.mark0)
    expect(cyclesRounds.mark1).toBe(counter.mark1)

    expect(runRounds(cyclesRounds)).toBe(4)
    expect(cyclesRounds.getMeasurement()).toStrictEqual({
      calcInfo: {
        iterationCycles: 150,
        iterations: 8,
        funcsCount: 2,
        testTime: 10,
      },
      logicCycles: [5n, 7n],
    })
  })

  it.each([
    [2 ** -7, 16384],
    [0.25, 512],
    [1, 128],
    [7, 19],
    [128, 1],
    [200, 1],
  ])(
    'rounds of %s ms end as soon as 128 ms are over, after %s of them, with a few dozen readings of the clock',
    (roundTime, expectedRoundsCount) => {
      const cyclesRounds = createCyclesRounds(
        counter,
        [
          () => {
            time += roundTime
          },
        ],
        128,
      )
      expect(runRounds(cyclesRounds)).toBe(expectedRoundsCount)
      expect(readClock.mock.calls.length).toBeLessThan(40)
    },
  )

  it('functions that get slower run little longer than the time', () => {
    let callTime = 0
    const cyclesRounds = createCyclesRounds(
      counter,
      [
        () => {
          callTime += 0.01
          time += callTime
        },
      ],
      100,
    )
    runRounds(cyclesRounds)
    // At worst, a reading after a third of the time doubles the rounds, which then take four thirds of it
    expect(time - TIME_START).toBeLessThan(134)
  })

  it('a clock that moves in large steps ends the rounds soon after its first step past the time', () => {
    const CLOCK_STEP = 16
    readClock.mockImplementation(
      () => Math.floor(time / CLOCK_STEP) * CLOCK_STEP,
    )
    const cyclesRounds = createCyclesRounds(
      counter,
      [
        () => {
          time += 2 ** -7
        },
      ],
      120,
    )
    runRounds(cyclesRounds)
    // The clock shows 112 ms until the step at 128 ms
    expect(time - TIME_START).toBeGreaterThanOrEqual(128)
    expect(time - TIME_START).toBeLessThan(136)
    expect(readClock.mock.calls.length).toBeLessThan(40)
  })
})

/** Runs the rounds as calcPerformance does, and returns their number */
function runRounds({
  funcs,
  mark0,
  mark1,
  isRoundNeeded,
}: CyclesRounds): number {
  let roundsCount = 0
  do {
    for (let i = 0; i < funcs.length; i++) {
      mark0()
      funcs[i]()
      mark1()
    }
    roundsCount++
  } while (isRoundNeeded())
  return roundsCount
}
