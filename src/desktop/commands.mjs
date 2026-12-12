import { exportBackup, restoreBackup } from '../core/backup.mjs';
import { validPreference } from '../core/preferences.mjs';

const extensions = ['mp3', 'flac', 'wav', 'wave', 'm4a', 'm4b', 'aac', 'alac', 'mp4', 'ogg', 'oga',
  'opus', 'aif', 'aiff', 'ape', 'wv', 'wma', 'webm', 'mka', 'mpc'];
const audioFilter = [{ name: 'Arquivos de áudio', extensions }];

/** Require a valid catalog ID before it reaches a database operation. */
function idOf(id) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Identificador inválido.');
  return id;
}

/** Validate a user-supplied playlist name before saving it. */
function playlistName(input) {
  if (typeof input !== 'string' || !input.trim() || input.trim().length > 80) {
    throw new Error('Use um nome de até 80 caracteres.');
  }
  return input.trim();
}

/** Map the preload's fixed operations to native dialogs, the catalog and preferences. */
export function registerCommands({ ipcMain, dialog, library, database, paths, getWindow, appUrl, log }) {
  let tail = Promise.resolve();

  /** Serialize catalog writes so imports and restores cannot interleave. */
  function serial(operation) {
    const task = tail.then(operation);
    tail = task.catch(() => {});
    return task;
  }

  /** Show a native picker without adding user files to Windows recent items. */
  async function pick(options) {
    const result = await dialog.showOpenDialog(getWindow(), {
      ...options, properties: [...options.properties, 'dontAddToRecent']
    });
    return result.canceled ? [] : result.filePaths;
  }

  const actions = {
    state: () => library.state(),
    details: id => library.details(idOf(id)),
    import: async kind => {
      if (kind === 'folder') {
        const folders = await pick({ title: 'Adicionar pastas de música', properties: ['openDirectory', 'multiSelections'] });
        return folders.length ? serial(() => library.import(folders, 'folder')) : null;
      }
      const files = await pick({ title: 'Adicionar arquivos de áudio', filters: audioFilter, properties: ['openFile', 'multiSelections'] });
      return files.length ? serial(() => library.import(files, 'file')) : null;
    },
    rescan: () => serial(() => library.rescan()),
    relink: async id => {
      const files = await pick({ title: 'Localizar o arquivo da faixa', filters: audioFilter, properties: ['openFile'] });
      if (!files.length) return false;
      return serial(() => library.relink(idOf(id), files[0], async () => {
        const confirmation = await dialog.showMessageBox(getWindow(), {
          type: 'question', title: 'Localizar faixa', message: 'O arquivo escolhido já tem uma entrada na biblioteca.',
          detail: 'Unir as entradas preserva os favoritos e as playlists. Se houver ajustes no mesmo campo, o valor da faixa que você está relocalizando será mantido.',
          buttons: ['Cancelar', 'Unir entradas'], defaultId: 0, cancelId: 0, noLink: true
        });
        return confirmation.response === 1;
      }));
    },
    metadata: (id, values) => serial(() => library.saveOverrides(idOf(id), values)),
    favorite: (id, favorite) => serial(() => database.setFavorite(idOf(id), favorite === true)),
    removeTrack: id => serial(() => database.removeTrack(idOf(id))),
    savePlaylist: (id, name) => serial(() => {
      try {
        return database.savePlaylist(id === null ? null : idOf(id), playlistName(name));
      } catch (error) {
        if (error.message.includes('UNIQUE')) throw new Error('Já existe uma playlist com esse nome.');
        throw error;
      }
    }),
    removePlaylist: id => serial(() => database.removePlaylist(idOf(id))),
    memberships: (trackId, items) => serial(() => {
      if (!Array.isArray(items) || items.length > 10_000) throw new Error('Seleção de playlists inválida.');
      database.setMemberships(idOf(trackId), items.map(item => ({ id: idOf(item.id), included: item.included === true })));
    }),
    preference: (name, value) => {
      if (!validPreference(name, value)) throw new Error('Preferência inválida.');
      return serial(() => database.setPreference(name, value));
    },
    exportBackup: () => serial(() => exportBackup(database, paths.backups)),
    restoreBackup: async () => {
      const files = await pick({
        title: 'Selecionar backup', defaultPath: paths.backups, properties: ['openFile'],
        filters: [{ name: 'Backup Melwind', extensions: ['json'] }]
      });
      if (!files.length) return false;
      await serial(() => restoreBackup(database, files[0], paths.root));
      return true;
    },
    locations: () => ({ data: paths.data, backups: paths.backups })
  };
  for (const [name, run] of Object.entries(actions)) {
    ipcMain.handle('melwind:' + name, async (event, ...args) => {
      if (event.sender !== getWindow()?.webContents || event.senderFrame?.parent || event.senderFrame?.url !== appUrl) {
        return { ok: false, error: 'Origem inválida.' };
      }
      try {
        return { ok: true, value: await run(...args) };
      } catch (error) {
        log(error);
        const nativeError = error.code || error instanceof SyntaxError;
        return { ok: false, error: nativeError ? 'Não foi possível concluir a operação. Confira os arquivos e tente novamente.' : error.message };
      }
    });
  }
}
