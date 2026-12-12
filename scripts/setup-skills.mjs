import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = path.join(root, 'skills legal para ter');
const work = path.join(root, 'work');
const tauri = '77b57c4913873a0f8cab7db45116038dc18a27f0';
const hermes = '431529c596da37044dfcfb76608f65723996e85a';

/** Fetch a pinned resource and verify the exact bytes before writing it locally. */
async function download(url, hash, file) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error('GitHub HTTP ' + response.status + ' em ' + url);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== hash) {
    throw new Error('SHA-256 divergente em ' + url);
  }
  await writeFile(file, bytes, { flag: 'wx' });
}

/** Extract only Tauri references and notices from the verified upstream archive. */
async function installTauri(stage) {
  const archive = path.join(stage, 'tauri.tar.gz');
  await download('https://codeload.github.com/full-stack-skills/tauri-skills/tar.gz/' + tauri,
    '4d357f11994f949671f2df6dc3859fbd76422c8d52bbc3bf873b9601d70cd594', archive);
  const files = ['skills', 'README.md', 'LICENSE', 'THIRD-PARTY-NOTICES.md'];
  execFileSync('tar.exe', ['-xzf', archive, '-C', stage, '--strip-components=1',
    ...files.map(name => 'tauri-skills-' + tauri + '/' + name)], { windowsHide: true });
  await rm(archive);
}

/** Download the Electron guide and license without cloning Hermes Desktop. */
async function installElectron(stage) {
  const url = 'https://raw.githubusercontent.com/fathah/hermes-desktop/' + hermes + '/';
  await download(url + '.agents/skills/electron-pro/SKILL.md',
    '871789cf194b8fa70429f6666612786c48f3950dc7e580302bbfed30f5b23a20', path.join(stage, 'SKILL.md'));
  await download(url + 'LICENSE',
    '85d12b0f8894e7095f904a9a89fcfaea1b0d037cbfb4a12aba81daa87bcdbcd4', path.join(stage, 'LICENSE'));
}

/** Confirm that a local collection has the expected entry points. */
async function complete(folder, name) {
  if (name === 'electron-pro') return existsSync(path.join(folder, 'SKILL.md'));
  const skills = path.join(folder, 'skills');
  if (!existsSync(skills)) return false;
  const modules = await readdir(skills);
  return modules.filter(item => existsSync(path.join(skills, item, 'SKILL.md'))).length >= 52;
}

/** Publish each new collection atomically, preserving existing local edits on repeat runs. */
async function prepare(name, install) {
  const target = path.join(destination, name);
  if (existsSync(target)) {
    if (!await complete(target, name)) throw new Error('Pasta incompleta. Veja CONTRIBUTING.md para reparar ' + target);
    console.log(name + ' já disponível.');
    return;
  }
  const stage = await mkdtemp(path.join(work, 'skills-'));
  try {
    await install(stage);
    if (!await complete(stage, name)) throw new Error('Download incompleto de ' + name);
    await rename(stage, target);
    console.log(name + ' instalado.');
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

await mkdir(work, { recursive: true });
await mkdir(destination, { recursive: true });
await prepare('tauri-skills', installTauri);
await prepare('electron-pro', installElectron);