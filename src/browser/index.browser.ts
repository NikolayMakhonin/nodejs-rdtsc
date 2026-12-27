import { describe, expect, it } from 'vitest'
import { getRdtscDefault } from '../rdtscDefault'
import * as entry from '.'

describe('rdtsc/browser', () => {
  it('exports everything that runs in browsers', () => {
    expect(new Set(Object.keys(entry))).toStrictEqual(
      new Set([
        'calcPerformance',
        'calcPerformanceAsync',
        'isGcToolsSupported',
        'rdtscJs',
      ]),
    )
  })

  it('measures nanoseconds by rdtscJs and measures no memory by default', () => {
    expect(getRdtscDefault()).toBe(entry.rdtscJs)
    expect(entry.isGcToolsSupported()).toBe(false)

    const CALL_TIME = 20
    const { cycles, gc } = entry.calcPerformance({
      time: 100,
      timeGc: 100,
      funcs: [
        () => {
          const timeEnd = performance.now() + CALL_TIME
          while (performance.now() < timeEnd) {
            // Waits without a sleep, whose end the browser can delay
          }
        },
      ],
    })
    // The clock can move in steps of 1 ms, so a call can show 1 ms less than it takes
    const milliseconds = Number(cycles.values[0]) / 1e6
    expect(milliseconds).toBeGreaterThanOrEqual(CALL_TIME - 1)
    expect(milliseconds).toBeLessThan(CALL_TIME * 5)
    expect(gc).toBeNull()
  })
})
