import { describe, expect, it } from 'vitest'
import { getGcToolsDefault } from '../gcToolsDefault'
import { getGcToolsNative } from '../getGcToolsNative'
import { getRdtscDefault } from '../rdtscDefault'
import * as entry from '.'

describe('rdtsc/node', () => {
  it('exports the whole library', () => {
    expect(new Set(Object.keys(entry))).toStrictEqual(
      new Set([
        'ProcessPriority',
        'ThreadPriority',
        'calcPerformance',
        'calcPerformanceAsync',
        'getProcessPriority',
        'getThreadPriority',
        'isGcToolsSupported',
        'isWin',
        'rdtsc',
        'rdtscJs',
        'rdtscNative',
        'runInRealtimePriority',
        'setProcessPriority',
        'setThreadPriority',
      ]),
    )
  })

  it('measures by the native counter and measures memory by default', () => {
    expect(getRdtscDefault()).toBe(entry.rdtscNative)
    expect(getGcToolsDefault()).toBe(getGcToolsNative())
    expect(entry.isGcToolsSupported()).toBe(true)
  })
})
