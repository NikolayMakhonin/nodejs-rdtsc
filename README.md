[![NPM Version][npm-image]][npm-url]
[![NPM Downloads][downloads-image]][downloads-url]
[![Build Status][github-image]][github-url]

# Description

**The highest resolution timing in Node.js**

This module provides the cross-platform function rdtsc(), which reads the counter of the processor, and calcPerformance(), which measures how many cycles and how much memory one call of a function takes

On x86 processors rdtsc() returns the number of cycles of the time stamp counter of the processor since computer start, which the processor instruction [RDTSC (Read Time Stamp Counter)](https://en.wikipedia.org/wiki/Time_Stamp_Counter) reads. On processors since 2007 this counter runs at a fixed rate, the base frequency of the processor, whatever the current frequency of its cores, so its cycles measure time and equal the cycles of a core only while the core runs at the base frequency

On macOS rdtsc() returns `mach_absolute_time()`, and on 64-bit ARM processors the virtual counter of the system timer; both run at a fixed rate too, below the frequency of the processor

(rdtsc() - rdtsc()) is < 0, because the second call reads the counter later. On 64-bit ARM processors it can also be 0, because one step of their counter can take longer than a call

Notice: measure in one thread at a time: threads that measure in parallel take the processor cores from each other, and the priority that runInRealtimePriority sets belongs to the whole process, so one thread can restore it while another still measures

# Verified environments

Each major version is checked by its tests in the environments below; browsers are not checked. Older environments are not supported, and the install fails on processors other than x86 and 64-bit ARM. When a newer Node.js needs changes in rdtsc, its major version grows

- rdtsc 7: Node.js 22 (V8 12.4), 24 (V8 13.6), and 26 (V8 14.6) on Linux, Windows, and macOS, each on x64 and arm64
- rdtsc 6: Node.js 22 (V8 12.4) on Linux, Windows, and macOS, each on x64 and arm64

rdtsc throws where it detects that something goes otherwise than in these environments, instead of giving numbers that cannot be trusted

# Install

```bash
npm i rdtsc
```

The install compiles the native code of rdtsc on your computer, so it needs Python and C++ build tools. The [instructions of node-gyp](https://github.com/nodejs/node-gyp#installation), the tool that compiles it, tell how to get them on each system. The package manager brings node-gyp itself. If node-gyp does not find your Visual Studio, update npm or pnpm, because an old one brings a node-gyp that does not know a new Visual Studio

Newer package managers run the install script of a package only after you allow it. Until then, rdtsc works in browsers, but its import in Node.js throws an error. How to allow it:

- npm 12 and later: after the install, run `npm install-scripts approve rdtsc`, then `npm rebuild rdtsc`
- pnpm 10 and later: install by `pnpm add --allow-build=rdtsc rdtsc`
- Yarn 4.14 and later: add `"dependenciesMeta": { "rdtsc": { "built": true } }` to the `package.json` in the root of your project, then run `yarn add rdtsc`
- Bun: install by `bun add --trust rdtsc`

[Migration guide](MIGRATION.md) for updates to a new major version

# Features

## RDTSC

```js
import { rdtsc } from 'rdtsc'

console.log(rdtsc()) // 2365808188508759n: the cycles of the counter since the computer started
console.log(rdtsc() - rdtsc()) // -540n: negative, because the second call reads the counter later
```

## Calc Performance

Accuracy: +/- 4 cycles where the time stamp counter of the processor changes by 1 cycle. Some processors add several cycles to it at once, about every 10 ns: AMD Ryzen 7 PRO 6850U adds 27, so there every minimum that the counter measures is a multiple of 27 and the accuracy is +/- 27 cycles, as in the examples below, which come from this processor

calcPerformance calls the functions in turn for `time` milliseconds and keeps the minimum cycles of one call of each. The first function is the base: `absoluteDiff` holds each other value minus its value, and `relativeDiff` each further `absoluteDiff` divided by the first one, where the first one is positive. In Node.js the time of the garbage collections during a call is left out of its cycles

In browsers, the cycles are nanoseconds of `performance.now()`. Browsers move this clock in steps of 0.1 to 1 ms, or finer on pages with cross-origin isolation, and a call shorter than a step shows 0. So let each measured function repeat its work until it takes many steps

With `timeGc`, it then measures the memory. For `timeGc` more milliseconds, it calls the functions in turn again, forces young collections after every call, and counts the bytes that the call has taken. V8 disturbs some of these counts, so the result is the fewest bytes that two calls of a function in a row have shown. If no two calls in a row have shown the same bytes in this time, the calls go on. `gc` of the result holds:
- `allocatedBytes` - bytes that the call puts into the young generation. The data of an `ArrayBuffer`, and of a typed array or a `Buffer` of more than 64 bytes, is not included, because V8 keeps it outside of its heap
- `uncollectedBytes` - the part of them that the young collections right after the call do not collect
- `allocatedInOldGenerationBytes` - bytes that the call creates straight in the old generation. V8 does this with the strings of fractional numbers, and with the objects of a function once it has learned that they live long, mostly in Node.js 24 and 26. So a function that keeps its objects can show 0 above and all its bytes here
- `cyclesPerByte` - cycles that young collections take per byte of new objects in a program that has created many objects for some seconds. V8 has then grown its young generation to the full size, by default 16 MB in Node.js 22, 64 MB in Node.js 24, and 32 MB in Node.js 26. Before that V8 collects more often, so a byte costs more: at the smallest size, 1 MB, 2 to 25 times as much, by measurement. The copying of objects that stay alive is not included, because it depends on the program. The first call with `timeGc` measures this value in some tenths of a second, and all results of a thread have the same one. Like the other cycles, it comes out higher on a computer that other programs keep busy
- `memory` - `allocatedBytes` times `cyclesPerByte`: the cycles of the young collections that the call causes
- `logic` - the cycles of the call itself, so that `cycles` is `logic` plus `memory`

`allocatedInOldGenerationBytes` has no price in `memory`, because these bytes burden the full collections, whose price is not measured. The memory can be measured in Node.js only: `canMeasureMemory()` tells whether it can, and where it cannot, `gc` is null. A measurement with `timeGc` throws where a value would be wrong, instead of giving it: under the young mark-sweep of V8 (`node --minor-ms`), for a function that causes a full collection in every call, as typed arrays above 32 MB can do in Node.js 24 and 26, for a function whose calls take different bytes, and where V8 counts its heap otherwise than in the verified environments. To force collections, the first measurement of the memory in Node.js turns on `--expose-gc` for the process, so `gc` also appears in the contexts created after it

### Syntax

```js
const result = calcPerformance({
  // How long to call the functions in turn, in milliseconds: result.cycles gets the fewest cycles of one call of each
  time: 1000,
  // How long to measure the memory after that, in milliseconds: result.gc gets the bytes of one call of each;
  // null measures no memory, and result.gc is null
  timeGc: 1000,
  // The functions to measure; absoluteDiff and relativeDiff compare the others with the first one
  funcs: [func1, func2],
  // Optional: a counter of the type Rdtsc; by default the native one in Node.js, and one that reads performance.now() in browsers
  rdtsc: null,
})
```

`calcPerformanceAsync` takes the same arguments, awaits every call, and returns a promise of the same result

### Examples

```js
import { calcPerformance } from 'rdtsc'

calcPerformance({
  time  : 1000,
  timeGc: null,
  funcs : [
    () => {},
    () => {},
  ],
})

/*
{
  calcInfo: {
    iterationCycles: 112.54394673220558,
    iterations: 23945876,
    funcsCount: 2,
    testTime: 1000
  },
  cycles: {
    values: [ 27n, 27n ],
    absoluteDiff: [ 0 ],
    relativeDiff: undefined
  },
  gc: null
}
*/

calcPerformance({
  time  : 1000,
  timeGc: 1000,
  funcs : [
    () => {},
    () => ({ value: 1 }),
    () => Math.random() + '',
  ],
})

/*
{
  calcInfo: {
    iterationCycles: 376.1875731346588,
    iterations: 7164011,
    funcsCount: 3,
    testTime: 1000
  },
  cycles: {
    values: [ 27n, 29n, 460n ],
    absoluteDiff: [ 2, 433 ],
    relativeDiff: [ 216.5 ]
  },
  gc: {
    logic: {
      values: [ 27n, 27n, 459n ],
      absoluteDiff: [ 0, 432 ],
      relativeDiff: undefined
    },
    memory: {
      values: [ 0n, 2n, 1n ],
      absoluteDiff: [ 2, 1 ],
      relativeDiff: [ 0.5 ]
    },
    allocatedBytes: {
      values: [ 0, 32, 16 ],
      absoluteDiff: [ 32, 16 ],
      relativeDiff: [ 0.5 ]
    },
    uncollectedBytes: {
      values: [ 0, 0, 16 ],
      absoluteDiff: [ 0, 16 ],
      relativeDiff: undefined
    },
    allocatedInOldGenerationBytes: {
      values: [ 0, 0, 40 ],
      absoluteDiff: [ 0, 40 ],
      relativeDiff: undefined
    },
    cyclesPerByte: 0.0472061872078759
  }
}
*/
```

## Thread Priority

Implemented only for Windows platform. On other systems, the functions that get and set a priority do nothing and return `undefined`, and `runInRealtimePriority` only calls the function

`runInRealtimePriority` runs a function at the realtime priority of the process and the thread. Without the privilege "Increase scheduling priority", which administrators have, Windows gives the process the high priority instead; `runInRealtimePriority` throws where the process gets less than high or the thread less than realtime

`setThreadPriority` and `setProcessPriority` return the previous priority. They throw for a value that is not an integer or that Windows refuses, and change nothing for `undefined` or `null`

### Examples

```js
import { runInRealtimePriority, getThreadPriority, getProcessPriority } from 'rdtsc'

runInRealtimePriority(() => {
  console.log('getThreadPriority = ', getThreadPriority()) // === ThreadPriority.Realtime
  console.log('getProcessPriority = ', getProcessPriority()) // === ProcessPriority.Realtime, or Highest without the privilege
})
```

```js
import { setThreadPriority, getThreadPriority, isWin, ThreadPriority } from 'rdtsc'

if (isWin) {
  console.log(getThreadPriority()) // === ThreadPriority.Normal
} else {
  console.log(getThreadPriority()) // === undefined
}

const previousPriority = setThreadPriority(ThreadPriority.Realtime)

try {
  // <your code>
} finally {
  setThreadPriority(previousPriority)
}
```

### Priorities list
```js
/*

ThreadPriority.Idle = -15
ThreadPriority.Lowest = -2
ThreadPriority.BelowNormal = -1
ThreadPriority.Normal = 0
ThreadPriority.AboveNormal = 1
ThreadPriority.Highest = 2
ThreadPriority.Realtime = 15 // THREAD_PRIORITY_TIME_CRITICAL

*/
```

## Process Priority

Implemented only for Windows platform. What [Thread Priority](#thread-priority) says about other systems, the previous priority, and refused numbers applies here too

### Example

```js
import { setProcessPriority, getProcessPriority, isWin, ProcessPriority } from 'rdtsc'

if (isWin) {
  console.log(getProcessPriority()) // === ProcessPriority.Normal
} else {
  console.log(getProcessPriority()) // === undefined
}

const previousPriority = setProcessPriority(ProcessPriority.Realtime)

try {
  // <your code>
} finally {
  setProcessPriority(previousPriority)
}
```

### Priorities list
```js
/*

ProcessPriority.Idle = 0x00000040 // IDLE_PRIORITY_CLASS
ProcessPriority.BelowNormal = 0x00004000 // BELOW_NORMAL_PRIORITY_CLASS
ProcessPriority.Normal = 0x00000020 // NORMAL_PRIORITY_CLASS
ProcessPriority.AboveNormal = 0x00008000 // ABOVE_NORMAL_PRIORITY_CLASS
ProcessPriority.Highest = 0x00000080 // HIGH_PRIORITY_CLASS
ProcessPriority.Realtime = 0x00000100 // REALTIME_PRIORITY_CLASS

*/
```

# License

[Unlimited Free](LICENSE)

[npm-image]: https://img.shields.io/npm/v/rdtsc.svg
[npm-url]: https://npmjs.org/package/rdtsc
[downloads-image]: https://img.shields.io/npm/dm/rdtsc.svg
[downloads-url]: https://npmjs.org/package/rdtsc
[github-image]: https://github.com/NikolayMakhonin/nodejs-rdtsc/actions/workflows/test.yml/badge.svg
[github-url]: https://github.com/NikolayMakhonin/nodejs-rdtsc/actions
