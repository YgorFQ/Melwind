import { byId, icon, iconButton, button, escapeHtml as html, duration } from './dom.mjs';

const labels = {
  title: 'Título', artist: 'Artista', albumArtist: 'Artista do álbum', album: 'Álbum', genre: 'Gênero',
  date: 'Data de lançamento', track: 'Faixa', disc: 'Disco', composer: 'Compositor', publisher: 'Selo ou editora',
  comment: 'Comentários', lyrics: 'Letra', custom: 'Tags personalizadas'
};
const longFields = new Set(['comment', 'lyrics', 'custom']);

/** Open the shared modal with a title, body and optional actions. */
function show(title, body, footer = '') {
  const dialog = byId('dialog');
  dialog.innerHTML = '<header class="modal-head"><h2 id="dialog-heading">' + html(title) + '</h2>'
    + iconButton('x', 'close-dialog', 'Fechar') + '</header><div class="modal-body">' + body
    + '<p id="dialog-error" class="error-label" role="alert" hidden></p></div>'
    + (footer ? '<footer class="modal-foot">' + footer + '</footer>' : '');
  if (!dialog.open) dialog.showModal();
  const focus = dialog.querySelector('[data-initial-focus]');
  if (focus) focus.focus();
}

/** Render key/value pairs with content escaped for display. */
function keyValues(pairs) {
  return '<dl class="key-values">' + pairs.filter(([, value]) => value != null && value !== '').map(([key, value]) =>
    '<dt>' + html(key) + '</dt><dd>' + html(value) + '</dd>').join('') + '</dl>';
}

/** Render one form control with an embedded value as its fallback hint. */
function field(key, label, track) {
  const value = html(track.overrides[key] || '');
  const placeholder = html(track.embedded[key] || '');
  const attributes = ' name="' + key + '" maxlength="12000" placeholder="' + placeholder + '"';
  return '<label class="field' + (longFields.has(key) ? ' wide' : '') + '">' + label
    + (longFields.has(key) ? '<textarea' + attributes + '>' + value + '</textarea>' : '<input' + attributes + ' value="' + value + '">')
    + '</label>';
}

/** Present tag sources, technical values and the editor for local adjustments. */
export function trackDialog(track) {
  const info = track.technical;
  const technical = keyValues([
    ['Contêiner', info.container], ['Codec', info.codec], ['Duração', duration(info.duration)],
    ['Taxa de bits', info.bitrate ? Math.round(info.bitrate / 1000) + ' kb/s' : ''],
    ['Amostragem', info.sampleRate ? info.sampleRate + ' Hz' : ''],
    ['Profundidade', info.bitDepth ? info.bitDepth + ' bits' : ''], ['Canais', info.channels],
    ['Codificação', info.lossless == null ? '' : info.lossless ? 'Sem perda' : 'Com perda'],
    ['Padrão de tags', Array.isArray(info.tagTypes) ? info.tagTypes.join(', ') : '']
  ]);
  const native = Array.isArray(track.embedded.native) ? track.embedded.native : [];
  const embedded = keyValues(native.map(tag => [tag.standard + ' · ' + tag.key, tag.value]));
  const actions = [
    track.status !== 'missing' ? button('list-end', 'enqueue', 'Adicionar à fila', 'secondary', track.id) : '',
    button('list-plus', 'edit-memberships', 'Playlists', 'secondary', track.id),
    button('folder-open', 'relink', 'Localizar arquivo', 'secondary', track.id),
    button('trash-2', 'confirm-remove-track', 'Remover da biblioteca', 'danger', track.id)
  ].join('');
  show('Detalhes da faixa',
    '<p><strong>' + html(track.title) + '</strong></p><p class="path-label">' + html(track.path) + '</p>'
    + '<div class="modal-actions">' + actions + '</div><details><summary>Informações técnicas</summary>' + technical + '</details>'
    + '<details><summary>Tags embutidas</summary>' + (embedded === '<dl class="key-values"></dl>' ? '<p>Sem tags de texto detectadas.</p>' : embedded) + '</details>'
    + '<details open><summary>Edições no Melwind</summary><p class="path-label">Deixe um campo vazio para usar a tag do arquivo.</p>'
    + '<form id="metadata-form" class="field-grid" data-id="' + track.id + '">'
    + Object.entries(labels).map(([key, label]) => field(key, label, track)).join('') + '</form></details>',
    button('', 'close-dialog', 'Cancelar') + '<button class="button primary" type="submit" form="metadata-form">Salvar ajustes</button>');
}

/** Prompt for a new or existing playlist name. */
export function playlistDialog(playlist) {
  const id = playlist?.id ?? '';
  show(playlist ? 'Editar playlist' : 'Criar playlist',
    '<form id="playlist-form" data-id="' + id + '"><label class="field">Nome<input name="playlist-name" maxlength="80" required '
    + 'data-initial-focus value="' + html(playlist?.name) + '"></label></form>',
    (playlist ? button('trash-2', 'confirm-remove-playlist', 'Excluir playlist', 'danger', id) : '')
    + button('', 'close-dialog', 'Cancelar') + '<button class="button primary" type="submit" form="playlist-form">Salvar</button>');
}

/** Show the track's current playlist memberships through accessible checkboxes. */
export function membershipsDialog(trackId, playlists) {
  if (!playlists.length) {
    show('Playlists', '<p>Crie uma playlist para poder adicionar a faixa.</p>',
      button('plus', 'new-playlist', 'Criar playlist', 'primary'));
    return;
  }
  show('Adicionar a playlists',
    '<form id="memberships-form" data-id="' + trackId + '">' + playlists.map(playlist =>
      '<label class="check-row"><input type="checkbox" name="playlist" value="' + playlist.id + '"'
      + (playlist.trackIds.includes(trackId) ? ' checked' : '') + '>' + html(playlist.name) + '</label>').join('') + '</form>',
    button('', 'close-dialog', 'Cancelar') + '<button class="button primary" type="submit" form="memberships-form">Salvar</button>');
}

/** Open the preferences, indexing and backup tools. */
export function settingsDialog(preferences, locations) {
  const theme = preferences.theme || 'system';
  show('Configurações',
    '<label class="field">Aparência<select id="theme" class="select">'
    + Object.entries({ system: 'Igual ao sistema', light: 'Claro', dark: 'Escuro' }).map(([key, label]) =>
      '<option value="' + key + '"' + (key === theme ? ' selected' : '') + '>' + label + '</option>').join('') + '</select></label>'
    + '<section class="settings-block"><h3>Biblioteca</h3><p class="path-label">' + html(locations.data) + '</p>'
    + '<div class="modal-actions">' + button('refresh-cw', 'rescan', 'Reindexar biblioteca') + '</div></section>'
    + '<section class="settings-block"><h3>Backups do catálogo</h3><p class="path-label">' + html(locations.backups) + '</p>'
    + '<div class="modal-actions">' + button('download', 'backup', 'Gerar backup') + button('upload', 'confirm-restore', 'Restaurar backup')
    + '</div></section>', button('', 'close-dialog', 'Fechar'));
}

/** Ask for explicit confirmation before removing catalog records or restoring a backup. */
export function confirmation(title, message, action, label, id = '') {
  show(title, '<p>' + html(message) + '</p>',
    button('', 'close-dialog', 'Cancelar') + button('', action, label, 'danger', id));
}
