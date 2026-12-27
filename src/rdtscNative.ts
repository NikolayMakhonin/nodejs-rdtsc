import { init, markStart, markEnd, minCycles, rdtsc } from './binding'
import type { Rdtsc } from './types'
import { runInRealtimePriority } from './runInRealtimePriority'

/** The counter of the processor, read by the native binding for Node.js */
export const rdtscNative: Rdtsc = {
  init,
  markStart,
  markEnd,
  minCycles,
  rdtsc,
  runInRealtimePriority,
}
