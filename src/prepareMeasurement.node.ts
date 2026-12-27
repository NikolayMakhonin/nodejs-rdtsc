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
      mark0: () => {},
      mark1: () => {},
      minCycles: () => [0n, 0n],
      rdtsc: () => 0n,
      runInRealtimePriority: (func: () => unknown) => func(),
    } as unknown as Rdtsc
  }

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./prepareMeasurement.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(446)
  })

  it('takes the argument rdtsc, or the default counter without it', () => {
    const args = { time: 1, timeGc: null, funcs }
    const counter = createCounter()
    expect(() => prepareMeasurement(args)).toThrow('no default rdtsc')
    expect(prepareMeasurement({ ...args, rdtsc: counter }).counter).toBe(
      counter,
    )

    const counterDefault = createCounter()
    setRdtscDefault(counterDefault)
    expect(prepareMeasurement(args).counter).toBe(counterDefault)
    expect(prepareMeasurement({ ...args, rdtsc: null }).counter).toBe(
      counterDefault,
    )
    expect(prepareMeasurement({ ...args, rdtsc: counter }).counter).toBe(
      counter,
    )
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
