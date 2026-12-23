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
    report: vi.fn(),
    areas: vi.fn(async (points: unknown[]) => points.map((_, index) => (index === 0 ? 'Bela Vista' : null))),
    fetcher: vi.fn<typeof fetch>(async () => Response.json({ type: 'FeatureCollection', features })),
  };
}
const asked = (deps: ReturnType<typeof dependencies>) => new URL(String(deps.fetcher.mock.calls[0][0]));

describe('Geoapify on explicit passenger requests', () => {
  const key = 'synthetic-credential';
  const street = feature({
    street: 'Avenida Aratãs', city: 'São Paulo', suburb: 'Moema', country: 'Brasil',
    result_type: 'street', place_id: 'opaque-provider-id',
  });
  const address = feature({
    name: 'Avenida Aratãs', street: 'Avenida Aratãs', housenumber: '123', city: 'São Paulo', result_type: 'building',
    datasource: { raw: { osm_type: 'way', osm_id: '31415' } },
  });
  const input = { provider: 'geoapify', q: '  Avenida  Aratãs ' };

  it('uses the fixed URL, preserves accents and distinguishes an approximate street from an address', async () => {
    const deps = {
      ...dependencies([street, address, street, feature({ name: 'Invalid' }, 181)]),
      geoapifyApiKey: key, geocoderBase: 'https://different.invalid',
    };
    const response = await rideGeocode(request({ ...input, apiKey: 'client-key', url: 'https://other.invalid' },
      { Authorization: 'Bearer private', Cookie: 'private' }), deps);
    expect(response.status).toBe(200);
    const url = asked(deps);
    expect(url.origin + url.pathname).toBe('https://api.geoapify.com/v1/geocode/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      apiKey: key, text: 'Avenida Aratãs', limit: '8', lang: 'pt', bias: 'countrycode:br', format: 'geojson',
    });
    const init = deps.fetcher.mock.calls[0][1];
    expect([...new Headers(init?.headers).keys()].sort()).toEqual(['accept', 'user-agent']);
    expect(init?.redirect).toBe('error');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(deps.gate).toHaveBeenCalledWith('signed-user');
    const data = (await response.json()).data;
    expect(data.places).toEqual([
      { label: 'Avenida Aratãs', context: 'Moema, São Paulo, Brasil', lat: -23.5614, lng: -46.6566, osm_type: 'unknown', osm_id: 0,
        area: 'Bela Vista', source: 'geoapify', approximate: true },
      { label: 'Avenida Aratãs, 123', context: 'São Paulo', lat: -23.5614, lng: -46.6566, osm_type: 'way', osm_id: 31415,
        area: null, source: 'geoapify', approximate: false },
    ]);
    expect(deps.report).not.toHaveBeenCalled();
  });

  it('biases by rounded longitude and latitude and keeps specific named POIs distinct from city centroids', async () => {
    const deps = { ...dependencies([
      feature({ name: 'MASP', result_type: 'amenity', street: 'Avenida Paulista' }),
      feature({ address_line1: 'São Paulo', address_line2: 'Brasil', result_type: 'city' }),
    ]), geoapifyApiKey: key };
    const response = await rideGeocode(request({ ...input, near: { lat: -23.561456, lng: -46.656664 } }), deps);
    const url = asked(deps);
    expect(url.searchParams.get('bias')).toBe('proximity:-46.66,-23.56');
    expect(url.searchParams.has('filter')).toBe(false);
    expect(url.searchParams.has('lat')).toBe(false);
    expect(url.searchParams.has('lon')).toBe(false);
    const { data } = await response.json();
    expect(data.places[0].approximate).toBe(false);
    expect(data.places[1].label).toBe('São Paulo');
    expect(data.places[1].approximate).toBe(true);
  });

  it('sends an explicit reverse request to Geoapify and returns at most one result', async () => {
    const deps = { ...dependencies([address, street]), geoapifyApiKey: key };
    const response = await rideGeocode(request({ provider: 'geoapify', point: { lat: -23.56145, lng: -46.6566642 } }), deps);
    const url = asked(deps);
    expect(url.origin + url.pathname).toBe('https://api.geoapify.com/v1/geocode/reverse');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      apiKey: key, lat: '-23.561450', lon: '-46.656664', lang: 'pt', limit: '1', format: 'geojson',
    });
    const { data } = await response.json();
    expect(data.places).toHaveLength(1);
    expect(data.places[0].source).toBe('geoapify');
  });

  it('keeps a valid empty response, serves legacy clients via Photon alone and never contacts a provider for coverage', async () => {
    const deps = { ...dependencies([]), geoapifyApiKey: key };
    expect(await (await rideGeocode(request(input), deps)).json()).toEqual({ ok: true, data: { places: [] } });
    expect(deps.fetcher).toHaveBeenCalledTimes(1);
    const legacy = { ...dependencies(), geoapifyApiKey: key };
    await rideGeocode(request({ q: input.q }), legacy);
    expect(asked(legacy).origin).toBe('https://photon.komoot.io');
    expect(asked(legacy).href).not.toContain(key);
    const coverage = dependencies();
    const response = await rideGeocode(request({ provider: 'geoapify', area_points: [{ lat: 0, lng: 0 }] }), coverage);
    expect(response.status).toBe(200);
    expect(coverage.fetcher).not.toHaveBeenCalled();
  });

  it('requires authentication, valid inputs and gate approval before sending any data', async () => {
    const deps = { ...dependencies(), geoapifyApiKey: key };
    expect((await rideGeocode(request(input), { ...deps, authenticate: async () => null })).status).toBe(401);
    for (const body of [{ ...input, provider: 'unknown' }, { ...input, provider: null }, { ...input, q: 'ab' },
      { ...input, near: { lat: 91, lng: 0 } }, { ...input, point: { lat: 1, lng: 2 } }])
      expect((await rideGeocode(request(body), deps)).status).toBe(400);
    expect(deps.gate).not.toHaveBeenCalled();
    const denied = await rideGeocode(request(input), { ...deps, gate: async () => {
      throw new HttpError(429, 'rate_limited', 'Muitas buscas.');
    } });
    expect((await denied.json()).error.code).toBe('rate_limited');
    expect(deps.fetcher).not.toHaveBeenCalled();
  });

  it('fails closed with no server key, even if the client supplies one', async () => {
    const deps = dependencies();
    const result = await rideGeocode(request({ ...input, apiKey: 'client-key' }), deps);
    expect(result.status).toBe(503);
    expect((await result.json()).error.code).toBe('provider_unavailable');
    expect(deps.fetcher).not.toHaveBeenCalled();
    expect(deps.report.mock.calls).toEqual([[{ provider: 'geoapify', reason: 'configuration' }]]);
  });

  it('counts the question and its result, never the text', async () => {
    const used = vi.fn();
    const deps = { ...dependencies(), geoapifyApiKey: key, used };
    await rideGeocode(request(input), deps);
    await rideGeocode(request(input), { ...deps, fetcher: async () => new Response('', { status: 429 }) });
    await rideGeocode(request(input), { ...deps, geoapifyApiKey: undefined });
    expect(used.mock.calls).toEqual([['geoapify', 'geocode', true], ['geoapify', 'geocode', false]]);
  });

  it('classifies provider failures without exposing URLs, secrets or text and never tries Photon', async () => {
    const secret = key + ' Avenida Aratãs';
    const failures: [typeof fetch, number, string, { reason: string; status?: number }][] = [
      [async () => new Response(secret, { status: 403 }), 503, 'provider_unavailable', { reason: 'http', status: 403 }],
      [async () => new Response(secret, { status: 429 }), 429, 'provider_rate_limited', { reason: 'http', status: 429 }],
      [async () => new Response(secret, { status: 504 }), 504, 'provider_timeout', { reason: 'http', status: 504 }],
      [async () => { throw new DOMException(secret, 'TimeoutError'); }, 504, 'provider_timeout', { reason: 'timeout' }],
      [async () => { throw new TypeError(secret); }, 503, 'provider_unavailable', { reason: 'network' }],
      [async () => new Response(secret), 503, 'provider_unavailable', { reason: 'invalid_json' }],
      [async () => Response.json({ message: secret }), 503, 'provider_unavailable', { reason: 'invalid_response' }],
    ];
    for (const [fail, status, code, diagnostic] of failures) {
      const deps = { ...dependencies(), geoapifyApiKey: key, fetcher: vi.fn(fail) };
      const response = await rideGeocode(request(input), deps);
      const body = await response.json();
      expect(response.status).toBe(status);
      expect(body.error.code).toBe(code);
      expect(JSON.stringify(body)).not.toMatch(/synthetic-credential|Aratãs|https:/);
      expect(deps.report.mock.calls).toEqual([[{ provider: 'geoapify', ...diagnostic }]]);
      expect(deps.fetcher).toHaveBeenCalledTimes(1);
      expect(asked(deps).hostname).toBe('api.geoapify.com');
    }
  });
});

describe('busca de endereços (ride-geocode)', () => {
  it('searches any address through the default geocoder and answers label, context, point and served area', async () => {
    const deps = dependencies();
    const response = await rideGeocode(request({ q: '  avenida paulista 1000 ' }), deps);
    expect(response.status).toBe(200);
    const url = asked(deps);
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/api');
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

  it('checks coverage of selected pins without passing their coordinates to the geocoder', async () => {
    const deps = dependencies();
    const origin = { lat: -23.5614, lng: -46.6566 };
    const destination = { lat: 48.8584, lng: 2.2945 };
    const response = await rideGeocode(request({ area_points: [{ ...origin, label: 'A' }, destination] }), deps);
    expect(await response.json()).toEqual({ ok: true, data: { areas: ['Bela Vista', null] } });
    expect(deps.gate).toHaveBeenCalledWith('signed-user');
    expect(deps.areas).toHaveBeenCalledWith([origin, destination]);
    const single = await rideGeocode(request({ area_points: [origin] }), deps);
    expect(await single.json()).toEqual({ ok: true, data: { areas: ['Bela Vista'] } });
    expect(deps.fetcher).not.toHaveBeenCalled();
    expect(deps.report).not.toHaveBeenCalled();
  });

  it('authenticates and limits coverage requests, and rejects invalid points and mixed operations', async () => {
    const deps = dependencies();
    const point = { lat: 0, lng: 0 };
    const valid = { area_points: [point] };
    expect((await rideGeocode(request(valid), { ...deps, authenticate: async () => null })).status).toBe(401);
    for (const body of [
      { area_points: point }, { area_points: [] }, { area_points: [point, point, point] },
      { area_points: [point, { lat: 0, lng: -181 }] }, { area_points: [null] },
      { ...valid, q: 'paulista' }, { ...valid, near: point }, { ...valid, point },
    ]) expect((await rideGeocode(request(body), deps)).status).toBe(400);
    expect(deps.gate).not.toHaveBeenCalled();
    const denied = { ...deps, gate: async () => { throw new HttpError(429, 'rate_limited', 'Muitas consultas.'); } };
    expect((await rideGeocode(request(valid), denied)).status).toBe(429);
    expect(deps.areas).not.toHaveBeenCalled();
    expect(deps.fetcher).not.toHaveBeenCalled();
  });

  it('keeps search results on a coverage error and distinguishes this from a pin outside coverage', async () => {
    const deps = { ...dependencies([paulista]), areas: vi.fn(async () => { throw new Error('down'); }) };
    expect((await (await rideGeocode(request({ q: 'paulista' }), deps)).json()).data.places[0].area).toBeNull();
    const input = { area_points: [{ lat: 1, lng: 1 }] };
    expect((await rideGeocode(request(input), deps)).status).toBe(503);
    expect((await rideGeocode(request(input), { ...deps, areas: async () => [] })).status).toBe(503);
    expect(deps.report).toHaveBeenCalledWith({ reason: 'areas' });
    const outside = await rideGeocode(request(input), { ...deps, areas: async () => [null] });
    expect(await outside.json()).toEqual({ ok: true, data: { areas: [null] } });
    expect(deps.fetcher).toHaveBeenCalledTimes(1);
  });

  it('reports only failure categories and HTTP status, never the original message, query or coordinates', async () => {
    const failures: [typeof fetch, { reason: string; status?: number }][] = [
      [async () => new Response('secret body', { status: 429 }), { reason: 'http', status: 429 }],
      [async () => { throw new TypeError('secret URL'); }, { reason: 'network' }],
      [async () => { throw new DOMException('secret query', 'TimeoutError'); }, { reason: 'timeout' }],
      [async () => new Response('secret invalid JSON'), { reason: 'invalid_json' }],
      [async () => Response.json({ features: 'secret' }), { reason: 'invalid_response' }],
    ];
    for (const [fail, expected] of failures) {
      const deps = { ...dependencies(), fetcher: vi.fn(fail) };
      const response = await rideGeocode(request({ q: 'secret', near: { lat: 1, lng: 2 } }), deps);
      expect(response.status).toBe(502);
      const result = await response.json();
      expect(result.error.code).toBe('upstream_error');
      expect(JSON.stringify(result)).not.toContain('secret');
      expect(deps.report.mock.calls).toEqual([[expected]]);
      expect(deps.fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it('uses a configured https geocoder and refuses one that is not https or carries a credential', async () => {
    for (const suffix of ['/', '/api', '/api/']) {
      const deps = { ...dependencies(), geocoderBase: 'https://geo.exemplo.invalid/photon' + suffix };
      await rideGeocode(request({ q: 'paulista' }), deps);
      expect(asked(deps).href.startsWith('https://geo.exemplo.invalid/photon/api?')).toBe(true);
      const reverse = { ...dependencies(), geocoderBase: deps.geocoderBase };
      await rideGeocode(request({ point: { lat: 1, lng: 2 } }), reverse);
      expect(asked(reverse).pathname).toBe('/photon/reverse');
    }
    for (const geocoderBase of ['http://geo.exemplo.invalid', 'https://user:pass@geo.exemplo.invalid', 'nada']) {
      const bad = { ...dependencies(), geocoderBase };
      expect((await rideGeocode(request({ q: 'paulista' }), bad)).status).toBe(502);
      expect(bad.fetcher).not.toHaveBeenCalled();
      expect(bad.report.mock.calls).toEqual([[{ reason: 'configuration' }]]);
    }
  });
});

describe('visitor search and the reverse switch (plan CP-02)', () => {
  const visitor = () => ({ ...dependencies(), authenticate: vi.fn(async () => null) });

  it('refuses a visitor while the public gate is not wired', async () => {
    const deps = visitor();
    const response = await rideGeocode(request({ q: 'Avenida Paulista' }), deps);
    expect(response.status).toBe(401);
    expect(deps.fetcher).not.toHaveBeenCalled();
  });

  it('lets a visitor search by text through the public gate, without the account gate', async () => {
    const publicGate = vi.fn(async () => 'ok' as const);
    const deps = { ...visitor(), publicGate };
    const response = await rideGeocode(request({ q: 'Avenida Paulista' }), deps);
    expect(response.status).toBe(200);
    expect(publicGate).toHaveBeenCalledTimes(1);
    expect(deps.gate).not.toHaveBeenCalled();
    expect((await response.json()).data.places.length).toBeGreaterThan(0);
  });

  it('answers an empty list marked capped when the daily ceiling is reached, asking no provider', async () => {
    const deps = { ...visitor(), publicGate: vi.fn(async () => 'capped' as const) };
    const response = await rideGeocode(request({ q: 'Avenida Paulista' }), deps);
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ places: [], capped: true });
    expect(deps.fetcher).not.toHaveBeenCalled();
  });

  it('keeps a point and a coverage check for accounts only', async () => {
    for (const body of [{ point: { lat: -23.56, lng: -46.65 } }, { area_points: [{ lat: -23.56, lng: -46.65 }] }]) {
      const deps = { ...visitor(), publicGate: vi.fn(async () => 'ok' as const) };
      const response = await rideGeocode(request(body), deps);
      expect(response.status).toBe(401);
      expect(deps.publicGate).not.toHaveBeenCalled();
      expect(deps.fetcher).not.toHaveBeenCalled();
    }
  });

  it('passes on the error of the public gate (rate limit) without asking the provider', async () => {
    const deps = { ...visitor(), publicGate: vi.fn(async () => { throw new HttpError(429, 'rate_limited', 'Muitas buscas.'); }) };
    const response = await rideGeocode(request({ q: 'Avenida Paulista' }), deps);
    expect(response.status).toBe(429);
    expect(deps.fetcher).not.toHaveBeenCalled();
  });

  it('refuses a point while the reverse switch is off, and answers it when on', async () => {
    const off = { ...dependencies(), reverseAllowed: vi.fn(async () => false) };
    const refused = await rideGeocode(request({ point: { lat: -23.56, lng: -46.65 } }), off);
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.code).toBe('ride_feature_disabled');
    expect(off.fetcher).not.toHaveBeenCalled();
    const on = { ...dependencies(), reverseAllowed: vi.fn(async () => true) };
    expect((await rideGeocode(request({ point: { lat: -23.56, lng: -46.65 } }), on)).status).toBe(200);
    const text = { ...dependencies(), reverseAllowed: vi.fn(async () => false) };
    expect((await rideGeocode(request({ q: 'Avenida Paulista' }), text)).status).toBe(200);
    expect(text.reverseAllowed).not.toHaveBeenCalled();
  });
});
