use super::catalog::Id;
use super::*;
use rfd::FileDialog;

const FIELDS: [(&str, &str); 13] = [
    ("title", "Título"),
    ("artist", "Artista"),
    ("albumArtist", "Artista do álbum"),
    ("album", "Álbum"),
    ("genre", "Gênero"),
    ("date", "Data"),
    ("track", "Faixa"),
    ("disc", "Disco"),
    ("composer", "Compositor"),
    ("publisher", "Editora"),
    ("comment", "Comentário"),
    ("lyrics", "Letra"),
    ("custom", "Anotações"),
];
pub enum Dialog {
    Settings,
    List(Option<Id>, String),
    Details(Id, Value, Value, Vec<String>, HashSet<Id>),
    DeleteList(Id),
    Remove(Id),
    Restore,
    Merge,
}

impl Player {
    /// Open one editor without loading full metadata for the rest of the library.
    pub fn details(&mut self, id: Id) -> Result<()> {
        let (embedded, changes, technical) = self.catalog.details(id)?;
        let values = FIELDS
            .iter()
            .map(|(k, _)| changes[*k].as_str().unwrap_or_default().to_owned())
            .collect();
        let lists = self
            .catalog
            .lists
            .iter()
            .filter(|p| p.members.contains(&id))
            .map(|p| p.id)
            .collect();
        self.dialog = Some(Dialog::Details(id, embedded, technical, values, lists));
        Ok(())
    }

    /// Dispatch a single filesystem job. Keep the payload for explicit merge confirmation.
    fn submit(&mut self, ctx: &Context, request: Value) {
        if self.task.is_some() {
            self.error = "Aguarde a operação em andamento.".into();
            return;
        }
        self.task = Some(jobs::launch(
            self.catalog.root.clone(),
            ctx.clone(),
            request.clone(),
        ));
        self.request = request;
    }

    /// Collect the file paths using the native Windows dialog.
    pub fn pick(&mut self, action: &str, id: Id, ctx: &Context) -> bool {
        if self.task.is_some() {
            return false;
        }
        let picker = FileDialog::new();
        let audio = || {
            FileDialog::new().add_filter(
                "Áudio",
                &[
                    "mp3", "flac", "wav", "wave", "m4a", "m4b", "aac", "alac", "mp4", "ogg", "oga",
                    "opus", "aif", "aiff", "ape", "wv", "wma", "webm", "mka", "mpc",
                ],
            )
        };
        let files = match action {
            "folder" => picker.pick_folders(),
            "restore" => picker
                .add_filter("Backup do Melwind", &["json"])
                .set_directory(self.catalog.root.join("data/backups"))
                .pick_file()
                .map(|p| vec![p]),
            "relink" => audio().pick_file().map(|p| vec![p]),
            _ => audio().pick_files(),
        };
        let Some(files) = files else { return false };
        let request = json!({"action":action,"files":files,"id":id});
        if action == "restore" {
            self.request = request;
            self.dialog = Some(Dialog::Restore);
        } else {
            self.submit(ctx, request);
        }
        true
    }

    /// Reconcile the queue with changed references after a committed import.
    pub fn poll_job(&mut self, ctx: &Context) -> Result<()> {
        let Some(rx) = &self.task else { return Ok(()) };
        let result = match rx.try_recv() {
            Ok(message) => message,
            Err(mpsc::TryRecvError::Empty) => return Ok(()),
            Err(_) => Err(anyhow::anyhow!(
                "O processo de importação terminou inesperadamente."
            )),
        };
        self.task = None;
        let message = result?;
        if message == "confirm-merge" {
            self.dialog = Some(Dialog::Merge);
            return Ok(());
        }
        if self.request["action"] == "restore" {
            self.clear_player();
            self.load_settings(ctx);
            self.page = Page::Library;
            self.search.clear();
            self.sorted = 0;
            self.scroll_reset = true;
        }
        if self.request["action"] != "backup" {
            self.refresh()?;
        }
        self.request = Value::Null;
        self.notice = message;
        self.notice_until = Instant::now() + Duration::from_secs(6);
        Ok(())
    }

    /// Pause catalog edits while restoring the database. Playback continues separately.
    pub fn show_dialog(&mut self, ctx: &Context) {
        if !self.error.is_empty() {
            let result = Modal::new("error".into()).show(ctx, |ui| {
                ui.set_width(410.);
                ui.heading("Melwind");
                ui.label(&self.error);
                ui.button("Fechar").clicked()
            });
            if result.inner || result.should_close() {
                self.error.clear();
            }
            return;
        }
        if self.task.is_some() {
            return;
        }
        let Some(mut dialog) = self.dialog.take() else {
            return;
        };
        let result = Modal::new("dialog".into()).show(ctx, |ui| {
            ui.set_width(if matches!(dialog, Dialog::Details(..)) {
                550.
            } else {
                430.
            });
            self.dialog_body(ui, &mut dialog)
        });
        let dismiss = result.should_close();
        match result.inner {
            Ok(false) if !dismiss => self.dialog = Some(dialog),
            Err(err) => {
                self.dialog = Some(dialog);
                self.error = err.to_string();
            }
            _ => {}
        }
    }

    /// Return true to close the dialog or go to a confirmation step.
    fn dialog_body(&mut self, ui: &mut Ui, dialog: &mut Dialog) -> Result<bool> {
        match dialog {
            Dialog::Settings => {
                ui.heading("Configurações");
                ui.separator();
                ui.strong("Aparência");
                ui.horizontal(|ui| {
                    for (key, label) in [
                        ("light", "Claro"),
                        ("dark", "Escuro"),
                        ("system", "Sistema"),
                    ] {
                        if ui.selectable_label(self.theme == key, label).clicked() {
                            self.theme = key.into();
                            self.remember("theme", json!(key));
                            self.apply_theme(ui.ctx());
                        }
                    }
                });
                ui.separator();
                ui.strong("Biblioteca e backups");
                ui.label(quantity(
                    self.catalog.folders,
                    "pasta cadastrada",
                    "pastas cadastradas",
                ));
                ui.label(self.catalog.root.join("data").display().to_string());
                if ui.button("Verificar pastas e arquivos novamente").clicked() {
                    self.submit(ui.ctx(), json!({"action":"rescan"}));
                    return Ok(true);
                }
                if ui.button("Salvar backup do catálogo").clicked() {
                    self.submit(ui.ctx(), json!({"action":"backup"}));
                    return Ok(true);
                }
                if ui.button("Restaurar backup…").clicked() {
                    return Ok(self.pick("restore", 0, ui.ctx()));
                }
                ui.separator();
            }
            Dialog::List(id, name) => {
                ui.heading(if id.is_some() {
                    "Editar playlist"
                } else {
                    "Nova playlist"
                });
                ui.add(
                    TextEdit::singleline(name)
                        .hint_text("Nome da playlist")
                        .desired_width(f32::INFINITY)
                        .char_limit(160),
                );
                if ui
                    .add_enabled(!name.trim().is_empty(), Button::new("Salvar playlist"))
                    .clicked()
                {
                    ensure!(
                        !self
                            .catalog
                            .lists
                            .iter()
                            .any(|p| Some(p.id) != *id && p.name.eq_ignore_ascii_case(name.trim())),
                        "Já existe uma playlist com esse nome."
                    );
                    let key = if let Some(key) = id {
                        self.catalog.db.execute(
                            "UPDATE playlists SET name=? WHERE id=?",
                            rusqlite::params![name.trim(), *key],
                        )?;
                        *key
                    } else {
                        self.catalog.db.execute(
                            "INSERT INTO playlists(name,added) VALUES(?,unixepoch()*1000)",
                            [name.trim()],
                        )?;
                        self.catalog.db.last_insert_rowid()
                    };
                    self.catalog.reload_lists()?;
                    self.navigate(Page::Playlist(key));
                    return Ok(true);
                }
                if let Some(id) = id {
                    if ui.button("Excluir playlist…").clicked() {
                        self.dialog = Some(Dialog::DeleteList(*id));
                        return Ok(true);
                    }
                }
            }
            Dialog::Details(id, embedded, technical, values, lists) => {
                ui.heading("Detalhes da faixa");
                let path = self.catalog.path(*id)?.display().to_string();
                ui.add(Label::new(&path).truncate()).on_hover_text(&path);
                if ui
                    .horizontal_wrapped(|ui| {
                        if ui
                            .add_enabled(
                                !self.catalog.tracks[id].missing && !self.order.contains(id),
                                Button::new("Adicionar à fila"),
                            )
                            .clicked()
                        {
                            self.order.push(*id);
                            self.original.push(*id);
                            self.queue_open = true;
                            return true;
                        }
                        if ui.button("Localizar arquivo…").clicked() {
                            return self.pick("relink", *id, ui.ctx());
                        }
                        if ui.button("Remover da biblioteca…").clicked() {
                            self.dialog = Some(Dialog::Remove(*id));
                            return true;
                        }
                        if ui
                            .add_enabled(
                                !self.catalog.tracks[id].missing && self.current != Some(*id),
                                Button::new("Tocar a seguir"),
                            )
                            .clicked()
                        {
                            for order in [&mut self.order, &mut self.original] {
                                order.retain(|n| n != id);
                                let index = order
                                    .iter()
                                    .position(|n| Some(*n) == self.current)
                                    .map_or(0, |i| i + 1);
                                order.insert(index, *id);
                            }
                            self.queue_open = true;
                            return true;
                        }
                        false
                    })
                    .inner
                {
                    return Ok(true);
                }
                ui.separator();
                ScrollArea::vertical()
                    .id_salt(("editor", *id))
                    .max_height(ui.ctx().screen_rect().height() - 255.)
                    .show(ui, |ui| {
                        ui.strong("Playlists");
                        if self.catalog.lists.is_empty() {
                            ui.label("Crie uma playlist pelo botão + na barra lateral.");
                        }
                        for p in &self.catalog.lists {
                            let mut checked = lists.contains(&p.id);
                            if ui.checkbox(&mut checked, &p.name).changed() {
                                if checked {
                                    lists.insert(p.id);
                                } else {
                                    lists.remove(&p.id);
                                }
                            }
                        }
                        ui.separator();
                        ui.strong("Metadados locais");
                        ui.label("Deixe um campo vazio para usar o valor original do arquivo.");
                        for ((key, label), value) in FIELDS.iter().zip(values.iter_mut()) {
                            ui.horizontal_top(|ui| {
                                ui.add_sized([130., 30.], Label::new(*label));
                                let edit = if matches!(*key, "lyrics" | "comment" | "custom") {
                                    TextEdit::multiline(value).desired_rows(3)
                                } else {
                                    TextEdit::singleline(value)
                                };
                                ui.add(
                                    edit.hint_text(embedded[*key].as_str().unwrap_or_default())
                                        .desired_width(370.)
                                        .char_limit(12000),
                                );
                            });
                        }
                        for (name, value) in [
                            ("Informações técnicas", &*technical),
                            ("Metadados originais", &*embedded),
                        ] {
                            ui.collapsing(name, |ui| {
                                ui.add(
                                    Label::new(
                                        serde_json::to_string_pretty(value).unwrap_or_default(),
                                    )
                                    .wrap(),
                                );
                            });
                        }
                    });
                ui.separator();
                if ui
                    .horizontal(|ui| {
                        if ui.button("Salvar alterações").clicked() {
                            return true;
                        }
                        if ui.button("Usar valores originais").clicked() {
                            values.iter_mut().for_each(String::clear);
                        }
                        false
                    })
                    .inner
                {
                    self.catalog.save_details(*id, values, &FIELDS, lists)?;
                    self.filter();
                    return Ok(true);
                }
            }
            Dialog::Remove(id) => {
                ui.heading("Remover da biblioteca?");
                ui.label("A faixa também sairá das playlists. O arquivo de áudio será preservado.");
                if ui.button("Remover faixa").clicked() {
                    self.catalog
                        .db
                        .execute("DELETE FROM tracks WHERE id=?", [*id])?;
                    self.refresh()?;
                    return Ok(true);
                }
            }
            Dialog::DeleteList(id) => {
                ui.heading("Excluir esta playlist?");
                ui.label("Todas as faixas continuarão na biblioteca.");
                if ui.button("Excluir playlist").clicked() {
                    self.catalog
                        .db
                        .execute("DELETE FROM playlists WHERE id=?", [*id])?;
                    self.catalog.reload_lists()?;
                    self.navigate(Page::Library);
                    return Ok(true);
                }
            }
            Dialog::Restore | Dialog::Merge => {
                if matches!(dialog, Dialog::Restore) {
                    ui.heading("Restaurar backup?");
                    ui.label("O backup substituirá o catálogo, as playlists e as preferências atuais. Os áudios serão preservados.");
                } else {
                    ui.heading("Unir referências?");
                    ui.label("O arquivo escolhido já está na biblioteca. Deseja combinar os dois registros?");
                }
                if ui.button("Confirmar").clicked() {
                    let mut request = self.request.take();
                    request["merge"] = json!(true);
                    self.submit(ui.ctx(), request);
                    return Ok(true);
                }
            }
        }
        Ok(ui.button("Fechar").clicked())
    }
}
