# Migration guide

This guide lists only the changes after which your code still compiles and passes the type check, but works differently. Search it for the names of the functions and objects that you use, and check the places of your code that use them.

## From version 6 to 7

### `calcPerformance`, `calcPerformanceAsync`

If you pass `timeGc`, the results are greater than in version 6 for every function that creates objects. Version 6 counted too few cycles for the garbage collections that these objects cause. This concerns `gc.cyclesPerByte`, `gc.memory`, and `cycles`, which includes `gc.memory`. For example, `gc.memory` of a function that creates 5552 bytes of objects was 103 to 140 cycles in version 6, and on the same computer it is now 197 to 314 cycles. `gc.logic` and the numbers of bytes have not changed.

So do not compare new results with results of version 6 that you have written down, for example in the comments of a test. Measure again everything that you compare.

### `calcPerformance`, `calcPerformanceAsync`, `rdtscJs` in browsers

In browsers, cycles are now nanoseconds. In version 6 they were microseconds there, so all of them are now 1000 times greater. For example, a call of 5 ms gives 5000000 in place of 5000. This concerns `cycles.values`, `cycles.absoluteDiff`, `calcInfo.iterationCycles`, `rdtscJs.minCycles()`, and `rdtscJs.rdtsc()`. `cycles.relativeDiff` has not changed.

If your code compares these numbers with a limit, multiply the limit by 1000. If it turns them into milliseconds, divide them by 1000000 in place of 1000.

### `rdtscJs.rdtsc` in Node.js

This function still counts nanoseconds, but from another moment. It now reads `performance.now()`, which begins at 0 when the process starts. In version 6 it read `process.hrtime.bigint()`, which is the same in all processes of a computer. If your code compares a reading of `rdtscJs.rdtsc()` with one of `process.hrtime.bigint()`, or with one that another process took by `rdtscJs.rdtsc()`, the result is now wrong. Take all these readings by `process.hrtime.bigint()` instead.

### `ThreadPriority`, `ProcessPriority`

These objects now hold only the names of the priorities, each with its number. In version 6 they also held the name of each number, so `Object.keys`, `Object.values`, `Object.entries`, and `for...in` gave twice as many items, names and numbers mixed. If your code picks the names out of `Object.values(ThreadPriority)`, it now finds none. Take them from the keys:

```ts
const names = Object.keys(ThreadPriority)
```

`ThreadPriority[priority]` no longer gives the name of a number, but `undefined`. TypeScript reports this, unless `noImplicitAny` is off in your project. Search for the name instead:

```ts
const name = Object.entries(ThreadPriority).find(([, value]) => value === priority)?.[0]
```

### `isGcToolsSupported`, now `canMeasureMemory`

`canMeasureMemory` takes the place of `isGcToolsSupported`, and it only answers. In version 6, the first call of `isGcToolsSupported` in Node.js also turned on the flag `--expose-gc` for the whole process, so every vm context that you created after it had the function `gc`. If your code takes `gc` from such a context, turn on the flag yourself first:

```ts
v8.setFlagsFromString('--expose-gc')
const gc = vm.runInNewContext('gc')
```

A measurement with `timeGc` still turns on the flag.
