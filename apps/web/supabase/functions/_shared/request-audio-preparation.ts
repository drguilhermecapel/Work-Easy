export const REQUEST_AUDIO_LIMITS = {
  count: 1,
  fileBytes: 6 * 1024 * 1024,
  seconds: 30,
  minSampleRate: 8000,
  maxSampleRate: 48000,
} as const;

const WAV_TYPES = new Set(['audio/wav', 'audio/wave', 'audio/x-wav', 'audio/vnd.wave']);
const PCM16_BYTES = 2;
const FMT_BYTES = 16;
const WAV_HEADER_BYTES = 44;

type AudioProblem = 'quantity' | 'file_size' | 'format' | 'structure' | 'duration';

export class RequestAudioError extends Error {
  constructor(readonly problem: AudioProblem) {
    super(problem);
    this.name = 'RequestAudioError';
  }
}

interface PcmFormat {
  channels: number;
  sampleRate: number;
  blockAlign: number;
}

export interface PreparedRequestAudio {
  type: 'audio/wav';
  bytes: Uint8Array;
  seconds: number;
}

const chunkName = (bytes: Uint8Array, offset: number): string =>
  String.fromCharCode(...bytes.subarray(offset, offset + 4));

function parseFormat(chunk: Uint8Array): PcmFormat {
  const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  if (chunk.length !== FMT_BYTES && (chunk.length !== 18 || view.getUint16(16, true) !== 0)) {
    throw new RequestAudioError('format');
  }
  const channels = view.getUint16(2, true);
  const sampleRate = view.getUint32(4, true);
  if (view.getUint16(0, true) !== 1 || view.getUint16(14, true) !== 16 ||
      (channels !== 1 && channels !== 2) ||
      sampleRate < REQUEST_AUDIO_LIMITS.minSampleRate || sampleRate > REQUEST_AUDIO_LIMITS.maxSampleRate) {
    throw new RequestAudioError('format');
  }
  const blockAlign = channels * PCM16_BYTES;
  if (view.getUint16(12, true) !== blockAlign || view.getUint32(8, true) !== sampleRate * blockAlign) {
    throw new RequestAudioError('structure');
  }
  return { channels, sampleRate, blockAlign };
}

function writeWave(format: PcmFormat, samples: Uint8Array): Uint8Array {
  const result = new Uint8Array(WAV_HEADER_BYTES + samples.byteLength);
  const view = new DataView(result.buffer);
  const ascii = new TextEncoder();
  result.set(ascii.encode('RIFF'), 0);
  view.setUint32(4, result.length - 8, true);
  result.set(ascii.encode('WAVEfmt '), 8);
  view.setUint32(16, FMT_BYTES, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, format.channels, true);
  view.setUint32(24, format.sampleRate, true);
  view.setUint32(28, format.sampleRate * format.blockAlign, true);
  view.setUint16(32, format.blockAlign, true);
  view.setUint16(34, 16, true);
  result.set(ascii.encode('data'), 36);
  view.setUint32(40, samples.length, true);
  result.set(samples, WAV_HEADER_BYTES);
  return result;
}

/** Prepares one synthetic clip for the request-audio rehearsal, in memory. */
export async function prepareRequestAudio(files: readonly Blob[]): Promise<PreparedRequestAudio> {
  if (files.length !== REQUEST_AUDIO_LIMITS.count) throw new RequestAudioError('quantity');
  const [file] = files;
  if (!file.size || file.size > REQUEST_AUDIO_LIMITS.fileBytes) throw new RequestAudioError('file_size');
  if (file.type && !WAV_TYPES.has(file.type)) throw new RequestAudioError('format');

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 12 || chunkName(bytes, 0) !== 'RIFF' || chunkName(bytes, 8) !== 'WAVE') {
    throw new RequestAudioError('format');
  }
  const view = new DataView(bytes.buffer);
  if (view.getUint32(4, true) + 8 !== bytes.length) throw new RequestAudioError('structure');

  let format: PcmFormat | undefined;
  let samples: Uint8Array | undefined;
  for (let offset = 12; offset < bytes.length;) {
    if (offset + 8 > bytes.length) throw new RequestAudioError('structure');
    const name = chunkName(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = start + size;
    offset = end + (size % 2);
    if (offset > bytes.length) throw new RequestAudioError('structure');

    if (name === 'fmt ') {
      if (format) throw new RequestAudioError('structure');
      format = parseFormat(bytes.subarray(start, end));
    } else if (name === 'data') {
      if (!format || samples || !size || size % format.blockAlign !== 0) throw new RequestAudioError('structure');
      samples = bytes.subarray(start, end);
      if (samples.length / format.blockAlign > format.sampleRate * REQUEST_AUDIO_LIMITS.seconds) {
        throw new RequestAudioError('duration');
      }
    }
  }

  if (!format || !samples) throw new RequestAudioError('structure');
  return { type: 'audio/wav', bytes: writeWave(format, samples), seconds: samples.length / format.blockAlign / format.sampleRate };
}
