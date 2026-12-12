import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, mkdtemp, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Database } from '../src/core/database.mjs';
import { Library } from '../src/core/library.mjs';
import { exportBackup, restoreBackup } from '../src/core/backup.mjs';
import { makeReference, resolveReference } from '../src/core/reference.mjs';
import { byteRange } from '../src/desktop/protocol.mjs';
import { writeWav } from './fixtures.mjs';

/** Create a distinct SQLite-backed test library inside the checkout. */
async function setup() {
  await mkdir('work', { recursive: true });
  const root = await mkdtemp(path.join(path.resolve('work'), 'core-'));
  const artwork = path.join(root, 'covers');
  await mkdir(artwork);
  const database = new Database(path.join(root, 'test.sqlite'));
  return { root, database, library: new Library(database, { root, artwork }) };
}

test('imports by reference, extracts tags, preserves the source and relinks missing tracks', async t => {
  const { root, database, library } = await setup();
  t.after(() => database.close());
  const subfolder = path.join(root, 'áudio');
  await mkdir(subfolder);
  const filename = path.join(subfolder, 'faixa.wav');
  await writeWav(filename);
  const original = await readFile(filename);
  assert.equal((await library.import([root], 'folder')).added, 1);
  assert.equal((await library.import([filename], 'file')).unchanged, 1);
  const [track] = library.state().tracks;
  assert.match(track.title, /Can/);
  assert.equal(track.album, 'Sinais');
  assert.equal(library.details(track.id).technical.bitDepth, 16);
  library.saveOverrides(track.id, { title: 'Título corrigido', arbitrary: 'não salvo' });
  database.setFavorite(track.id, true);
  const playlist = database.savePlaylist(null, 'Estudos');
  database.setMembership(playlist, track.id, true);
  database.setMembership(playlist, track.id, true);
  assert.deepEqual(await readFile(filename), original);
  const moved = path.join(root, 'movido.wav');
  await rename(filename, moved);
  // Temporarily hide the moved file so reindexing records the original as missing.
  await rename(moved, moved + '.tmp');
  assert.equal((await library.rescan()).missing, 1);
  await rename(moved + '.tmp', moved);
  assert.equal((await library.rescan()).added, 1);
  const duplicate = library.state().tracks.find(item => item.id !== track.id);
  library.saveOverrides(duplicate.id, { artist: 'Novo crédito', title: 'Outro título' });
  const anotherList = database.savePlaylist(null, 'Arquivo');
  database.setMembership(anotherList, duplicate.id, true);
  assert.equal(await library.relink(track.id, moved, async () => false), false);
  assert.equal(library.state().tracks.length, 2);
  assert.equal(await library.relink(track.id, moved, async () => true), true);
  assert.equal(library.state().tracks.length, 1);
  assert.equal(library.details(track.id).artist, 'Novo crédito');
  assert.deepEqual(library.state().playlists[1].trackIds, [track.id]);
  assert.equal(library.details(track.id).title, 'Título corrigido');
  assert.equal(library.details(track.id).path, moved);
  assert.equal(library.details(track.id).favorite, true);
  assert.deepEqual(library.state().playlists[0].trackIds, [track.id]);
});

test('backup round trips catalog state and rolls back invalid references between tables', async t => {
  const { root, database, library } = await setup();
  t.after(() => database.close());
  const filename = path.join(root, 'faixa.wav');
  await writeWav(filename);
  await library.import([filename], 'file');
  const [track] = library.state().tracks;
  const playlist = database.savePlaylist(null, 'Estudos');
  database.setMembership(playlist, track.id, true);
  database.setPreference('theme', 'dark');
  const backup = await exportBackup(database, root);
  database.removeTrack(track.id);
  await restoreBackup(database, backup, root);
  assert.deepEqual(library.state().playlists[0].trackIds, [track.id]);
  assert.equal(library.state().preferences.theme, 'dark');

  const corrupted = JSON.parse(await readFile(backup, 'utf8'));
  corrupted.catalog.playlistTracks[0].track_id = 987;
  const broken = path.join(root, 'broken.json');
  await writeFile(broken, JSON.stringify(corrupted));
  await assert.rejects(restoreBackup(database, broken, root), /FOREIGN KEY/);
  assert.deepEqual(library.state().playlists[0].trackIds, [track.id]);
});

test('validates portable paths and HTTP byte ranges', () => {
  const root = path.resolve('work');
  const file = path.join(root, 'música.wav');
  assert.equal(makeReference(root, file), 'relative:música.wav');
  assert.equal(resolveReference(root, 'relative:música.wav'), file);
  assert.throws(() => resolveReference(root, 'relative:../música.wav'));
  assert.deepEqual(byteRange('bytes=0-7', 30), { start: 0, end: 7 });
  assert.deepEqual(byteRange('bytes=-6', 30), { start: 24, end: 29 });
  assert.deepEqual(byteRange('bytes=10-', 30), { start: 10, end: 29 });
  assert.equal(byteRange('bytes=30-', 30), null);
  assert.equal(byteRange('bytes=5-2', 30), null);
});
