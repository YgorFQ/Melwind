import { cp, mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = path.join(root, 'dist/Melwind');

/** Ship the license matching the temporary job runtime, reusing the local download. */
async function nodeLicense() {
  const filename = path.join(root, 'work', 'node-' + process.version + '-LICENSE');
  try {
    await readFile(filename);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch('https://raw.githubusercontent.com/nodejs/node/' + process.version + '/LICENSE');
    if (!response.ok) throw new Error('Falha ao obter a licença do Node.js ' + process.version);
    await writeFile(filename, await response.text());
  }
  await copyFile(filename, path.join(destination, 'runtime/LICENSE'));
}

/** Copy only the single Rust app, the importer and its dependencies. Preserve user data. */
async function packageWindows() {
  if (process.platform !== 'win32') throw new Error('Execute a montagem no Windows.');
  await mkdir(path.join(destination, 'runtime'), { recursive: true });
  await nodeLicense();
  await copyFile(process.execPath, path.join(destination, 'runtime/node.exe'));
  await cp(path.join(root, 'src/core'), path.join(destination, 'src/core'), { recursive: true });
  const lock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
  for (const [name, description] of Object.entries(lock.packages)) {
    if (name.startsWith('node_modules/') && !description.dev) {
      await cp(path.join(root, name), path.join(destination, name), { recursive: true });
    }
  }
  await copyFile(path.join(root, 'node_modules/lucide-static/LICENSE'), path.join(destination, 'LICENSE-Lucide'));
  await copyFile(path.join(root, 'README.md'), path.join(destination, 'LEIA-ME.md'));
  await copyFile(path.join(root, 'work/target/release/Melwind.exe'), path.join(destination, 'Melwind.exe'));
  console.log('Distribuição pronta em ' + path.join(destination, 'Melwind.exe'));
}
await packageWindows();