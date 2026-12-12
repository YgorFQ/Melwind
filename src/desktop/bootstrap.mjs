import { app, BrowserWindow, dialog, ipcMain, net, session } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Database } from '../core/database.mjs';
import { Library } from '../core/library.mjs';
import { localLogger } from './paths.cjs';
import { appUrl, handleProtocol } from './protocol.mjs';
import { registerCommands } from './commands.mjs';

const source = fileURLToPath(new URL('../../', import.meta.url));

/** Configure and open the actual desktop application. The test harness supplies its own profile. */
export async function startDesktop(paths) {
  const log = localLogger(paths);
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return null;
  }

  await app.whenReady();
  const database = new Database(paths.database);
  const library = new Library(database, paths, log);
  const localSession = session.fromPartition('melwind', { cache: false });
  localSession.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  localSession.setPermissionCheckHandler(() => false);
  localSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'file://*/*'] }, (_details, respond) => {
    respond({ cancel: true });
  });
  handleProtocol({ session: localSession, net, database, paths, source });

  /** Open the single Melwind window with a sandboxed renderer. */
  function createWindow() {
    const window = new BrowserWindow({
      title: 'Melwind', width: 1320, height: 850, minWidth: 760, minHeight: 550, show: false,
      backgroundColor: '#f8f9f4', autoHideMenuBar: true,
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#162821', symbolColor: '#e5f3e8', height: 34 },
      webPreferences: { preload: path.join(source, 'src', 'desktop', 'preload.cjs'), sandbox: true, session: localSession }
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    return window;
  }

  const window = createWindow();
  registerCommands({ ipcMain, dialog, library, database, paths, getWindow: () => window, appUrl, log });
  app.on('second-instance', () => {
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => database.close());
  window.once('ready-to-show', () => window.show());
  await window.loadURL(appUrl);
  return { window, database, library, paths };
}
