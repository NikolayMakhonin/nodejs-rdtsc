import * as os from 'os'
import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  getProcessPriority,
  getThreadPriority,
  isWin,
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
    ).toBeLessThanOrEqual(1188)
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
  await new Promise(resolve => {
    setTimeout(resolve, 1)
  })
  expect(readCounter()).toBeGreaterThan(cyclesStart)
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
}
