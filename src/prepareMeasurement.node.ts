import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it, vi } from 'vitest'
import { setGcToolsDefault } from './gcToolsDefault'
import { prepareMeasurement } from './prepareMeasurement'
import { setRdtscDefault } from './rdtscDefault'
import type { GcTools, Rdtsc } from './types'

describe('prepareMeasurement', () => {
  const funcs = [() => {}, () => {}]

  function createCounter(): Rdtsc {
    return {
      init: vi.fn(),
      markStart: () => {},
      markEnd: () => {},
      minCycles: () => [0n, 0n],
      rdtsc: () => 0n,
    }
  }

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./prepareMeasurement.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(510)
  })

  it('takes the argument rdtsc, or the default counter without it', () => {
    const args = { time: 1, timeGc: null, funcs }

    function expectCounter(rdtsc: undefined | null | Rdtsc, expected: Rdtsc) {
      const { startCyclesRounds } = prepareMeasurement({ ...args, rdtsc })
      expect(startCyclesRounds().markStart).toBe(expected.markStart)
    }

    const counter = createCounter()
    expect(() => prepareMeasurement(args)).toThrow('no default rdtsc')
    expectCounter(counter, counter)

    const counterDefault = createCounter()
    setRdtscDefault(counterDefault)
    expectCounter(undefined, counterDefault)
    expectCounter(null, counterDefault)
    expectCounter(counter, counter)
  })

  it('runInRealtimePriority is the one of the counter, or only calls func if the counter has none', () => {
    const args = { time: 1, timeGc: null, funcs }

    function getRunInRealtimePriority(
      runInRealtimePriority: Rdtsc['runInRealtimePriority'],
    ) {
      const rdtsc = { ...createCounter(), runInRealtimePriority }
      return prepareMeasurement({ ...args, rdtsc }).runInRealtimePriority
    }

    const runInRealtimePriority = vi.fn()
    expect(getRunInRealtimePriority(runInRealtimePriority)).toBe(
      runInRealtimePriority,
    )

    const result = {}
    expect(getRunInRealtimePriority(undefined)(() => result)).toBe(result)
    expect(getRunInRealtimePriority(null)(() => result)).toBe(result)
  })

  it('startCyclesRounds starts to measure funcs for time', () => {
    const counter = createCounter()
    const { startCyclesRounds } = prepareMeasurement({
      rdtsc: counter,
      time: 5,
      timeGc: 7,
      funcs,
    })
    expect(counter.init).not.toHaveBeenCalled()

    const cyclesRounds = startCyclesRounds()
    expect(counter.init).toHaveBeenCalledExactlyOnceWith(2)
    expect(cyclesRounds.funcs).toBe(funcs)
    expect(cyclesRounds.getMeasurement().calcInfo.testTime).toBe(5)
  })

  it('startGcChecks starts to measure funcs for timeGc, or returns null if the memory is not measured', () => {
    // Time without an end, so that rounds that go on for time in place of timeGc never end
    const args = { rdtsc: createCounter(), time: 1e9, funcs }
    // Nothing has set the tools yet, as in browsers
    expect(
      prepareMeasurement({ ...args, timeGc: 0 }).startGcChecks(),
    ).toBeNull()

    const gcTools: GcTools = {
      getCyclesPerByte: () => 2,
      bytesMark: () => {},
      collectYoungGeneration: () => {},
      allocatedBytesSinceMark: () => 0,
      promotedBytesSinceMark: () => 0,
      allocatedInOldGenerationBytesSinceMark: () => 0,
      fullGcCount: () => 0,
    }
    const getGcTools = vi.fn(() => gcTools)
    setGcToolsDefault(getGcTools)
    expect(
      prepareMeasurement({ ...args, timeGc: null }).startGcChecks(),
    ).toBeNull()
    expect(getGcTools).not.toHaveBeenCalled()

    const gcChecks = prepareMeasurement({ ...args, timeGc: 0 }).startGcChecks()!
    expect(gcChecks.funcs.slice(1)).toStrictEqual(funcs)
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < gcChecks.funcs.length; i++) {
        gcChecks.checkStart()
        gcChecks.checkEnd(i)
      }
    }
    expect(gcChecks.isRoundNeeded()).toBe(false)
  })

  it('throws if an argument is wrong', () => {
    expect(() =>
      prepareMeasurement({
        rdtsc: createCounter(),
        time: 0,
        timeGc: null,
        funcs,
      }),
    ).toThrow('[validateCalcPerformanceArgs] time (0)')
  })
})
