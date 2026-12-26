import * as v8 from 'v8'
import * as vm from 'vm'
import type { GcTools } from './types'
import { measureGcCyclesPerByte } from './measureGcCyclesPerByte'
import {
  addGcCallbacks,
  bytesMark,
  allocatedBytesSinceMark,
  gcLastCycles,
  promotedBytesSinceMark,
  allocatedInOldGenerationBytesSinceMark,
  fullGcCount,
  youngGcCount,
} from './binding'

type GcRun = (options: { type: 'minor' }) => void

let gcTools: undefined | GcTools

/**
 * Returns the functions for measuring garbage collection in Node, created on the first call, which throws where
 * this Node cannot provide them
 */
export function getGcToolsNative(): GcTools {
  if (gcTools === void 0) {
    gcTools = createGcToolsNative()
  }
  return gcTools
}

function createGcToolsNative(): GcTools {
  const gc = exposeGc()
  addGcCallbacks()

  // Without a young collection the counters would stay as they were, and every call would read as keeping nothing
  function collectYoungGeneration(): void {
    const youngGcCountBefore = youngGcCount()
    gc({ type: 'minor' })
    if (youngGcCount() === youngGcCountBefore) {
      throw new Error(
        "[collectYoungGeneration] gc({type: 'minor'}) ran no young collection",
      )
    }
  }

  let cyclesPerByte: null | number = null

  // Measured once, because it takes some tenths of a second, and one price makes the results of a thread comparable
  function getCyclesPerByte(): number {
    if (cyclesPerByte == null) {
      cyclesPerByte = measureGcCyclesPerByte({
        collectYoungGeneration,
        bytesMark,
        allocatedBytesSinceMark,
        gcLastCycles,
        youngGcCount,
      })
    }
    return cyclesPerByte
  }

  return {
    bytesMark,
    allocatedBytesSinceMark,
    getCyclesPerByte,
    collectYoungGeneration,
    promotedBytesSinceMark,
    allocatedInOldGenerationBytesSinceMark,
    fullGcCount,
  }
}

// A library cannot require starting Node with --expose-gc, so the flag is set here. The gc function appears only
// in contexts created after that, so a new vm context is created to get it
function exposeGc(): GcRun {
  v8.setFlagsFromString('--expose-gc')
  const gc: null | GcRun = vm.runInNewContext(
    "typeof gc === 'function' ? gc : null",
  )
  if (gc == null) {
    throw new Error(
      "[exposeGc] no gc function after v8.setFlagsFromString('--expose-gc')",
    )
  }
  return gc
}
