import { byId, icon, iconButton, cover, escapeHtml as html, duration } from './dom.mjs';
import { renderLibrary } from './library-view.mjs';
import { Playback } from './playback.mjs';
import { confirmation, membershipsDialog, playlistDialog, settingsDialog, trackDialog } from './dialogs.mjs';

const api = window.melwind;
const audio = byId('audio');
const mediaTheme = window.matchMedia('(prefers-color-scheme: dark)');
const narrowWindow = window.matchMedia('(max-width: 960px)');
let catalog = { tracks: [], playlists: [], folderCount: 0, preferences: {} };
let tracksById = new Map();
let route = { kind: 'library' };
let view = { tracks: [], groups: [] };
let query = '';
let sort = 'default';
let queueOpen = !narrowWindow.matches;
let busy = false;
let noticeTimer;
let volumeTimer;
let lastVolume = .75;
const player = new Playback(audio, { changed: renderPlayer, time: paintTime, error: message => notify(message, true) });

/** Show native-operation feedback visually and through the live region. */
function notify(message, error = false, persistent = false) {
  clearTimeout(noticeTimer);
  const alert = byId('dialog-error');
  if (alert && byId('dialog').open && error) {
    alert.textContent = message;
    alert.hidden = false;
  }
  byId('notices').innerHTML = '<p class="notice' + (error ? ' error' : '') + '">' + html(message) + '</p>';
  if (!persistent) noticeTimer = setTimeout(() => { byId('notices').textContent = ''; }, 6300);
}

/** Reload catalog data from SQLite and synchronize the current renderer view. */
async function refresh() {
  catalog = await api.state();
  tracksById = new Map(catalog.tracks.map(track => [track.id, track]));
  player.retain(new Set(catalog.tracks.filter(track => track.status !== 'missing').map(track => track.id)));
  if (route.kind === 'playlist' && !catalog.playlists.some(item => item.id === route.id)) route = { kind: 'library' };
  paintLibrary();
  renderPlayer();
}

/** Draw the active catalog route. */
function paintLibrary() {
  view = renderLibrary(catalog, route, query, sort, player.id);
}

/** Update the persisted system/light/dark selection in the stylesheet. */
function applyTheme() {
  const preference = catalog.preferences.theme ?? 'system';
  document.documentElement.dataset.theme = preference === 'system' ? (mediaTheme.matches ? 'dark' : 'light') : preference;
}

/** Change route and reset search, ordering and scroll position. */
function navigate(kind, id = null, extras = {}) {
  route = { kind, id, ...extras };
  query = '';
  sort = 'default';
  byId('search').value = '';
  byId('library-content').scrollTop = 0;
  paintLibrary();
}

/** Set a control label consistently for mouse and assistive technology. */
function labelButton(id, label, pressed = null, glyph = '') {
  const control = byId(id);
  control.title = label;
  control.setAttribute('aria-label', label);
  if (pressed !== null) control.setAttribute('aria-pressed', String(pressed));
  if (glyph) control.innerHTML = icon(glyph);
}

/** Redraw the seek bar and elapsed time as the audio element progresses. */
function paintTime() {
  const available = Number.isFinite(audio.duration);
  const seek = byId('seek');
  seek.disabled = !available;
  seek.max = available ? audio.duration : 1;
  seek.value = available ? audio.currentTime : 0;
  byId('elapsed').textContent = duration(audio.currentTime);
  byId('duration').textContent = available ? duration(audio.duration) : '0:00';
}

/** Render the contextual queue panel and its upcoming tracks. */
function renderQueue(track) {
  const panel = byId('queue-panel');
  panel.hidden = !queueOpen;
  byId('queue-button').setAttribute('aria-expanded', String(queueOpen));
  panel.closest('.workspace').classList.toggle('queue-closed', !queueOpen);
  if (!queueOpen) return;
  const entries = player.upcoming.map(id => tracksById.get(id)).filter(Boolean);
  const list = entries.map(item =>
    '<div class="queue-item">' + cover(item) + '<div class="queue-text"><button class="text-button" data-action="jump" data-id="' + item.id
    + '" title="' + html(item.title) + '">' + html(item.title) + '</button><span>' + html(item.artist || 'Artista desconhecido') + '</span></div>'
    + iconButton('x', 'remove-queued', 'Retirar da fila', item.id) + '</div>').join('');
  panel.innerHTML = '<div class="queue-header"><h2>Em reprodução</h2>' + iconButton('x', 'queue-panel', 'Ocultar fila') + '</div>'
    + cover(track, 'queue-picture') + '<div class="queue-playing">'
    + (track ? '<button class="text-button" data-action="details" data-id="' + track.id + '">' + html(track.title) + '</button>'
      : '<strong>Nenhuma faixa</strong>')
    + '<span>' + html(track ? track.artist || 'Artista desconhecido' : 'Escolha uma faixa da biblioteca.') + '</span></div>'
    + '<section class="queue-next"><h3>A seguir' + (entries.length ? ' · ' + entries.length : '') + '</h3><div class="queue-list">'
    + (list || '<p class="queue-empty">Nenhuma faixa na fila.</p>') + '</div></section>';
}

/** Update controls, playing metadata and active-row highlighting. */
function renderPlayer() {
  const track = tracksById.get(player.id);
  const existingArt = byId('player-art');
  const artKey = String(track?.id ?? '') + (track?.artwork ?? '');
  if (existingArt.dataset.key !== artKey) {
    existingArt.outerHTML = cover(track);
    const replacement = byId('player-title').closest('.player-track').firstElementChild;
    replacement.id = 'player-art';
    replacement.dataset.key = artKey;
  }
  byId('player-title').textContent = track?.title || 'Nenhuma faixa';
  byId('player-artist').textContent = track ? track.artist || 'Artista desconhecido' : 'Sua fila está vazia';
  byId('player-love').disabled = !track;
  labelButton('player-love', track?.favorite ? 'Retirar dos favoritos' : 'Favoritar faixa', !!track?.favorite);
  labelButton('play', audio.paused ? 'Reproduzir' : 'Pausar', null, audio.paused ? 'play' : 'pause');
  labelButton('shuffle', 'Ordem aleatória', player.shuffle);
  labelButton('repeat', { off: 'Repetição desativada', all: 'Repetir fila', one: 'Repetir faixa' }[player.repeat],
    player.repeat !== 'off', player.repeat === 'one' ? 'repeat-1' : 'repeat');
  labelButton('mute', audio.muted ? 'Ativar som' : 'Silenciar', audio.muted, audio.muted ? 'volume-x' : 'volume-2');
  byId('volume').value = audio.muted ? 0 : audio.volume;
  for (const row of document.querySelectorAll('[data-track]')) {
    const active = Number(row.dataset.track) === player.id;
    if (row.classList.contains('current') !== active) {
      row.classList.toggle('current', active);
      const rowIcon = row.querySelector('.track-index i');
      if (!rowIcon.classList.contains('icon-circle-alert')) rowIcon.className = 'icon icon-' + (active ? 'audio-lines' : 'play');
    }
  }
  renderQueue(track);
  paintTime();
}

/** Choose playable tracks in the current view and begin playback. */
function playVisible(id = null) {
  const ids = view.tracks.filter(track => track.status !== 'missing').map(track => track.id);
  const start = id ?? ids[0];
  if (start === undefined) {
    if (player.upcoming.length) player.jump(player.upcoming[0]);
    return;
  }
  if (start === player.id && id !== null) player.toggle();
  else player.start(ids, start);
}

/** Execute an import or reindex, refreshing the library after native work completes. */
async function scan(action) {
  if (busy) return;
  busy = true;
  document.querySelector('.toolbar').setAttribute('aria-busy', 'true');
  byId('dialog')?.close();
  notify(action === 'rescan' ? 'Reindexando a biblioteca…' : 'Importando músicas…', false, true);
  try {
    const report = action === 'rescan' ? await api.rescan() : await api.import(action === 'import-folder' ? 'folder' : 'file');
    if (report) {
      await refresh();
      const result = [
        report.added ? report.added + ' adicionada(s)' : '',
        report.updated ? report.updated + ' atualizada(s)' : '',
        report.missing ? report.missing + ' indisponível(is)' : '',
        report.errors ? report.errors + ' ocorrência(s) de leitura' : ''
      ].filter(Boolean).join(' · ');
      notify(result || 'Nenhuma alteração na biblioteca.');
    } else {
      byId('notices').textContent = '';
    }
  } finally {
    busy = false;
    document.querySelector('.toolbar').removeAttribute('aria-busy');
  }
}

/** Save a known preference locally before reflecting its committed value. */
async function preference(name, value) {
  await api.preference(name, value);
  catalog.preferences[name] = value;
}

/** Run a UI action triggered by a labeled button. */
async function dispatch(action, element) {
  const id = Number(element.dataset.id);
  switch (action) {
    case 'navigate': navigate(element.dataset.kind, id); break;
    case 'open-group': {
      const group = view.groups[id];
      navigate('group', null, { label: group.label, parent: route.kind, ids: group.tracks.map(track => track.id) });
      break;
    }
    case 'back-to-groups': navigate(route.parent); break;
    case 'clear-search': byId('search').value = query = ''; paintLibrary(); byId('search').focus(); break;
    case 'import-file': case 'import-folder': case 'rescan': await scan(action); break;
    case 'play-all': playVisible(); break;
    case 'play-track': playVisible(id); break;
    case 'toggle': player.id === null ? playVisible() : player.toggle(); break;
    case 'next': player.next(); break;
    case 'previous': player.previous(); break;
    case 'jump': player.jump(id); break;
    case 'remove-queued': player.remove(id); break;
    case 'enqueue': player.enqueue(id); byId('dialog').close(); notify('Faixa adicionada à fila.'); break;
    case 'shuffle': await preference('shuffle', !player.shuffle); player.setShuffle(catalog.preferences.shuffle); break;
    case 'repeat': {
      const mode = { off: 'all', all: 'one', one: 'off' }[player.repeat];
      await preference('repeat', mode);
      player.repeat = mode;
      renderPlayer();
      break;
    }
    case 'mute': audio.muted = !audio.muted; if (!audio.muted && !audio.volume) audio.volume = lastVolume; break;
    case 'queue-panel': queueOpen = !queueOpen; renderPlayer(); if (!queueOpen) byId('queue-button').focus(); break;
    case 'details': trackDialog(await api.details(id)); break;
    case 'favorite': case 'favorite-current': {
      const track = tracksById.get(action === 'favorite' ? id : player.id);
      if (track) { await api.favorite(track.id, !track.favorite); await refresh(); }
      break;
    }
    case 'relink': {
      if (await api.relink(id)) { byId('dialog').close(); await refresh(); notify('Referência atualizada.'); }
      break;
    }
    case 'confirm-remove-track': confirmation('Remover da biblioteca', 'A faixa sairá das playlists e dos favoritos. O arquivo de áudio será preservado.', 'remove-track', 'Remover faixa', id); break;
    case 'remove-track': await api.removeTrack(id); byId('dialog').close(); await refresh(); break;
    case 'new-playlist': playlistDialog(null); break;
    case 'edit-playlist': playlistDialog(catalog.playlists.find(item => item.id === id)); break;
    case 'confirm-remove-playlist': confirmation('Excluir playlist', 'As faixas continuam na biblioteca.', 'remove-playlist', 'Excluir playlist', id); break;
    case 'remove-playlist': await api.removePlaylist(id); byId('dialog').close(); await refresh(); break;
    case 'edit-memberships': membershipsDialog(id, catalog.playlists); break;
    case 'settings': settingsDialog(catalog.preferences, await api.locations()); break;
    case 'backup': {
      const filename = await api.exportBackup();
      byId('dialog').close();
      notify('Backup salvo em ' + filename);
      break;
    }
    case 'confirm-restore': confirmation('Restaurar backup', 'O catálogo, os ajustes e as playlists atuais serão substituídos pelo backup escolhido.', 'restore', 'Selecionar backup'); break;
    case 'restore':
      if (await api.restoreBackup()) {
        player.clear();
        byId('dialog').close();
        await loadPreferences();
        navigate('library');
        notify('Backup restaurado. Reindexe a biblioteca para conferir os arquivos e recuperar capas.');
      }
      break;
    case 'close-dialog': byId('dialog').close(); break;
  }
}

/** Apply the current and saved application preferences. */
async function loadPreferences() {
  await refresh();
  const prefs = catalog.preferences;
  player.repeat = prefs.repeat || 'off';
  player.setShuffle(prefs.shuffle === true);
  audio.volume = prefs.volume ?? .75;
  if (audio.volume > 0) lastVolume = audio.volume;
  applyTheme();
  renderPlayer();
}

document.addEventListener('click', event => {
  const element = event.target.closest('button[data-action]');
  if (element) dispatch(element.dataset.action, element).catch(error => notify(error.message, true));
});
byId('dialog').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const id = Number(form.dataset.id);
  const values = new FormData(form);
  try {
    if (form.id === 'metadata-form') {
      await api.metadata(id, Object.fromEntries(values));
      notify('Ajustes de metadados salvos.');
    }
    if (form.id === 'playlist-form') {
      const savedId = await api.savePlaylist(id || null, values.get('playlist-name'));
      route = { kind: 'playlist', id: savedId };
    }
    if (form.id === 'memberships-form') {
      const selected = new Set(values.getAll('playlist').map(Number));
      await api.memberships(id, catalog.playlists.map(item => ({ id: item.id, included: selected.has(item.id) })));
    }
    byId('dialog').close();
    await refresh();
  } catch (error) {
    notify(error.message, true);
  }
});
document.addEventListener('change', event => {
  if (event.target.id === 'sort') { sort = event.target.value; paintLibrary(); byId('sort')?.focus(); }
  if (event.target.id === 'theme') preference('theme', event.target.value).then(applyTheme).catch(error => notify(error.message, true));
});
document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement) event.target.remove();
}, true);
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !byId('dialog').open) {
    event.preventDefault();
    byId('search').focus();
  }
  if (event.code === 'Space' && event.target === document.body && !byId('dialog').open) {
    event.preventDefault();
    player.id === null ? playVisible() : player.toggle();
  }
});
byId('search').addEventListener('input', event => { query = event.target.value; paintLibrary(); });
byId('seek').addEventListener('input', event => { audio.currentTime = Number(event.target.value); });
byId('volume').addEventListener('input', event => {
  const value = Number(event.target.value);
  audio.volume = value;
  audio.muted = false;
  if (value > 0) lastVolume = value;
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => preference('volume', value).catch(error => notify(error.message, true)), 180);
});
mediaTheme.addEventListener('change', applyTheme);
narrowWindow.addEventListener('change', event => { queueOpen = !event.matches; renderPlayer(); });
loadPreferences().catch(error => notify(error.message, true));
