import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it } from 'vitest'
import { validateCalcPerformanceArgs } from './validateCalcPerformanceArgs'

describe('validateCalcPerformanceArgs', () => {
  function validate(time: unknown, timeGc: unknown): void {
    validateCalcPerformanceArgs({
      time: time as number,
      timeGc: timeGc as null | number,
      funcs: [() => {}],
    })
  }

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./validateCalcPerformanceArgs.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(407)
  })

  it('base', () => {
    for (const time of [0.5, 1000]) {
      for (const timeGc of [null, undefined, 0, 0.5, 1000]) {
        expect(() => {
          validate(time, timeGc)
        }).not.toThrow()
      }
    }
  })

  it('errors', () => {
    for (const time of [0, -1, NaN, Infinity, null, undefined, '1']) {
      expect(() => {
        validate(time, null)
      }).toThrow(
        `[validateCalcPerformanceArgs] time (${time}) is not a positive finite number`,
      )
    }
    for (const timeGc of [-1, NaN, Infinity, '1']) {
      expect(() => {
        validate(1, timeGc)
      }).toThrow(
        `[validateCalcPerformanceArgs] timeGc (${timeGc}) is not a finite number of 0 or more`,
      )
    }
    expect(() => {
      validateCalcPerformanceArgs({ time: 1, timeGc: null, funcs: [] })
    }).toThrow('[validateCalcPerformanceArgs] funcs is empty')
  })
})
