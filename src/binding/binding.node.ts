import { execFile } from 'child_process'
import { once } from 'events'
import * as os from 'os'
import { setTimeout as delay } from 'timers/promises'
import { promisify } from 'util'
import { Worker } from 'worker_threads'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { calcMinifiedSize } from '../-test/calcMinifiedSize'
import {
  getProcessPriority,
  getThreadPriority,
  init,
  isWin,
  markStart,
  markEnd,
  minCycles,
  ProcessPriority,
  rdtsc,
  setProcessPriority,
  setThreadPriority,
  ThreadPriority,
} from '.'
import { bindingPath } from './binding'

describe('binding', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./binding.ts', import.meta.url),
        new URL('./index.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1243)
  })

  it('rdtsc grows with time', async () => {
    await expectCounterGrows(rdtsc)
  })

  it('loads a second time', async () => {
    // Node.js runs the initializer of the binding again for every new module object, which gets functions of its own
    const secondModule: { exports: { rdtsc?: () => bigint } } = { exports: {} }
    process.dlopen(secondModule, bindingPath)
    const secondRdtsc = secondModule.exports.rdtsc!
    expect(secondRdtsc).not.toBe(rdtsc)
    await expectCounterGrows(secondRdtsc)
  })

  describe('init, markStart, markEnd, minCycles', () => {
    it('minCycles returns the fewest cycles of each function, whose calls take turns', () => {
      init(2)
      for (const time of [3, 0, 3]) {
        measureWait(time)
        measureWait(1)
      }
      const [cyclesFirst, cyclesSecond] = minCycles()
      expect(cyclesFirst).toBeLessThan(cyclesSecond)
    })

    it('init starts a new measurement, again with the first function', () => {
      init(2)
      measureWait(0)
      init(2)
      measureWait(3)
      measureWait(1)
      const [cyclesFirst, cyclesSecond] = minCycles()
      expect(cyclesFirst).toBeGreaterThan(cyclesSecond)
    })

    it('init throws for everything except a positive integer', () => {
      for (const value of [undefined, null, 0, -1, 1.5, NaN, '2', {}]) {
        expect(() => {
          init(value as number)
        }).toThrow('[init] funcsCount is not a positive integer')
      }
    })

    it('markEnd throws in a thread without init, also after init in another one', async () => {
      init(1)
      const worker = new Worker(
        `const { parentPort, workerData } = require('worker_threads')
        try {
          require(workerData).markEnd()
          parentPort.postMessage('no error')
        } catch (err) {
          parentPort.postMessage(err.message)
        }`,
        { eval: true, workerData: bindingPath },
      )
      const [message] = (await once(worker, 'message')) as [string]
      expect(message).toBe('[markEnd] init has not been called in this thread')
    })

    it('minCycles throws if a function has not been measured since init', () => {
      init(2)
      measureWait(0)
      expect(minCycles).toThrow('[minCycles] function 1 has not been measured')
    })
  })

  it('the byte counters throw after a collection by the young mark-sweep of V8', async () => {
    const functionNames = [
      'bytesMark',
      'allocatedBytesSinceMark',
      'promotedBytesSinceMark',
      'allocatedInOldGenerationBytesSinceMark',
    ]
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--minor-ms',
      '--expose-gc',
      '-e',
      `const binding = require(${JSON.stringify(bindingPath)})
      binding.addGcCallbacks()
      binding.bytesMark()
      gc({ type: 'minor' })
      for (const name of ${JSON.stringify(functionNames)}) {
        try {
          binding[name]()
        } catch (err) {
          console.log(err.message)
        }
      }`,
    ])
    expect(stdout.trim().split('\n')).toEqual(
      functionNames.map(
        name =>
          `[${name}] V8 collected the young generation by its young mark-sweep, as with --minor-ms;` +
          ' the byte counters support exclusively the scavenger',
      ),
    )
  })

  it('the types of the priorities tell that outside of Windows there are none', () => {
    expectTypeOf(getThreadPriority).returns.toEqualTypeOf<
      undefined | ThreadPriority
    >()
    expectTypeOf(setThreadPriority).returns.toEqualTypeOf<
      undefined | ThreadPriority
    >()
    expectTypeOf(getProcessPriority).returns.toEqualTypeOf<
      undefined | ProcessPriority
    >()
    expectTypeOf(setProcessPriority).returns.toEqualTypeOf<
      undefined | ProcessPriority
    >()
  })

  describe('thread priority', () => {
    testPriority({
      get: getThreadPriority,
      set: setThreadPriority,
      priorities: Object.values(ThreadPriority),
      refusedPriority: 100 as number as ThreadPriority,
    })

    it('the priorities are listed from the lowest to the highest', () => {
      const priorities = Object.values(ThreadPriority)
      for (let i = 1; i < priorities.length; i++) {
        expect(priorities[i]).toBeGreaterThan(priorities[i - 1])
      }
    })
  })

  describe('process priority', () => {
    testPriority({
      get: getProcessPriority,
      set: setProcessPriority,
      // Without a privilege of administrators, Windows gives the highest priority in place of the realtime one
      priorities: Object.values(ProcessPriority).filter(
        o => o !== ProcessPriority.Realtime,
      ),
      // Windows reads a process priority by its bits, so it would take 100 for Idle (64), while 1 is the bit of none
      refusedPriority: 1 as number as ProcessPriority,
    })

    it.runIf(isWin)('Node.js reads the priority that each name says', () => {
      function test(priority: ProcessPriority, expected: number): void {
        setProcessPriority(priority)
        expect(os.getPriority()).toBe(expected)
      }

      const prioritiesNode = os.constants.priority
      const priorityBefore = getProcessPriority()
      try {
        test(ProcessPriority.Idle, prioritiesNode.PRIORITY_LOW)
        test(ProcessPriority.BelowNormal, prioritiesNode.PRIORITY_BELOW_NORMAL)
        test(ProcessPriority.Normal, prioritiesNode.PRIORITY_NORMAL)
        test(ProcessPriority.AboveNormal, prioritiesNode.PRIORITY_ABOVE_NORMAL)
        test(ProcessPriority.Highest, prioritiesNode.PRIORITY_HIGH)
      } finally {
        setProcessPriority(priorityBefore)
      }
    })
  })
})

async function expectCounterGrows(readCounter: () => bigint): Promise<void> {
  const cyclesStart = readCounter()
  expect(cyclesStart).toBeGreaterThan(0)
  // Without a pause, two readings can be equal, because on arm64 one step of the counter can be longer than a call
  await delay(1)
  expect(readCounter()).toBeGreaterThan(cyclesStart)
}

/** Measures one call of a function that takes the given number of milliseconds */
function measureWait(time: number): void {
  markStart()
  const timeEnd = performance.now() + time
  while (performance.now() < timeEnd) {
    // Waits without a sleep, whose end the system can delay by many milliseconds
  }
  markEnd()
}

type TestPriorityArgs<Priority> = {
  get: () => undefined | Priority
  set: (priority: undefined | null | Priority) => undefined | Priority
  priorities: Priority[]
  refusedPriority: Priority
}

// The functions for the priority of a thread and those for the priority of a process have the same contract
function testPriority<Priority extends number>({
  get,
  set,
  priorities,
  refusedPriority,
}: TestPriorityArgs<Priority>): void {
  it('every priority can be set and read, and set returns the previous one', () => {
    const priorityBefore = get()
    try {
      let previousPriority = priorityBefore
      for (const priority of priorities) {
        expect(set(priority)).toBe(previousPriority)
        previousPriority = isWin ? priority : undefined
        expect(get()).toBe(previousPriority)
      }
    } finally {
      set(priorityBefore)
    }
    expect(get()).toBe(priorityBefore)
  })

  it('a missing priority changes nothing', () => {
    const priorityBefore = get()
    expect(set(undefined)).toBe(priorityBefore)
    expect(set(null)).toBe(priorityBefore)
    expect(get()).toBe(priorityBefore)
  })

  it('a number that Windows refuses throws and changes nothing', () => {
    const priorityBefore = get()
    if (isWin) {
      expect(() => set(refusedPriority)).toThrow(
        `[${set.name}] Windows refused the priority (${refusedPriority})`,
      )
    } else {
      expect(set(refusedPriority)).toBeUndefined()
    }
    expect(get()).toBe(priorityBefore)
  })

  it.runIf(isWin)('a non-integer throws and changes nothing', () => {
    const priorityBefore = get()
    for (const value of ['2', 1.5, NaN, {}, true]) {
      expect(() => set(value as Priority)).toThrow(
        `[${set.name}] the priority is not an integer`,
      )
    }
    expect(get()).toBe(priorityBefore)
  })
}
