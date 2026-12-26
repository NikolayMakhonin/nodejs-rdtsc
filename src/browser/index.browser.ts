import { describe, expect, it } from 'vitest'
import { calcPerformance, isGcToolsSupported } from '.'

describe('rdtsc/browser', () => {
  it('calcPerformance measures without the rdtsc argument and measures no memory', () => {
    const result = calcPerformance({
      time: 100,
      timeGc: 100,
      funcs: [() => {}],
    })
    expect(result.calcInfo.iterations).toBeGreaterThan(0)
    expect(result.cycles.values).toEqual([expect.any(BigInt)])
    expect(result.gc).toBe(null)
  })

  it('isGcToolsSupported is false', () => {
    expect(isGcToolsSupported()).toBe(false)
  })
})
