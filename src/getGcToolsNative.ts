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

let gcTools: undefined | GcTools

/**
 * Returns the functions for measuring garbage collection in Node.js. The first call creates them. For this, it turns
 * on the flag --expose-gc of the whole process, and it throws if this Node.js cannot provide them
 */
export function getGcToolsNative(): GcTools {
  gcTools ??= createGcToolsNative()
  return gcTools
}

function createGcToolsNative(): GcTools {
  const gc = exposeGc()
  addGcCallbacks()

  function collectYoungGeneration(): void {
    const youngGcCountBefore = youngGcCount()
    gc({ type: 'minor' })
    if (youngGcCount() === youngGcCountBefore) {
      // V8 runs a full collection instead when it has begun to prepare one, which large typed arrays cause. V8 of
      // Node.js 22 does so only when the memory is also far above its limit. After that, it runs young ones again
      // see: https://github.com/nodejs/node/blob/v26.15.1/deps/v8/src/heap/heap.cc#L646-L649
      gc({ type: 'minor' })
    }
    // Without a young collection the counters would stay as they were, and every call would read as keeping nothing
    if (youngGcCount() === youngGcCountBefore) {
      throw new Error(
        "[collectYoungGeneration] gc({type: 'minor'}) ran no young collection",
      )
    }
  }

  let cyclesPerByte: undefined | number

  // Measured once, because it takes some tenths of a second, and one price makes the results of a thread comparable
  function getCyclesPerByte(): number {
    cyclesPerByte ??= measureGcCyclesPerByte({
      collectYoungGeneration,
      collectAllGenerations: () => {
        // Without arguments, it runs a full collection
        gc()
      },
      bytesMark,
      allocatedBytesSinceMark,
      gcLastCycles,
      youngGcCount,
    })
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

// A library cannot require starting Node.js with --expose-gc, so the flag is set here. The gc function appears only
// in contexts created after that, so a new vm context is created to get it
function exposeGc(): NodeJS.GCFunction {
  v8.setFlagsFromString('--expose-gc')
  return vm.runInNewContext('gc') as NodeJS.GCFunction
}
