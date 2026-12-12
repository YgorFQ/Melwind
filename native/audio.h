#pragma once
#include <windows.h>
#include <atomic>
#include <mutex>
#include <string>
#include <thread>

// One producer (the window) and one consumer (the decoder). New requests supersede pending ones.
class Audio {
public:
  enum State { Idle, Loading, Playing, Paused, Ended, Failed };
  std::atomic<State> state{Idle};
  std::atomic<int> elapsed{0}, duration{0}, volume{75};
  std::atomic<long> error{0};

  /** Launch a worker that sleeps until the first track is requested. */
  Audio();
  /** Cancel the active stream, release audio resources and join the worker. */
  ~Audio();
  /** Open a local path at the requested position in milliseconds. */
  void open(std::wstring path, int start = 0, bool hold = false);
  /** Jump within the active track, retaining pause state. */
  void seek(int ms);
  /** Pause or resume without opening another decoder. */
  void toggle();

private:
  std::mutex lock;
  std::wstring file;
  int offset = 0;
  bool stopping = false;
  std::atomic<bool> paused{false};
  std::atomic<unsigned> generation{0};
  HANDLE wake = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  std::thread worker;
  /** Serialize track replacements and handle decoder failures outside the UI thread. */
  void run();
  /** Stream one generation through a bounded PCM ring until replaced or drained. */
  void stream(const std::wstring& path, int ms, unsigned token);
};