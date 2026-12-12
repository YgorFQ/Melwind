import { DatabaseSync, backup } from 'node:sqlite';
import { cp, rm, mkdir, mkdtemp, copyFile, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourcePath = path.resolve(root, process.argv[2] ?? 'data/catalog/library.sqlite');
const base = path.resolve(path.dirname(sourcePath), '../..');
await mkdir(path.join(root, 'work'), { recursive: true });
const run = await mkdtemp(path.join(root, 'work', 'ram-'));
console.log(run);
const executable = path.join(run, 'Melwind.exe');
await copyFile(path.join(root, 'dist/Melwind/Melwind.exe'), executable);
await mkdir(path.join(run, 'data/catalog'), { recursive: true });
await cp(path.join(base,'data/cache/artwork'), path.join(run,'data/cache/artwork'), {recursive:true}).catch(error=>{if(error.code!=='ENOENT') throw error;});
const filename = path.join(run, 'data/catalog/library.sqlite');
const source = new DatabaseSync(sourcePath, { readOnly: true });
await backup(source, filename);
source.close();
const db = new DatabaseSync(filename);
db.prepare("UPDATE tracks SET reference='absolute:'||?||substr(reference,10) WHERE substr(reference,1,9)='relative:'").run(base + path.sep);
if (process.argv.includes('--large')) {
  db.exec(`
    WITH RECURSIVE seq(i) AS (
      SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i < 10000
    )
    INSERT INTO tracks(reference,file_name,modified,size,embedded,technical,status,added)
    SELECT 'relative:generated-' || i || '.wav','Generated.wav',0,0,
      json_object('title','Teste '||i,'artist','Artista '||i,'album','Álbum '||i),'{}','ready',0
    FROM seq LIMIT max(0, 10000 - (SELECT count(*) FROM tracks))
  `);
}
console.log('Faixas', db.prepare('SELECT count(*) n FROM tracks').get().n);
db.close();

const child = spawn(executable, ['--measure'], { cwd: run, timeout: 35000 });
const [code] = await once(child, 'exit');
await rm(executable);
await rm(path.join(run, 'data/cache/artwork'), { recursive: true, force: true });
assert.equal(code, 0, 'Falha ao executar o reprodutor');
const [header, ...lines] = (await readFile(path.join(run, 'memory.csv'), 'utf8')).trim().split(/\r?\n/);
const fields = header.split(',');
const rows = lines.map(line => {
  const values = line.split(',').map(Number);
  return Object.fromEntries(fields.map((field, i) => [field, values[i]]));
});
const playing = rows.filter(row => row.state === 2 && row.elapsed_ms > 0);
assert.equal(rows.length, 80);
assert.ok(!rows.some(row => row.state === 5), 'Falha do decodificador ou dispositivo');
assert.ok(playing.length >= 30, 'Amostras insuficientes durante a reprodução');
for (const field of ['private_working_set','working_set','commit']) {
  const values = playing.filter(row => row[field] > 0).map(row => row[field] / 1048576);
  if (!values.length) {
    console.log(field, 'indisponível neste Windows');
    continue;
  }
  const mean = values.reduce((a,b) => a+b, 0) / values.length;
  console.log(field, values.length, 'média MiB', mean.toFixed(2), 'máximo MiB', Math.max(...values).toFixed(2));
}
assert.equal(rows[30].state, 3);
assert.equal(rows[29].elapsed_ms, rows[30].elapsed_ms);
assert.ok(rows[25].elapsed_ms > 2500 && rows[44].elapsed_ms > 8500, 'Falha na busca ou no avanço');
assert.ok(rows[70].track === 1 && rows[70].elapsed_ms > 1000, 'Falha na troca de faixa');