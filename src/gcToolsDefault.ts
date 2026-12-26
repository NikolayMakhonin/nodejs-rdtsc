import type { GcTools } from './types'

let gcToolsGetter: null | (() => GcTools) = null

/**
 * Sets the function that returns the tools for measuring garbage collection. getGcToolsDefault calls it each time, so
 * it can create the tools at the first call
 */
export function setGcToolsDefault(getGcTools: () => GcTools): void {
  gcToolsGetter = getGcTools
}

/** Returns the tools for measuring garbage collection, or null if the runtime has none */
export function getGcToolsDefault(): null | GcTools {
  return gcToolsGetter == null ? null : gcToolsGetter()
}
