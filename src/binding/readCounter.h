#pragma once

#include <cstdint>

#if defined(__APPLE__)
#include <mach/mach_time.h>
#elif defined(_MSC_VER)
// Declares ARM64_CNTVCT
#include <windows.h>
#include <intrin.h>
#endif

// Reads the finest counter that the system lets every program read. It runs at a fixed rate, whatever the current
// frequency of the processor
inline uint64_t readCounter() {
	#if defined(__APPLE__)
		// Stands first, because Macs with an Intel processor use it too
		return mach_absolute_time();
	#elif defined(_M_X64) || defined(_M_IX86)
		return __rdtsc();
	#elif defined(__x86_64__) || defined(__i386__)
		// The function that __rdtsc() of x86intrin.h calls. Reading that header, which declares the vector instructions
		// too, took a third of the time in which GCC compiles the binding
		return __builtin_ia32_rdtsc();
	#elif defined(_M_ARM64)
		// The virtual counter of the system timer, as on Linux below
		// docs: https://learn.microsoft.com/en-us/cpp/intrinsics/arm64-intrinsics
		return _ReadStatusReg(ARM64_CNTVCT);
	#elif defined(__aarch64__)
		uint64_t counter;
		asm volatile("mrs %0, cntvct_el0" : "=r"(counter));
		return counter;
	#else
		#error rdtsc supports only x86 and 64-bit ARM processors
	#endif
}
