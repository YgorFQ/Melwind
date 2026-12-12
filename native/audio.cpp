#include "audio.h"
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <mmsystem.h>
#include <wrl/client.h>
#include <algorithm>
#include <array>
#include <memory>
#include <vector>

using Microsoft::WRL::ComPtr;

namespace {
  /** Propagate a failed Windows call to the worker's per-track error boundary. */
  void check(HRESULT result) {
    if (FAILED(result)) throw result;
  }

  /** Convert output-device errors into the same failure path as decoder errors. */
  void audioCheck(MMRESULT code) {
    if (code != MMSYSERR_NOERROR) throw HRESULT_FROM_WIN32(code);
  }

  struct Block {
    WAVEHDR header{};
    std::vector<short> samples;
  };

  struct Output {
    HWAVEOUT device = nullptr;
    HANDLE done = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    std::array<Block, 6> ring;

    /** Stop the device before freeing memory still referenced by Windows. */
    ~Output() {
      if (device) {
        waveOutReset(device);
        for (auto& block : ring) {
          if (block.header.dwFlags & WHDR_PREPARED)
            waveOutUnprepareHeader(device, &block.header, sizeof(WAVEHDR));
        }
        waveOutClose(device);
      }
      CloseHandle(done);
    }

    /** Scale a decoded block locally so the system mixer and other apps are unaffected. */
    void submit(Block& block, IMFMediaBuffer* data, int gain) {
      auto& header = block.header;
      if (header.dwFlags & WHDR_PREPARED)
        audioCheck(waveOutUnprepareHeader(device, &header, sizeof(header)));
      DWORD bytes = 0;
      check(data->GetCurrentLength(&bytes));
      // Accept the decoder’s block size provided it contains complete 16-bit samples.
      if (!bytes || bytes % sizeof(short)) throw HRESULT(E_INVALIDARG);
      block.samples.resize(bytes / 2);
      BYTE* source = nullptr;
      check(data->Lock(&source, nullptr, nullptr));
      memcpy(block.samples.data(), source, bytes);
      data->Unlock();
      for (short& sample : block.samples) sample = short(sample * gain / 100);
      header = {};
      header.lpData = reinterpret_cast<char*>(block.samples.data());
      header.dwBufferLength = bytes;
      audioCheck(waveOutPrepareHeader(device, &header, sizeof(header)));
      audioCheck(waveOutWrite(device, &header, sizeof(header)));
    }
  };
}

Audio::Audio() : worker(&Audio::run, this) {}

Audio::~Audio() {
  {
    std::lock_guard guard(lock);
    stopping = true;
    ++generation;
  }
  SetEvent(wake);
  worker.join();
  CloseHandle(wake);
}

void Audio::open(std::wstring path, int start, bool hold) {
  std::lock_guard guard(lock);
  file = std::move(path);
  offset = start;
  paused = hold;
  ++generation;
  duration = 0;
  elapsed = start;
  state = Loading;
  SetEvent(wake);
}

void Audio::seek(int ms) {
  std::lock_guard guard(lock);
  if (file.empty()) return;
  offset = std::max(0, ms);
  ++generation;
  elapsed = offset;
  state = Loading;
  SetEvent(wake);
}

void Audio::toggle() {
  paused = !paused;
  SetEvent(wake);
}

void Audio::run() {
  unsigned previous = 0;
  bool initialized = false;
  const HRESULT com = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  for (;;) {
    std::unique_lock guard(lock);
    if (stopping) break;
    if (previous == generation) {
      guard.unlock();
      WaitForSingleObject(wake, INFINITE);
      continue;
    }
    const auto path = file;
    const int start = offset;
    previous = generation;
    guard.unlock();
    HRESULT result = S_OK;
    try {
      check(com);
      if (!initialized) {
        check(MFStartup(MF_VERSION, MFSTARTUP_LITE));
        initialized = true;
      }
      stream(path, start, previous);
    } catch (HRESULT reason) {
      result = reason;
    } catch (...) {
      result = E_FAIL;
    }
    guard.lock();
    if (generation == previous) {
      error = result;
      state = FAILED(result) ? Failed : Ended;
    }
  }
  if (initialized) MFShutdown();
  if (SUCCEEDED(com)) CoUninitialize();
}

void Audio::stream(const std::wstring& path, int ms, unsigned token) {
  ComPtr<IMFSourceReader> reader;
  if (path.empty()) throw HRESULT(E_INVALIDARG);
  check(MFCreateSourceReaderFromURL(path.c_str(), nullptr, &reader));
  const DWORD channel = DWORD(MF_SOURCE_READER_FIRST_AUDIO_STREAM);
  check(reader->SetStreamSelection(DWORD(MF_SOURCE_READER_ALL_STREAMS), FALSE));
  check(reader->SetStreamSelection(channel, TRUE));
  ComPtr<IMFMediaType> format;
  check(MFCreateMediaType(&format));
  check(format->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio));
  check(format->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_PCM));
  check(format->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16));
  check(reader->SetCurrentMediaType(channel, nullptr, format.Get()));
  ComPtr<IMFMediaType> actual;
  check(reader->GetCurrentMediaType(channel, &actual));
  WAVEFORMATEX* raw = nullptr;
  check(MFCreateWaveFormatExFromMFMediaType(actual.Get(), &raw, nullptr));
  std::unique_ptr<WAVEFORMATEX, decltype(&CoTaskMemFree)> wave(raw, CoTaskMemFree);
  if (wave->wBitsPerSample != 16 || !wave->nSamplesPerSec) throw HRESULT(E_INVALIDARG);
  PROPVARIANT length{};
  reader->GetPresentationAttribute(DWORD(MF_SOURCE_READER_MEDIASOURCE), MF_PD_DURATION, &length);
  const int total = length.vt == VT_UI8 ? int(length.uhVal.QuadPart / 10000) : 0;
  PropVariantClear(&length);
  if (ms) {
    PROPVARIANT target{};
    target.vt = VT_I8;
    target.hVal.QuadPart = ms * 10000LL;
    check(reader->SetCurrentPosition(GUID_NULL, target));
  }
  Output output;
  audioCheck(waveOutOpen(&output.device, WAVE_MAPPER, wave.get(),
    reinterpret_cast<DWORD_PTR>(output.done), 0, CALLBACK_EVENT));
  HANDLE events[] = {wake, output.done};
  size_t index = 0;
  bool draining = false;
  bool held = false;
  bool started = false;
  while (generation == token) {
    const bool shouldPause = paused.load();
    if (held != shouldPause) {
      held = shouldPause;
      audioCheck(held ? waveOutPause(output.device) : waveOutRestart(output.device));
    }
    MMTIME clock{};
    clock.wType = TIME_SAMPLES;
    audioCheck(waveOutGetPosition(output.device, &clock, sizeof(clock)));
    {
      std::lock_guard guard(lock);
      if (generation != token) return;
      duration = total;
      if (clock.wType == TIME_SAMPLES)
        elapsed = ms + int(1000LL * clock.u.sample / wave->nSamplesPerSec);
      else if (clock.wType == TIME_MS) elapsed = ms + clock.u.ms;
      state = held ? Paused : started ? Playing : Loading;
    }
    if (held) {
      WaitForSingleObject(wake, INFINITE);
      continue;
    }
    auto& block = output.ring[index];
    if (draining) {
      const bool queued = std::any_of(output.ring.begin(), output.ring.end(),
        [](const Block& item) { return (item.header.dwFlags & WHDR_INQUEUE) != 0; });
      if (!queued) return;
    }
    if (draining || (block.header.dwFlags & WHDR_INQUEUE)) {
      WaitForMultipleObjects(2, events, FALSE, 250);
      continue;
    }
    DWORD flags = 0;
    LONGLONG stamp = 0;
    ComPtr<IMFSample> sample;
    check(reader->ReadSample(channel, 0, nullptr, &flags, &stamp, &sample));
    if (flags & (MF_SOURCE_READERF_ERROR | MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED))
      throw HRESULT(E_FAIL);
    draining = (flags & MF_SOURCE_READERF_ENDOFSTREAM) != 0;
    if (!sample || generation != token) continue;
    LONGLONG span = 0;
    if (ms && SUCCEEDED(sample->GetSampleDuration(&span)) && stamp + span <= ms * 10000LL) continue;
    ComPtr<IMFMediaBuffer> data;
    check(sample->ConvertToContiguousBuffer(&data));
    output.submit(block, data.Get(), volume);
    index = (index + 1) % output.ring.size();
    started = true;
  }
}