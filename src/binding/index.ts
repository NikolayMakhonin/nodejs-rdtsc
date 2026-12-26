import { binding } from './binding'

export { isWin, ThreadPriority, ProcessPriority } from './binding'

export const {
  init,
  mark0,
  mark1,
  minCycles,
  rdtsc,
  getThreadPriority,
  setThreadPriority,
  getProcessPriority,
  setProcessPriority,
  addGcCallbacks,
  bytesMark,
  allocatedBytesSinceMark,
  promotedBytesSinceMark,
  allocatedInOldGenerationBytesSinceMark,
  fullGcCount,
  gcLastCycles,
  youngGcCount,
} = binding
