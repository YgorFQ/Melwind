/** Look up a static application element by its ID. */
export const byId = id => document.getElementById(id);

/** Escape a value before interpolating it into HTML or a quoted attribute. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

/** Render one decorative icon from the bundled font. */
export const icon = name => '<i class="icon icon-' + name + '" aria-hidden="true"></i>';

/** Render an icon button including the accessible label and optional numeric ID. */
export function iconButton(name, action, label, id = '', pressed = null) {
  const aria = pressed === null ? '' : ' aria-pressed="' + pressed + '"';
  return '<button type="button" class="icon-button" data-action="' + action + '" data-id="' + id
    + '" aria-label="' + escapeHtml(label) + '" title="' + escapeHtml(label) + '"' + aria + '>' + icon(name) + '</button>';
}

/** Render a standard labeled button. */
export function button(name, action, label, type = 'secondary', id = '') {
  return '<button type="button" class="button ' + type + '" data-action="' + action + '" data-id="' + id
    + '">' + (name ? icon(name) : '') + escapeHtml(label) + '</button>';
}

/** Format finite seconds for track listings and the seek bar. */
export function duration(value) {
  if (!Number.isFinite(value) || value < 0) return '—';
  const seconds = Math.floor(value);
  const minutes = Math.floor(seconds / 60);
  return minutes + ':' + String(seconds % 60).padStart(2, '0');
}

/** Render cover art with a deterministic built-in placeholder. */
export function cover(track, className = '') {
  const tone = Number(track?.id ?? 0) % 4;
  const artwork = track?.artwork && /^[0-9a-f]{64}\.(jpg|png|webp|gif)$/.test(track.artwork)
    ? '<img src="melwind://art/' + track.artwork + '" loading="lazy" alt="">' : '';
  return '<div class="cover tone-' + tone + ' ' + className + '" aria-hidden="true">' + icon('music-2') + artwork + '</div>';
}
