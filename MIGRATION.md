# Migration guide

This guide lists only the changes after which your code still compiles and passes the type check, but works differently. Search it for the names of the functions and objects that you use, and check the places of your code that use them.

## From version 6 to 7

### `calcPerformance`, `calcPerformanceAsync`

If you pass `timeGc`, the results are greater than in version 6 for every function that creates objects. Version 6 counted too few cycles for the garbage collections that these objects cause. This concerns `gc.cyclesPerByte`, `gc.memory`, and `cycles`, which includes `gc.memory`. For example, `gc.memory` of a function that creates 5552 bytes of objects was 103 to 140 cycles in version 6, and on the same computer it is now 197 to 314 cycles. `gc.logic` and the numbers of bytes have not changed.

So do not compare new results with results of version 6 that you have written down, for example in the comments of a test. Measure again everything that you compare.

### `ThreadPriority`, `ProcessPriority`

These objects now hold only the names of the priorities, each with its number. In version 6 they also held the name of each number, so `Object.keys`, `Object.values`, `Object.entries`, and `for...in` gave twice as many items, names and numbers mixed. If your code picks the names out of `Object.values(ThreadPriority)`, it now finds none. Take them from the keys:

```ts
const names = Object.keys(ThreadPriority)
```

`ThreadPriority[priority]` no longer gives the name of a number, but `undefined`. TypeScript reports this, unless `noImplicitAny` is off in your project. Search for the name instead:

```ts
const name = Object.entries(ThreadPriority).find(([, value]) => value === priority)?.[0]
```

### `isGcToolsSupported`

This function now only answers. In version 6, its first call in Node.js also turned on the flag `--expose-gc` for the whole process, so every vm context that you created after it had the function `gc`. If your code takes `gc` from such a context, turn on the flag yourself first:

```ts
v8.setFlagsFromString('--expose-gc')
const gc = vm.runInNewContext('gc')
```

A measurement with `timeGc` still turns on the flag.
