#include "audio.h"
#include "measure.h"

extern "C" {
  /// Construct one engine for the lifetime of the application.
  Audio* engine_new() noexcept {
    try { return new Audio(); } catch (...) { return nullptr; }
  }
  /// Stop the worker and release the owned decoder.
  void engine_free(Audio* audio) { delete audio; }
  /// Copy the null-terminated UTF-16 path before returning to Rust.
  void engine_play(Audio* audio, const wchar_t* path) { audio->open(path); }
  /// Read the device state through the engine's atomic fields.
  void engine_read(Audio* audio, int* state, int* elapsed, int* duration) {
    *state = audio->state.load();
    *elapsed = audio->elapsed.load();
    *duration = audio->duration.load();
  }
  /// Toggle pause on the decoder thread.
  void engine_toggle(Audio* audio) { audio->toggle(); }
  /// Request a new playback position in milliseconds.
  void engine_seek(Audio* audio, int position) { audio->seek(position); }
  /// Change the application gain without modifying the Windows mixer.
  void engine_gain(Audio* audio, int percent) { audio->volume = percent; }
  /// Append one process memory sample during an explicit benchmark.
  void engine_measure(Audio* audio, int tick, int track) {
    FILE* log = nullptr;
    if (_wfopen_s(&log, L"memory.csv", tick == 1 ? L"w" : L"a")) return;
    if (tick == 1) fputs("tick,track,state,elapsed_ms,error,working_set,private_working_set,commit,peak_working_set\n", log);
    sampleMemory(log, tick, *audio, track);
    fclose(log);
  }
}