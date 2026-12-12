use super::*;
use catalog::Id;
use egui::Color32 as C;

const GREEN: C = C::from_rgb(36, 86, 65);
const MINT: C = C::from_rgb(194, 233, 207);
const PINE: C = C::from_rgb(22, 54, 42);

#[derive(Clone, Copy)]
struct Palette {
    bg: C,
    surface: C,
    rail: C,
    ink: C,
    muted: C,
    active: C,
    accent: C,
    line: C,
}
/// Resolve colors once for each screen, following the current system theme.
fn palette(ctx: &Context) -> Palette {
    if ctx.style().visuals.dark_mode {
        Palette {
            bg: C::from_rgb(22, 32, 28),
            surface: C::from_rgb(29, 43, 36),
            rail: C::from_rgb(26, 38, 32),
            ink: C::from_rgb(239, 246, 239),
            muted: C::from_rgb(175, 196, 182),
            active: C::from_rgb(45, 75, 60),
            accent: MINT,
            line: C::from_rgb(53, 72, 61),
        }
    } else {
        Palette {
            bg: C::from_rgb(248, 249, 245),
            surface: C::WHITE,
            rail: C::from_rgb(239, 243, 236),
            ink: C::from_rgb(29, 49, 39),
            muted: C::from_rgb(84, 104, 92),
            active: C::from_rgb(218, 237, 224),
            accent: GREEN,
            line: C::from_rgb(219, 229, 220),
        }
    }
}
/// Return the strong face at the requested logical size.
fn bold(size: f32) -> FontId {
    FontId::new(size, FontFamily::Name("Bold".into()))
}
/// Format an audio position as minutes and seconds.
fn time(seconds: i32) -> String {
    format!("{}:{:02}", seconds / 60, seconds % 60)
}
/// Constrain column geometry to a positive width.
fn box_at(x: f32, y: f32, w: f32, h: f32) -> Rect {
    Rect::from_min_size(pos2(x, y), vec2(w.max(1.), h))
}
/// Clip a long title to its own column.
fn text(ui: &Ui, rect: Rect, value: &str, font: FontId, color: C) {
    let p = ui.painter().with_clip_rect(rect.intersect(ui.clip_rect()));
    let mut job = egui::text::LayoutJob::simple_singleline(value.to_owned(), font, color);
    job.wrap = egui::text::TextWrapping::truncate_at_width(rect.width());
    let galley = p.layout_job(job);
    p.galley(
        rect.left_center() - vec2(0., galley.size().y / 2.),
        galley,
        color,
    );
}
/// Overlay a button without advancing the layout cursor of a virtual row.
fn hit(ui: &mut Ui, rect: Rect) -> Response {
    let id = ui.next_auto_id();
    ui.skip_ahead_auto_ids(1);
    ui.interact(rect, id, Sense::click())
}
/// Draw a named icon, keeping a larger hit area than the glyph.
fn action(ui: &mut Ui, rect: Rect, glyph: &str, label: &str, active: bool) -> Response {
    let c = palette(ui.ctx());
    let response = hit(ui, rect).on_hover_text(label);
    if active || response.hovered() || response.has_focus() {
        ui.painter().rect_filled(rect, 7, c.active);
    }
    ui.painter().text(
        rect.center(),
        Align2::CENTER_CENTER,
        glyph,
        icons(17.),
        if active { c.accent } else { c.muted },
    );
    response
}
/// Draw the current navigation item and expose its full name on hover.
fn nav(ui: &mut Ui, glyph: &str, name: &str, active: bool) -> bool {
    let c = palette(ui.ctx());
    let (rect, response) = ui.allocate_exact_size(vec2(ui.available_width(), 38.), Sense::click());
    if active || response.hovered() || response.has_focus() {
        ui.painter().rect_filled(rect, 8, c.active);
    }
    let color = if active { c.accent } else { c.ink };
    text(ui, rect.shrink2(vec2(12., 0.)), glyph, icons(17.), color);
    text(
        ui,
        box_at(rect.left() + 41., rect.top(), rect.width() - 50., 38.),
        name,
        if active {
            bold(14.)
        } else {
            FontId::proportional(14.)
        },
        color,
    );
    response.on_hover_text(name).clicked()
}

/// Place application controls without allowing long metadata to expand the window.
fn button(ui: &mut Ui, rect: Rect, title: &str, primary: bool) -> bool {
    let c = palette(ui.ctx());
    let response = hit(ui, rect);
    let fill = match (primary, response.hovered() || response.has_focus()) {
        (true, true) => C::from_rgb(158, 215, 178),
        (true, false) => MINT,
        (false, true) => c.active,
        _ => c.surface,
    };
    ui.painter().rect_filled(rect, 8, fill);
    if !primary {
        ui.painter()
            .rect_stroke(rect, 8, Stroke::new(1_f32, c.line), StrokeKind::Inside);
    }
    ui.painter().text(
        rect.center(),
        Align2::CENTER_CENTER,
        title,
        bold(13.),
        if primary { PINE } else { c.ink },
    );
    response.clicked()
}

/// A continuous scrubber, committing seeks only on release or on a discrete click.
fn bar(ui: &mut Ui, rect: Rect, ratio: f32, color: C, label: &str) -> Option<f32> {
    let response = ui
        .allocate_rect(rect, Sense::click_and_drag())
        .on_hover_text(label);
    let pos = response
        .interact_pointer_pos()
        .map(|p| ((p.x - rect.left()) / rect.width()).clamp(0., 1.));
    let range = box_at(rect.left(), rect.center().y - 2., rect.width(), 4.);
    let x = rect.left() + pos.unwrap_or(ratio).clamp(0., 1.) * rect.width();
    ui.painter().rect_filled(range, 2, palette(ui.ctx()).line);
    ui.painter().rect_filled(
        Rect::from_min_max(range.min, pos2(x, range.bottom())),
        2,
        color,
    );
    ui.painter().circle_filled(
        pos2(x, range.center().y),
        if response.hovered() { 6. } else { 4.5 },
        color,
    );
    if response.drag_stopped() || response.clicked() {
        pos.or_else(|| {
            ui.input(|i| i.pointer.hover_pos())
                .map(|p| ((p.x - rect.left()) / rect.width()).clamp(0., 1.))
        })
    } else {
        None
    }
}

impl Player {
    /// Apply the chosen palette to all standard controls and modal surfaces.
    pub fn apply_theme(&self, ctx: &Context) {
        ctx.set_theme(match self.theme.as_str() {
            "light" => ThemePreference::Light,
            "dark" => ThemePreference::Dark,
            _ => ThemePreference::System,
        });
        for theme in [Theme::Light, Theme::Dark] {
            ctx.style_mut_of(theme, |style| {
                style.spacing.item_spacing = vec2(8., 6.);
                style.spacing.interact_size.y = 30.;
                style
                    .text_styles
                    .insert(TextStyle::Body, FontId::proportional(14.));
                style
                    .text_styles
                    .insert(TextStyle::Button, FontId::proportional(14.));
                style.visuals.selection.bg_fill = GREEN;
                style.visuals.override_text_color = Some(if theme == Theme::Dark {
                    C::from_rgb(221, 235, 225)
                } else {
                    PINE
                });
                style.visuals.window_corner_radius = 12.into();
                style.visuals.window_fill = if theme == Theme::Dark {
                    C::from_rgb(29, 43, 36)
                } else {
                    C::WHITE
                };
                style.visuals.widgets.active.bg_fill = GREEN;
                style.visuals.widgets.hovered.bg_stroke =
                    Stroke::new(1_f32, C::from_rgb(102, 165, 127));
            });
        }
    }

    /// Keep navigation, the queue and transport mounted while switching content pages.
    pub fn screens(&mut self, ctx: &Context) -> Result<()> {
        let c = palette(ctx);
        let wide = ctx.screen_rect().width() > 1040.;
        TopBottomPanel::bottom("player")
            .exact_height(88.)
            .frame(Frame::NONE.fill(c.surface))
            .show(ctx, |ui| self.transport(ui))
            .inner?;
        SidePanel::left("library-nav")
            .exact_width(if wide { 194. } else { 162. })
            .resizable(false)
            .frame(Frame::NONE.fill(c.rail).inner_margin(13))
            .show(ctx, |ui| self.sidebar(ui));
        if self.queue_open && wide {
            SidePanel::right("queue")
                .exact_width(263.)
                .resizable(false)
                .frame(Frame::NONE.fill(c.surface).inner_margin(17))
                .show(ctx, |ui| self.queue(ui))
                .inner?;
        }
        CentralPanel::default()
            .frame(
                Frame::NONE
                    .fill(c.bg)
                    .inner_margin(Margin::symmetric(24, 18)),
            )
            .show(ctx, |ui| self.content(ui))
            .inner?;
        if !wide && self.queue_open {
            let mut open = true;
            Window::new("Fila de reprodução")
                .default_width(255.)
                .resizable(false)
                .open(&mut open)
                .anchor(Align2::RIGHT_CENTER, [-10., -30.])
                .show(ctx, |ui| {
                    ui.set_height((ctx.screen_rect().height() - 200.).min(540.));
                    if let Err(e) = self.queue(ui) {
                        self.error = e.to_string();
                    }
                });
            self.queue_open &= open;
        }
        if self.task.is_some() || Instant::now() < self.notice_until {
            Area::new("message".into())
                .anchor(Align2::RIGHT_BOTTOM, [-18., -102.])
                .order(Order::Foreground)
                .show(ctx, |ui| {
                    Frame::NONE
                        .fill(GREEN)
                        .inner_margin(12)
                        .corner_radius(9)
                        .show(ui, |ui| {
                            ui.set_max_width(400.);
                            ui.label(
                                RichText::new(if self.task.is_some() {
                                    "Atualizando a biblioteca…"
                                } else {
                                    &self.notice
                                })
                                .color(C::WHITE),
                            );
                        });
                });
        }
        Ok(())
    }

    /// Sidebar with persistent collection routes and scrollable playlists.
    fn sidebar(&mut self, ui: &mut Ui) {
        let c = palette(ui.ctx());
        ui.add_space(6.);
        ui.horizontal(|ui| {
            ui.add_space(6.);
            let (r, _) = ui.allocate_exact_size(vec2(31., 31.), Sense::hover());
            ui.painter().rect_filled(r, 9, MINT);
            ui.painter().text(
                r.center(),
                Align2::CENTER_CENTER,
                "\u{e55a}",
                icons(21.),
                PINE,
            );
            ui.label(RichText::new("Melwind").font(bold(22.)).color(c.ink));
        });
        ui.add_space(25.);
        ui.label(RichText::new("   COLEÇÃO").color(c.muted).font(bold(11.)));
        for (page, icon, name) in [
            (Page::Library, "\u{e100}", "Biblioteca"),
            (Page::Albums, "\u{e494}", "Álbuns"),
            (Page::Artists, "\u{e1a4}", "Artistas"),
            (Page::Favorites, "\u{e0f2}", "Favoritos"),
        ] {
            let active = self.page == page
                || matches!(
                    (&self.page, &page),
                    (Page::Group(true, _, _), Page::Albums)
                        | (Page::Group(false, _, _), Page::Artists)
                );
            if nav(ui, icon, name, active) {
                self.navigate(page);
            }
        }
        ui.add_space(10.);
        ui.separator();
        ui.horizontal(|ui| {
            ui.label(RichText::new("   PLAYLISTS").color(c.muted).font(bold(11.)));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if ui
                    .button(RichText::new("\u{e13d}").font(icons(16.)))
                    .on_hover_text("Criar playlist")
                    .clicked()
                {
                    self.dialog = Some(Dialog::List(None, String::new()));
                }
            });
        });
        ScrollArea::vertical()
            .id_salt("lists")
            .max_height((ui.available_height() - 54.).max(20.))
            .show(ui, |ui| {
                if self.catalog.lists.is_empty() {
                    ui.label(RichText::new("  Nenhuma playlist").small().color(c.muted));
                }
                let mut go = None;
                for item in &self.catalog.lists {
                    if nav(
                        ui,
                        "\u{e2e0}",
                        &item.name,
                        self.page == Page::Playlist(item.id),
                    ) {
                        go = Some(item.id);
                    }
                }
                if let Some(id) = go {
                    self.navigate(Page::Playlist(id));
                }
            });
        ui.with_layout(Layout::bottom_up(Align::Min), |ui| {
            if nav(ui, "\u{e154}", "Configurações", false) {
                self.dialog = Some(Dialog::Settings);
            }
        });
    }

    /// Draw a persistent search field, import controls and the active collection header.
    fn content(&mut self, ui: &mut Ui) -> Result<()> {
        let c = palette(ui.ctx());
        let w = ui.available_width();
        let (r, _) = ui.allocate_exact_size(vec2(w, 40.), Sense::hover());
        let x = r.left();
        let y = r.top();
        let search = ui.put(
            box_at(x, y, w - 300., 37.),
            TextEdit::singleline(&mut self.search)
                .margin(Margin::symmetric(12, 8))
                .hint_text("Buscar na coleção     Ctrl K"),
        );
        if ui.input(|i| i.modifiers.ctrl && i.key_pressed(Key::K)) {
            search.request_focus();
        }
        if search.changed() {
            self.scroll_reset = true;
            self.filter();
        }
        if button(
            ui,
            box_at(r.right() - 286., y, 148., 37.),
            "Adicionar arquivos",
            false,
        ) {
            self.pick("file", 0, ui.ctx());
        }
        if button(
            ui,
            box_at(r.right() - 128., y, 128., 37.),
            "Adicionar pasta",
            true,
        ) {
            self.pick("folder", 0, ui.ctx());
        }
        ui.add_space(11.);
        let (hero, _) = ui.allocate_exact_size(vec2(w, 155.), Sense::hover());
        let p = ui.painter().with_clip_rect(hero);
        p.rect_filled(hero, 15, PINE);
        let center = hero.right_center() - vec2(99., 0.);
        p.circle_filled(center, 72., C::from_rgb(48, 94, 73));
        for n in 1..14 {
            p.circle_stroke(
                center,
                n as f32 * 5.3,
                Stroke::new(1_f32, C::from_rgb(87, 134, 105)),
            );
        }
        p.circle_filled(center, 20., MINT);
        p.circle_filled(center, 4., GREEN);
        let (title, kicker) = match &self.page {
            Page::Library => ("Sua biblioteca", "COLEÇÃO LOCAL"),
            Page::Favorites => ("Favoritos", "COLEÇÃO LOCAL"),
            Page::Albums => ("Álbuns", "COLEÇÃO LOCAL"),
            Page::Artists => ("Artistas", "COLEÇÃO LOCAL"),
            Page::Playlist(id) => (
                self.catalog
                    .lists
                    .iter()
                    .find(|l| l.id == *id)
                    .map_or("Playlist", |l| l.name.as_str()),
                "PLAYLIST",
            ),
            Page::Group(album, name, _) => {
                (name.as_str(), if *album { "ÁLBUM" } else { "ARTISTA" })
            }
        };
        let (hx, hy) = (hero.left() + 24., hero.top());
        text(
            ui,
            box_at(hx, hy + 14., w - 220., 19.),
            kicker,
            bold(11.),
            MINT,
        );
        text(
            ui,
            box_at(hx, hy + 33., w - 220., 47.),
            title,
            bold(if w < 560. { 27. } else { 35. }),
            C::WHITE,
        );
        let mut bx = hx;
        if let Page::Group(album, _, _) = self.page {
            if button(ui, box_at(bx, hy + 99., 72., 34.), "Voltar", false) {
                self.navigate(if album { Page::Albums } else { Page::Artists });
            }
            bx += 80.;
        }
        if let Some(&id) = self.rows.iter().find(|id| !self.catalog.tracks[id].missing) {
            if button(ui, box_at(bx, hy + 99., 110., 34.), "Reproduzir", true) {
                self.start(id)?;
            }
            bx += 120.;
        }
        if let Page::Playlist(id) = self.page {
            if button(ui, box_at(bx, hy + 99., 80., 34.), "Editar", false) {
                if let Some(item) = self.catalog.lists.iter().find(|l| l.id == id) {
                    self.dialog = Some(Dialog::List(Some(id), item.name.clone()));
                }
            }
        } else {
            let count = format!(
                "{}   ·   {}",
                quantity(self.rows.len(), "faixa", "faixas"),
                quantity(self.catalog.folders, "pasta", "pastas")
            );
            text(
                ui,
                box_at(bx, hy + 99., hero.right() - bx - 185., 34.),
                &count,
                FontId::proportional(13.),
                MINT,
            );
        }
        ui.add_space(8.);
        let grouped = matches!(self.page, Page::Albums | Page::Artists);
        ui.horizontal(|ui| {
            let heading = if grouped {
                if self.page == Page::Albums {
                    quantity(self.groups.len(), "álbum", "álbuns")
                } else {
                    quantity(self.groups.len(), "artista", "artistas")
                }
            } else {
                format!("Faixas   ·   {}", self.rows.len())
            };
            ui.label(RichText::new(heading).font(bold(18.)).color(c.ink));
            if !grouped {
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let names = ["Ordem padrão", "Título", "Artista", "Recentes"];
                    if ComboBox::from_id_salt("sort")
                        .show_index(ui, &mut self.sorted, names.len(), |n| names[n])
                        .changed()
                    {
                        self.filter();
                        self.scroll_reset = true;
                    }
                });
            }
        });
        ui.add_space(5.);
        if self.rows.is_empty() {
            ui.add_space(44.);
            ui.vertical_centered(|ui| {
                ui.label(RichText::new("\u{e34a}").font(icons(35.)).color(c.accent));
                ui.label(
                    RichText::new(if !self.search.is_empty() {
                        "Nenhum resultado"
                    } else if self.catalog.tracks.is_empty() {
                        "Adicione uma pasta ou escolha seus arquivos de áudio"
                    } else {
                        "Nenhuma faixa nesta coleção"
                    })
                    .font(bold(16.)),
                );
                if !self.search.is_empty() && ui.button("Limpar busca").clicked() {
                    self.search.clear();
                    self.filter();
                }
            });
            return Ok(());
        }
        let mut scroll = ScrollArea::vertical()
            .id_salt("songs")
            .auto_shrink([false, false]);
        if std::mem::take(&mut self.scroll_reset) {
            scroll = scroll.vertical_scroll_offset(0.);
        }
        if grouped {
            self.cards(ui, scroll);
        } else {
            let (r, _) = ui.allocate_exact_size(vec2(w, 21.), Sense::hover());
            for (offset, name) in [(60., "TÍTULO"), (w * 0.51, "ÁLBUM"), (w - 126., "TEMPO")] {
                text(
                    ui,
                    box_at(x + offset, r.top(), 80., 20.),
                    name,
                    bold(10.),
                    c.muted,
                );
            }
            ui.spacing_mut().item_spacing.y = 0.;
            scroll
                .show_rows(ui, 54., self.rows.len(), |ui, range| -> Result<()> {
                    for id in self.rows[range].to_vec() {
                        self.row(ui, id, false)?;
                    }
                    Ok(())
                })
                .inner?;
        }
        Ok(())
    }

    /// Virtualize album and artist cards by rows, using the first available cover.
    fn cards(&mut self, ui: &mut Ui, scroll: ScrollArea) {
        let c = palette(ui.ctx());
        let cols = ((ui.available_width() - 12.) / 158.).floor().max(1.) as usize;
        let card = (ui.available_width() - 12.) / cols as f32;
        let side = card - 14.;
        let mut open = None;
        scroll.show_rows(
            ui,
            side + 55.,
            self.groups.len().div_ceil(cols),
            |ui, range| {
                for line in range {
                    let (r, _) = ui.allocate_exact_size(
                        vec2(ui.available_width(), side + 55.),
                        Sense::hover(),
                    );
                    for col in 0..cols {
                        let Some(group) = self.groups.get(line * cols + col) else {
                            break;
                        };
                        let rect = box_at(r.left() + col as f32 * card, r.top(), side, side);
                        let response = ui.interact(
                            rect.expand2(vec2(0., 0.)),
                            ui.id().with((line, col)),
                            Sense::click(),
                        );
                        let key = group
                            .ids
                            .iter()
                            .map(|id| self.catalog.tracks[id].cover.as_str())
                            .find(|key| !key.is_empty())
                            .unwrap_or_default();
                        self.covers.draw(ui, rect, key);
                        text(
                            ui,
                            box_at(rect.left(), rect.bottom() + 4., side, 23.),
                            &group.name,
                            bold(14.),
                            c.ink,
                        );
                        let info = if group.artist.is_empty() {
                            quantity(group.ids.len(), "faixa", "faixas")
                        } else {
                            group.artist.clone()
                        };
                        text(
                            ui,
                            box_at(rect.left(), rect.bottom() + 27., side, 19.),
                            &info,
                            FontId::proportional(13.),
                            c.muted,
                        );
                        if response.on_hover_text(&group.name).clicked() {
                            open = Some(Page::Group(
                                self.page == Page::Albums,
                                group.name.clone(),
                                group.artist.clone(),
                            ));
                        }
                    }
                }
            },
        );
        if let Some(page) = open {
            self.navigate(page);
        }
    }

    /// Render one track in the library or upcoming queue with individual actions.
    fn row(&mut self, ui: &mut Ui, id: Id, queued: bool) -> Result<()> {
        let c = palette(ui.ctx());
        let t = &self.catalog.tracks[&id];
        let (r, _) = ui.allocate_exact_size(
            vec2(ui.available_width(), if queued { 48. } else { 54. }),
            Sense::hover(),
        );
        let (x, y, w) = (r.left(), r.top(), r.width());
        let area = box_at(x, y, w - if queued { 34. } else { 74. }, r.height());
        let response = ui.interact(area, ui.id().with(("track", id)), Sense::click());
        let active = self.current == Some(id);
        let bg = if active {
            c.active
        } else if response.hovered() {
            c.rail
        } else {
            c.surface
        };
        ui.painter().rect_filled(r, 4, bg);
        ui.painter()
            .hline(r.x_range(), r.bottom(), Stroke::new(0.6_f32, c.line));
        self.covers.draw(
            ui,
            box_at(x + 7., y + 7., r.height() - 14., r.height() - 14.),
            &t.cover,
        );
        let left = if queued { 47. } else { 59. };
        let end = if queued { w - 36. } else { w * 0.51 - 10. };
        text(
            ui,
            box_at(x + left, y + 4., end - left, 22.),
            &t.title,
            bold(14.),
            if active { c.accent } else { c.ink },
        );
        text(
            ui,
            box_at(x + left, y + 25., end - left, 19.),
            if t.missing {
                "Arquivo indisponível"
            } else if t.artist.is_empty() {
                "Artista desconhecido"
            } else {
                &t.artist
            },
            FontId::proportional(12.),
            c.muted,
        );
        if !queued {
            text(
                ui,
                box_at(x + w * 0.51, y, w * 0.49 - 140., 54.),
                &t.album,
                FontId::proportional(13.),
                c.muted,
            );
            text(
                ui,
                box_at(r.right() - 126., y, 49., 54.),
                &time(t.seconds),
                FontId::proportional(12.),
                c.muted,
            );
            if action(
                ui,
                box_at(r.right() - 72., y + 11., 32., 32.),
                "\u{e0f2}",
                "Favoritar ou retirar dos favoritos",
                t.favorite,
            )
            .clicked()
            {
                self.favorite(id)?;
            }
            if action(
                ui,
                box_at(r.right() - 37., y + 11., 32., 32.),
                "\u{e0b6}",
                "Detalhes e playlists",
                false,
            )
            .clicked()
                || response.secondary_clicked()
            {
                self.details(id)?;
            }
        } else if action(
            ui,
            box_at(r.right() - 32., y + 8., 30., 30.),
            "\u{e1b2}",
            "Retirar da fila",
            false,
        )
        .clicked()
        {
            self.order.retain(|&n| n != id);
            self.original.retain(|&n| n != id);
        }
        if response.clicked() {
            if active {
                self.toggle()?;
            } else if queued {
                self.play(id)?;
            } else {
                self.start(id)?;
            }
        }
        Ok(())
    }

    /// Show now-playing art and a scrollable, editable upcoming queue.
    fn queue(&mut self, ui: &mut Ui) -> Result<()> {
        let c = palette(ui.ctx());
        let (head, _) = ui.allocate_exact_size(vec2(ui.available_width(), 34.), Sense::hover());
        text(ui, head, "Em reprodução", bold(17.), c.ink);
        if action(
            ui,
            box_at(head.right() - 30., head.top(), 30., 30.),
            "\u{e1b2}",
            "Fechar fila",
            false,
        )
        .clicked()
        {
            self.queue_open = false;
        }
        let side = ui
            .available_width()
            .min(245.)
            .min(ui.available_height() * 0.48);
        let (rect, click) = ui.allocate_exact_size(vec2(side, side), Sense::click());
        let track = self.current.and_then(|id| self.catalog.tracks.get(&id));
        self.covers.draw(ui, rect, track.map_or("", |t| &t.cover));
        ui.add_space(3.);
        ui.add(
            Label::new(
                RichText::new(track.map_or("Nenhuma faixa", |t| &t.title))
                    .font(bold(18.))
                    .color(c.ink),
            )
            .truncate(),
        );
        ui.add(
            Label::new(
                RichText::new(track.map_or("Escolha uma faixa para ouvir", |t| &t.artist))
                    .color(c.muted),
            )
            .truncate(),
        );
        if click.clicked() {
            if let Some(id) = self.current {
                self.details(id)?;
            }
        }
        ui.add_space(7.);
        ui.separator();
        let start = self.position().map_or(0, |n| n + 1);
        let clear = ui
            .horizontal(|ui| {
                ui.label(
                    RichText::new(format!("A seguir   ·   {}", self.order.len() - start))
                        .font(bold(14.)),
                );
                !self.order.is_empty() && ui.small_button("Limpar fila").clicked()
            })
            .inner;
        if clear {
            self.clear_player();
            return Ok(());
        }
        ui.spacing_mut().item_spacing.y = 0.;
        ScrollArea::vertical()
            .id_salt("upcoming")
            .show_rows(
                ui,
                48.,
                self.order.len() - start,
                |ui, range| -> Result<()> {
                    let visible = self.order[start + range.start..start + range.end].to_vec();
                    for id in visible {
                        self.row(ui, id, true)?;
                    }
                    Ok(())
                },
            )
            .inner
    }

    /// Draw playback controls and handle volume, mute, seeking, repeat and shuffle.
    fn transport(&mut self, ui: &mut Ui) -> Result<()> {
        let c = palette(ui.ctx());
        let r = ui.max_rect();
        let (x, y, w) = (r.left(), r.top(), r.width());
        let mid = r.center().x;
        ui.painter()
            .hline(r.x_range(), y, Stroke::new(1_f32, c.line));
        let track = self.current.and_then(|id| self.catalog.tracks.get(&id));
        let cover = box_at(x + 18., y + 17., 54., 54.);
        self.covers.draw(ui, cover, track.map_or("", |t| &t.cover));
        text(
            ui,
            box_at(x + 85., y + 18., w * 0.27 - 106., 26.),
            track.map_or("Nenhuma faixa", |t| &t.title),
            bold(14.),
            c.ink,
        );
        text(
            ui,
            box_at(x + 85., y + 44., w * 0.27 - 106., 20.),
            track.map_or("Fila vazia", |t| &t.artist),
            FontId::proportional(13.),
            c.muted,
        );
        if let Some(id) = self.current {
            if action(
                ui,
                box_at(x + w * 0.27 - 18., y + 27., 32., 32.),
                "\u{e0f2}",
                "Favoritar faixa atual",
                self.catalog.tracks[&id].favorite,
            )
            .clicked()
            {
                self.favorite(id)?;
            }
            if ui
                .interact(cover, ui.id().with("now"), Sense::click())
                .clicked()
            {
                self.details(id)?;
            }
        }
        if action(
            ui,
            box_at(mid - 115., y + 12., 34., 34.),
            "\u{e15e}",
            "Ordem aleatória",
            self.shuffle,
        )
        .clicked()
        {
            self.shuffle = !self.shuffle;
            self.randomize();
            self.remember("shuffle", json!(self.shuffle));
        }
        if action(
            ui,
            box_at(mid - 67., y + 12., 34., 34.),
            "\u{e15f}",
            "Anterior",
            false,
        )
        .clicked()
        {
            if let Some(i) = self.position() {
                self.play(
                    self.order[if self.elapsed > 3000 {
                        i
                    } else {
                        i.saturating_sub(1)
                    }],
                )?;
            }
        }
        let btn = box_at(mid - 20., y + 9., 40., 40.);
        let playing = self.state == audio::PLAYING;
        let response = ui
            .allocate_rect(btn, Sense::click())
            .on_hover_text(if playing { "Pausar" } else { "Reproduzir" });
        ui.painter().circle_filled(
            btn.center(),
            if response.hovered() { 21. } else { 20. },
            c.accent,
        );
        ui.painter().text(
            btn.center(),
            Align2::CENTER_CENTER,
            if playing { "\u{e12e}" } else { "\u{e13c}" },
            icons(20.),
            c.surface,
        );
        if response.clicked() {
            self.toggle()?;
        }
        if action(
            ui,
            box_at(mid + 33., y + 12., 34., 34.),
            "\u{e160}",
            "Próxima",
            false,
        )
        .clicked()
        {
            self.next(false)?;
        }
        if action(
            ui,
            box_at(mid + 81., y + 12., 34., 34.),
            if self.repeat == 2 {
                "\u{e1fd}"
            } else {
                "\u{e146}"
            },
            ["Repetição desativada", "Repetir fila", "Repetir faixa"][self.repeat],
            self.repeat != 0,
        )
        .clicked()
        {
            self.repeat = (self.repeat + 1) % 3;
            self.remember("repeat", json!(["off", "all", "one"][self.repeat]));
        }
        let span = w * 0.15;
        text(
            ui,
            box_at(mid - span - 46., y + 53., 44., 21.),
            &time(self.elapsed / 1000),
            FontId::proportional(12.),
            c.muted,
        );
        text(
            ui,
            box_at(mid + span + 10., y + 53., 44., 21.),
            &time(self.duration / 1000),
            FontId::proportional(12.),
            c.muted,
        );
        if let Some(ratio) = bar(
            ui,
            box_at(mid - span, y + 54., span * 2., 20.),
            self.elapsed as f32 / self.duration.max(1) as f32,
            c.accent,
            "Posição",
        ) {
            if self.duration > 0 {
                self.state = 1;
                self.audio.seek((ratio * self.duration as f32) as i32);
            }
        }
        if action(
            ui,
            box_at(r.right() - 213., y + 27., 34., 34.),
            if self.muted { "\u{e1ac}" } else { "\u{e1ab}" },
            "Silenciar ou ativar som",
            self.muted,
        )
        .clicked()
        {
            self.muted = !self.muted;
            self.audio.gain(if self.muted { 0 } else { self.gain });
        }
        if let Some(ratio) = bar(
            ui,
            box_at(r.right() - 169., y + 32., 102., 24.),
            if self.muted {
                0.
            } else {
                self.gain as f32 / 100.
            },
            c.accent,
            "Volume",
        ) {
            self.muted = false;
            self.gain = (ratio * 100.).round() as i32;
            self.audio.gain(self.gain);
            self.remember("volume", json!(self.gain as f64 / 100.));
        }
        if action(
            ui,
            box_at(r.right() - 53., y + 27., 34., 34.),
            "\u{e2e0}",
            "Fila de reprodução",
            self.queue_open,
        )
        .clicked()
        {
            self.queue_open = !self.queue_open;
        }
        Ok(())
    }
}
