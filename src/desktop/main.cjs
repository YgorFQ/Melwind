const electron = require('electron');
const path = require('node:path');
const { app, dialog } = electron;
const { prepareDesktop } = require('./paths.cjs');

/** Report startup failure using a native dialog and exit with an error code. */
function failed(error) {
  dialog.showErrorBox('Melwind', 'Falha ao iniciar o Melwind.\n\n' + error.message);
  app.exit(1);
}

try {
  const root = app.isPackaged ? path.dirname(process.execPath) : path.resolve(__dirname, '../..');
  const paths = prepareDesktop(electron, root);
  import('./bootstrap.mjs').then(({ startDesktop }) => startDesktop(paths)).catch(failed);
} catch (error) {
  failed(error);
}
