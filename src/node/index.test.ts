import assert from 'assert'
import {
  calcPerformance,
  calcPerformanceAsync,
  isGcToolsSupported,
  rdtsc,
  rdtscJs,
  type CalcPerformanceResult,
} from '.'
import { describe, it } from 'vitest'
import { objectToString } from '../-test/helpers/objectToString'
import { rdtscNative } from '../rdtscNative'

describe('All tests', () => {
  it('throw catch', () => {
    function testErrorFunc() {
      throw new Error('test error')
    }

    let exception: unknown
    try {
      calcPerformance({
        rdtsc: rdtscNative,
        time: 100,
        timeGc: null,
        funcs: [
          () => {
            testErrorFunc()
          },
          () => {
            // do nothing
          },
        ],
      })
    } catch (ex) {
      exception = ex
    }

    assert.ok(exception instanceof Error)
    assert.ok(exception.stack)
    assert.ok(exception.stack.indexOf('calcPerformance') > 0)
  })

  it('calcPerformance throws', () => {
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: 1000,
        timeGc: null,
        funcs: [null!, null!],
      })
    }, Error)
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: 1000,
        timeGc: null,
        funcs: [null!],
      })
    }, Error)
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: 1000,
        timeGc: null,
        funcs: null!,
      })
    }, Error)
    for (const counter of [rdtscNative, rdtscJs]) {
      assert.throws(() => {
        calcPerformance({
          rdtsc: counter,
          time: 1000,
          timeGc: null,
          funcs: [],
        })
      }, Error)
    }
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: 0,
        timeGc: null,
        funcs: [() => {}],
      })
    }, Error)
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: null!,
        timeGc: null,
        funcs: [() => {}],
      })
    }, Error)
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: 1000,
        timeGc: -1,
        funcs: [() => {}],
      })
    }, Error)
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: 1000,
        timeGc: NaN,
        funcs: [() => {}],
      })
    }, Error)
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: Infinity,
        timeGc: null,
        funcs: [() => {}],
      })
    }, Error)
    assert.throws(() => {
      calcPerformance({
        rdtsc: rdtscNative,
        time: 1000,
        timeGc: Infinity,
        funcs: [() => {}],
      })
    }, Error)
  })

  it('calcPerformanceAsync rejects invalid arguments', async () => {
    await assert.rejects(
      calcPerformanceAsync({
        rdtsc: rdtscNative,
        time: 0,
        timeGc: null,
        funcs: [() => {}],
      }),
      Error,
    )
  })

  it('gc is measured in Node unless timeGc is null', () => {
    assert.strictEqual(isGcToolsSupported(), true)

    const result = calcPerformance({
      rdtsc: rdtscNative,
      time: 50,
      timeGc: 50,
      funcs: [() => {}],
    })
    assert.ok(result.gc, objectToString(result))

    const resultWithoutGc = calcPerformance({
      rdtsc: rdtscNative,
      time: 50,
      timeGc: null,
      funcs: [() => {}],
    })
    assert.strictEqual(resultWithoutGc.gc, null)
  })

  it('calcPerformance self cycles', () => {
    const result = calcPerformance({
      rdtsc: rdtscNative,
      time: 1000,
      timeGc: null,
      funcs: [() => {}],
    })

    console.log(result)
    // 0 where one step of the counter is longer than the call, as on arm64 and on some virtual machines
    assert.ok(result.cycles.values[0] >= 0)
    assert.strictEqual(result.cycles.absoluteDiff, void 0)
  })

  it('rdtsc self cycles', () => {
    const result = calcPerformance({
      rdtsc: rdtscNative,
      time: 1000,
      timeGc: null,
      funcs: [
        () => {},
        () => {
          rdtsc()
        },
      ],
    })

    console.log('rdtsc() self =', result.cycles.absoluteDiff![0])
    // 0 where one step of the counter is longer than a call of rdtsc(), as on arm64
    assert.ok(result.cycles.absoluteDiff![0] >= 0)
    assert.strictEqual(result.cycles.relativeDiff, void 0)
  })

  it('rdtsc self cycles 2', () => {
    const result = calcPerformance({
      rdtsc: rdtscNative,
      time: 1000,
      timeGc: null,
      funcs: [
        () => {},
        () => {
          rdtsc()
        },
      ],
    })

    console.log('rdtsc() self 2 =', result.cycles.absoluteDiff![0])
    // 0 where one step of the counter is longer than a call of rdtsc(), as on arm64
    assert.ok(result.cycles.absoluteDiff![0] >= 0)
    assert.strictEqual(result.cycles.relativeDiff, void 0)
  })

  it('calc Object.keys performance', () => {
    const values: string[] = []
    const result = calcPerformance({
      rdtsc: rdtscNative,
      time: 1000,
      timeGc: null,
      funcs: [
        () => {},
        () => {
          values.push(Math.random() + '')
        },
        () => {
          values.push(Math.random() + '')
        },
      ],
    })
    console.log(values)
    console.log(result)
    // 0 where one step of the counter is longer than a call of the function, as on arm64
    assert.ok(result.cycles.absoluteDiff![0] >= 0, objectToString(result))
    assert.strictEqual(
      result.cycles.relativeDiff != null,
      result.cycles.absoluteDiff![0] > 0,
      objectToString(result),
    )
  })

  it('calc performance relativeDiff', { timeout: 1000 * 100 + 15000 }, () => {
    let count = 100
    let result: CalcPerformanceResult
    do {
      result = calcPerformance({
        rdtsc: rdtscNative,
        time: 1000,
        timeGc: null,
        funcs: [() => {}, () => {}, () => {}],
      })
    } while (result.cycles.absoluteDiff![0] !== 0 && --count >= 0)

    const absoluteDiff = result.cycles.absoluteDiff!
    assert.ok(absoluteDiff[0] <= 0)
    console.log(result)
    assert.strictEqual(absoluteDiff.length, 2)
    assert.strictEqual(result.cycles.relativeDiff, void 0)
  })
})
