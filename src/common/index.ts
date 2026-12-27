import { setRdtscDefault } from '../rdtscDefault'
import { rdtscJs } from '../rdtscJs'

// A page can have a global process too, from a polyfill such as the npm package process, whose versions are empty
const { process } = globalThis as {
  process?: { versions?: { node?: string } }
}
// The conditions of package.json lead browsers to the entry browser, and Node.js to the entry node. A tool that ignores
// them takes this entry. In browsers, this entry sets the same default counter as the entry browser. In Node.js, it sets
// none, so that nobody measures there by the less exact counter of browsers unnoticed. calcPerformance then throws an
// error that names the entry node
if (process?.versions?.node == null) {
  setRdtscDefault(rdtscJs)
}

export { calcPerformance } from '../calcPerformance'
export { calcPerformanceAsync } from '../calcPerformanceAsync'
export { isGcToolsSupported } from '../gcToolsDefault'
export { rdtscJs } from '../rdtscJs'

export type {
  CalcPerformanceArgs,
  CalcPerformanceResult,
  CalcPerformanceValues,
  CalcPerformanceGc,
  Rdtsc,
} from '../types'
