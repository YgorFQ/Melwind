import { byId, icon, iconButton, button, cover, escapeHtml as html, duration } from './dom.mjs';

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
const names = { library: 'Sua biblioteca', albums: 'Álbuns', artists: 'Artistas', favorites: 'Favoritos' };

/** Normalize a search term for case-insensitive, accent-insensitive comparison. */
function searchable(text) {
  return String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Group local tracks by album or artist. Album artist distinguishes releases with equal titles. */
function groupTracks(tracks, kind) {
  const groups = new Map();
  for (const track of tracks) {
    const album = kind === 'albums';
    const label = album ? track.album || 'Álbum desconhecido' : track.artist || 'Artista desconhecido';
    const subtitle = album ? track.albumArtist || track.artist || '' : '';
    const key = JSON.stringify([searchable(label), searchable(subtitle)]);
    if (!groups.has(key)) groups.set(key, { label, subtitle, tracks: [] });
    groups.get(key).tracks.push(track);
  }
  return [...groups.values()].sort((left, right) => collator.compare(left.label, right.label));
}

/** Return matching tracks or groups for the current route, search and sort. */
export function viewData(catalog, route, query, sort) {
  let tracks = catalog.tracks;
  let groups = null;
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);
  if (route.kind === 'favorites') tracks = tracks.filter(track => track.favorite);
  if (route.kind === 'playlist') {
    const playlist = catalog.playlists.find(playlist => playlist.id === route.id);
    const lookup = new Map(tracks.map(track => [track.id, track]));
    tracks = (playlist?.trackIds ?? []).map(id => lookup.get(id)).filter(Boolean);
  }
  if (route.kind === 'group') tracks = route.ids.map(id => tracks.find(track => track.id === id)).filter(Boolean);
  tracks = tracks.filter(track => {
    const haystack = searchable([track.title, track.artist, track.albumArtist, track.album, track.genre, track.date].join(' '));
    return terms.every(term => haystack.includes(term));
  });
  if (route.kind === 'albums' || route.kind === 'artists') groups = groupTracks(tracks, route.kind);
  if (sort === 'title') tracks.sort((a, b) => collator.compare(a.title, b.title));
  if (sort === 'artist') tracks.sort((a, b) => collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title));
  if (sort === 'recent') tracks.sort((a, b) => b.added - a.added || b.id - a.id);
  if (sort === 'default' && route.parent === 'albums') {
    tracks.sort((a, b) => collator.compare(a.track || a.title, b.track || b.title));
  }
  return { groups, tracks };
}

/** Render a track row with playback, favorite and context actions. */
function trackRow(track, index, current) {
  const active = track.id === current;
  const unavailable = track.status === 'missing';
  const label = unavailable ? 'Localizar ' + track.title : 'Reproduzir ' + track.title;
  return '<div class="track-row' + (active ? ' current' : '') + '" data-track="' + track.id + '">'
    + '<button class="icon-button track-index" title="' + html(label) + '" aria-label="' + html(label) + '" data-action="'
    + (unavailable ? 'relink' : 'play-track') + '" data-id="' + track.id + '"><span class="row-number">' + (index + 1)
    + '</span>' + icon(unavailable ? 'circle-alert' : active ? 'audio-lines' : 'play') + '</button>'
    + '<div class="track-name">' + cover(track) + '<div class="track-text"><button class="text-button" data-action="'
    + (unavailable ? 'relink' : 'play-track') + '" data-id="' + track.id + '" title="' + html(track.title) + '">'
    + html(track.title) + '</button><span' + (unavailable ? ' class="error-label"' : '') + '>'
    + html(unavailable ? 'Arquivo indisponível' : track.artist || 'Artista desconhecido') + '</span></div></div>'
    + '<span class="row-album" title="' + html(track.album) + '">' + html(track.album || '—') + '</span>'
    + '<time class="row-duration">' + duration(track.duration) + '</time><span class="row-actions">'
    + iconButton('heart', 'favorite', track.favorite ? 'Retirar dos favoritos' : 'Favoritar faixa', track.id, track.favorite)
    + iconButton('ellipsis', 'details', 'Detalhes de ' + track.title, track.id) + '</span></div>';
}

/** Render the empty state for the active collection. */
function emptyView(catalog, query, route) {
  let title = 'Nenhuma faixa nesta coleção';
  let copy = 'Abra os detalhes de uma faixa para adicioná-la aqui.';
  let action = '';
  if (query.trim()) {
    title = 'Nenhum resultado';
    copy = 'Tente buscar por outro título, artista ou álbum.';
    action = button('', 'clear-search', 'Limpar busca');
  } else if (!catalog.tracks.length) {
    title = 'Sua biblioteca começa aqui';
    copy = 'Adicione uma pasta ou escolha arquivos de áudio.';
    action = button('folder-plus', 'import-folder', 'Adicionar pasta');
  } else if (route.kind === 'favorites') {
    title = 'Nenhuma faixa favorita';
    copy = 'Marque o coração ao lado de uma faixa para encontrá-la aqui.';
  }
  return '<div class="empty"><div class="empty-icon">' + icon(query.trim() ? 'search' : 'music-2') + '</div><h3>'
    + title + '</h3><p>' + copy + '</p>' + action + '</div>';
}

/** Draw the sidebar, section header, and filtered track list or grouped cards. */
export function renderLibrary(catalog, route, query, sort, current) {
  const { tracks, groups } = viewData(catalog, route, query, sort);
  const playlist = catalog.playlists.find(item => route.kind === 'playlist' && item.id === route.id);
  const title = playlist?.name || route.label || names[route.kind] || names.library;
  const count = tracks.length + (tracks.length === 1 ? ' faixa' : ' faixas');
  const folderText = catalog.folderCount + (catalog.folderCount === 1 ? ' pasta indexada' : ' pastas indexadas');
  byId('hero-context').textContent = playlist ? 'Playlist' : route.kind === 'group' ? names[route.parent] : 'Coleção local';
  byId('page-title').textContent = title;
  byId('hero-summary').textContent = route.kind === 'library' ? count + ' · ' + folderText : count;
  byId('hero-actions').innerHTML = [
    route.kind === 'group' ? button('arrow-left', 'back-to-groups', 'Voltar') : '',
    tracks.some(track => track.status !== 'missing') ? button('play', 'play-all', 'Reproduzir', 'primary') : '',
    playlist ? button('square-pen', 'edit-playlist', 'Editar', 'secondary', playlist.id) : ''
  ].join('');
  for (const link of byId('collection').querySelectorAll('button')) {
    const selected = (route.parent || route.kind) === link.dataset.kind;
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  byId('playlists').innerHTML = catalog.playlists.map(item =>
    '<button class="nav-link" data-action="navigate" data-kind="playlist" data-id="' + item.id + '"'
    + (item.id === playlist?.id ? ' aria-current="page"' : '') + '>' + icon('list-music') + '<span>' + html(item.name)
    + '</span></button>').join('') || '<p class="playlist-hint">Nenhuma playlist</p>';

  const section = groups ? names[route.kind] : 'Faixas';
  const sortControl = groups || !tracks.length ? '' : '<select id="sort" class="select" aria-label="Ordenar faixas">'
    + Object.entries({ default: 'Ordem padrão', title: 'Título', artist: 'Artista', recent: 'Recentes' })
      .map(([key, label]) => '<option value="' + key + '"' + (sort === key ? ' selected' : '') + '>' + label + '</option>').join('')
    + '</select>';
  let body = emptyView(catalog, query, route);
  if (groups?.length) {
    body = '<div class="group-grid">' + groups.map((group, index) =>
      '<button class="group-card" data-action="open-group" data-id="' + index + '">' + cover(group.tracks.find(track => track.artwork) || group.tracks[0])
      + '<strong>' + html(group.label) + '</strong><small>' + html(group.subtitle || group.tracks.length + ' faixa(s)') + '</small></button>'
    ).join('') + '</div>';
  } else if (tracks.length) {
    body = '<div class="track-table"><div class="track-label track-row" aria-hidden="true"><span>#</span><span>Título</span><span>Álbum</span>'
      + '<span class="row-duration">' + icon('disc') + '</span><span></span></div>'
      + tracks.map((track, index) => trackRow(track, index, current)).join('') + '</div>';
  }
  byId('results').innerHTML = '<div class="section-head"><h2>' + section + '</h2><div class="section-meta"><span class="section-count">'
    + (groups ? groups.length : count) + '</span>' + sortControl + '</div></div>' + body;
  return { tracks, groups };
}
