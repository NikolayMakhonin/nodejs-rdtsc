import { runInNewContext } from 'vm'
import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { calcMinifiedSize } from './-test/calcMinifiedSize'
import * as binding from './binding'
import {
  getProcessPriority,
  getThreadPriority,
  isWin,
  ProcessPriority,
  setProcessPriority,
  setThreadPriority,
  ThreadPriority,
} from './binding'
import { runInRealtimePriority } from './runInRealtimePriority'

// The functions of the binding work as they are, and a test can replace one of them for a single call
vi.mock('./binding', { spy: true })
const bindingReal = await vi.importActual<typeof binding>('./binding')

describe('runInRealtimePriority', () => {
  const threadPriorityBefore = getThreadPriority()
  const processPriorityBefore = getProcessPriority()

  function expectRaised(): void {
    if (!isWin) {
      expectRestored()
      return
    }
    expect(getThreadPriority()).toBe(ThreadPriority.Realtime)
    // Without a privilege of administrators, Windows gives the highest priority in place of the realtime one
    expect([ProcessPriority.Realtime, ProcessPriority.Highest]).toContain(
      getProcessPriority(),
    )
  }

  function expectRestored(): void {
    expect(getThreadPriority()).toBe(threadPriorityBefore)
    expect(getProcessPriority()).toBe(processPriorityBefore)
  }

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./runInRealtimePriority.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(744)
  })

  it('returns the result of func with its type', async () => {
    const result = runInRealtimePriority(() => 1)
    expectTypeOf(result).toEqualTypeOf<number>()
    expect(result).toBe(1)

    const promise = runInRealtimePriority(() => Promise.resolve(2))
    expectTypeOf(promise).toEqualTypeOf<Promise<number>>()
    expect(await promise).toBe(2)

    for (const value of [undefined, null, 'text', { value: 1 }, () => {}]) {
      expect(runInRealtimePriority(() => value)).toBe(value)
    }
  })

  it('func runs at the realtime priority, also when it throws', () => {
    runInRealtimePriority(expectRaised)
    expectRestored()

    expect(() =>
      runInRealtimePriority(() => {
        expectRaised()
        throw new Error('error of func')
      }),
    ).toThrow('error of func')
    expectRestored()
  })

  describe('the priority lasts until the end of the promise that func returns', () => {
    async function test(
      toReturned: (promise: Promise<string>) => unknown,
    ): Promise<void> {
      const { promise, resolve } = Promise.withResolvers<string>()
      const result = runInRealtimePriority(
        () => toReturned(promise) as Promise<string>,
      )
      expectRaised()
      resolve('result')
      expect(await result).toBe('result')
      expectRestored()

      const rejected = Promise.withResolvers<string>()
      const resultRejected = runInRealtimePriority(
        () => toReturned(rejected.promise) as Promise<string>,
      )
      expectRaised()
      rejected.reject(new Error('rejection'))
      // The property rejects calls a function that it gets, and outside of Windows the result can be one
      await expect(async () => resultRejected).rejects.toThrow('rejection')
      expectRestored()
    }

    it('a promise', async () => {
      await test(promise => promise)
    })

    it('a promise of another context', async () => {
      const PromiseOther = runInNewContext('Promise') as PromiseConstructor
      await test(
        promise =>
          new PromiseOther((resolve, reject) => {
            promise.then(resolve, reject)
          }),
      )
    })

    it('an object whose method then returns nothing', async () => {
      await test(promise => ({
        then(resolve: () => void, reject: () => void): void {
          promise.then(resolve, reject)
        },
      }))
    })

    it('a function with a method then', async () => {
      await test(promise => {
        function returned(): void {
          throw new Error('nobody calls the returned function')
        }
        returned.then = (resolve: () => void, reject: () => void): void => {
          promise.then(resolve, reject)
        }
        return returned
      })
    })
  })

  it('calls that overlap keep the priority until the last one ends', async () => {
    const first = Promise.withResolvers<string>()
    const last = Promise.withResolvers<string>()
    const firstResult = runInRealtimePriority(() => first.promise)
    const lastResult = runInRealtimePriority(() => last.promise)
    runInRealtimePriority(expectRaised)
    expectRaised()

    first.resolve('first')
    expect(await firstResult).toBe('first')
    expectRaised()

    last.resolve('last')
    expect(await lastResult).toBe('last')
    expectRestored()
  })

  it('only calls func outside of Windows', () => {
    const isWinSpy = vi.spyOn(binding, 'isWin', 'get').mockReturnValue(false)
    try {
      expect(
        runInRealtimePriority(() => [
          getThreadPriority(),
          getProcessPriority(),
        ]),
      ).toEqual([threadPriorityBefore, processPriorityBefore])
    } finally {
      isWinSpy.mockRestore()
    }
  })

  describe.runIf(isWin)('Windows gives less than the realtime priority', () => {
    it('the high priority is enough for the process', () => {
      vi.mocked(setProcessPriority).mockImplementationOnce(() =>
        bindingReal.setProcessPriority(ProcessPriority.Highest),
      )
      expect(runInRealtimePriority(getProcessPriority)).toBe(
        ProcessPriority.Highest,
      )
      expectRestored()
    })

    it('less than the high priority for the process throws and restores both', () => {
      vi.mocked(setProcessPriority).mockImplementationOnce(() =>
        bindingReal.setProcessPriority(ProcessPriority.AboveNormal),
      )
      expect(() => runInRealtimePriority(() => {})).toThrow(
        '[runInRealtimePriority] failed to set realtime priority; process: AboveNormal (32768); thread: Realtime (15)',
      )
      expectRestored()
    })

    it('less than the realtime priority for the thread throws and restores both', () => {
      vi.mocked(setThreadPriority).mockImplementationOnce(() =>
        bindingReal.setThreadPriority(ThreadPriority.Highest),
      )
      expect(() => runInRealtimePriority(() => {})).toThrow(
        '; thread: Highest (2)',
      )
      expectRestored()
    })
  })
})
