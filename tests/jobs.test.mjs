import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir } from 'node:fs/promises';
import path from 'node:path';
import { writeWav } from './fixtures.mjs';
import { Database } from '../src/core/database.mjs';

// Run the same JSON contract against a fresh portable profile, isolated from real music.
test('desktop job process imports, backs up and restores an isolated library', async () => {
  const packaged = process.env.MELWIND_TEST_PACKAGE === '1';
  const base = path.resolve(packaged ? 'dist/Melwind' : '.');
  const node = packaged ? path.join(base, 'runtime/node.exe') : process.execPath;
  await mkdir('work', { recursive: true });
  const root = await mkdtemp(path.resolve('work/job-'));
  const dbPath = path.join(root, 'data/catalog/library.sqlite');
  const audio = path.join(root, 'áudio.wav');
  await writeWav(audio);

  /** Run a single operation, requiring successful exit and a Portuguese status. */
  function job(action, files = []) {
    const child = spawnSync(node, [path.join(base, 'src/core/jobs.mjs')], {
      cwd: root, input: JSON.stringify({ action, files }), encoding: 'utf8', timeout: 20_000
    });
    assert.equal(child.status, 0, child.stdout + child.stderr);
    return child.stdout;
  }

  assert.match(job('file', [audio]), /Adicionadas: 1/);
  assert.match(job('backup'), /Backup salvo/);
  const backups = path.join(root, 'data/backups');
  const [name] = await readdir(backups);
  const db = new Database(dbPath);
  try {
    db.connection.exec('DELETE FROM tracks');
    assert.match(job('restore', [path.join(backups, name)]), /restaurado/);
    assert.equal(db.tracks()[0].reference, 'relative:áudio.wav');
    assert.match(job('rescan'), /Erros: 0/);
  } finally {
    db.close();
  }
});