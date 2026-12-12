const assert = require('node:assert/strict');
const electron = require('electron');
const { app, dialog } = electron;
const { mkdirSync, mkdtempSync } = require('node:fs');
const { writeFile } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { prepareDesktop } = require('../src/desktop/paths.cjs');
mkdirSync(path.join(root, 'work'), { recursive: true });
const fixtureRoot = mkdtempSync(path.join(root, 'work', 'desktop-'));
const configuredPaths = prepareDesktop(electron, root, path.relative(root, path.join(fixtureRoot, 'data')));

/** Exercise the real native window, IPC, SQLite, metadata editor and audio protocol. */
async function run() {
  const { startDesktop } = await import('../src/desktop/bootstrap.mjs');
  const { writeWav } = await import('./fixtures.mjs');
  const file = path.join(fixtureRoot, 'a faixa.wav');
  await writeWav(file, 'Sinal do Norte', 15);
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });

  const { window, paths } = await startDesktop(configuredPaths);
  assert.equal(app.getPath('sessionData'), paths.session);
  assert.equal(app.getPath('crashDumps'), paths.crash);
  assert.equal(app.getPath('logs'), paths.logs);
  const contents = window.webContents;
  /** Wait for a renderer predicate without racing asynchronous IPC calls. */
  async function waitFor(predicate) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await contents.executeJavaScript(predicate)) return;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    throw new Error('Timed out waiting for ' + predicate + '\n' + await contents.executeJavaScript('document.body.innerText'));
  }
  /** Click an enabled control inside the rendered application. */
  async function click(selector) {
    await contents.executeJavaScript('document.querySelector(' + JSON.stringify(selector) + ').click()', true);
  }
  /** Save a test-only window capture next to the disposable profile. */
  async function capture(filename) {
    await new Promise(resolve => setTimeout(resolve, 120));
    await writeFile(path.join(fixtureRoot, filename), (await contents.capturePage()).toPNG());
  }

  await waitFor('!!document.querySelector(".empty")');
  await capture('biblioteca-vazia.png');
  await click('.toolbar [data-action="import-file"]');
  await waitFor('document.querySelector(".track-text")?.innerText.includes("Sinal do Norte")');
  await click('.track-text button');
  await waitFor('document.getElementById("audio").currentTime > 0.3');
  await contents.executeJavaScript('document.getElementById("audio").currentTime = 8', true);
  await waitFor('document.getElementById("audio").currentTime > 8 && !document.getElementById("audio").seeking');
  await click('.row-actions [data-action="favorite"]');
  await waitFor('document.querySelector(".row-actions [aria-pressed=true]") !== null');

  await click('[data-action="new-playlist"]');
  await contents.executeJavaScript('document.querySelector("[name=playlist-name]").value = "Minha fila"');
  await click('[form=playlist-form]');
  await waitFor('document.getElementById("page-title").textContent === "Minha fila"');
  await click('#collection [data-kind="library"]');
  await click('.row-actions [data-action="details"]');
  await waitFor('!!document.querySelector("#metadata-form")');
  await capture('metadados.png');
  await contents.executeJavaScript('document.querySelector("#metadata-form [name=title]").value = "Canção da noite"');
  await click('[form=metadata-form]');
  await waitFor('document.querySelector(".track-text")?.innerText.includes("Canção da noite")');
  await click('.row-actions [data-action="details"]');
  await waitFor('!!document.querySelector("[data-action=edit-memberships]")');
  await click('[data-action=edit-memberships]');
  await contents.executeJavaScript('document.querySelector("#memberships-form input").checked = true');
  await click('[form=memberships-form]');
  await waitFor('!document.getElementById("dialog").open');
  await click('#playlists button');
  await waitFor('document.querySelector(".track-text")?.innerText.includes("Canção da noite")');
  await capture('biblioteca-populada.png');
  await click('[data-action=settings]');
  await waitFor('!!document.querySelector("#theme")');
  /** Select a theme using the real settings control. */
  async function chooseTheme(theme) {
    await contents.executeJavaScript('document.querySelector("#theme").value = ' + JSON.stringify(theme)
      + '; document.querySelector("#theme").dispatchEvent(new Event("change", { bubbles: true }));');
    await waitFor('document.documentElement.dataset.theme === ' + JSON.stringify(theme));
    await click('dialog .modal-head [data-action=close-dialog]');
  }
  await chooseTheme('light');
  await capture('tema-claro.png');
  await click('[data-action=settings]');
  await waitFor('!!document.querySelector("#theme")');
  await chooseTheme('dark');
  await capture('tema-escuro.png');

  await click('[data-action=settings]');
  await waitFor('!!document.querySelector("[data-action=backup]")');
  await click('[data-action=backup]');
  await waitFor('document.getElementById("notices").innerText.includes("Backup salvo")');
  const { readdir } = require('node:fs/promises');
  const backups = await readdir(paths.backups);
  assert.equal(backups.length, 1);
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(paths.backups, backups[0])] });
  await click('[data-action=settings]');
  await waitFor('!!document.querySelector("[data-action=confirm-restore]")');
  await click('[data-action=confirm-restore]');
  await click('[data-action=restore]');
  await waitFor('document.getElementById("notices").innerText.includes("Backup restaurado")');
  assert.equal(await contents.executeJavaScript('document.getElementById("page-title").textContent'), 'Sua biblioteca');

  console.log('Integração desktop aprovada. Capturas e perfil em ' + fixtureRoot);
}

run().then(() => app.quit(), error => { console.error(error); app.exit(1); });
