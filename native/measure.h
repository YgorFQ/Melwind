#pragma once
#include "audio.h"
#include <psapi.h>
#include <cstdio>

/** Sample the current process only in a dedicated test run. Report bytes, not rounded MB. */
inline void sampleMemory(FILE* log, int tick, const Audio& audio, int track) {
  PROCESS_MEMORY_COUNTERS_EX counters{};
  GetProcessMemoryInfo(GetCurrentProcess(), reinterpret_cast<PROCESS_MEMORY_COUNTERS*>(&counters), sizeof(counters));
  PROCESS_MEMORY_COUNTERS_EX2 extended{};
  const BOOL ok = GetProcessMemoryInfo(GetCurrentProcess(),
    reinterpret_cast<PROCESS_MEMORY_COUNTERS*>(&extended), sizeof(extended));
  fprintf(log, "%d,%d,%d,%d,%ld,%zu,%zu,%zu,%zu\n", tick, track, int(audio.state.load()),
          audio.elapsed.load(), audio.error.load(), counters.WorkingSetSize,
          ok ? extended.PrivateWorkingSetSize : SIZE_T(0), counters.PrivateUsage, counters.PeakWorkingSetSize);
  fflush(log);
}