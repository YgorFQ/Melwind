use egui::*;
use image::GenericImageView;
use std::{collections::HashMap, path::PathBuf, sync::mpsc, thread};

type Key = (String, u32);

/// Keep textures around while visible and discard them after a short scroll grace period.
pub struct Covers {
    requests: mpsc::SyncSender<Key>,
    results: mpsc::Receiver<(Key, Option<ColorImage>)>,
    loaded: HashMap<Key, (Option<TextureHandle>, f64)>,
    last_frame: f64,
}

impl Covers {
    /// Decode images off the event loop. The queue applies backpressure during fast scrolling.
    pub fn new(root: PathBuf, ctx: Context) -> Self {
        let (requests, inputs) = mpsc::sync_channel::<Key>(24);
        let (outputs, results) = mpsc::channel();
        thread::spawn(move || {
            for (key, size) in inputs {
                let image = image::open(root.join(&key)).ok().map(|img| {
                    let (w, h) = img.dimensions();
                    let side = w.min(h);
                    let square = img.crop_imm((w - side) / 2, (h - side) / 2, side, side);
                    let pixels = square.thumbnail(size, size).to_rgba8();
                    ColorImage::from_rgba_unmultiplied(
                        [pixels.width() as usize, pixels.height() as usize],
                        &pixels,
                    )
                });
                if outputs.send(((key, size), image)).is_err() {
                    break;
                }
                ctx.request_repaint();
            }
        });
        Self {
            requests,
            results,
            loaded: HashMap::new(),
            last_frame: 0.,
        }
    }
    /// Upload completed thumbnails once per frame and release offscreen textures.
    pub fn poll(&mut self, ctx: &Context) {
        let now = ctx.input(|i| i.time);
        self.loaded
            .retain(|_, (_, time)| *time >= self.last_frame || now - *time < 1.5);
        self.last_frame = now;
        for (key, image) in self.results.try_iter() {
            if let Some((texture, _)) = self.loaded.get_mut(&key) {
                *texture = image.map(|img| ctx.load_texture("cover", img, TextureOptions::LINEAR));
            }
        }
    }
    /// Draw a rounded square cover or a local music glyph until loading finishes.
    pub fn draw(&mut self, ui: &Ui, rect: Rect, art: &str) {
        let size = if rect.width() > 65. { 320 } else { 80 };
        let now = ui.input(|i| i.time);
        let key = (art.to_owned(), size);
        if let Some((texture, seen)) = self.loaded.get_mut(&key) {
            *seen = now;
            if let Some(texture) = texture {
                Image::new((texture.id(), rect.size()))
                    .corner_radius(6)
                    .paint_at(ui, rect);
                return;
            }
        } else if art.len() >= 68
            && art.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.')
            && self.requests.try_send(key.clone()).is_ok()
        {
            self.loaded.insert(key, (None, now));
        }
        ui.painter()
            .rect_filled(rect, 7, Color32::from_rgb(175, 208, 187));
        ui.painter().text(
            rect.center(),
            Align2::CENTER_CENTER,
            "\u{e34a}",
            super::icons(rect.width() * 0.4),
            Color32::from_rgb(37, 78, 56),
        );
    }
}
