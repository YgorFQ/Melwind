const { mkdirSync, realpathSync, appendFileSync } = require('node:fs');
const path = require('node:path');
const { isWithin } = require('../core/reference.mjs');

/** Create application directories inside the checkout or beside the portable executable. */
function setupPaths(app, rootDirectory, profile = 'data') {
  const root = realpathSync(rootDirectory);
  const data = path.resolve(root, profile);
  if (data === root || !isWithin(root, data)) throw new Error('Diretório de dados inválido.');

  const paths = {
    root, data, database: path.join(data, 'catalog', 'library.sqlite'),
    artwork: path.join(data, 'cache', 'artwork'), session: path.join(data, 'cache', 'chromium'),
    profile: path.join(data, 'profile'), backups: path.join(data, 'backups'),
    temp: path.join(data, 'temp'), logs: path.join(data, 'logs'), crash: path.join(data, 'crash')
  };
  for (const directory of [
    data, path.dirname(paths.database), path.dirname(paths.artwork), paths.artwork, paths.session,
    paths.profile, paths.backups, paths.temp, paths.logs, paths.crash
  ]) {
    mkdirSync(directory, { recursive: true });
    if (!isWithin(root, realpathSync(directory))) throw new Error('O armazenamento aponta para fora da pasta do Melwind.');
  }

  for (const [name, directory] of Object.entries({
    appData: data, userData: paths.profile, sessionData: paths.session,
    temp: paths.temp, logs: paths.logs, crashDumps: paths.crash
  })) app.setPath(name, directory);
  process.env.TMP = paths.temp;
  process.env.TEMP = paths.temp;
  process.env.TMPDIR = paths.temp;
  app.commandLine.appendSwitch('disable-http-cache');
  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
  app.commandLine.appendSwitch('disable-component-update');
  app.commandLine.appendSwitch('disable-background-networking');
  return paths;
}

/** Build a best-effort diagnostic logger inside the portable profile. */
function localLogger(paths) {
  /** Add one diagnostic event to today's log file. */
  return function log(error) {
    const timestamp = new Date().toISOString();
    try {
      appendFileSync(path.join(paths.logs, timestamp.slice(0, 10) + '.log'), timestamp + ' ' + String(error?.stack || error) + '\n');
    } catch {
      console.error(error);
    }
  };
}

/** Configure Electron paths and the internal URL scheme before the ready event. */
function prepareDesktop({ app, protocol }, root, profile) {
  app.setName('Melwind');
  const paths = setupPaths(app, root, profile);
  protocol.registerSchemesAsPrivileged([{
    scheme: 'melwind', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
  }]);
  return paths;
}

module.exports = { prepareDesktop, localLogger };
