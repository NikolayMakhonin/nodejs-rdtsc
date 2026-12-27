import { inspect } from 'util'
import * as vm from 'vm'
import { calcMinifiedSize } from '@flemist/simple-utils/node'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { youngGcCount } from './binding'
import { calcPerformance } from './calcPerformance'
import { calcPerformanceAsync } from './calcPerformanceAsync'
import { setGcToolsDefault } from './gcToolsDefault'
import { getGcToolsNative } from './getGcToolsNative'
import { rdtscNative } from './rdtscNative'
import type { CalcPerformanceArgs, GcTools, Rdtsc } from './types'

// Holds the last created object, so that V8 cannot remove the allocations as unused
const sink: { value: unknown } = { value: null }

const CALCS = [
  ['calcPerformance', calcPerformance],
  ['calcPerformanceAsync', calcPerformanceAsync],
] as const

it('size', async () => {
  expect(
    await calcMinifiedSize([
      new URL('./calcPerformance.ts', import.meta.url),
      new URL('./calcPerformanceAsync.ts', import.meta.url),
    ]),
  ).toBeLessThanOrEqual(1234)
})

describe('with a fake counter', () => {
  // What a measurement has called, in this order
  let log: string[] = []
  // Every reading of the clock is 1 ms later than the one before
  let time = 0
  let funcsCount = 0
  let allocatedBytes = 0
  let allocatedBytesAtMark = 0

  const counter: Rdtsc = {
    init: count => {
      log.push(`init ${count}`)
      funcsCount = count
    },
    markStart: () => log.push('markStart'),
    markEnd: () => log.push('markEnd'),
    minCycles: () => [10n, 30n].slice(0, funcsCount),
    // Counts 8 cycles per millisecond
    rdtsc: () => BigInt(time * 8),
    runInRealtimePriority: <T>(func: () => T) => {
      log.push('priority')
      return func()
    },
  }

  const gcTools: GcTools = {
    getCyclesPerByte: () => 0.5,
    bytesMark: () => {
      log.push('checkStart')
      allocatedBytesAtMark = allocatedBytes
    },
    allocatedBytesSinceMark: () => {
      log.push('checkEnd')
      return allocatedBytes - allocatedBytesAtMark
    },
    collectYoungGeneration: () => {},
    promotedBytesSinceMark: () => 0,
    allocatedInOldGenerationBytesSinceMark: () => 0,
    fullGcCount: () => 0,
  }

  const funcs = [
    () => {
      log.push('func 0')
      allocatedBytes += 8
    },
    () => {
      log.push('func 1')
      allocatedBytes += 40
    },
  ]

  beforeEach(() => {
    log = []
    time = 0
    vi.spyOn(performance, 'now').mockImplementation(() => {
      time++
      return time
    })
    setGcToolsDefault(() => gcTools)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe.each(CALCS)('%s', (_, calc) => {
    it('calls the functions in turn between the marks, at the priority of the counter', async () => {
      const result = await calc({
        rdtsc: counter,
        time: 2,
        timeGc: null,
        funcs,
      })
      const round = [
        'markStart',
        'func 0',
        'markEnd',
        'markStart',
        'func 1',
        'markEnd',
      ]
      expect(log).toStrictEqual(['priority', 'init 2', ...round, ...round])
      expect(result).toStrictEqual({
        calcInfo: {
          iterationCycles: 4,
          iterations: 4,
          funcsCount: 2,
          testTime: 2,
        },
        cycles: {
          values: [10n, 30n],
          absoluteDiff: [20],
          relativeDiff: undefined,
        },
        gc: null,
      })
    })

    it('with timeGc, then checks the memory of an empty function and of every function', async () => {
      const { cycles, gc } = await calc({
        rdtsc: counter,
        time: 1,
        timeGc: 0,
        funcs,
      })
      const cyclesRound = [
        ...['markStart', 'func 0', 'markEnd'],
        ...['markStart', 'func 1', 'markEnd'],
      ]
      const gcRound = [
        ...['checkStart', 'checkEnd'],
        ...['checkStart', 'func 0', 'checkEnd'],
        ...['checkStart', 'func 1', 'checkEnd'],
      ]
      expect(log).toStrictEqual([
        'priority',
        'init 2',
        ...cyclesRound,
        ...gcRound,
        ...gcRound,
        ...gcRound,
      ])
      expect(gc!.allocatedBytes.values).toStrictEqual([8, 40])
      expect(gc!.memory.values).toStrictEqual([4n, 20n])
      expect(cycles.values).toStrictEqual([14n, 50n])
    })

    it('fails with the error of a function', async () => {
      const error = new Error('test')
      await expect(async () =>
        calc({
          rdtsc: counter,
          time: 1,
          timeGc: null,
          funcs: [
            () => {
              throw error
            },
          ],
        }),
      ).rejects.toBe(error)
    })

    it('fails for a wrong argument', async () => {
      for (const wrongArgs of [
        { time: 0 },
        { timeGc: -1 },
        { funcs: [] },
        { funcs: null },
        { funcs: [null] },
      ]) {
        const args = { rdtsc: counter, time: 1, timeGc: null, funcs }
        await expect(async () =>
          calc({ ...args, ...wrongArgs } as CalcPerformanceArgs),
        ).rejects.toThrow()
      }
    })
  })

  it('calcPerformanceAsync awaits every call before it ends the measurement of the call', async () => {
    await calcPerformanceAsync({
      rdtsc: counter,
      time: 1,
      timeGc: 0,
      funcs: [
        async () => {
          log.push('start')
          await Promise.resolve()
          log.push('end')
        },
      ],
    })
    const gcRound = [
      ...['checkStart', 'checkEnd'],
      ...['checkStart', 'start', 'end', 'checkEnd'],
    ]
    expect(log).toStrictEqual([
      'priority',
      'init 1',
      ...['markStart', 'start', 'end', 'markEnd'],
      ...gcRound,
      ...gcRound,
      ...gcRound,
    ])
  })

  it('calcPerformanceAsync rejects its promise for a wrong argument, and does not throw itself', async () => {
    const promise = calcPerformanceAsync({ time: 0, timeGc: null, funcs })
    await expect(promise).rejects.toThrow(
      '[validateCalcPerformanceArgs] time (0)',
    )
  })
})

describe.each(CALCS)('%s in Node.js', (_, calc) => {
  beforeAll(() => {
    setGcToolsDefault(getGcToolsNative)
    // Creates the tools, which set --expose-gc, so that every test can get the global gc from a new vm context
    getGcToolsNative()
  })

  it('ten times as much work takes about ten times as many cycles', async () => {
    const result = await calc({
      rdtsc: rdtscNative,
      time: 100,
      timeGc: null,
      funcs: [
        () => {},
        () => {
          work(1000)
        },
        () => {
          work(10000)
        },
      ],
    })
    const [ratio] = result.cycles.relativeDiff!
    expect(ratio, inspect(result)).toBeGreaterThan(8)
    expect(ratio, inspect(result)).toBeLessThan(12)
  })

  it('allocatedBytes follow the objects that the functions create', async () => {
    const result = await calc({
      rdtsc: rdtscNative,
      time: 100,
      timeGc: 100,
      funcs: [
        () => {},
        () => {
          createObjects(10)
        },
        () => {
          createObjects(100)
        },
      ],
    })
    const { allocatedBytes, memory } = result.gc!
    // The empty function allocates nothing. So 0 shows that the measurement leaves out the bytes of its own code, such as
    // the promise of an await
    expect(allocatedBytes.values[0]).toBe(0)
    // Ten times as many of the same objects take ten times as many bytes
    expect(allocatedBytes.relativeDiff![0]).toBeCloseTo(10, 0)
    expect(memory.values[2]).toBeGreaterThan(memory.values[1])
  })

  it('allocatedBytes count what collections inside a call take out of the young generation', async () => {
    const result = await calc({
      rdtsc: rdtscNative,
      time: 100,
      timeGc: 300,
      funcs: [
        () => {
          createObjects(400_000)
        },
        () => {
          createObjects(4_000_000)
        },
      ],
    })
    const bytes = result.gc!.allocatedBytes.values
    // Ten times as many of the same objects take ten times as many bytes
    expect(bytes[1] / bytes[0]).toBeCloseTo(10, 0)
    // Four million objects take 128 MB, and the young generation holds up to 64 MB, in Node.js 24. So collections run
    // inside every call of the second function
    const collectionsCountBefore = youngGcCount()
    createObjects(4_000_000)
    expect(youngGcCount()).toBeGreaterThan(collectionsCountBefore)
  })

  it('uncollectedBytes count what a call leaves in use', async () => {
    const kept: unknown[] = []
    const result = await calc({
      rdtsc: rdtscNative,
      time: 1,
      timeGc: 100,
      funcs: [
        () => {},
        () => {
          createObjects(100)
        },
        () => {
          createObjects(1000)
        },
        () => {
          kept.push({ value: 0 })
        },
      ],
    })
    const { uncollectedBytes, allocatedInOldGenerationBytes } = result.gc!
    // The empty function takes nothing, so 0 shows that the measurement leaves out the bytes of its own code
    expect(allocatedInOldGenerationBytes.values[0]).toBe(0)
    // Each call of the others keeps one object of the same shape: createObjects its last one in sink, however many it
    // creates, and the last function one in kept
    expect(kept.length).toBeGreaterThan(0)
    const objectBytes = uncollectedBytes.values[1]
    expect(objectBytes).toBeGreaterThan(0)
    expect(uncollectedBytes.values).toStrictEqual([
      0,
      objectBytes,
      objectBytes,
      objectBytes,
    ])
  })

  it('an object that a call keeps counts also if V8 begins to create it straight in the old generation', async () => {
    const kept: unknown[] = []
    function keepObject(): void {
      kept.push({ value: 0 })
    }
    // These calls show V8 that the objects live long. In Node.js 24 and 26, it then moves their creation to the old
    // generation while the memory is measured
    for (let i = 0; i < 100_000; i++) {
      keepObject()
    }
    const result = await calc({
      rdtsc: rdtscNative,
      time: 1,
      timeGc: 300,
      funcs: [keepObject],
    })
    expect(kept.length).toBeGreaterThan(100_000)
    const { uncollectedBytes, allocatedInOldGenerationBytes } = result.gc!
    // An object with one property has four fields of 8 bytes: map, properties, elements, and the property
    expect(
      uncollectedBytes.values[0] + allocatedInOldGenerationBytes.values[0],
      inspect(result),
    ).toBe(32)
  })

  it('what V8 creates straight in the old generation counts in allocatedInOldGenerationBytes, not in uncollectedBytes', async () => {
    const result = await calc({
      rdtsc: rdtscNative,
      time: 1,
      timeGc: 100,
      funcs: [
        () => {
          // V8 creates the string of a fractional number directly in the old generation. If uncollectedBytes
          // counted it, uncollectedBytes would be larger than allocatedBytes
          sink.value = String(Math.random())
        },
      ],
    })
    const { allocatedBytes, uncollectedBytes, allocatedInOldGenerationBytes } =
      result.gc!
    expect(uncollectedBytes.values[0]).toBeLessThanOrEqual(
      allocatedBytes.values[0],
    )
    expect(allocatedInOldGenerationBytes.values[0]).toBeGreaterThan(0)
  })

  it('fails for a function with a full collection in every call', async () => {
    const gc = getGc()
    await expect(async () =>
      calc({
        rdtsc: rdtscNative,
        time: 1,
        timeGc: 100,
        funcs: [
          () => {
            // Without arguments, it runs a full collection
            gc()
          },
        ],
      }),
    ).rejects.toThrow(
      'the bytes of funcs[0] cannot be measured: each of 20 calls caused a full collection',
    )
  })

  it('cycles of a call leave out the collections during it', async () => {
    const gc = getGc()
    let collectionCyclesMin = Infinity
    for (let i = 0; i < 10; i++) {
      const cyclesStart = rdtscNative.rdtsc()
      gc({ type: 'minor' })
      collectionCyclesMin = Math.min(
        collectionCyclesMin,
        Number(rdtscNative.rdtsc() - cyclesStart),
      )
    }
    const result = await calc({
      rdtsc: rdtscNative,
      time: 100,
      timeGc: null,
      funcs: [
        () => {
          gc({ type: 'minor' })
        },
      ],
    })
    // The counter subtracts the collection itself, so only the call of gc is left. It took 12 to 28 microseconds by
    // measurement, much less than half of a collection
    expect(Number(result.cycles.values[0]), inspect(result)).toBeLessThan(
      collectionCyclesMin / 2,
    )
  })
})

/** Takes time in proportion to count */
function work(count: number): void {
  let value = 0
  for (let i = 0; i < count; i++) {
    value = Math.imul(value, 31) + i
  }
  sink.value = value
}

/** Returns the global function gc. It exists in every new context, because getGcToolsNative has set --expose-gc */
function getGc(): NodeJS.GCFunction {
  return vm.runInNewContext('gc') as NodeJS.GCFunction
}

function createObjects(count: number): void {
  for (let i = 0; i < count; i++) {
    sink.value = { value: i }
  }
}
