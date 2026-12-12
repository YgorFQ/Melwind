import { Database } from './database.mjs';
import { Library } from './library.mjs';
import { exportBackup, restoreBackup } from './backup.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

// The native UI sends one request via stdin. No server or resident Node process is needed.
const root = process.cwd();
const artwork = path.join(root, 'data/cache/artwork');
const backups = path.join(root, 'data/backups');
for (const directory of [artwork, backups, path.join(root, 'data/catalog')]) mkdirSync(directory, { recursive: true });
const db = new Database(path.join(root, 'data/catalog/library.sqlite'));
const library = new Library(db, { root, artwork }, error => console.error(error.message));

/** Perform one selected filesystem operation and return a localized status for the UI. */
async function run({ action, files, id, merge }) {
  if (action === 'backup') return 'Backup salvo em ' + await exportBackup(db, backups);
  if (action === 'restore') {
    await restoreBackup(db, files[0], root);
    return 'Backup restaurado.';
  }
  if (action === 'relink') {
    if (!await library.relink(id, files[0], async () => merge)) return 'confirm-merge';
    return 'Referência atualizada.';
  }
  if (!['rescan', 'folder', 'file'].includes(action)) throw new Error('Operação desconhecida.');
  const result = action === 'rescan' ? await library.rescan() : await library.import(files, action);
  return 'Adicionadas: ' + result.added + '   ·   Atualizadas: ' + result.updated +
    '   ·   Ausentes: ' + result.missing + '   ·   Erros: ' + result.errors;
}

try {
  process.stdout.write(await run(JSON.parse(readFileSync(0, 'utf8'))));
} catch (error) {
  process.stdout.write(error.message);
  process.exitCode = 1;
} finally {
  db.close();
}