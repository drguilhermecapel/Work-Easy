// Writes the sound of a new offer (plan DM-05), the same for the two stores: WAV for Android, CAF for the iPhone.
// Generated here, so there is no licence to keep: two rising notes, three times. Run it again only to change the sound:
//   node scripts/make-offer-sound.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RATE = 16_000;
const NOTES = [0, 1, 2].flatMap(turn => [{ at: turn * 0.8, hz: 880 }, { at: turn * 0.8 + 0.2, hz: 1174.7 }]);
const LENGTH = 0.32;

const samples = new Int16Array(Math.round(RATE * 2.4));
for (const { at, hz } of NOTES) {
  for (let i = 0; i < LENGTH * RATE; i++) {
    const t = i / RATE;
    const shape = Math.min(1, t / 0.01) * Math.exp(-t * 9);
    const wave = Math.sin(2 * Math.PI * hz * t) + 0.35 * Math.sin(4 * Math.PI * hz * t);
    const place = Math.round(at * RATE) + i;
    if (place < samples.length) samples[place] = Math.max(-32767, Math.min(32767, samples[place] + wave * shape * 21_000));
  }
}
const pcm = Buffer.alloc(samples.length * 2);
samples.forEach((value, i) => pcm.writeInt16LE(value, i * 2));

const wav = Buffer.alloc(44);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + pcm.length, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(pcm.length, 40);

// CAF: header, description of the audio (packed little-endian 16-bit integers, one channel) and data
const caf = Buffer.alloc(8 + 12 + 32 + 12 + 4);
caf.write('caff', 0); caf.writeUInt16BE(1, 4);
caf.write('desc', 8); caf.writeBigInt64BE(32n, 12);
caf.writeDoubleBE(RATE, 20); caf.write('lpcm', 28); caf.writeUInt32BE(2, 32);
caf.writeUInt32BE(2, 36); caf.writeUInt32BE(1, 40); caf.writeUInt32BE(1, 44); caf.writeUInt32BE(16, 48);
caf.write('data', 52); caf.writeBigInt64BE(BigInt(pcm.length + 4), 56);

for (const [file, head] of [['android/app/src/main/res/raw/oferta.wav', wav], ['ios/App/App/oferta.caf', caf]]) {
  const path = join(ROOT, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([head, pcm]));
}
