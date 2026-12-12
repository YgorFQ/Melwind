import { access, opendir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { cleanOverrides, inspectAudio } from './metadata.mjs';
import { isAudioFile, makeReference, resolveReference } from './reference.mjs';

/** Walk a directory recursively without following directory junctions or symlinks. */
async function* findAudio(directory, onError) {
  try {
    for await (const item of await opendir(directory)) {
      const filename = path.join(directory, item.name);
      if (item.isDirectory()) yield* findAudio(filename, onError);
      if (item.isFile() && isAudioFile(filename)) yield filename;
    }
  } catch (error) {
    onError(error);
  }
}

/** Convert the row to lightweight, display-ready library data. */
function summarize(row) {
  const fields = { ...JSON.parse(row.embedded), ...JSON.parse(row.overrides) };
  const audio = JSON.parse(row.technical);
  return {
    id: row.id, title: fields.title || path.parse(row.file_name).name, artist: fields.artist || '',
    albumArtist: fields.albumArtist || '', album: fields.album || '', genre: fields.genre || '',
    date: fields.date || '', track: fields.track || '', duration: audio.duration ?? null,
    artwork: row.artwork, status: row.status, favorite: Boolean(row.favorite), added: row.added
  };
}

export class Library {
  /** Create the library around a database, portable paths and diagnostic logger. */
  constructor(database, paths, log = () => {}) {
    this.database = database;
    this.paths = paths;
    this.log = log;
  }

  /** Return data needed to draw the library and preferences. */
  state() {
    return {
      tracks: Array.from(this.database.catalogRows(), summarize),
      playlists: this.database.playlists(),
      folderCount: this.database.folders().length,
      preferences: this.database.preferences()
    };
  }

  /** Return the full metadata record or fail if the track was removed. */
  details(id) {
    const row = this.database.track(id);
    if (!row) throw new Error('A faixa não está mais na biblioteca.');
    return {
      ...summarize(row), path: resolveReference(this.paths.root, row.reference),
      embedded: JSON.parse(row.embedded), technical: JSON.parse(row.technical),
      overrides: JSON.parse(row.overrides)
    };
  }

  /** Import the selected files and folders, reporting changes and read errors. */
  async import(selection, kind, visited = new Set()) {
    const result = { added: 0, updated: 0, unchanged: 0, missing: 0, errors: 0 };
    const onError = error => { result.errors++; this.log(error); };
    for (const filename of selection) {
      try {
        const canonical = await realpath(filename);
        if (kind === 'folder') {
          if (!(await stat(canonical)).isDirectory()) continue;
          this.database.addFolder(makeReference(this.paths.root, canonical));
          for await (const found of findAudio(canonical, onError)) {
            if (visited.has(found)) continue;
            visited.add(found);
            await this.scan(found, result);
          }
        } else if (isAudioFile(canonical) && !visited.has(canonical)) {
          visited.add(canonical);
          await this.scan(canonical, result);
        }
      } catch (error) {
        onError(error);
      }
    }
    return result;
  }

  /** Update indexed folders and independently imported tracks. */
  async rescan() {
    const folders = this.database.folders().map(reference => resolveReference(this.paths.root, reference));
    const visited = new Set();
    const result = await this.import(folders, 'folder', visited);
    for (const row of this.database.references()) {
      const filename = resolveReference(this.paths.root, row.reference);
      if (visited.has(filename)) continue;
      try {
        await access(filename);
        await this.scan(filename, result);
      } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
          this.database.markMissing(row.id);
          result.missing++;
        } else {
          this.log(error);
          result.errors++;
        }
      }
    }
    return result;
  }

  /** Update one track, skipping unchanged fingerprints except when a cover needs rebuilding. */
  async scan(filename, result, replacing = null) {
    const info = await stat(filename);
    if (!info.isFile()) return;
    const reference = makeReference(this.paths.root, filename);
    const existing = this.database.trackByReference(reference);
    if (!replacing && existing && existing.modified === info.mtimeMs && existing.size === info.size
      && existing.status !== 'missing') {
      if (!existing.artwork || await this.coverExists(existing.artwork)) {
        result.unchanged++;
        return;
      }
    }
    let parsed;
    let status = 'ready';
    try {
      parsed = await inspectAudio(filename, this.paths.artwork, this.log);
    } catch (error) {
      this.log(error);
      if (replacing) throw new Error('Não foi possível ler o arquivo escolhido.');
      parsed = { embedded: {}, technical: {}, artwork: null };
      status = 'unreadable';
      result.errors++;
    }
    const scanned = {
      ...parsed, reference, fileName: path.basename(filename), modified: info.mtimeMs, size: info.size, status
    };
    if (replacing && existing && existing.id !== replacing.id) {
      this.database.transaction(() => {
        this.database.mergeTrack(replacing, existing);
        this.database.saveScan(scanned, replacing);
      });
    } else {
      this.database.saveScan(scanned, replacing || existing);
    }
    if (replacing || existing) result.updated++;
    else result.added++;
  }

  /** Check whether the cover cache still contains a specific image. */
  async coverExists(key) {
    try {
      await access(path.join(this.paths.artwork, key));
      return true;
    } catch {
      return false;
    }
  }

  /** Point an existing track to a user-selected audio file while keeping local data. */
  async relink(id, filename, confirmMerge = null) {
    const track = this.database.track(id);
    if (!track) throw new Error('A faixa não está mais na biblioteca.');
    const canonical = await realpath(filename);
    if (!isAudioFile(canonical) || !(await stat(canonical)).isFile()) throw new Error('Selecione um arquivo de áudio.');
    const candidate = this.database.trackByReference(makeReference(this.paths.root, canonical));
    if (candidate && candidate.id !== id) {
      if (!confirmMerge) throw new Error('O arquivo escolhido já está na biblioteca.');
      if (!await confirmMerge()) return false;
    }
    await this.scan(canonical, { updated: 0 }, track);
    return true;
  }

  /** Replace user overrides without opening the source file for writing. */
  saveOverrides(id, values) {
    if (!this.database.track(id)) throw new Error('A faixa não está mais na biblioteca.');
    this.database.saveOverrides(id, cleanOverrides(values));
    return this.details(id);
  }
}
