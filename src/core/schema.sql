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
