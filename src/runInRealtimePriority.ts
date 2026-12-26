import {
  getProcessPriority,
  getThreadPriority,
  isWin,
  ProcessPriority,
  setProcessPriority,
  setThreadPriority,
  ThreadPriority,
} from './binding'

/**
 * Runs func at the realtime priority of the process and of the current thread, and returns its result. If func returns
 * a promise, the priority lasts until the promise settles. Without a privilege of administrators, Windows gives the
 * process only the high priority. The function throws if the process gets less than that, or the thread less than the
 * realtime priority. Outside of Windows, it only calls func
 */
export function runInRealtimePriority<T>(func: () => Promise<T>): Promise<T>
export function runInRealtimePriority<T>(func: () => T): T
export function runInRealtimePriority(func: () => unknown): unknown {
  if (!isWin) {
    return func()
  }

  realtimePriorityStart()
  let result: unknown
  try {
    result = func()
  } catch (err) {
    realtimePriorityEnd()
    throw err
  }

  // An async func keeps the priority until its promise settles
  if (isPromiseLike(result)) {
    return Promise.resolve(result).finally(realtimePriorityEnd)
  }

  realtimePriorityEnd()
  return result
}

// Calls whose func is async can overlap and end in any order, so they are counted. The first one raises the priorities,
// and the last one that ends restores the previous ones
let realtimePriorityCallsCount = 0
let previousThreadPriority: undefined | ThreadPriority
let previousProcessPriority: undefined | ProcessPriority

function realtimePriorityStart(): void {
  if (realtimePriorityCallsCount === 0) {
    previousThreadPriority = getThreadPriority()
    previousProcessPriority = getProcessPriority()
    setProcessPriority(ProcessPriority.Realtime)
    setThreadPriority(ThreadPriority.Realtime)

    const threadPriority = getThreadPriority()
    const processPriority = getProcessPriority()
    // Without the privilege "Increase scheduling priority", which administrators have, Windows gives the high priority
    // class instead of the realtime one
    // see: https://learn.microsoft.com/en-us/windows/win32/procthread/scheduling-priorities
    if (
      threadPriority !== ThreadPriority.Realtime ||
      (processPriority !== ProcessPriority.Realtime &&
        processPriority !== ProcessPriority.Highest)
    ) {
      // No call holds the priority yet, so the previous one is restored before the throw
      setProcessPriority(previousProcessPriority)
      setThreadPriority(previousThreadPriority)
      throw new Error(
        '[runInRealtimePriority] failed to set realtime priority' +
          `; process: ${getPriorityName(ProcessPriority, processPriority)} (${processPriority})` +
          `; thread: ${getPriorityName(ThreadPriority, threadPriority)} (${threadPriority})`,
      )
    }
  }
  realtimePriorityCallsCount++
}

function realtimePriorityEnd(): void {
  realtimePriorityCallsCount--
  if (realtimePriorityCallsCount === 0) {
    setProcessPriority(previousProcessPriority)
    setThreadPriority(previousThreadPriority)
  }
}

function getPriorityName(
  priorities: Record<string, number>,
  priority: undefined | number,
): undefined | string {
  return Object.keys(priorities).find(name => priorities[name] === priority)
}

// Whether await would wait for value. The check instanceof Promise would miss a promise of another context, such as one
// of the module vm
function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value != null && typeof (value as { then?: unknown }).then === 'function'
  )
}
