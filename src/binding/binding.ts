import { createRequire } from 'module'
import * as path from 'path'
import type { GcTools, Rdtsc } from '../types'

/** Whether the system is Windows. Only there do the four functions for priorities have an effect */
export const isWin = process.platform === 'win32'

export type ThreadPriority = EnumOf<typeof ThreadPriority>
export const ThreadPriority = {
  Idle: -15,
  Lowest: -2,
  BelowNormal: -1,
  Normal: 0,
  AboveNormal: 1,
  Highest: 2,
  Realtime: 15, // THREAD_PRIORITY_TIME_CRITICAL
} as const

export type ProcessPriority = EnumOf<typeof ProcessPriority>
export const ProcessPriority = {
  Idle: 0x00000040, // IDLE_PRIORITY_CLASS
  BelowNormal: 0x00004000, // BELOW_NORMAL_PRIORITY_CLASS
  Normal: 0x00000020, // NORMAL_PRIORITY_CLASS
  AboveNormal: 0x00008000, // ABOVE_NORMAL_PRIORITY_CLASS
  Highest: 0x00000080, // HIGH_PRIORITY_CLASS
  Realtime: 0x00000100, // REALTIME_PRIORITY_CLASS
} as const

type EnumOf<T> = T[keyof T]

/** What binding.cc exports: the native members of Rdtsc and GcTools, and some of its own */
type Binding = Pick<
  Rdtsc,
  'init' | 'markStart' | 'markEnd' | 'minCycles' | 'rdtsc'
> &
  Pick<
    GcTools,
    | 'bytesMark'
    | 'allocatedBytesSinceMark'
    | 'promotedBytesSinceMark'
    | 'allocatedInOldGenerationBytesSinceMark'
    | 'fullGcCount'
  > & {
    /** Returns the priority of the current thread, or undefined outside of Windows */
    getThreadPriority: () => undefined | ThreadPriority
    /**
     * Sets the priority of the current thread, and returns the previous one. Without a priority, it changes nothing. It
     * throws if Windows refuses the priority. Outside of Windows, it does nothing and returns undefined
     */
    setThreadPriority: (
      priority: undefined | null | ThreadPriority,
    ) => undefined | ThreadPriority
    /** Returns the priority of the process, or undefined outside of Windows */
    getProcessPriority: () => undefined | ProcessPriority
    /**
     * Sets the priority of the process, and returns the previous one. Without a priority, it changes nothing. It throws
     * if Windows refuses the priority. Outside of Windows, it does nothing and returns undefined
     */
    setProcessPriority: (
      priority: undefined | null | ProcessPriority,
    ) => undefined | ProcessPriority
    /**
     * Makes this thread count its garbage collections, if init has not done so yet. The functions that count bytes or
     * collections need it. It throws if V8 has no new_space or new_large_object_space, which the byte counters read
     */
    addGcCallbacks: () => void
    /** Cycles of the last garbage collection, by the same counter as rdtsc */
    gcLastCycles: () => number
    /** Number of young garbage collections since the counting began */
    youngGcCount: () => number
  }

const nodeRequire = createRequire(import.meta.url)

// The install script compiles the binding into build/Release of the package. The path starts from the package.json of
// rdtsc, because the built entries in dist and the sources in src lie at different depths
export const bindingPath = path.join(
  path.dirname(nodeRequire.resolve('rdtsc/package.json')),
  'build/Release/binding.node',
)

export const binding = nodeRequire(bindingPath) as Binding
