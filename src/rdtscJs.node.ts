import { describe, expect, it } from 'vitest'
import { calcPerformance } from './calcPerformance'
import { rdtscJs } from './rdtscJs'

describe('rdtscJs', () => {
  it('keeps the minimum of all calls', () => {
    let isFirstCall = true
    const { cycles } = calcPerformance({
      rdtsc: rdtscJs,
      time: 100,
      timeGc: null,
      funcs: [
        () => {
          if (isFirstCall) {
            isFirstCall = false
            const timeEnd = performance.now() + 10
            while (performance.now() < timeEnd) {
              // The first call takes 10 ms: if the result kept the first call instead of the minimum, the check below
              // would fail
            }
          }
        },
      ],
    })
    // In Node.js, rdtscJs counts nanoseconds
    expect(cycles.values[0]).toBeLessThan(1_000_000n)
  })
})
