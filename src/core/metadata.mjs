import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';


export const editableFields = Object.freeze([
  'title', 'artist', 'albumArtist', 'album', 'genre', 'date', 'track', 'disc',
  'composer', 'publisher', 'comment', 'lyrics', 'custom'
]);

/** Convert common multi-value tag shapes into readable plain text. */
function tagText(value) {
  if (typeof value === 'string') return value.trim().slice(0, 12_000);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return value.slice(0, 80).map(tagText).filter(Boolean).join('\n').slice(0, 12_000);
  if (typeof value?.text === 'string') return tagText(value.text);
  return '';
}

/** Format track/disc numbering, including an optional total. */
function tagIndex(index) {
  if (!index?.no) return '';
  return index.of ? index.no + '/' + index.of : String(index.no);
}

/** Flatten reader-specific tags to the editable fields and a list of native text. */
function normalizeTags(common, native) {
  const raw = [];
  for (const [standard, tags] of Object.entries(native)) {
    for (const item of tags) {
      if (raw.length >= 150) break;
      const value = tagText(item.value);
      if (value) raw.push({ standard, key: String(item.id).slice(0, 160), value: value.slice(0, 1024) });
    }
  }
  return {
    title: tagText(common.title), artist: tagText(common.artist || common.artists),
    albumArtist: tagText(common.albumartist), album: tagText(common.album),
    genre: (common.genre ?? []).join(', ').slice(0, 2000),
    date: tagText(common.date || common.originaldate || common.year),
    track: tagIndex(common.track), disc: tagIndex(common.disk), composer: tagText(common.composer),
    publisher: tagText(common.label), comment: tagText(common.comment),
    lyrics: tagText(common.lyrics), native: raw
  };
}

/** Save an accepted embedded picture under its SHA-256; return its cache filename. */
async function cacheCover(common, directory) {
  const { selectCover } = await import('music-metadata');
  const picture = selectCover(common.picture);
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[picture?.format];
  if (!extension || !picture?.data?.length || picture.data.length > 8 * 1024 * 1024) return null;
  const key = createHash('sha256').update(picture.data).digest('hex') + '.' + extension;
  try {
    await writeFile(path.join(directory, key), picture.data, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  return key;
}

/** Parse a supported local file into tags, technical values and optional cached cover. */
export async function inspectAudio(filename, directory, log) {
  const { parseFile } = await import('music-metadata');
  const { common, native, format } = await parseFile(filename, { duration: true });
  let artwork = null;
  try {
    artwork = await cacheCover(common, directory);
  } catch (error) {
    log(error);
  }
  return {
    embedded: normalizeTags(common, native),
    technical: {
      container: format.container ?? '', codec: format.codec ?? '',
      duration: Number.isFinite(format.duration) ? format.duration : null,
      bitrate: format.bitrate ?? null, sampleRate: format.sampleRate ?? null,
      bitDepth: format.bitsPerSample ?? null, channels: format.numberOfChannels ?? null,
      lossless: format.lossless ?? null, tagTypes: format.tagTypes ?? []
    },
    artwork
  };
}

/** Accept only known editable fields and cap text held in the user's catalog. */
export function cleanOverrides(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Metadados inválidos.');
  return Object.fromEntries(editableFields.flatMap(field => {
    const value = typeof values[field] === 'string' ? values[field].trim().slice(0, 12_000) : '';
    return value ? [[field, value]] : [];
  }));
}
