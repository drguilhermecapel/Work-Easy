import { describe, expect, it, vi } from 'vitest';
import { routeMeasure } from '../../supabase/functions/ride-route-measure/handler.ts';
import { osrmRouter } from '../../supabase/functions/_shared/ride-router.ts';
import { type Coordinate } from '../../supabase/functions/_shared/ride-osrm.ts';

const id = '4fe27344-900f-4d19-88a3-c8719d772942';
const coordinates: Coordinate[] = [
  [-46.6367045, -23.6206567],
  [-46.6355272, -23.6179524],
];
const request = () =>
  new Request('https://workeasy.test/ride-route-measure', {
    method: 'POST',
    body: JSON.stringify({ route_id: id, meters: 1 }),
  });
function dependencies() {
  return {
    cors: {},
    osrmBase: 'http://router.test',
    authenticate: vi.fn(async () => 'signed-user'),
    getInput: vi.fn(async () => ({ version: 4, coordinates })),
    commit: vi.fn(async () => {}),
    fetcher: vi.fn<typeof fetch>(async () =>
      Response.json({
        code: 'Ok',
        routes: [
          {
            distance: 400.6,
            duration: 78.9,
            geometry: { type: 'LineString', coordinates },
          },
        ],
      }),
    ),
  };
}
describe('roteamento por vias', () => {
  it('uses only server coordinates and rounds road distance and minutes before committing', async () => {
    const deps = dependencies();
    const response = await routeMeasure(request(), deps);
    expect(response.status).toBe(200);
    expect(String(deps.fetcher.mock.calls[0][0])).toContain(
      '/route/v1/driving/-46.636705,-23.620657;-46.635527,-23.617952',
    );
    expect(deps.commit).toHaveBeenCalledWith(id, 'signed-user', 4, {
      meters: 401,
      minutes: 2,
      geometry: { type: 'LineString', coordinates },
    });
    expect(await response.json()).toEqual({ ok: true, data: { verified: true } });
  });
  it('keeps human measurement available when OSRM cannot route the pair', async () => {
    const deps = dependencies();
    deps.fetcher = vi.fn<typeof fetch>(async () => Response.json({ code: 'NoRoute', routes: [] }));
    expect((await routeMeasure(request(), deps)).status).toBe(409);
    expect(deps.commit).not.toHaveBeenCalled();
  });
  it('rejects unauthenticated attempts before touching either location or router', async () => {
    const deps = dependencies();
    expect((await routeMeasure(request(), { ...deps, authenticate: async () => null })).status).toBe(401);
    expect(deps.getInput).not.toHaveBeenCalled();
    expect(deps.fetcher).not.toHaveBeenCalled();
  });
  it('replays a completed measurement without another route lookup', async () => {
    const deps = dependencies();
    expect(
      (await routeMeasure(request(), { ...deps, getInput: async () => ({ verified: true }) })).status,
    ).toBe(200);
    expect(deps.fetcher).not.toHaveBeenCalled();
  });
});

// Plan DM-07: the drivers near are ordered while the route is measured, and never hold the ride
describe('ordem dos motoristas pelo caminho', () => {
  const road = { code: 'Ok', routes: [{ distance: 400, duration: 78, geometry: { type: 'LineString', coordinates } }] };
  const rows = { code: 'Ok', durations: [[60], [30]], distances: [[500], [300]] };
  const world = (table: () => Response) => ({
    ...dependencies(),
    rankInput: vi.fn(async () => ({ request: 'pergunta', pickup: coordinates[0], drivers: [coordinates[1], coordinates[0]] })),
    rankCommit: vi.fn(async () => {}),
    fetcher: vi.fn<typeof fetch>(async (url) => (String(url).includes('/table/') ? table() : Response.json(road))),
  });

  it('keeps the time of each one, also for a route measured before', async () => {
    const deps = world(() => Response.json(rows));
    expect((await routeMeasure(request(), deps)).status).toBe(200);
    expect(deps.rankCommit).toHaveBeenCalledWith(id, 'pergunta', [{ seconds: 60, meters: 500 }, { seconds: 30, meters: 300 }]);
    await routeMeasure(request(), { ...deps, getInput: async () => ({ verified: true }) });
    expect(deps.rankCommit).toHaveBeenCalledTimes(2);
    expect(deps.commit).toHaveBeenCalledTimes(1);
  });

  it('goes on without the order when the matrix or the database fails', async () => {
    const log = vi.spyOn(console, 'error');
    const down = world(() => new Response('busy', { status: 503 }));
    expect((await routeMeasure(request(), down)).status).toBe(200);
    expect(down.rankCommit).not.toHaveBeenCalled();
    const lost = { ...world(() => Response.json(rows)), rankInput: vi.fn(async () => { throw new Error('lat -23.6'); }) };
    expect((await routeMeasure(request(), lost)).status).toBe(200);
    expect(JSON.stringify(log.mock.calls)).not.toContain('23.6');
    log.mockRestore();
  });

  it('asks nothing when the person may not measure the route', async () => {
    const deps = { ...world(() => Response.json(rows)), getInput: async () => { throw new Error('not_allowed'); } };
    const log = vi.spyOn(console, 'error');
    expect((await routeMeasure(request(), deps)).status).toBe(500);
    log.mockRestore();
    expect(deps.rankInput).not.toHaveBeenCalled();
    expect(deps.fetcher).not.toHaveBeenCalled();
  });
});

describe('praça com despacho por posição', () => {
  const near = async () => ({ version: 4, coordinates, proximity: true });
  it('without any router working, says to try again and never offers a measurement by hand', async () => {
    const down = async () => new Response('busy', { status: 503 });
    for (const routers of [[], [osrmRouter('http://router.test')]]) {
      const response = await routeMeasure(request(), { ...dependencies(), routers, getInput: near, fetcher: down });
      const { error } = await response.json();
      expect([response.status, error.code]).toEqual([503, 'upstream_error']);
      expect(error.message).toContain('Tente de novo');
      expect(error.message).not.toMatch(/assistida/);
    }
  });
  it('still says when there is no road between the points', async () => {
    const fetcher = async () => Response.json({ code: 'NoRoute', routes: [] });
    const response = await routeMeasure(request(), { ...dependencies(), getInput: near, fetcher });
    expect((await response.json()).error.code).toBe('route_unavailable');
  });
});
