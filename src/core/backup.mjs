import { realpath, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isAudioFile, resolveReference } from './reference.mjs';
import { cleanOverrides } from './metadata.mjs';
import { validPreference } from './preferences.mjs';

const schema = 'melwind-backup/1';
const maxBytes = 256 * 1024 * 1024;
export const artworkKey = /^[0-9a-f]{64}\.(jpg|png|webp|gif)$/;

/** Check for a serialized JSON object without accepting arrays or null. */
function jsonRecord(text) {
  if (typeof text !== 'string') throw new Error('O backup contém metadados inválidos.');
  const value = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('O backup contém metadados inválidos.');
  return value;
}

/** Validate a backup envelope, references and payload shape before opening a transaction. */
function validated(data, root) {
  const records = ['tracks', 'folders', 'playlists', 'playlistTracks', 'settings'];
  if (data?.schema !== schema || !records.every(key => Array.isArray(data.catalog?.[key]))) {
    throw new Error('Formato de backup inválido ou incompatível.');
  }
  for (const row of data.catalog.tracks) {
    const filename = resolveReference(root, row.reference);
    const embedded = jsonRecord(row.embedded);
    const technical = jsonRecord(row.technical);
    row.overrides = JSON.stringify(cleanOverrides(jsonRecord(row.overrides)));
    if (!isAudioFile(filename) || !Number.isSafeInteger(row.id) || row.id < 1
      || row.file_name !== path.basename(filename)
      || (row.artwork !== null && !artworkKey.test(row.artwork))
      || ['title', 'artist', 'album', 'albumArtist', 'genre', 'date', 'track'].some(
        field => embedded[field] != null && typeof embedded[field] !== 'string')
      || (technical.duration != null && typeof technical.duration !== 'number')) {
      throw new Error('O backup contém uma faixa inválida.');
    }
  }
  for (const reference of data.catalog.folders) resolveReference(root, reference);
  for (const { name, value } of data.catalog.settings) {
    if (!validPreference(name, JSON.parse(value))) throw new Error('O backup contém uma preferência inválida.');
  }
  return data.catalog;
}

/** Write one versioned catalog backup into the application's backup directory. */
export async function exportBackup(database, directory) {
  const date = new Date().toISOString();
  const filename = path.join(directory, 'Melwind-' + date.replaceAll(':', '-') + '.json');
  const payload = JSON.stringify({ schema, created: date, catalog: database.snapshot() });
  await writeFile(filename, payload, { encoding: 'utf8', flag: 'wx' });
  return filename;
}

/** Read an explicitly selected backup and replace the catalog transactionally. */
export async function restoreBackup(database, filename, root) {
  const canonical = await realpath(filename);
  if ((await stat(canonical)).size > maxBytes) throw new Error('O backup excede 256 MiB.');
  const data = JSON.parse(await readFile(canonical, 'utf8'));
  database.restore(validated(data, root));
}
