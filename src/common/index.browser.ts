import { afterEach, describe, expect, it, vi } from 'vitest'
import { setRdtscDefault } from '../rdtscDefault'

describe('rdtsc/common', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    ['a script', { env: {} }],
    ['the npm package process', { env: {}, versions: {} }],
    ['nothing', undefined],
  ])(
    'calcPerformance measures by default on a page where %s defines a global process',
    async (name, process) => {
      vi.stubGlobal('process', process)
      setRdtscDefault(null)
      // The entry looks for Node.js when it loads, and a query makes it load again
      const url = `./index.ts?${encodeURIComponent(name)}`
      const { calcPerformance } = (await import(
        /* @vite-ignore */ url
      )) as typeof import('.')
      const { calcInfo } = calcPerformance({
        time: 1,
        timeGc: null,
        funcs: [() => {}],
      })
      expect(calcInfo.iterations).toBeGreaterThan(0)
    },
  )
})
