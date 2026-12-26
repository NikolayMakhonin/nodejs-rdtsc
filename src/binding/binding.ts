import { createRequire } from 'module'
import * as path from 'path'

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

declare type Binding = {
  init(funcsCount: number): void
  rdtsc(): bigint
  mark0(): void
  mark1(): void
  minCycles(): bigint[]
  /** Returns the previous priority; throws if Windows refuses the new one */
  setThreadPriority(priority: ThreadPriority): ThreadPriority
  getThreadPriority(): ThreadPriority
  /** Returns the previous priority; throws if Windows refuses the new one */
  setProcessPriority(priority: ProcessPriority): ProcessPriority
  getProcessPriority(): ProcessPriority
  isWin: boolean
  /**
   * Adds the garbage collection callbacks of this thread, if init has not added them yet; the functions below need them.
   * Throws if V8 has no new_space or new_large_object_space, which the byte counters read
   */
  addGcCallbacks(): void
  /**
   * Saves the current byte counters; the three ...SinceMark functions return the change since this call.
   * After a full collection it first completes the sweeping that the collection started, which walks the old
   * generation: V8 corrects its count of the old generation when it uses swept pages, and the correction must not
   * fall between the mark and the readings.
   * It and the three ...SinceMark functions throw after a collection that the counters do not model, because their
   * values would be wrong: a young collection other than the scavenger, such as the young mark-sweep of --minor-ms
   */
  bytesMark(): void
  /** Bytes allocated in the young generation since bytesMark, including those that collections already removed */
  allocatedBytesSinceMark(): number
  /** Cycles of the last garbage collection, by the same counter as rdtsc */
  gcLastCycles(): number
  /**
   * Bytes that young collections moved from the young generation to the old one since bytesMark, less the unused rest
   * of the allocation buffers of the background threads of V8, which the collections free
   */
  promotedBytesSinceMark(): number
  /** Bytes that V8 created directly in the old generation since bytesMark */
  allocatedInOldGenerationBytesSinceMark(): number
  /** Number of full garbage collections since the callbacks were added */
  fullGcCount(): number
  /** Number of young garbage collections since the callbacks were added */
  youngGcCount(): number
}

const nodeRequire = createRequire(import.meta.url)

// The install script compiles the binding into build/Release of the package. The path starts from the package.json of
// rdtsc, because the built entries in dist and the sources in src lie at different depths
export const bindingPath = path.join(
  path.dirname(nodeRequire.resolve('rdtsc/package.json')),
  'build/Release/binding.node',
)

export default nodeRequire(bindingPath) as Binding
