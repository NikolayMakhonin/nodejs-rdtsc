import { describe, expect, it } from 'vitest'
import { getRdtscDefault } from '../rdtscDefault'
import { calcPerformance, rdtscJs } from '.'

describe('rdtsc/common', () => {
  it('sets no default counter in Node.js, so that calcPerformance names the right entry', () => {
    expect(() =>
      calcPerformance({ time: 1, timeGc: null, funcs: [() => {}] }),
    ).toThrow('import rdtsc/node')
  })
})

// Stands here, because the projects of vitest for Node.js take no test from src/browser
describe('rdtsc/browser', () => {
  it('sets rdtscJs as the default counter in Node.js too', async () => {
    // An entry sets its counter when it loads, so this one must load after the test above
    await import('../browser')
    expect(getRdtscDefault()).toBe(rdtscJs)
  })
})
