import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rdtscJs } from './rdtscJs'

describe('rdtscJs', () => {
  const { init, mark0, mark1, minCycles, rdtsc, runInRealtimePriority } =
    rdtscJs
  // The present time in milliseconds
  let time = 0

  beforeEach(() => {
    time = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => time)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Measures one call that takes the given number of milliseconds */
  function measureCall(callTime: number): void {
    mark0()
    time += callTime
    mark1()
  }

  // Has to stay the first test, because the others call init, which has an effect until the next one
  it('mark1 throws before the first init', () => {
    expect(mark1).toThrow('[mark1] init has not been called')
  })

  it.each([
    [0, 0n],
    [0.000001, 1n],
    [0.1, 100_000n],
    [1, 1_000_000n],
    [1234.567891, 1_234_567_891n],
  ])('rdtsc counts %s ms of performance.now() as %s ns', (now, expected) => {
    time = now
    expect(rdtsc()).toBe(expected)
  })

  it('minCycles returns the least nanoseconds of each function, whose calls take turns', () => {
    init(3)
    for (const [first, second, third] of [
      [3, 10, 1],
      [2, 30, 0],
      [4, 20, 1],
    ]) {
      measureCall(first)
      measureCall(second)
      measureCall(third)
    }
    expect(minCycles()).toStrictEqual([2_000_000n, 10_000_000n, 0n])
  })

  it('init starts a new measurement, again with the first function', () => {
    init(3)
    measureCall(1)
    init(2)
    measureCall(5)
    measureCall(6)
    expect(minCycles()).toStrictEqual([5_000_000n, 6_000_000n])
  })

  it('init throws for everything except a positive integer', () => {
    for (const value of [undefined, null, 0, -1, 1.5, NaN, '2', {}]) {
      expect(() => {
        init(value as number)
      }).toThrow('[init] funcsCount is not a positive integer')
    }
  })

  it('minCycles throws if a function has not been measured since init', () => {
    init(2)
    measureCall(1)
    expect(minCycles).toThrow('[minCycles] function 1 has not been measured')
  })

  it('runInRealtimePriority only calls func', () => {
    const result = {}
    expect(runInRealtimePriority(() => result)).toBe(result)
  })
})
