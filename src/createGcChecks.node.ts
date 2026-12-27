import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it, vi } from 'vitest'
import { createGcChecks, type GcChecks } from './createGcChecks'
import type { GcTools } from './types'

describe('createGcChecks', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./createGcChecks.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(2037)
  })

  it('measures each kind of bytes of every function, without those of the empty function', () => {
    const { gcTools, createFunc } = createFakeHeap()
    const gcChecks = createGcChecks(
      gcTools,
      [
        createFunc([{ allocated: 48 }]),
        createFunc([{ allocated: 56, uncollected: 32 }]),
        createFunc([
          { allocated: 64, uncollected: 16, allocatedInOldGeneration: 40 },
        ]),
      ],
      0,
    )
    runRounds(gcChecks)
    expect(gcChecks.getMeasurement()).toStrictEqual({
      allocatedBytes: [48, 56, 64],
      uncollectedBytes: [0, 32, 16],
      allocatedInOldGenerationBytes: [0, 0, 40],
      cyclesPerByte: 2,
    })
  })

  it.each(['allocated', 'uncollected', 'allocatedInOldGeneration'] as const)(
    '%s bytes are the smallest that two checks in a row read, and the rounds end when a later check reads no fewer',
    kind => {
      function test(
        callsBytes: number[],
        expectedBytes: number,
        expectedRoundsCount: number,
      ): void {
        const { gcTools, createFunc } = createFakeHeap()
        const func = createFunc(callsBytes.map(o => ({ [kind]: o })))
        const gcChecks = createGcChecks(gcTools, [func], 0)
        expect(runRounds(gcChecks)).toBe(expectedRoundsCount)
        expect(gcChecks.getMeasurement()[`${kind}Bytes`]).toStrictEqual([
          expectedBytes,
        ])
      }

      test([48], 48, 3)
      test([48, 48, 56, 48], 48, 3)
      // The first checks read too much
      test([1000, 48], 48, 4)
      test([1000, 200, 48], 48, 5)
      test([1000, 1000, 48], 48, 5)
      // Single checks read too little
      test([8, 48], 48, 4)
      test([48, 48, 8, 48], 48, 4)
      test([48, 48, 8, 16, 48], 48, 5)
      test([48, 8, 48, 8, 48], 48, 7)
      // The bytes get fewer after a repeat
      test([48, 48, 8], 8, 5)
    },
  )

  it('a larger number that repeats later does not count', () => {
    const { gcTools, createFunc } = createFakeHeap()
    const gcChecks = createGcChecks(
      gcTools,
      [
        createFunc([{ allocated: 48 }, { allocated: 48 }, { allocated: 56 }]),
        // Needs five rounds, so the first function shows 56 bytes three times
        createFunc([{ allocated: 1000 }, { allocated: 200 }, { allocated: 8 }]),
      ],
      0,
    )
    expect(runRounds(gcChecks)).toBe(5)
    expect(gcChecks.getMeasurement().allocatedBytes).toStrictEqual([48, 8])
  })

  it('all bytes of a function come from the same check, also if V8 begins to create its objects in another generation', () => {
    function test(
      callBefore: FakeCall,
      callAfter: FakeCall,
      expected: FakeCall,
    ): void {
      const { gcTools, createFunc } = createFakeHeap()
      const gcChecks = createGcChecks(
        gcTools,
        [
          createFunc([callBefore, callBefore, callBefore, callAfter]),
          // Needs eight rounds, so the first function shows the bytes of callAfter five times
          createFunc([600, 500, 400, 300, 200, 8].map(o => ({ allocated: o }))),
        ],
        0,
      )
      expect(runRounds(gcChecks)).toBe(8)
      const bytes = gcChecks.getMeasurement()
      expect({
        allocated: bytes.allocatedBytes[0],
        uncollected: bytes.uncollectedBytes[0],
        allocatedInOldGeneration: bytes.allocatedInOldGenerationBytes[0],
      }).toStrictEqual(expected)
    }

    const young = {
      allocated: 32,
      uncollected: 32,
      allocatedInOldGeneration: 0,
    }
    const old = { allocated: 0, uncollected: 0, allocatedInOldGeneration: 32 }
    // While V8 learns how long the objects of a function live, it creates a note of 16 bytes behind each of them
    const youngWithNote = { ...young, allocated: 48 }
    test(young, old, young)
    test(old, young, young)
    test(youngWithNote, old, old)
    test(old, youngWithNote, old)
  })

  it.each(['duringCall', 'atRequest'] as const)(
    'a check with a full collection %s does not count',
    fullGc => {
      const { gcTools, createFunc } = createFakeHeap()
      const bytes = {
        allocated: 48,
        uncollected: 32,
        allocatedInOldGeneration: 40,
      }
      const func = createFunc([
        { ...bytes, fullGc },
        { ...bytes, fullGc },
        bytes,
        { ...bytes, fullGc },
        bytes,
      ])
      const gcChecks = createGcChecks(gcTools, [func], 0)
      // Only the checks 3, 5, and 6 count
      expect(runRounds(gcChecks)).toBe(6)
      expect(gcChecks.getMeasurement()).toStrictEqual({
        allocatedBytes: [48],
        uncollectedBytes: [32],
        allocatedInOldGenerationBytes: [40],
        cyclesPerByte: 2,
      })
    },
  )

  it('the objects that earlier code has left do not count', () => {
    const { gcTools, call, createFunc } = createFakeHeap()
    call({ uncollected: 5000 })
    const gcChecks = createGcChecks(
      gcTools,
      [createFunc([{ uncollected: 32 }])],
      0,
    )
    runRounds(gcChecks)
    expect(gcChecks.getMeasurement().uncollectedBytes).toStrictEqual([32])
  })

  it('the rounds go on until the time is over, which begins after getCyclesPerByte', () => {
    let time = 1000
    const performanceNow = vi
      .spyOn(performance, 'now')
      .mockImplementation(() => time)
    const gcTools: GcTools = {
      ...createFakeHeap().gcTools,
      getCyclesPerByte: () => {
        time += 300
        return 2
      },
    }
    function func(): void {
      time += 10
    }
    try {
      const gcChecks = createGcChecks(gcTools, [func], 50)
      expect(runRounds(gcChecks)).toBe(5)
    } finally {
      performanceNow.mockRestore()
    }
  })

  it('throws at the 20th call of a function that has not shown its bytes', () => {
    function test(calls: FakeCall[], expectedReason: string): void {
      const { gcTools, createFunc } = createFakeHeap()
      const func = vi.fn(createFunc(calls))
      const gcChecks = createGcChecks(gcTools, [() => {}, func], 0)
      expect(() => runRounds(gcChecks)).toThrow(
        new Error(
          `[checkEnd] the bytes of funcs[1] cannot be measured: ${expectedReason}`,
        ),
      )
      expect(func).toHaveBeenCalledTimes(20)
    }

    const NOT_REPEATED =
      '20 calls never took the same bytes twice in a row; a measured function has to do the same work on every call'
    const ONLY_FULL_GC =
      'each of 20 calls caused a full collection; with timeGc null, calcPerformance measures only the cycles'
    const sizes = Array.from({ length: 20 }, (_, i) => i * 8)
    test(
      sizes.map(o => ({ allocated: o })),
      NOT_REPEATED,
    )
    test(
      sizes.map(o => ({ uncollected: o })),
      NOT_REPEATED,
    )
    test(
      sizes.map(o => ({ allocatedInOldGeneration: o })),
      NOT_REPEATED,
    )
    test([{ fullGc: 'duringCall' }], ONLY_FULL_GC)
    // One reading, which nothing can repeat
    test([{}, { fullGc: 'duringCall' }], NOT_REPEATED)
  })

  it('measures a function that repeats its bytes only at the 20th call', () => {
    const { gcTools, createFunc } = createFakeHeap()
    // The calls 19 and 20 are the first two in a row with the same bytes
    const func = createFunc(
      Array.from({ length: 19 }, (_, i) => ({ allocated: 1000 - i * 8 })),
    )
    const gcChecks = createGcChecks(gcTools, [func], 0)
    expect(runRounds(gcChecks)).toBe(21)
    expect(gcChecks.getMeasurement().allocatedBytes).toStrictEqual([856])
  })

  it('throws if the bytes of the empty function never repeat', () => {
    const { gcTools, call } = createFakeHeap()
    let marksCount = 0
    const gcToolsWithNoise: GcTools = {
      ...gcTools,
      bytesMark: () => {
        gcTools.bytesMark()
        marksCount++
        call({ allocated: marksCount })
      },
    }
    const gcChecks = createGcChecks(gcToolsWithNoise, [() => {}], 0)
    expect(() => runRounds(gcChecks)).toThrow(
      '[checkEnd] the bytes of the empty function cannot be measured: 20 calls never took the same bytes',
    )
  })

  it('getMeasurement throws if a function shows fewer bytes than the empty function', () => {
    const { gcTools, createFunc } = createFakeHeap()
    const gcChecks = createGcChecks(
      gcTools,
      [createFunc([{ uncollected: -8 }])],
      0,
    )
    runRounds(gcChecks)
    expect(() => gcChecks.getMeasurement()).toThrow(
      new Error(
        '[getMeasurement] uncollectedBytes of funcs[0] (-8) are below those of the empty function',
      ),
    )
  })
})

/** Runs rounds of checks as calcPerformance does, and returns their number */
function runRounds(gcChecks: GcChecks): number {
  let roundsCount = 0
  do {
    for (let i = 0; i < gcChecks.funcs.length; i++) {
      gcChecks.checkStart()
      gcChecks.funcs[i]()
      gcChecks.checkEnd(i)
    }
    roundsCount++
  } while (gcChecks.isRoundNeeded())
  return roundsCount
}

type FakeCall = {
  allocated?: number
  uncollected?: number
  allocatedInOldGeneration?: number
  /** When V8 runs a full collection: during the call, or later, at the next request for a young one */
  fullGc?: 'duringCall' | 'atRequest'
}

type FakeHeap = {
  gcTools: GcTools
  /** Takes the given bytes, as a function that runs now */
  call: (bytes: FakeCall) => void
  /** Creates a function that takes the bytes of the first item in its first call, and so on, then always the last ones */
  createFunc: (calls: FakeCall[]) => () => void
}

function createFakeHeap(): FakeHeap {
  const counts = { allocated: 0, promoted: 0, allocatedInOldGeneration: 0 }
  let marks = { ...counts }
  let fullGcCount = 0
  let collectionsCount = 0
  let isFullGcNeeded = false
  // The bytes in use in the young generation that no collection has seen yet, and those that one has left there
  let newBytes = 0
  let survivedBytes = 0

  // Frees old objects, so the counts of the old generation are wrong after it
  function runFullGc(): void {
    fullGcCount++
    counts.promoted -= 1000
    counts.allocatedInOldGeneration -= 1000
  }

  function call(bytes: FakeCall): void {
    counts.allocated += bytes.allocated ?? 0
    newBytes += bytes.uncollected ?? 0
    counts.allocatedInOldGeneration += bytes.allocatedInOldGeneration ?? 0
    if (bytes.fullGc === 'duringCall') {
      runFullGc()
    }
    isFullGcNeeded = bytes.fullGc === 'atRequest'
  }

  const gcTools: GcTools = {
    getCyclesPerByte: () => 2,
    bytesMark: () => {
      marks = { ...counts }
      // The code around every call takes some bytes too
      call({ allocated: 16, uncollected: 24, allocatedInOldGeneration: 8 })
    },
    collectYoungGeneration: () => {
      counts.promoted += survivedBytes
      survivedBytes = newBytes
      newBytes = 0
      // These two counts have to be read before the collections. After them, they never repeat
      collectionsCount++
      counts.allocated += collectionsCount
      counts.allocatedInOldGeneration += collectionsCount
      if (isFullGcNeeded) {
        isFullGcNeeded = false
        runFullGc()
      }
    },
    allocatedBytesSinceMark: () => counts.allocated - marks.allocated,
    promotedBytesSinceMark: () => counts.promoted - marks.promoted,
    allocatedInOldGenerationBytesSinceMark: () =>
      counts.allocatedInOldGeneration - marks.allocatedInOldGeneration,
    fullGcCount: () => fullGcCount,
  }

  function createFunc(calls: FakeCall[]): () => void {
    let index = 0
    return () => {
      call(calls[Math.min(index, calls.length - 1)])
      index++
    }
  }

  return { gcTools, call, createFunc }
}
