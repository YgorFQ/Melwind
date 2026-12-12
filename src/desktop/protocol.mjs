import { open } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { artworkKey } from '../core/backup.mjs';
import { isAudioFile, resolveReference } from '../core/reference.mjs';

export const appUrl = 'melwind://app/index.html';
const audioTypes = {
  '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.wave': 'audio/wav',
  '.m4a': 'audio/mp4', '.m4b': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac',
  '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg',
  '.aiff': 'audio/aiff', '.aif': 'audio/aiff', '.webm': 'audio/webm', '.mka': 'audio/x-matroska'
};
const imageTypes = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };

/** Resolve a standard single HTTP byte range or return null if it is unsatisfiable. */
export function byteRange(header, length) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || length <= 0) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), length - 1) : length - 1;
  return Number.isSafeInteger(start) && start <= end && start < length ? { start, end } : null;
}

/** Open a file stream and return HTTP-style headers sought by Chromium media playback. */
async function fileResponse(filename, request, type, seekable) {
  const file = await open(filename, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error('Arquivo indisponível.');
    const headers = new Headers({ 'Content-Type': type, 'Cache-Control': 'no-store' });
    const range = seekable ? request.headers.get('range') : null;
    if (seekable) headers.set('Accept-Ranges', 'bytes');
    let interval = {};
    let status = 200;
    let length = info.size;
    if (range) {
      interval = byteRange(range, info.size);
      if (!interval) {
        headers.set('Content-Range', 'bytes */' + info.size);
        await file.close();
        return new Response(null, { headers, status: 416 });
      }
      headers.set('Content-Range', 'bytes ' + interval.start + '-' + interval.end + '/' + info.size);
      length = interval.end - interval.start + 1;
      status = 206;
    }
    headers.set('Content-Length', String(length));
    if (request.method === 'HEAD' || !length) {
      await file.close();
      return new Response(null, { headers, status });
    }
    return new Response(Readable.toWeb(file.createReadStream(interval)), { headers, status });
  } catch (error) {
    await file.close();
    throw error;
  }
}

/** Register the private application and media URL space after Electron becomes ready. */
export function handleProtocol({ session, net, database, paths, source }) {
  session.protocol.handle('melwind', async request => {
    const url = new URL(request.url);
    const name = url.pathname.slice(1);
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    try {
      if (url.hostname === 'app' && /^[a-z0-9-]+\.(html|css|mjs)$/.test(name)) {
        return await net.fetch(pathToFileURL(path.join(source, 'src', 'ui', name)).href);
      }
      if (url.hostname === 'app' && name === 'lucide.woff2') {
        return await fileResponse(path.join(source, 'node_modules', 'lucide-static', 'font', name), request, 'font/woff2', false);
      }
      if (url.hostname === 'art' && artworkKey.test(name)) {
        return await fileResponse(path.join(paths.artwork, name), request, imageTypes[path.extname(name)], false);
      }
      if (url.hostname === 'audio' && /^[1-9]\d{0,15}$/.test(name) && Number.isSafeInteger(Number(name))) {
        const track = database.track(Number(name));
        if (!track) return new Response(null, { status: 404 });
        const filename = resolveReference(paths.root, track.reference);
        if (isAudioFile(filename)) {
          return await fileResponse(filename, request, audioTypes[path.extname(filename).toLowerCase()] ?? 'application/octet-stream', true);
        }
      }
    } catch {
      return new Response(null, { status: 404 });
    }
    return new Response(null, { status: 404 });
  });
}
