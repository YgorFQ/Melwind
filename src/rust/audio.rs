use std::{ffi::c_void, os::windows::ffi::OsStrExt, path::Path, ptr::NonNull};

extern "C" {
    fn engine_new() -> *mut c_void;
    fn engine_free(engine: *mut c_void);
    fn engine_play(engine: *mut c_void, path: *const u16);
    fn engine_toggle(engine: *mut c_void);
    fn engine_seek(engine: *mut c_void, time: i32);
    fn engine_gain(engine: *mut c_void, gain: i32);
    fn engine_read(engine: *mut c_void, state: *mut i32, elapsed: *mut i32, duration: *mut i32);
    fn engine_measure(engine: *mut c_void, tick: i32, track: i32);
}

pub const PLAYING: i32 = 2;
pub const ENDED: i32 = 4;
pub const FAILED: i32 = 5;

/// Sole owner of the native decoder. All calls run on the UI thread and the C++ side copies inputs.
pub struct Audio(NonNull<c_void>);
impl Audio {
    /// Start a sleeping worker and set the initial gain.
    pub fn new(volume: i32) -> Self {
        let audio = Self(NonNull::new(unsafe { engine_new() }).expect("Falha ao iniciar áudio"));
        audio.gain(volume);
        audio
    }
    /// Send the selected file as a null-terminated Windows path.
    pub fn play(&self, path: &Path) {
        let name: Vec<_> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        unsafe { engine_play(self.0.as_ptr(), name.as_ptr()) }
    }
    /// Return state, elapsed milliseconds and total milliseconds.
    pub fn read(&self) -> (i32, i32, i32) {
        let (mut state, mut elapsed, mut duration) = (0, 0, 0);
        unsafe { engine_read(self.0.as_ptr(), &mut state, &mut elapsed, &mut duration) }
        (state, elapsed, duration)
    }
    /// Pause or resume the current file.
    pub fn toggle(&self) {
        unsafe { engine_toggle(self.0.as_ptr()) }
    }
    /// Request a seek in milliseconds.
    pub fn seek(&self, ms: i32) {
        unsafe { engine_seek(self.0.as_ptr(), ms) }
    }
    /// Apply an independent volume percentage.
    pub fn gain(&self, gain: i32) {
        unsafe { engine_gain(self.0.as_ptr(), gain.clamp(0, 100)) }
    }
    /// Record memory and playback state for an explicit diagnostic run.
    pub fn measure(&self, tick: i32, track: i32) {
        unsafe { engine_measure(self.0.as_ptr(), tick, track) }
    }
}
impl Drop for Audio {
    /// Join the decoder worker before freeing its native state.
    fn drop(&mut self) {
        unsafe { engine_free(self.0.as_ptr()) }
    }
}
