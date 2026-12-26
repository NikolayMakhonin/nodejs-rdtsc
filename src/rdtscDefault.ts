import type { Rdtsc } from './types'

let rdtscDefault: null | Rdtsc = null

/** Sets the counter of every measurement whose caller gives none. With null, such a measurement throws */
export function setRdtscDefault(rdtsc: null | Rdtsc): void {
  rdtscDefault = rdtsc
}

/** Returns the counter that setRdtscDefault has set, and throws if there is none */
export function getRdtscDefault(): Rdtsc {
  if (rdtscDefault == null) {
    throw new Error(
      '[getRdtscDefault] no default rdtsc: pass rdtsc to calcPerformance' +
        ', or import rdtsc/node or rdtsc/browser, which set the default',
    )
  }
  return rdtscDefault
}
