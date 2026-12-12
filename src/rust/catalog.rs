use anyhow::{ensure, Result};
use rusqlite::{params, Connection};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

pub type Id = i64;
pub struct Track {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub cover: String,
    pub search: String,
    pub seconds: i32,
    pub number: i32,
    pub favorite: bool,
    pub missing: bool,
    pub added: i64,
}

pub struct Playlist {
    pub id: Id,
    pub name: String,
    pub members: Vec<Id>,
}
pub struct Catalog {
    pub db: Connection,
    pub root: PathBuf,
    pub tracks: HashMap<Id, Track>,
    pub order: Vec<Id>,
    pub lists: Vec<Playlist>,
    pub folders: usize,
}

/// Canonicalize accents and case once per summary and once per search.
pub fn normalize(text: &str) -> String {
    text.nfd()
        .filter(|c| !is_combining_mark(*c))
        .flat_map(char::to_lowercase)
        .collect()
}

impl Catalog {
    /// Open or initialize the same schema used by the background importer.
    pub fn open(root: &Path) -> Result<Self> {
        std::fs::create_dir_all(root.join("data/catalog"))?;
        let mut db = Connection::open(root.join("data/catalog/library.sqlite"))?;
        db.execute_batch("PRAGMA temp_store=MEMORY; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=500; PRAGMA trusted_schema=OFF;")?;
        let version: i32 = db.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        ensure!(
            version == 1 || version == 0,
            "Versão de catálogo incompatível"
        );
        if version == 0 {
            let tx = db.transaction()?;
            tx.execute_batch(include_str!("../core/schema.sql"))?;
            tx.execute_batch("PRAGMA user_version=1")?;
            tx.commit()?;
        }
        let mut catalog = Self {
            db,
            root: root.into(),
            tracks: HashMap::new(),
            order: vec![],
            lists: vec![],
            folders: 0,
        };
        catalog.reload()?;
        Ok(catalog)
    }

    /// Read summaries only. Lyrics and native tags stay on disk until the editor opens.
    pub fn reload(&mut self) -> Result<()> {
        let mut query = self.db.prepare(
            "SELECT id,
            coalesce(nullif(overrides->>'title',''),nullif(embedded->>'title',''),file_name),
            coalesce(overrides->>'artist',embedded->>'artist',''),
            coalesce(overrides->>'album',embedded->>'album',''),
            coalesce(overrides->>'albumArtist',embedded->>'albumArtist',''),
            coalesce(overrides->>'genre',embedded->>'genre',''),
            coalesce(overrides->>'date',embedded->>'date',''),
            coalesce(artwork,''),cast(technical->>'duration' as integer),favorite,status,added,
            cast(coalesce(overrides->>'track',embedded->>'track','0') as integer)
            FROM tracks ORDER BY id",
        )?;
        let mut rows = query.query([])?;
        let mut tracks = HashMap::new();
        let mut order = vec![];
        while let Some(r) = rows.next()? {
            let id = r.get(0)?;
            let title: String = r.get(1)?;
            let artist: String = r.get(2)?;
            let album: String = r.get(3)?;
            let album_artist: String = r.get(4)?;
            let search = normalize(&format!(
                "{title} {artist} {album} {album_artist} {} {}",
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?
            ));
            tracks.insert(
                id,
                Track {
                    title,
                    artist,
                    album,
                    album_artist,
                    search,
                    cover: r.get(7)?,
                    seconds: r.get::<_, Option<i32>>(8)?.unwrap_or_default(),
                    favorite: r.get(9)?,
                    missing: r.get::<_, String>(10)? == "missing",
                    added: r.get(11)?,
                    number: r.get(12)?,
                },
            );
            order.push(id);
        }
        self.tracks = tracks;
        self.order = order;
        self.folders = self
            .db
            .query_row("SELECT count(*) FROM folders", [], |r| r.get(0))?;
        drop(rows);
        drop(query);
        self.reload_lists()
    }

    /// Load playlists in saved order, keeping only track IDs.
    pub fn reload_lists(&mut self) -> Result<()> {
        let mut query = self
            .db
            .prepare("SELECT id,name FROM playlists ORDER BY added,id")?;
        let mut members = self.db.prepare(
            "SELECT track_id FROM playlist_tracks WHERE playlist_id=? ORDER BY position,track_id",
        )?;
        self.lists = query
            .query_map([], |row| {
                let id: Id = row.get(0)?;
                Ok(Playlist {
                    id,
                    name: row.get(1)?,
                    members: members
                        .query_map([id], |r| r.get(0))?
                        .collect::<rusqlite::Result<_>>()?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(())
    }

    /// Resolve an existing catalog reference without allowing portable paths to escape the root.
    pub fn path(&self, id: Id) -> Result<PathBuf> {
        let reference: String =
            self.db
                .query_row("SELECT reference FROM tracks WHERE id=?", [id], |r| {
                    r.get(0)
                })?;
        if let Some(value) = reference.strip_prefix("absolute:") {
            ensure!(Path::new(value).is_absolute(), "Caminho inválido");
            return Ok(value.into());
        }
        let relative = Path::new(
            reference
                .strip_prefix("relative:")
                .ok_or_else(|| anyhow::anyhow!("Referência inválida"))?,
        );
        ensure!(
            relative
                .components()
                .all(|c| matches!(c, std::path::Component::Normal(_))),
            "Caminho inválido"
        );
        Ok(self.root.join(relative))
    }

    /// Return the three distinct metadata sources for one track.
    pub fn details(&self, id: Id) -> Result<(Value, Value, Value)> {
        let (a, b, c): (String, String, String) = self.db.query_row(
            "SELECT embedded,overrides,technical FROM tracks WHERE id=?",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        Ok((
            serde_json::from_str(&a)?,
            serde_json::from_str(&b)?,
            serde_json::from_str(&c)?,
        ))
    }

    /// Read one JSON preference, falling back to null on a new profile.
    pub fn pref(&self, key: &str) -> Value {
        self.db
            .query_row("SELECT value FROM settings WHERE name=?", [key], |r| {
                r.get::<_, String>(0)
            })
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or(Value::Null)
    }
    /// Persist a preference using the shared JSON contract.
    pub fn set(&self, key: &str, value: Value) -> Result<()> {
        self.db.execute(
            "INSERT INTO settings VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value",
            params![key, value.to_string()],
        )?;
        Ok(())
    }

    /// Save overrides and playlist memberships in one transaction, preserving existing positions.
    pub fn save_details(
        &mut self,
        id: Id,
        values: &[String],
        keys: &[(&str, &str)],
        selected: &HashSet<Id>,
    ) -> Result<()> {
        let mut changes = json!({});
        for ((key, _), text) in keys.iter().zip(values) {
            if !text.trim().is_empty() {
                changes[*key] = json!(text.trim());
            }
        }
        let tx = self.db.transaction()?;
        for list in &self.lists {
            if selected.contains(&list.id) {
                tx.execute("INSERT OR IGNORE INTO playlist_tracks SELECT ?1,?2,coalesce(max(position),0)+1 FROM playlist_tracks WHERE playlist_id=?1",params![list.id,id])?;
            } else {
                tx.execute(
                    "DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?",
                    params![list.id, id],
                )?;
            }
        }
        tx.execute(
            "UPDATE tracks SET overrides=? WHERE id=?",
            params![changes.to_string(), id],
        )?;
        tx.commit()?;
        self.reload()
    }
}
