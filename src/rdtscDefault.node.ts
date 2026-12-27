import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it } from 'vitest'
import { getRdtscDefault, setRdtscDefault } from './rdtscDefault'
import type { Rdtsc } from './types'

describe('rdtscDefault', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./rdtscDefault.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(255)
  })

  it('getRdtscDefault returns what setRdtscDefault has set, and throws if there is nothing', () => {
    const message =
      '[getRdtscDefault] no default rdtsc: pass rdtsc to calcPerformance' +
      ', or import rdtsc/node or rdtsc/browser, which set the default'
    expect(getRdtscDefault).toThrow(message)

    const rdtsc = {} as Rdtsc
    setRdtscDefault(rdtsc)
    expect(getRdtscDefault()).toBe(rdtsc)

    setRdtscDefault(null)
    expect(getRdtscDefault).toThrow(message)
  })
})
