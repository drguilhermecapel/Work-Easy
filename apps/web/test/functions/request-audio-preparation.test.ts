// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { prepareRequestAudio, REQUEST_AUDIO_LIMITS } from '../../supabase/functions/_shared/request-audio-preparation.ts';

const encoder = new TextEncoder();
const samples = new Uint8Array([1, 0, 253, 255, 127, 0, 128, 255]);

function chunk(name: string, payload: Uint8Array) {
  const data = new Uint8Array(8 + payload.length + (payload.length % 2));
  data.set(encoder.encode(name));
  new DataView(data.buffer).setUint32(4, payload.length, true);
  data.set(payload, 8);
  return data;
}

function format({ channels = 1, sampleRate = 8000, codec = 1, bits = 16, alignment, extended = false }: {
  channels?: number;
  sampleRate?: number;
  codec?: number;
  bits?: number;
  alignment?: number;
  extended?: boolean;
} = {}) {
  const data = new Uint8Array(extended ? 18 : 16);
  const view = new DataView(data.buffer);
  const blockAlign = alignment ?? channels * 2;
  view.setUint16(0, codec, true);
  view.setUint16(2, channels, true);
  view.setUint32(4, sampleRate, true);
  view.setUint32(8, sampleRate * blockAlign, true);
  view.setUint16(12, blockAlign, true);
  view.setUint16(14, bits, true);
  return chunk('fmt ', data);
}

function wave(...chunks: Uint8Array[]) {
  const length = 12 + chunks.reduce((size, item) => size + item.length, 0);
  const bytes = new Uint8Array(length);
  bytes.set(encoder.encode('RIFF'));
  new DataView(bytes.buffer).setUint32(4, length - 8, true);
  bytes.set(encoder.encode('WAVE'), 8);
  let offset = 12;
  for (const item of chunks) {
    bytes.set(item, offset);
    offset += item.length;
  }
  return bytes;
}

const audio = (bytes: Uint8Array<ArrayBuffer>, type = 'audio/wav') => new Blob([bytes], { type });

describe('request audio rehearsal', () => {
  it('retains the PCM samples and removes chunks outside the canonical wave header', async () => {
    const location = encoder.encode('Local de ensaio');
    const file = audio(wave(
      chunk('bext', location), format({ channels: 2, sampleRate: 16000, extended: true }),
      chunk('LIST', new Uint8Array([65, 66, 67])), chunk('data', samples), chunk('iXML', location),
    ), 'audio/x-wav');
    const clean = await prepareRequestAudio([file]);
    expect(clean.type).toBe('audio/wav');
    expect(clean.seconds).toBe(2 / 16000);
    expect(clean.bytes).toEqual(wave(format({ channels: 2, sampleRate: 16000 }), chunk('data', samples)));
    expect(new TextDecoder().decode(clean.bytes)).not.toContain('Local de ensaio');
  });

  it('limits quantity and bytes independently of decoding', async () => {
    const file = audio(wave(format(), chunk('data', samples)));
    await expect(prepareRequestAudio([])).rejects.toMatchObject({ problem: 'quantity' });
    await expect(prepareRequestAudio([file, file])).rejects.toMatchObject({ problem: 'quantity' });
    await expect(prepareRequestAudio([new Blob()])).rejects.toMatchObject({ problem: 'file_size' });
    const oversized = audio(new Uint8Array(REQUEST_AUDIO_LIMITS.fileBytes + 1));
    await expect(prepareRequestAudio([oversized])).rejects.toMatchObject({ problem: 'file_size' });
  });

  it('allows the duration limit and refuses one sample beyond it even when the file is small', async () => {
    const full = REQUEST_AUDIO_LIMITS.seconds * REQUEST_AUDIO_LIMITS.minSampleRate * 2;
    const allowed = audio(wave(format(), chunk('data', new Uint8Array(full))), '');
    expect((await prepareRequestAudio([allowed])).seconds).toBe(REQUEST_AUDIO_LIMITS.seconds);
    const longer = audio(wave(format(), chunk('data', new Uint8Array(full + 2))));
    await expect(prepareRequestAudio([longer])).rejects.toMatchObject({ problem: 'duration' });
  });

  it('requires the supported PCM format and accepts the highest rate and channel count', async () => {
    const good = wave(format({ sampleRate: 48000, channels: 2 }), chunk('data', samples));
    expect((await prepareRequestAudio([audio(good)])).seconds).toBe(2 / 48000);
    for (const options of [{ codec: 3 }, { bits: 24 }, { channels: 3 }, { sampleRate: 7999 }, { sampleRate: 96000 }]) {
      await expect(prepareRequestAudio([audio(wave(format(options), chunk('data', samples)))])).rejects.toMatchObject({ problem: 'format' });
    }
    await expect(prepareRequestAudio([audio(good, 'audio/mpeg')])).rejects.toMatchObject({ problem: 'format' });
    await expect(prepareRequestAudio([new Blob(['fictício'], { type: 'audio/wav' })])).rejects.toMatchObject({ problem: 'format' });
  });

  it('refuses invalid alignment, truncated envelopes and ambiguous chunks', async () => {
    const fmt = format();
    const data = chunk('data', samples);
    const oversizedChunk = data.slice();
    new DataView(oversizedChunk.buffer).setUint32(4, samples.length + 1, true);
    const bad = [
      wave(fmt, oversizedChunk),
      wave(fmt, data).slice(0, -1),
      wave(fmt, data, data),
      wave(data, fmt),
      wave(fmt, fmt, data),
      wave(fmt, chunk('data', new Uint8Array(3))),
      wave(fmt, chunk('data', new Uint8Array())),
      wave(format({ alignment: 1 }), data),
    ];
    for (const input of bad) {
      await expect(prepareRequestAudio([audio(input)])).rejects.toMatchObject({ problem: 'structure' });
    }
  });
});
