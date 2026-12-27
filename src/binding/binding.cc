#ifdef _WIN32
#include <windows.h>
#endif

#include <node.h>
#include <v8.h>
#include <cstring>
#include <string>
#include <vector>
#include "readCounter.h"

using namespace v8;

namespace {
	// JavaScript gets the error when the calling function returns, so that function has to return right after this call
	void throwError(Isolate* isolate, const char* functionName, const std::string& message) {
		std::string text = std::string("[") + functionName + "] " + message;
		isolate->ThrowError(String::NewFromUtf8(isolate, text.c_str()).ToLocalChecked());
	}

	void rdtsc(const FunctionCallbackInfo<Value>& args) {
		args.GetReturnValue().Set(BigInt::NewFromUnsigned(args.GetIsolate(), readCounter()));
	}

	// The variables of this file are thread_local, so that each thread has its own copy: worker threads load this same
	// binding, and their measurements must not overwrite each other

	// The state of the marks. They run at every step of a measurement, so their speed decides how many calls it can
	// measure. A struct of plain values is the fastest form by measurement: with a thread_local variable for each value
	// and std::vector in place of the pointer, a step took 10 to 14% longer on Windows, and 55% longer on Linux, where
	// each of these variables costs a call
	struct Marks {
		// The fewest cycles of each measured function since init
		uint64_t* funcsMinCycles;
		// 0 before init
		uint32_t funcsCount;
		// The function that the next markEnd belongs to
		uint32_t funcIndex;
		// The cycles of all garbage collections in this thread
		uint64_t gcCycles;
		// The counter and gcCycles at the last markStart
		uint64_t markStartCycles;
		uint64_t markStartGcCycles;
	};
	thread_local Marks marks;
	// The memory that funcsMinCycles points to
	thread_local std::vector<uint64_t> funcsMinCyclesMemory;
	// What funcsMinCycles holds until the first call of a function is measured
	const uint64_t NOT_MEASURED = UINT64_MAX;

	void addGcCallbacksOnce(Isolate* isolate);

	void init(const FunctionCallbackInfo<Value>& args) {
		Isolate* isolate = args.GetIsolate();
		uint32_t funcsCount = args[0]->IsUint32() ? args[0].As<Uint32>()->Value() : 0;
		if (funcsCount == 0) {
			throwError(isolate, "init", "funcsCount is not a positive integer");
			return;
		}
		funcsMinCyclesMemory.assign(funcsCount, NOT_MEASURED);
		marks.funcsMinCycles = funcsMinCyclesMemory.data();
		marks.funcsCount = funcsCount;
		marks.funcIndex = 0;
		addGcCallbacksOnce(isolate);
	}

	void markStart(const FunctionCallbackInfo<Value>& args) {
		marks.markStartGcCycles = marks.gcCycles;
		// Read last, so that the rest of this function does not count as time of the call
		marks.markStartCycles = readCounter();
	}

	void markEnd(const FunctionCallbackInfo<Value>& args) {
		// Read first, so that the rest of this function does not count as time of the call
		uint64_t markEndCycles = readCounter();
		if (marks.funcsCount == 0) {
			throwError(args.GetIsolate(), "markEnd", "init has not been called in this thread");
			return;
		}
		// Subtracts the garbage collections that ran during the call, so that the result is the time of the call's own
		// code. calcPerformance measures the cost of garbage collection separately (timeGc)
		uint64_t cycles = markEndCycles - marks.markStartCycles - (marks.gcCycles - marks.markStartGcCycles);
		uint64_t& funcMinCycles = marks.funcsMinCycles[marks.funcIndex];
		if (cycles < funcMinCycles) {
			funcMinCycles = cycles;
		}
		marks.funcIndex++;
		if (marks.funcIndex == marks.funcsCount) {
			marks.funcIndex = 0;
		}
	}

	void minCycles(const FunctionCallbackInfo<Value>& args) {
		Isolate* isolate = args.GetIsolate();
		Local<Context> context = isolate->GetCurrentContext();
		Local<Array> result = Array::New(isolate, marks.funcsCount);
		for (uint32_t i = 0; i < marks.funcsCount; i++) {
			uint64_t cycles = marks.funcsMinCycles[i];
			if (cycles == NOT_MEASURED) {
				throwError(isolate, "minCycles", "function " + std::to_string(i) + " has not been measured");
				return;
			}
			result->Set(context, i, BigInt::NewFromUnsigned(isolate, cycles)).Check();
		}
		args.GetReturnValue().Set(result);
	}

	#ifdef _WIN32
		// Sets the priority that the caller of a JavaScript function gave, and returns the previous one to the caller.
		// Without a priority, it changes nothing
		void setPriority(
			const FunctionCallbackInfo<Value>& args,
			const char* functionName,
			int previousPriority,
			BOOL (*set)(int priority)
		) {
			Isolate* isolate = args.GetIsolate();
			if (!args[0]->IsNullOrUndefined()) {
				if (!args[0]->IsInt32()) {
					throwError(isolate, functionName, "the priority is not an integer");
					return;
				}
				int priority = args[0].As<Int32>()->Value();
				// Without this error, the caller would go on at the old priority and never learn that Windows refused the
				// new one
				if (!set(priority)) {
					// Read first, because every other call of Windows can replace it
					DWORD errorCode = GetLastError();
					throwError(isolate, functionName, "Windows refused the priority (" + std::to_string(priority)
						+ "); error code: " + std::to_string(errorCode));
					return;
				}
			}
			args.GetReturnValue().Set(previousPriority);
		}
	#endif

	void setThreadPriority(const FunctionCallbackInfo<Value>& args) {
		#ifdef _WIN32
			setPriority(args, "setThreadPriority", GetThreadPriority(GetCurrentThread()), [](int priority) {
				return SetThreadPriority(GetCurrentThread(), priority);
			});
		#endif
	}

	void getThreadPriority(const FunctionCallbackInfo<Value>& args) {
		#ifdef _WIN32
			args.GetReturnValue().Set(GetThreadPriority(GetCurrentThread()));
		#endif
	}

	void setProcessPriority(const FunctionCallbackInfo<Value>& args) {
		#ifdef _WIN32
			setPriority(args, "setProcessPriority", GetPriorityClass(GetCurrentProcess()), [](int priority) {
				return SetPriorityClass(GetCurrentProcess(), priority);
			});
		#endif
	}

	void getProcessPriority(const FunctionCallbackInfo<Value>& args) {
		#ifdef _WIN32
			args.GetReturnValue().Set(static_cast<int32_t>(GetPriorityClass(GetCurrentProcess())));
		#endif
	}

	// The byte counters. New objects are created in the young generation, so its size grows with every allocation.
	// A garbage collection makes it smaller: it frees dead objects and moves some live ones to the old generation.
	// So the bytes allocated since bytesMark = the growth of the young generation + the bytes that collections
	// took out of it (youngTakenBytes)

	// The types of collections that the callbacks receive: all types except incremental marking and the processing
	// of weak callbacks, which are not collections by themselves. Written as "all except", so that the callbacks also
	// receive the collections that the byte counters do not model, which gcEpilogue reports
	const GCType GC_TYPE_COLLECTIONS = static_cast<GCType>(
		kGCTypeAll & ~(kGCTypeIncrementalMarking | kGCTypeProcessWeakCallbacks));

	// The bytes that the two generations of the heap use. The old one includes V8's own data, such as compiled code
	struct UsedBytes {
		double young;
		double old;
	};

	thread_local bool gcCallbacksAdded;
	// Indices of the two heap spaces of the young generation: new_space for new objects, and new_large_object_space
	// for new objects too large for a normal page; -1 if V8 has no such space
	thread_local int newSpaceIndex;
	thread_local int newLargeObjectSpaceIndex;
	// Since the callbacks were added: the numbers of full and of young collections, and the cycles of the last one
	thread_local uint32_t fullGcCount;
	thread_local uint32_t youngGcCount;
	thread_local uint64_t gcLastCycles;
	// Saved by gcPrologue before a collection, for gcEpilogue after it
	thread_local uint64_t gcStartCycles;
	thread_local UsedBytes usedBytesBeforeGc;
	// Saved by bytesMark
	thread_local UsedBytes usedBytesAtMark;
	// Since bytesMark: the bytes that collections took out of the young generation, and the change of the old one
	// during young collections
	thread_local double youngTakenBytes;
	thread_local double youngPromotedBytes;
	// Set by completeSweeping, cleared by every full collection. False at the start, because a full collection can run
	// before the callbacks are added
	thread_local bool isSweepingCompleted;
	// Whether a collection ran that the byte counters cannot count. The functions that read them throw then
	thread_local bool hasUncountableGc;

	double getSpaceUsedBytes(Isolate* isolate, int spaceIndex) {
		HeapSpaceStatistics statistics;
		isolate->GetHeapSpaceStatistics(&statistics, spaceIndex);
		return static_cast<double>(statistics.space_used_size());
	}

	UsedBytes getUsedBytes(Isolate* isolate) {
		double young = getSpaceUsedBytes(isolate, newSpaceIndex) + getSpaceUsedBytes(isolate, newLargeObjectSpaceIndex);
		HeapStatistics statistics;
		isolate->GetHeapStatistics(&statistics);
		return {young, static_cast<double>(statistics.used_heap_size()) - young};
	}

	// Throws if a collection ran that the byte counters cannot count, and returns whether it threw
	bool throwIfUncountableGc(Isolate* isolate, const char* functionName) {
		if (hasUncountableGc) {
			throwError(isolate, functionName, "V8 collected the young generation by its young mark-sweep,"
				" as with --minor-ms; the byte counters support exclusively the scavenger");
		}
		return hasUncountableGc;
	}

	void gcPrologue(Isolate* isolate, GCType type, GCCallbackFlags flags) {
		// Read first: reading the heap statistics below also takes time, and markEnd must subtract that time
		// from the call too
		gcStartCycles = readCounter();
		usedBytesBeforeGc = getUsedBytes(isolate);
	}

	void gcEpilogue(Isolate* isolate, GCType type, GCCallbackFlags flags) {
		UsedBytes usedBytes = getUsedBytes(isolate);
		youngTakenBytes += usedBytesBeforeGc.young - usedBytes.young;
		if (type == kGCTypeMarkSweepCompact) {
			fullGcCount++;
			isSweepingCompleted = false;
		}
		else {
			youngGcCount++;
			// The bytes that this collection moved to the old generation, less the unused rest of the allocation buffers
			// of the background threads, which the collection frees. Until completeSweeping runs after a full collection,
			// also corrections of V8's count of the old generation
			youngPromotedBytes += usedBytes.old - usedBytesBeforeGc.old;
			// The counters model the scavenger. Under the young mark-sweep of V8 (--minor-ms), the uncollected bytes read 0
			// for kept arrays, by measurement
			if (type != kGCTypeScavenge) {
				hasUncountableGc = true;
			}
		}
		gcLastCycles = readCounter() - gcStartCycles;
		marks.gcCycles += gcLastCycles;
	}

	// Returns -1 if V8 has no space with this name
	int findSpace(Isolate* isolate, const char* name) {
		int spacesCount = static_cast<int>(isolate->NumberOfHeapSpaces());
		for (int i = 0; i < spacesCount; i++) {
			HeapSpaceStatistics statistics;
			isolate->GetHeapSpaceStatistics(&statistics, i);
			if (strcmp(statistics.space_name(), name) == 0) {
				return i;
			}
		}
		return -1;
	}

	// Adds the callbacks once per thread. init calls it, so that markEnd can subtract collections; addGcCallbacks
	// calls it, so that the byte counters work before the first init
	void addGcCallbacksOnce(Isolate* isolate) {
		if (gcCallbacksAdded) {
			return;
		}
		newSpaceIndex = findSpace(isolate, "new_space");
		newLargeObjectSpaceIndex = findSpace(isolate, "new_large_object_space");
		isolate->AddGCPrologueCallback(gcPrologue, GC_TYPE_COLLECTIONS);
		isolate->AddGCEpilogueCallback(gcEpilogue, GC_TYPE_COLLECTIONS);
		gcCallbacksAdded = true;
	}

	void addGcCallbacks(const FunctionCallbackInfo<Value>& args) {
		Isolate* isolate = args.GetIsolate();
		addGcCallbacksOnce(isolate);
		// Without these spaces the byte counters would read 0
		if (newSpaceIndex < 0 || newLargeObjectSpaceIndex < 0) {
			throwError(isolate, "addGcCallbacks", "V8 has no new_space or new_large_object_space");
		}
	}

	// Completes the sweeping that a full collection started, so that V8 corrects its count of the old generation before
	// bytesMark saves it. A full collection counts on each page of the old generation the bytes that marking found
	// alive, and sweeps the pages later. Objects that shrink after marking, such as trimmed arrays, keep their old size
	// in this count. V8 corrects the count of a swept page when it moves the page into a free list, and a young
	// collection does this when it needs memory for the objects that it moves to the old generation. Then
	// youngPromotedBytes grew by less than the collection moved, by up to 3.7 KB, by measurement
	// see: https://github.com/nodejs/node/blob/v22.22.2/deps/v8/src/heap/paged-spaces.cc#L601-L626
	// see: https://github.com/nodejs/node/blob/v22.22.2/deps/v8/src/heap/main-allocator.cc#L657-L676
	void completeSweeping(Isolate* isolate) {
		if (isSweepingCompleted) {
			return;
		}
		// V8 has no function that only completes the sweeping. This one completes it, because it makes the heap
		// iterable before it collects its statistics. It also walks the old generation, so it runs once per full
		// collection
		// see: https://github.com/nodejs/node/blob/v22.22.2/deps/v8/src/heap/heap.cc#L4347-L4359
		HeapCodeStatistics statistics;
		isolate->GetHeapCodeAndMetadataStatistics(&statistics);
		isSweepingCompleted = true;
	}

	void bytesMark(const FunctionCallbackInfo<Value>& args) {
		Isolate* isolate = args.GetIsolate();
		if (throwIfUncountableGc(isolate, "bytesMark")) {
			return;
		}
		completeSweeping(isolate);
		usedBytesAtMark = getUsedBytes(isolate);
		youngTakenBytes = 0;
		youngPromotedBytes = 0;
	}

	// These return small integers (below 2^30). V8 passes such an integer to JavaScript without creating an object,
	// so reading a counter allocates nothing and does not change the counters
	void allocatedBytesSinceMark(const FunctionCallbackInfo<Value>& args) {
		Isolate* isolate = args.GetIsolate();
		if (throwIfUncountableGc(isolate, "allocatedBytesSinceMark")) {
			return;
		}
		args.GetReturnValue().Set(getUsedBytes(isolate).young - usedBytesAtMark.young + youngTakenBytes);
	}

	void promotedBytesSinceMark(const FunctionCallbackInfo<Value>& args) {
		if (throwIfUncountableGc(args.GetIsolate(), "promotedBytesSinceMark")) {
			return;
		}
		args.GetReturnValue().Set(youngPromotedBytes);
	}

	void allocatedInOldGenerationBytesSinceMark(const FunctionCallbackInfo<Value>& args) {
		Isolate* isolate = args.GetIsolate();
		if (throwIfUncountableGc(isolate, "allocatedInOldGenerationBytesSinceMark")) {
			return;
		}
		// The old generation changes during young collections (youngPromotedBytes), and between them, where V8 creates
		// some new objects there directly. Subtracting the first leaves the second
		args.GetReturnValue().Set(getUsedBytes(isolate).old - usedBytesAtMark.old - youngPromotedBytes);
	}

	void getGcLastCycles(const FunctionCallbackInfo<Value>& args) {
		args.GetReturnValue().Set(static_cast<double>(gcLastCycles));
	}

	void getFullGcCount(const FunctionCallbackInfo<Value>& args) {
		args.GetReturnValue().Set(fullGcCount);
	}

	void getYoungGcCount(const FunctionCallbackInfo<Value>& args) {
		args.GetReturnValue().Set(youngGcCount);
	}

}

// Unlike NODE_MODULE(), this macro lets worker threads load the binding too
// docs: https://nodejs.org/api/addons.html#worker-support
NODE_MODULE_INIT() {
	NODE_SET_METHOD(exports, "init", init);
	NODE_SET_METHOD(exports, "markStart", markStart);
	NODE_SET_METHOD(exports, "markEnd", markEnd);
	NODE_SET_METHOD(exports, "minCycles", minCycles);
	NODE_SET_METHOD(exports, "rdtsc", rdtsc);
	NODE_SET_METHOD(exports, "getThreadPriority", getThreadPriority);
	NODE_SET_METHOD(exports, "setThreadPriority", setThreadPriority);
	NODE_SET_METHOD(exports, "getProcessPriority", getProcessPriority);
	NODE_SET_METHOD(exports, "setProcessPriority", setProcessPriority);
	NODE_SET_METHOD(exports, "addGcCallbacks", addGcCallbacks);
	NODE_SET_METHOD(exports, "bytesMark", bytesMark);
	NODE_SET_METHOD(exports, "allocatedBytesSinceMark", allocatedBytesSinceMark);
	NODE_SET_METHOD(exports, "promotedBytesSinceMark", promotedBytesSinceMark);
	NODE_SET_METHOD(exports, "allocatedInOldGenerationBytesSinceMark", allocatedInOldGenerationBytesSinceMark);
	NODE_SET_METHOD(exports, "fullGcCount", getFullGcCount);
	NODE_SET_METHOD(exports, "gcLastCycles", getGcLastCycles);
	NODE_SET_METHOD(exports, "youngGcCount", getYoungGcCount);
}
