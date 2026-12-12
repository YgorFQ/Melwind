import { cp, mkdir, readFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

/** Assemble an unpacked, portable Windows distribution without moving existing user data. */
async function packageWindows() {
  if (process.platform !== 'win32') throw new Error('Execute a montagem no Windows.');
  const destination = path.join(root, 'dist', 'Melwind');
  const runtime = path.join(root, 'node_modules', 'electron', 'dist');
  const app = path.join(destination, 'resources', 'app');
  await cp(runtime, destination, { recursive: true, filter: source => path.basename(source) !== 'electron.exe' });
  await copyFile(path.join(runtime, 'electron.exe'), path.join(destination, 'Melwind.exe'));
  await mkdir(app, { recursive: true });
  for (const name of ['src', 'package.json']) {
    await cp(path.join(root, name), path.join(app, name), { recursive: true });
  }
  const lock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
  for (const [name, description] of Object.entries(lock.packages)) {
    if (name.startsWith('node_modules/') && !description.dev) {
      await cp(path.join(root, name), path.join(app, name), { recursive: true });
    }
  }
  const font = path.join('node_modules', 'lucide-static');
  await mkdir(path.join(app, font, 'font'), { recursive: true });
  for (const filename of ['font/lucide.woff2', 'LICENSE']) {
    await copyFile(path.join(root, font, filename), path.join(app, font, filename));
  }
  await copyFile(path.join(root, 'README.md'), path.join(destination, 'LEIA-ME.md'));
  console.log('Distribuição pronta em ' + path.join(destination, 'Melwind.exe'));
}

await packageWindows();
