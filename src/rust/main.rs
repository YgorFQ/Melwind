#![windows_subsystem = "windows"]
mod art;
mod audio;
mod catalog;
mod dialogs;
mod jobs;
mod screens;
#[cfg(test)]
mod tests;
mod window;
use anyhow::{ensure, Result};
use catalog::{normalize, Catalog, Id};
use dialogs::Dialog;
use egui::*;
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashSet},
    path::PathBuf,
    sync::mpsc,
    time::{Duration, Instant},
};

#[derive(Clone, PartialEq)]
enum Page {
    Library,
    Albums,
    Artists,
    Favorites,
    Playlist(Id),
    Group(bool, String, String),
}
struct Group {
    name: String,
    artist: String,
    ids: Vec<Id>,
}

struct Player {
    catalog: Catalog,
    audio: audio::Audio,
    covers: art::Covers,
    page: Page,
    search: String,
    sorted: usize,
    rows: Vec<Id>,
    groups: Vec<Group>,
    scroll_reset: bool,
    order: Vec<Id>,
    original: Vec<Id>,
    current: Option<Id>,
    state: i32,
    elapsed: i32,
    duration: i32,
    gain: i32,
    muted: bool,
    shuffle: bool,
    repeat: usize,
    theme: String,
    queue_open: bool,
    dialog: Option<Dialog>,
    notice: String,
    notice_until: Instant,
    error: String,
    task: Option<mpsc::Receiver<Result<String>>>,
    request: Value,
    benchmark: bool,
    tick: i32,
    next_tick: Instant,
}

/// Choose the checkout profile for a local build, or the adjacent portable profile when moved.
fn startup() -> Result<()> {
    let exe = std::env::current_exe()?;
    let folder = exe.parent().unwrap();
    let mut root = folder.to_owned();
    if let Some(project) = folder.parent().and_then(|p| p.parent()) {
        if project.join("Cargo.toml").is_file()
            && project.join("src/core/jobs.mjs").is_file()
            && folder == project.join("dist/Melwind")
        {
            root = project.to_owned();
        }
    }
    std::env::set_current_dir(&root)?;
    let temp = root.join("data/temp");
    std::fs::create_dir_all(&temp)?;
    for key in ["TEMP", "TMP", "TMPDIR"] {
        std::env::set_var(key, &temp);
    }
    std::env::set_var("__GL_SHADER_DISK_CACHE", "0");
    let benchmark = std::env::args().any(|arg| arg == "--measure");
    let catalog = Catalog::open(&root)?;
    window::run(catalog, benchmark)
}

/// Report startup or graphics errors in a native dialog, even without a console.
fn main() {
    if let Err(error) = startup() {
        rfd::MessageDialog::new()
            .set_title("Melwind")
            .set_description(error.to_string())
            .set_level(rfd::MessageLevel::Error)
            .show();
    }
}

/// Format a count with the correct Portuguese singular or plural label.
fn quantity(count: usize, singular: &str, plural: &str) -> String {
    format!("{count} {}", if count == 1 { singular } else { plural })
}

/// Select the bundled icon font without mixing private Unicode glyphs into music titles.
fn icons(size: f32) -> FontId {
    FontId::new(size, FontFamily::Name("Lucide".into()))
}

/// Map installed, read-only fonts once. Windows pages in only the glyph data we access.
fn system_font(file: &str) -> Option<memmap2::Mmap> {
    use std::os::windows::fs::OpenOptionsExt;
    let path = PathBuf::from(std::env::var_os("WINDIR")?)
        .join("Fonts")
        .join(file);
    let handle = std::fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(path)
        .ok()?;
    // System font files are opened without write or delete sharing. The immutable mapping lives until process exit.
    unsafe { memmap2::Mmap::map(&handle).ok() }
}

impl Player {
    /// Load the existing profile, including playback and appearance preferences.
    fn new(catalog: Catalog, ctx: &Context, benchmark: bool) -> Self {
        let mut fonts = FontDefinitions::default();
        fonts.font_data.insert(
            "Lucide".into(),
            FontData::from_static(include_bytes!(
                "../../node_modules/lucide-static/font/lucide.ttf"
            ))
            .into(),
        );
        fonts
            .families
            .insert(FontFamily::Name("Lucide".into()), vec!["Lucide".into()]);
        static SYSTEM: std::sync::OnceLock<[Option<memmap2::Mmap>; 3]> = std::sync::OnceLock::new();
        let files =
            SYSTEM.get_or_init(|| ["segoeui.ttf", "segoeuib.ttf", "msgothic.ttc"].map(system_font));
        for (key, map) in ["Segoe", "Bold", "EastAsia"].into_iter().zip(files) {
            if let Some(bytes) = map {
                fonts
                    .font_data
                    .insert(key.into(), FontData::from_static(bytes).into());
                let family = fonts.families.get_mut(&FontFamily::Proportional).unwrap();
                if key == "Segoe" {
                    family.insert(0, key.into())
                } else if key != "Bold" {
                    family.push(key.into());
                }
            }
        }
        let mut strong = fonts.families[&FontFamily::Proportional].clone();
        if fonts.font_data.contains_key("Bold") {
            strong.insert(0, "Bold".into());
        }
        fonts
            .families
            .insert(FontFamily::Name("Bold".into()), strong);
        ctx.set_fonts(fonts);
        let covers = art::Covers::new(catalog.root.join("data/cache/artwork"), ctx.clone());
        let mut app = Self {
            catalog,
            audio: audio::Audio::new(0),
            covers,
            page: Page::Library,
            search: String::new(),
            sorted: 0,
            rows: vec![],
            groups: vec![],
            scroll_reset: true,
            order: vec![],
            original: vec![],
            current: None,
            state: 0,
            elapsed: 0,
            duration: 0,
            gain: 75,
            muted: benchmark,
            shuffle: false,
            repeat: 0,
            theme: String::new(),
            queue_open: ctx.screen_rect().width() > 1040.,
            dialog: None,
            notice: String::new(),
            notice_until: Instant::now(),
            error: String::new(),
            task: None,
            request: Value::Null,
            benchmark,
            tick: 0,
            next_tick: Instant::now() + Duration::from_millis(250),
        };
        app.load_settings(ctx);
        app.filter();
        app
    }
    /// Restore preferences after startup or backup import.
    fn load_settings(&mut self, ctx: &Context) {
        self.gain = (self.catalog.pref("volume").as_f64().unwrap_or(0.75) * 100.).round() as i32;
        self.audio.gain(if self.muted { 0 } else { self.gain });
        self.shuffle = self.catalog.pref("shuffle") == true;
        self.repeat = match self.catalog.pref("repeat").as_str() {
            Some("all") => 1,
            Some("one") => 2,
            _ => 0,
        };
        self.theme = self
            .catalog
            .pref("theme")
            .as_str()
            .unwrap_or("system")
            .into();
        self.apply_theme(ctx);
    }
    /// Remember durable preferences outside benchmark runs.
    fn remember(&mut self, key: &str, value: Value) {
        if !self.benchmark {
            if let Err(e) = self.catalog.set(key, value) {
                self.error = e.to_string();
            }
        }
    }
    /// Switch screen and reset only the view filters.
    fn navigate(&mut self, page: Page) {
        self.page = page;
        self.sorted = 0;
        self.search.clear();
        self.scroll_reset = true;
        self.filter();
    }
    /// Rebuild the visible IDs on input changes. Playback keeps its own order.
    fn filter(&mut self) {
        let db = &self.catalog;
        let query = normalize(&self.search);
        let terms: Vec<_> = query.split_whitespace().collect();
        let list = if let Page::Playlist(id) = self.page {
            db.lists.iter().find(|p| p.id == id).map(|p| &p.members)
        } else {
            None
        };
        let mut groups = BTreeMap::<(String, String, String, String), Group>::new();
        self.rows.clear();
        for &id in list.unwrap_or(&db.order) {
            let Some(t) = db.tracks.get(&id) else {
                continue;
            };
            if !terms.iter().all(|term| t.search.contains(term)) {
                continue;
            }
            if self.page == Page::Favorites && !t.favorite {
                continue;
            }
            let album = if t.album.is_empty() {
                "Álbum desconhecido"
            } else {
                &t.album
            };
            let artist = if t.artist.is_empty() {
                "Artista desconhecido"
            } else {
                &t.artist
            };
            let credit = if t.album_artist.is_empty() {
                artist
            } else {
                &t.album_artist
            };
            if let Page::Group(is_album, name, by) = &self.page {
                if (*is_album && (name != album || by != credit)) || (!*is_album && name != artist)
                {
                    continue;
                }
            }
            if matches!(self.page, Page::Albums | Page::Artists) {
                let (name, by) = if self.page == Page::Albums {
                    (album, credit)
                } else {
                    (artist, "")
                };
                groups
                    .entry((
                        normalize(name),
                        normalize(by),
                        name.to_owned(),
                        by.to_owned(),
                    ))
                    .or_insert_with(|| Group {
                        name: name.into(),
                        artist: by.into(),
                        ids: vec![],
                    })
                    .ids
                    .push(id);
            }
            self.rows.push(id);
        }
        self.groups = groups.into_values().collect();
        match self.sorted {
            1 => self
                .rows
                .sort_by_cached_key(|id| normalize(&db.tracks[id].title)),
            2 => self
                .rows
                .sort_by_cached_key(|id| normalize(&db.tracks[id].artist)),
            3 => self
                .rows
                .sort_by_key(|id| std::cmp::Reverse((db.tracks[id].added, *id))),
            _ if matches!(self.page, Page::Group(true, _, _)) => {
                self.rows.sort_by_key(|id| db.tracks[id].number)
            }
            _ => {}
        }
    }
    /// Keep the playback queue valid across rescans and deletions.
    fn refresh(&mut self) -> Result<()> {
        self.catalog.reload()?;
        let valid = |id: &Id| self.catalog.tracks.get(id).is_some_and(|t| !t.missing);
        self.order.retain(valid);
        self.original.retain(valid);
        if self.current.as_ref().is_some_and(|id| !valid(id)) {
            self.clear_player();
        }
        self.filter();
        Ok(())
    }
    /// Stop a removed or replaced track before reusing IDs from another catalog.
    fn clear_player(&mut self) {
        self.audio = audio::Audio::new(if self.muted { 0 } else { self.gain });
        self.order.clear();
        self.original.clear();
        self.current = None;
        self.elapsed = 0;
        self.duration = 0;
        self.state = 0;
    }
    /// Toggle a favorite directly on the selected track.
    fn favorite(&mut self, id: Id) -> Result<()> {
        self.catalog
            .db
            .execute("UPDATE tracks SET favorite=1-favorite WHERE id=?", [id])?;
        let t = self.catalog.tracks.get_mut(&id).unwrap();
        t.favorite = !t.favorite;
        if self.page == Page::Favorites {
            self.filter();
        }
        Ok(())
    }
    /// Start one referenced track, allowing missing files to be relocated in the editor.
    fn play(&mut self, id: Id) -> Result<()> {
        let path = self.catalog.path(id)?;
        ensure!(
            path.is_file(),
            "Arquivo indisponível. Use Detalhes → Localizar arquivo."
        );
        self.audio.play(&path);
        self.current = Some(id);
        self.state = 1;
        self.elapsed = 0;
        self.duration = 0;
        Ok(())
    }
    /// Begin playback with a snapshot of the active search or playlist.
    fn start(&mut self, id: Id) -> Result<()> {
        if self.catalog.tracks[&id].missing {
            return self.details(id);
        }
        self.play(id)?;
        self.original = self
            .rows
            .iter()
            .copied()
            .filter(|id| !self.catalog.tracks[id].missing)
            .collect();
        self.order.clear();
        if self.shuffle {
            self.order.push(id);
        }
        self.randomize();
        Ok(())
    }
    /// Reorder the active queue, keeping the current track.
    fn randomize(&mut self) {
        let keep = self.position().map_or(0, |n| n + 1);
        self.order.truncate(keep);
        let history: HashSet<Id> = self.order.iter().copied().collect();
        self.order.extend(
            self.original
                .iter()
                .copied()
                .filter(|id| !history.contains(id)),
        );
        if self.shuffle {
            fastrand::shuffle(&mut self.order[keep..]);
        }
    }
    /// Find the selected item even after the user changed the queue.
    fn position(&self) -> Option<usize> {
        self.current
            .and_then(|id| self.order.iter().position(|&n| n == id))
    }
    /// Play the next item or honor automatic repeat at the end of a track.
    fn next(&mut self, ended: bool) -> Result<()> {
        let Some(i) = self.position() else {
            return Ok(());
        };
        let index = if ended && self.repeat == 2 {
            i
        } else if i + 1 == self.order.len() && self.repeat == 1 {
            0
        } else {
            i + 1
        };
        if let Some(&id) = self.order.get(index) {
            self.play(id)?;
        }
        Ok(())
    }
    /// Resume a paused track or restart one that ended.
    fn toggle(&mut self) -> Result<()> {
        if let Some(id) = self.current {
            if self.state >= audio::ENDED {
                self.play(id)?;
            } else {
                self.audio.toggle();
                self.state = 1;
            }
        } else if let Some(&id) = self.order.first() {
            self.play(id)?;
        } else if let Some(&id) = self.rows.iter().find(|id| !self.catalog.tracks[id].missing) {
            self.start(id)?;
        }
        Ok(())
    }
    /// Sample actual playback and exercise the same controls used by the normal window.
    fn measure(&mut self, ctx: &Context) -> Result<()> {
        if Instant::now() >= self.next_tick {
            self.next_tick = Instant::now() + Duration::from_millis(250);
            self.tick += 1;
            self.audio
                .measure(self.tick, self.position().map_or(-1, |n| n as i32));
            match self.tick {
                4 | 28 | 32 => self.toggle()?,
                36 => self.audio.seek(8000),
                52 => self.next(false)?,
                80 => ctx.send_viewport_cmd(ViewportCommand::Close),
                _ => {}
            }
        }
        ctx.request_repaint_after(self.next_tick.saturating_duration_since(Instant::now()));
        Ok(())
    }
    /// Refresh playback state without forcing a permanent render loop.
    fn poll(&mut self, ctx: &Context) -> Result<()> {
        let previous = self.state;
        (self.state, self.elapsed, self.duration) = self.audio.read();
        if self.state != previous {
            if self.state == audio::ENDED {
                self.next(true)?;
            }
            if self.state == audio::FAILED {
                self.error =
                    "Falha ao reproduzir. Confira o arquivo, o codec e a saída de áudio.".into();
            }
        }
        if self.benchmark {
            self.measure(ctx)?;
        }
        self.covers.poll(ctx);
        self.poll_job(ctx)?;
        Ok(())
    }
}

impl Player {
    /// Poll native events, route keyboard shortcuts and paint one egui frame.
    fn update(&mut self, ctx: &Context) {
        if let Err(e) = self.poll(ctx) {
            self.error = e.to_string();
        }
        if self.error.is_empty()
            && self.dialog.is_none()
            && !ctx.wants_keyboard_input()
            && ctx.input(|i| i.key_pressed(Key::Space))
        {
            if let Err(e) = self.toggle() {
                self.error = e.to_string();
            }
        }
        if let Err(e) = self.screens(ctx) {
            self.error = e.to_string();
        }
        self.show_dialog(ctx);
        if matches!(self.state, 1 | audio::PLAYING)
            || self.task.is_some()
            || Instant::now() < self.notice_until
        {
            ctx.request_repaint_after(Duration::from_millis(180));
        } else if self.state == 3 {
            ctx.request_repaint_after(Duration::from_secs(1));
        }
    }
}
