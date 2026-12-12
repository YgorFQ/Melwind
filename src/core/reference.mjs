import path from 'node:path';

const audioExtensions = new Set([
  '.mp3', '.flac', '.wav', '.wave', '.m4a', '.m4b', '.aac', '.alac', '.mp4',
  '.ogg', '.oga', '.opus', '.aif', '.aiff', '.ape', '.wv', '.wma', '.webm', '.mka', '.mpc'
]);

/** Return whether a filename extension is recognized by the metadata catalog. */
export function isAudioFile(filename) {
  return audioExtensions.has(path.extname(filename).toLowerCase());
}

/** Check if target is root or lies below it after lexical normalization. */
export function isWithin(root, target) {
  const relative = path.relative(root, target);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

/** Encode an absolute filename as a portable local or external reference. */
export function makeReference(root, filename) {
  if (isWithin(root, filename)) return 'relative:' + path.relative(root, filename);
  return 'absolute:' + path.normalize(filename);
}

/** Resolve a saved reference, rejecting relative paths that leave the portable root. */
export function resolveReference(root, reference) {
  if (typeof reference !== 'string' || reference.includes('\0')) throw new Error('Referência de arquivo inválida.');
  if (reference.startsWith('absolute:')) {
    const absolute = reference.slice(9);
    if (path.isAbsolute(absolute)) return path.normalize(absolute);
  }
  if (reference.startsWith('relative:')) {
    const relative = reference.slice(9);
    const target = path.resolve(root, relative);
    if (!path.isAbsolute(relative) && isWithin(root, target)) return target;
  }
  throw new Error('Referência de arquivo inválida.');
}
