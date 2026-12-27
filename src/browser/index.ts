import { setRdtscDefault } from '../rdtscDefault'
import { rdtscJs } from '../rdtscJs'

// The entry common sets this counter only outside of Node.js. Jest loads this entry in Node.js, where it runs the tests
// of pages by jsdom, so the counter has to be set here too
// docs: https://jestjs.io/docs/configuration#custom-export-conditions
setRdtscDefault(rdtscJs)

export * from '../common'
