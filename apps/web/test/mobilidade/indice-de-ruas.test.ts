// @vitest-environment node
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nearestStreet, searchLocalStreets } from '../../lib/rideStreetIndex';

const file = '/maps/sp-20261218.json.gz';
const compressed = readFileSync('public' + file);
const download = vi.fn(async () => new Response(new Uint8Array(compressed)));

afterEach(() => vi.unstubAllGlobals());

describe('índice distribuído de São Paulo', () => {
  it('cobre os distritos com coordenadas válidas, sem metadados de conta ou de edição', () => {
    const raw = gunzipSync(compressed).toString('utf8');
    const { places, districts, source } = JSON.parse(raw);
    expect(compressed.length).toBeLessThan(1200 * 1024);
    expect(districts).toHaveLength(96);
    expect(source).toContain('OpenStreetMap');
    expect(places.length).toBeGreaterThan(40000);
    expect(places.every(([label, area, y, x, name]: [string, number, number, number, string]) =>
      label && name !== undefined && typeof districts[area] === 'string' &&
      Number.isInteger(y) && y >= -2403000 && y <= -2332000 &&
      Number.isInteger(x) && x >= -4684000 && x <= -4634000)).toBe(true);
    expect(raw).not.toMatch(/"changeset"|"user_id"|sb_secret_|api_key=/i);
  });

  it('aceita acentos e abreviações, usa um único arquivo e aproxima o distrito do outro ponto', async () => {
    vi.stubGlobal('fetch', download);
    expect(await searchLocalStreets('Av')).toEqual([]);
    expect(download).not.toHaveBeenCalled();
    const options = await searchLocalStreets('Avenida Aratãs');
    expect(options.map(p => p.context)).toEqual(['Moema, São Paulo · SP', 'Saúde, São Paulo · SP']);
    expect(options[0]).toMatchObject({ label: 'Avenida Aratãs', approximate: true });
    expect(options[0].lat).toBeCloseTo(-23.61, 2);
    expect(options[0].lng).toBeCloseTo(-46.662, 2);
    expect(await searchLocalStreets('Av. Aratas')).toEqual(options);
    expect(await searchLocalStreets('Aratãs', options[1])).toEqual([...options].reverse());
    expect(await searchLocalStreets('Av. Aratãs, 150 - Moema, São Paulo - SP')).toEqual([options[0]]);
    expect(download).toHaveBeenCalledExactlyOnceWith(file, expect.objectContaining({ credentials: 'omit' }));
  });

  it('diz a rua mais perto de um ponto, e nada longe de qualquer rua', async () => {
    vi.stubGlobal('fetch', download);
    const [street] = await searchLocalStreets('Avenida Aratãs');
    expect(await nearestStreet(street)).toEqual({ label: 'Avenida Aratãs', district: 'Moema' });
    // In the sea
    expect(await nearestStreet({ lat: -24.3, lng: -46.2 })).toBeNull();
  });

  it('prioriza a via ou o endereço completo e encontra referências públicas', async () => {
    vi.stubGlobal('fetch', download);
    for (const label of ['Avenida Paulista', 'Alameda Santos', 'Rua São Paulo', 'Aeroporto de Congonhas']) {
      expect((await searchLocalStreets(label))[0]?.label).toBe(label);
    }
    const [museum] = await searchLocalStreets('Avenida Paulista, 1578 - Bela Vista, São Paulo - SP');
    expect(museum.label).toMatch(/Museu de Arte de São Paulo/);
    expect(museum.context).toContain('1578');
    expect((await searchLocalStreets('MASP'))[0]).toEqual(museum);
    expect((await searchLocalStreets('CGH'))[0]?.label).toContain('Congonhas');
    expect(await searchLocalStreets('Tour Eiffel Paris')).toEqual([]);
    expect(await searchLocalStreets('Rua')).toEqual([]);
  });

  it('continua recebendo a base enquanto há progresso, mesmo após um minuto', async () => {
    vi.resetModules();
    const lookup = (await import('../../lib/rideStreetIndex')).searchLocalStreets;
    vi.useFakeTimers();
    try {
      let stream!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start(c) { stream = c; } });
      const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async () => new Response(body));
      vi.stubGlobal('fetch', fetch);
      const results = lookup('Aratas');
      await vi.advanceTimersByTimeAsync(40000);
      stream.enqueue(new Uint8Array(compressed.subarray(0, 1000)));
      await vi.advanceTimersByTimeAsync(40000);
      expect(fetch.mock.calls[0][1].signal?.aborted).toBe(false);
      stream.enqueue(new Uint8Array(compressed.subarray(1000)));
      stream.close();
      expect((await results)[0].label).toBe('Avenida Aratãs');
    } finally {
      vi.useRealTimers();
    }
  });

  it('pode repetir o download após uma falha, inclusive se o servidor já descompactou o arquivo', async () => {
    vi.resetModules();
    const lookup = (await import('../../lib/rideStreetIndex')).searchLocalStreets;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(gunzipSync(compressed)))));
    await expect(lookup('Aratas')).rejects.toThrow();
    expect((await lookup('Aratas'))[0]?.label).toBe('Avenida Aratãs');
  });
});
