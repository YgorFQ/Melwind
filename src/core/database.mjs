import { DatabaseSync } from 'node:sqlite';

const schemaVersion = 1;
const schema = `
  CREATE TABLE tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    modified REAL NOT NULL,
    size INTEGER NOT NULL,
    embedded TEXT NOT NULL,
    technical TEXT NOT NULL,
    overrides TEXT NOT NULL DEFAULT '{}',
    artwork TEXT,
    status TEXT NOT NULL CHECK (status IN ('ready', 'unreadable', 'missing')),
    favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
    added INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE folders (reference TEXT PRIMARY KEY) STRICT;
  CREATE TABLE playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    added INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE playlist_tracks (
    playlist_id INTEGER NOT NULL REFERENCES playlists ON DELETE CASCADE,
    track_id INTEGER NOT NULL REFERENCES tracks ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY (playlist_id, track_id)
  ) STRICT;
  CREATE INDEX playlist_order ON playlist_tracks (playlist_id, position);
  CREATE INDEX playlist_track_lookup ON playlist_tracks (track_id);
  CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
`;

export class Database {
  /** Open or initialize the catalog at filename, checking the schema version. */
  constructor(filename) {
    this.connection = new DatabaseSync(filename);
    try {
      this.connection.exec('PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON; PRAGMA temp_store = MEMORY;');
      const version = this.connection.prepare('PRAGMA user_version').get().user_version;
      if (version > schemaVersion) throw new Error('A biblioteca pertence a uma versão mais recente do Melwind.');
      if (!version) this.transaction(() => this.connection.exec(schema + 'PRAGMA user_version = 1;'));
    } catch (error) {
      this.connection.close();
      throw error;
    }
  }

  /** Execute a synchronous callback atomically and return its result. */
  transaction(operation) {
    this.connection.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      this.connection.exec('COMMIT');
      return result;
    } catch (error) {
      this.connection.exec('ROLLBACK');
      throw error;
    }
  }

  /** Return all tables needed for a versioned backup. */
  snapshot() {
    return {
      tracks: this.tracks(),
      folders: this.folders(),
      playlists: this.connection.prepare('SELECT * FROM playlists ORDER BY id').all(),
      playlistTracks: this.connection.prepare('SELECT * FROM playlist_tracks ORDER BY playlist_id, position').all(),
      settings: this.connection.prepare('SELECT * FROM settings').all()
    };
  }

  /** Replace catalog rows with previously validated data in a single transaction. */
  restore(snapshot) {
    this.transaction(() => {
      this.connection.exec('DELETE FROM tracks; DELETE FROM folders; DELETE FROM playlists; DELETE FROM settings;');
      const track = this.connection.prepare(
        'INSERT INTO tracks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const row of snapshot.tracks) {
        track.run(row.id, row.reference, row.file_name, row.modified, row.size, row.embedded,
          row.technical, row.overrides, row.artwork, row.status, row.favorite, row.added);
      }
      for (const reference of snapshot.folders) this.addFolder(reference);
      const playlist = this.connection.prepare('INSERT INTO playlists VALUES (?, ?, ?)');
      for (const row of snapshot.playlists) playlist.run(row.id, row.name, row.added);
      const item = this.connection.prepare('INSERT INTO playlist_tracks VALUES (?, ?, ?)');
      for (const row of snapshot.playlistTracks) item.run(row.playlist_id, row.track_id, row.position);
      const setting = this.connection.prepare('INSERT INTO settings VALUES (?, ?)');
      for (const row of snapshot.settings) setting.run(row.name, row.value);
    });
  }

  /** Return all raw track rows, in insertion order. */
  tracks() {
    return this.connection.prepare('SELECT * FROM tracks ORDER BY id').all();
  }

  /** Return one raw track row for the supplied ID. */
  track(id) {
    return this.connection.prepare('SELECT * FROM tracks WHERE id = ?').get(id);
  }

  /** Return the row registered for a portable reference. */
  trackByReference(reference) {
    return this.connection.prepare('SELECT * FROM tracks WHERE reference = ?').get(reference);
  }

  /** Persist freshly read tags and technical info, preserving user fields. */
  saveScan(track, existing) {
    const values = [
      track.reference, track.fileName, track.modified, track.size, JSON.stringify(track.embedded),
      JSON.stringify(track.technical), track.artwork, track.status
    ];
    if (existing) {
      this.connection.prepare(
        'UPDATE tracks SET reference=?, file_name=?, modified=?, size=?, embedded=?, technical=?, artwork=?, status=? WHERE id=?'
      ).run(...values, existing.id);
    } else {
      this.connection.prepare(
        'INSERT INTO tracks (reference,file_name,modified,size,embedded,technical,artwork,status,added) VALUES (?,?,?,?,?,?,?,?,?)'
      ).run(...values, Date.now());
    }
  }

  /** Merge an already-indexed destination into a manually relinked track. */
  mergeTrack(kept, duplicate) {
    this.connection.prepare(`
      INSERT INTO playlist_tracks
      SELECT playlist_id, ?, position FROM playlist_tracks WHERE track_id = ?
      ON CONFLICT (playlist_id, track_id) DO UPDATE SET position=MIN(position, excluded.position)
    `).run(kept.id, duplicate.id);
    this.saveOverrides(kept.id, { ...JSON.parse(duplicate.overrides), ...JSON.parse(kept.overrides) });
    this.setFavorite(kept.id, kept.favorite || duplicate.favorite);
    this.removeTrack(duplicate.id);
  }

  /** Record unavailability while retaining cached tags and the prior file fingerprint. */
  markMissing(id) {
    this.connection.prepare("UPDATE tracks SET status='missing' WHERE id=?").run(id);
  }

  /** Persist user-provided overrides for one track. */
  saveOverrides(id, overrides) {
    this.connection.prepare('UPDATE tracks SET overrides=? WHERE id=?').run(JSON.stringify(overrides), id);
  }

  /** Persist the user-selected favorite state. */
  setFavorite(id, favorite) {
    this.connection.prepare('UPDATE tracks SET favorite=? WHERE id=?').run(favorite ? 1 : 0, id);
  }

  /** Remove the catalog entry and its playlist memberships. */
  removeTrack(id) {
    this.connection.prepare('DELETE FROM tracks WHERE id=?').run(id);
  }

  /** Store an imported directory reference if it is new. */
  addFolder(reference) {
    this.connection.prepare('INSERT OR IGNORE INTO folders VALUES (?)').run(reference);
  }

  /** Return all indexed directory references. */
  folders() {
    return this.connection.prepare('SELECT reference FROM folders ORDER BY reference').all().map(row => row.reference);
  }

  /** Return named playlists with track IDs in playback order. */
  playlists() {
    const playlists = this.connection.prepare('SELECT id, name FROM playlists ORDER BY added, id').all();
    const byId = new Map(playlists.map(playlist => [playlist.id, { ...playlist, trackIds: [] }]));
    const members = this.connection.prepare('SELECT * FROM playlist_tracks ORDER BY position, track_id').all();
    for (const item of members) byId.get(item.playlist_id).trackIds.push(item.track_id);
    return [...byId.values()];
  }

  /** Save a playlist name and return its numeric ID. */
  savePlaylist(id, name) {
    if (id !== null) {
      this.connection.prepare('UPDATE playlists SET name=? WHERE id=?').run(name, id);
      return id;
    }
    return Number(this.connection.prepare('INSERT INTO playlists (name, added) VALUES (?, ?)').run(name, Date.now()).lastInsertRowid);
  }

  /** Delete a playlist and only its memberships. */
  removePlaylist(id) {
    this.connection.prepare('DELETE FROM playlists WHERE id=?').run(id);
  }

  /** Add one track at the end, or remove its existing membership. */
  setMembership(playlistId, trackId, included) {
    if (included) {
      this.connection.prepare(
        'INSERT OR IGNORE INTO playlist_tracks SELECT ?, ?, COALESCE(MAX(position), 0)+1 FROM playlist_tracks WHERE playlist_id=?'
      ).run(playlistId, trackId, playlistId);
    } else {
      this.connection.prepare('DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?').run(playlistId, trackId);
    }
  }

  /** Set playlist memberships for a track in one transaction. */
  setMemberships(trackId, updates) {
    this.transaction(() => {
      for (const { id, included } of updates) this.setMembership(id, trackId, included);
    });
  }

  /** Store a JSON-serializable preference. */
  setPreference(name, value) {
    this.connection.prepare(
      'INSERT INTO settings VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value=excluded.value'
    ).run(name, JSON.stringify(value));
  }

  /** Return preferences as an object keyed by their names. */
  preferences() {
    return Object.fromEntries(this.connection.prepare('SELECT * FROM settings').all().map(row => [row.name, JSON.parse(row.value)]));
  }

  /** Close the underlying SQLite connection. */
  close() {
    this.connection.close();
  }
}
