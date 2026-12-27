import { describe, expect, it } from 'vitest'
import { calcPerformance } from '.'

describe('rdtsc/common', () => {
  it('sets no default counter in Node.js, so that calcPerformance names the right entry', () => {
    expect(() =>
      calcPerformance({ time: 1, timeGc: null, funcs: [() => {}] }),
    ).toThrow('import rdtsc/node')
  })
})
