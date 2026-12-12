import { writeFile } from 'node:fs/promises';

/** Write a small, generated PCM WAV with standard RIFF metadata. */
export async function writeWav(filename, title = 'Canção de teste', seconds = 3) {
  const rate = 16000;
  const samples = rate * seconds;
  const format = Buffer.alloc(16);
  format.writeUInt16LE(1, 0);
  format.writeUInt16LE(1, 2);
  format.writeUInt32LE(rate, 4);
  format.writeUInt32LE(rate * 2, 8);
  format.writeUInt16LE(2, 12);
  format.writeUInt16LE(16, 14);
  const sound = Buffer.alloc(samples * 2);
  for (let index = 0; index < samples; index++) {
    sound.writeInt16LE(Math.round(Math.sin(index * 2 * Math.PI * 261.63 / rate) * 220), index * 2);
  }
  const tags = Buffer.concat([Buffer.from('INFO'), chunk('INAM', Buffer.from(title + '\0')),
    chunk('IART', Buffer.from('Mar do Norte\0')), chunk('IPRD', Buffer.from('Sinais\0'))]);
  const body = Buffer.concat([Buffer.from('WAVE'), chunk('fmt ', format), chunk('LIST', tags), chunk('data', sound)]);
  await writeFile(filename, chunk('RIFF', body));
}

/** Serialize a RIFF chunk with its required 16-bit boundary padding. */
function chunk(name, payload) {
  const header = Buffer.alloc(8);
  header.write(name);
  header.writeUInt32LE(payload.length, 4);
  return Buffer.concat([header, payload, Buffer.alloc(payload.length % 2)]);
}
