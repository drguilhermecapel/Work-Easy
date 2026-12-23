import { describe, expect, it, vi } from 'vitest';
import { routeMeasure } from '../../supabase/functions/ride-route-measure/handler.ts';
import type { Coordinate } from '../../supabase/functions/_shared/ride-osrm.ts';
import {
  measureWithRouters,
  openRouteServiceRouter,
  osrmRouter,
  reachWithRouters,
  routersFromEnv,
} from '../../supabase/functions/_shared/ride-router.ts';

// Plan EN-02: hosted router first, the operator's OSRM as reserve, one interface.
const coordinates: Coordinate[] = [
  [-46.6367045, -23.6206567],
  [-46.6355272, -23.6179524],
];
const orsAnswer = () =>
  Response.json({
    type: 'FeatureCollection',
    features: [{ properties: { summary: { distance: 1234.4, duration: 301 } }, geometry: { type: 'LineString', coordinates } }],
  });
const osrmAnswer = () =>
  Response.json({ code: 'Ok', routes: [{ distance: 1300, duration: 320, geometry: { type: 'LineString', coordinates } }] });

describe('openrouteservice', () => {
  it('posts the points with the key in the header and returns meters, minutes and the line', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => orsAnswer());
    const result = await openRouteServiceRouter('ors-key').measure(coordinates, fetcher);
    expect(result).toEqual({ meters: 1234, minutes: 6, seconds: 301, geometry: { type: 'LineString', coordinates } });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe('https://api.openrouteservice.org/v2/directions/driving-car/geojson');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Authorization).toBe('ors-key');
    expect(JSON.parse(String(init?.body)).coordinates).toEqual([
      [-46.636705, -23.620657],
      [-46.635527, -23.617952],
    ]);
  });

  it('says "no coverage" when there is no road near a point, and refuses an absurd answer', async () => {
    await expect(
      openRouteServiceRouter('k').measure(coordinates, async () => new Response('{}', { status: 404 })),
    ).rejects.toMatchObject({ status: 409, code: 'route_unavailable' });
    await expect(
      openRouteServiceRouter('k').measure(coordinates, async () =>
        Response.json({ features: [{ properties: { summary: { distance: 900000, duration: 10 } }, geometry: { type: 'LineString', coordinates } }] }),
      ),
    ).rejects.toMatchObject({ code: 'route_unavailable' });
  });

  it('refuses a non-https base and bad points before any request', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(openRouteServiceRouter('k', 'http://plain.test').measure(coordinates, fetcher)).rejects.toMatchObject({ status: 502 });
    await expect(openRouteServiceRouter('k').measure([coordinates[0]], fetcher)).rejects.toMatchObject({ status: 400 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('ordem e reserva', () => {
  it('reads the routers from the environment: hosted first, OSRM as reserve', () => {
    expect(routersFromEnv(() => undefined)).toEqual([]);
    const env: Record<string, string> = { ORS_API_KEY: 'k', OSRM_URL: 'http://osrm.test' };
    expect(routersFromEnv(name => env[name]).map(r => r.name)).toEqual(['openrouteservice', 'osrm']);
    expect(routersFromEnv(name => (name === 'OSRM_URL' ? 'http://osrm.test' : undefined)).map(r => r.name)).toEqual(['osrm']);
  });

  it('moves to the reserve when the hosted router is down', async () => {
    const fetcher = vi.fn<typeof fetch>(async url =>
      String(url).includes('openrouteservice') ? new Response('busy', { status: 503 }) : osrmAnswer(),
    );
    const result = await measureWithRouters([openRouteServiceRouter('k'), osrmRouter('http://osrm.test')], coordinates, fetcher);
    expect(result).toMatchObject({ router: 'osrm', meters: 1300, minutes: 6 });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('stops at "no road": the reserve is for outages, not for a different answer', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response('{}', { status: 404 }));
    await expect(
      measureWithRouters([openRouteServiceRouter('k'), osrmRouter('http://osrm.test')], coordinates, fetcher),
    ).rejects.toMatchObject({ code: 'route_unavailable' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('without any router, asks for assisted measurement', async () => {
    await expect(measureWithRouters([], coordinates, vi.fn())).rejects.toMatchObject({ code: 'route_unavailable' });
  });

  it('the measuring function commits what the first working router measured', async () => {
    const commit = vi.fn(async () => {});
    const response = await routeMeasure(
      new Request('https://workeasy.test/ride-route-measure', {
        method: 'POST',
        body: JSON.stringify({ route_id: '4fe27344-900f-4d19-88a3-c8719d772942' }),
      }),
      {
        cors: {},
        routers: [openRouteServiceRouter('k'), osrmRouter('http://osrm.test')],
        authenticate: async () => 'signed-user',
        getInput: async () => ({ version: 2, coordinates }),
        commit,
        fetcher: async () => orsAnswer(),
      },
    );
    expect(response.status).toBe(200);
    expect(commit).toHaveBeenCalledWith('4fe27344-900f-4d19-88a3-c8719d772942', 'signed-user', 2, {
      meters: 1234,
      minutes: 6,
      geometry: { type: 'LineString', coordinates },
    });
  });
});

// Plan DM-07: how long each driver takes to one pickup, in one call
describe('matriz dos motoristas', () => {
  const drivers: Coordinate[] = [[-46.63, -23.611], [-46.631, -23.612], [-46.632, -23.614]];
  const pickup: Coordinate = [-46.63, -23.61];
  const table = { durations: [[90.4], [null], [30]], distances: [[812.6], [null], [240]] };
  const read = [{ seconds: 90, meters: 813 }, null, { seconds: 30, meters: 240 }];
  const both = [openRouteServiceRouter('ors-key'), osrmRouter('http://osrm.test')];

  it('openrouteservice: one question, in the order of the drivers', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(table));
    expect(await openRouteServiceRouter('ors-key').matrix(drivers, pickup, fetcher)).toEqual(read);
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe('https://api.openrouteservice.org/v2/matrix/driving-car');
    expect(JSON.parse(String(init?.body))).toEqual({
      locations: [...drivers, pickup], sources: ['0', '1', '2'], destinations: ['3'], metrics: ['duration', 'distance'], units: 'm',
    });
  });

  it('OSRM: the same answer from its own table', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ code: 'Ok', ...table }));
    expect(await osrmRouter('http://osrm.test').matrix(drivers, pickup, fetcher)).toEqual(read);
    const url = new URL(String(fetcher.mock.calls[0][0]));
    expect(url.pathname).toMatch(/^\/table\/v1\/driving\/-46\.630000,-23\.611000;/);
    expect(Object.fromEntries(url.searchParams)).toEqual({ sources: '0;1;2', destinations: '3', annotations: 'duration,distance' });
  });

  it('refuses an answer out of shape and asks the reserve, counting both', async () => {
    for (const bad of [{}, { ...table, durations: [[1], [2]] }, { ...table, durations: [[-1], [2], [3]] }, { ...table, distances: [[1, 2], [3], [4]] }, { ...table, durations: [['9'], [2], [3]] }]) {
      const used = vi.fn();
      const fetcher = vi.fn<typeof fetch>(async (url) => Response.json(String(url).includes('openrouteservice') ? bad : { code: 'Ok', ...table }));
      expect(await reachWithRouters(both, drivers, pickup, fetcher, used)).toEqual(read);
      expect(used.mock.calls).toEqual([['openrouteservice', 'matrix', false], ['osrm', 'matrix', true]]);
    }
  });

  it('asks nothing with more than 8 drivers', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const used = vi.fn();
    await expect(reachWithRouters(both, Array.from({ length: 9 }, () => pickup), pickup, fetcher, used)).rejects.toMatchObject({ status: 400 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(used).not.toHaveBeenCalled();
  });
});

describe('contagem por provedor', () => {
  it('a timeout goes to the reserve and is counted as a failure; "no road" is an answer', async () => {
    const used = vi.fn();
    const both = [openRouteServiceRouter('k'), osrmRouter('http://osrm.test')];
    await measureWithRouters(both, coordinates, async (url) => {
      if (String(url).includes('openrouteservice')) throw new DOMException('late', 'TimeoutError');
      return osrmAnswer();
    }, used);
    expect(used.mock.calls).toEqual([['openrouteservice', 'route', false], ['osrm', 'route', true]]);
    const other = vi.fn();
    await expect(measureWithRouters(both, coordinates, async () => new Response('{}', { status: 404 }), other)).rejects.toMatchObject({ code: 'route_unavailable' });
    expect(other.mock.calls).toEqual([['openrouteservice', 'route', true]]);
  });
});
