import { describe, expect, it, vi } from 'vitest';
import { rideGeocode } from '../../supabase/functions/ride-geocode/handler.ts';
import { HttpError } from '../../supabase/functions/_shared/http.ts';
import { GEOCODE_TIMEOUT_MS } from '../../supabase/functions/_shared/ride-geocoder.ts';

// Address search of the ride request. The geocoder is a fake: these tests fix what is sent to it
// (the text and a coarse bias point, without account/session headers) and how its answer is read.

const feature = (properties: Record<string, unknown>, lng: unknown = -46.6566, lat: unknown = -23.5614) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lng, lat] },
  properties,
});
const paulista = feature({ osm_type: 'W', osm_id: 42, street: 'Avenida Paulista', housenumber: '1000', district: 'Bela Vista', city: 'São Paulo', state: 'São Paulo', country: 'Brasil' });
const eiffel = feature({ osm_type: 'R', osm_id: 7, name: 'Tour Eiffel', street: 'Avenue Gustave Eiffel', city: 'Paris', country: 'France' }, 2.2945, 48.8584);
const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://workeasy.test/ride-geocode', { method: 'POST', body: JSON.stringify(body), headers });
function dependencies(features: unknown[] = [paulista, eiffel]) {
  return {
    cors: {},
    authenticate: vi.fn(async () => 'signed-user'),
    gate: vi.fn(async () => {}),
    areas: vi.fn(async (points: unknown[]) => points.map((_, index) => (index === 0 ? 'Bela Vista' : null))),
    fetcher: vi.fn<typeof fetch>(async () => Response.json({ type: 'FeatureCollection', features })),
  };
}
const asked = (deps: ReturnType<typeof dependencies>) => new URL(String(deps.fetcher.mock.calls[0][0]));

describe('busca de endereços (ride-geocode)', () => {
  it('searches any address through the default geocoder and answers label, context, point and served area', async () => {
    const deps = dependencies();
    const response = await rideGeocode(request({ q: '  avenida paulista 1000 ' }), deps);
    expect(response.status).toBe(200);
    const url = asked(deps);
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/api/');
    expect(url.searchParams.get('q')).toBe('avenida paulista 1000');
    expect(url.searchParams.has('lat')).toBe(false);
    expect(await response.json()).toEqual({
      ok: true,
      data: {
        places: [
          { label: 'Avenida Paulista, 1000', context: 'Bela Vista, São Paulo, Brasil', lat: -23.5614, lng: -46.6566, osm_type: 'way', osm_id: 42, area: 'Bela Vista' },
          { label: 'Tour Eiffel · Avenue Gustave Eiffel', context: 'Paris, France', lat: 48.8584, lng: 2.2945, osm_type: 'relation', osm_id: 7, area: null },
        ],
      },
    });
    expect(deps.areas).toHaveBeenCalledWith([{ lat: -23.5614, lng: -46.6566 }, { lat: 48.8584, lng: 2.2945 }]);
  });

  it('omits account and session headers and rounds the bias point to about 1 km', async () => {
    const deps = dependencies();
    await rideGeocode(request({ q: 'mercado', near: { lat: -23.618123, lng: -46.639456 } }, { Authorization: 'Bearer segredo', Cookie: 'c=1' }), deps);
    const [target, init] = deps.fetcher.mock.calls[0];
    const url = new URL(String(target));
    expect(url.searchParams.get('lat')).toBe('-23.62');
    expect(url.searchParams.get('lon')).toBe('-46.64');
    expect(String(target)).not.toContain('signed-user');
    const headers = new Headers(init?.headers);
    expect([...headers.keys()].sort()).toEqual(['accept', 'user-agent']);
    expect(init?.redirect).toBe('error');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(GEOCODE_TIMEOUT_MS).toBe(10000);
  });

  it('asks the gate before the geocoder and answers its refusal', async () => {
    const deps = { ...dependencies(), gate: vi.fn(async () => { throw new HttpError(429, 'rate_limited', 'Muitas buscas.'); }) };
    const response = await rideGeocode(request({ q: 'avenida' }), deps);
    expect(response.status).toBe(429);
    expect((await response.json()).error.code).toBe('rate_limited');
    expect(deps.fetcher).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated and malformed requests before the gate and the geocoder', async () => {
    const deps = dependencies();
    expect((await rideGeocode(request({ q: 'avenida' }), { ...deps, authenticate: async () => null })).status).toBe(401);
    for (const body of [{}, { q: 'ab' }, { q: 'x'.repeat(121) }, { q: 7 }, { q: 'avenida', near: { lat: 91, lng: 0 } }, { point: { lat: 'a', lng: 1 } }, { q: 'avenida', point: { lat: 1, lng: 1 } }, []])
      expect((await rideGeocode(request(body), deps)).status, JSON.stringify(body)).toBe(400);
    expect(deps.gate).not.toHaveBeenCalled();
    expect(deps.fetcher).not.toHaveBeenCalled();
  });

  it('drops answers without a usable point or name, cleans control characters and merges repeated addresses', async () => {
    const deps = dependencies([
      feature({ name: 'Sem ponto' }, 'x', 1),
      feature({ name: 'Fora do mundo' }, 0, 95),
      feature({}),
      { geometry: null, properties: { name: 'Sem geometria' } },
      feature({ name: 'Praça\u0000 da\n  Sé', city: 'São Paulo' }),
      feature({ name: 'Praça da Sé', city: 'São Paulo' }),
      feature({ name: 'N'.repeat(300), city: 'São Paulo' }, -46.7, -23.6),
    ]);
    const { data } = await (await rideGeocode(request({ q: 'praça da sé' }), deps)).json();
    expect(data.places.map((p: { label: string }) => p.label)).toEqual(['Praça da Sé', 'N'.repeat(120)]);
    expect(data.places[0].osm_type).toBe('node');
  });

  it('answers the address nearest to a point, or no place', async () => {
    const deps = dependencies([paulista]);
    const response = await rideGeocode(request({ point: { lat: -23.5614, lng: -46.6566 } }), deps);
    const url = asked(deps);
    expect(url.pathname).toBe('/reverse');
    expect(url.searchParams.get('lat')).toBe('-23.561400');
    expect((await response.json()).data.places).toHaveLength(1);
    const none = dependencies([]);
    expect((await (await rideGeocode(request({ point: { lat: 0, lng: 0 } }), none)).json()).data.places).toEqual([]);
    expect(none.areas).not.toHaveBeenCalled();
  });

  it('keeps the places when the served areas cannot be read, and answers 502 when the geocoder fails', async () => {
    const deps = { ...dependencies([paulista]), areas: vi.fn(async () => { throw new Error('down'); }) };
    expect((await (await rideGeocode(request({ q: 'paulista' }), deps)).json()).data.places[0].area).toBeNull();
    for (const fetcher of [
      vi.fn<typeof fetch>(async () => new Response('no', { status: 503 })),
      vi.fn<typeof fetch>(async () => { throw new Error('timeout'); }),
      vi.fn<typeof fetch>(async () => new Response('not json')),
      vi.fn<typeof fetch>(async () => Response.json({ features: 'x' })),
    ])
      expect((await rideGeocode(request({ q: 'paulista' }), { ...dependencies(), fetcher })).status).toBe(502);
  });

  it('uses a configured https geocoder and refuses one that is not https or carries a credential', async () => {
    const deps = { ...dependencies(), geocoderBase: 'https://geo.exemplo.invalid/photon/' };
    await rideGeocode(request({ q: 'paulista' }), deps);
    expect(asked(deps).href.startsWith('https://geo.exemplo.invalid/photon/api/?')).toBe(true);
    for (const geocoderBase of ['http://geo.exemplo.invalid', 'https://user:pass@geo.exemplo.invalid', 'nada']) {
      const bad = { ...dependencies(), geocoderBase };
      expect((await rideGeocode(request({ q: 'paulista' }), bad)).status).toBe(502);
      expect(bad.fetcher).not.toHaveBeenCalled();
    }
  });
});
