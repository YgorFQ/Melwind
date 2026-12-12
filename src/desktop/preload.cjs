const { contextBridge, ipcRenderer } = require('electron');

const operations = [
  'state', 'details', 'import', 'rescan', 'relink', 'metadata', 'favorite', 'removeTrack',
  'savePlaylist', 'removePlaylist', 'memberships', 'preference', 'exportBackup', 'restoreBackup', 'locations'
];

contextBridge.exposeInMainWorld('melwind', Object.fromEntries(operations.map(name => [
  name,
  /** Invoke a known operation and turn main-process failures into normal errors. */
  async (...args) => {
    const response = await ipcRenderer.invoke('melwind:' + name, ...args);
    if (!response.ok) throw new Error(response.error);
    return response.value;
  }
])));
