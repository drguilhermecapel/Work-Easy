import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Coordinate } from '../../supabase/functions/_shared/ride-osrm.ts';
import { osrmRouter } from '../../supabase/functions/_shared/ride-router.ts';
import { liveRoute, type LiveRouteDeps, thin } from '../../supabase/functions/ride-live-route/handler.ts';

// Plan DM-08: the route the driver is following. The limit of one order each 30 seconds is in the database (pgTAP 250).
const LEG = '11111111-2222-4333-8444-555555555555';
const REQUEST = '21111111-2222-4333-8444-555555555555';
const SECRET = 'segredo-ficticio';
const from: Coordinate = [-46.63, -23.62];
const to: Coordinate = [-46.63, -23.61];
const call = (body: unknown = { leg: LEG, request: REQUEST }, secret: string | null = SECRET, method = 'POST') =>
  new Request('https://example.test', {
    method,
    headers: secret ? { Authorization: `Bearer ${secret}` } : {},
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
const deps = (more: Partial<LiveRouteDeps> = {}) => ({
  secret: SECRET,
  claim: vi.fn(async (): Promise<Coordinate[] | null> => [from, to]),
  commit: vi.fn(async () => undefined),
  routers: [osrmRouter('https://osrm.example.test')],
  fetcher: vi.fn<typeof fetch>(async () =>
    Response.json({ code: 'Ok', routes: [{ distance: 1300.4, duration: 312.6, geometry: { type: 'LineString', coordinates: [from, to] } }] }),
  ),
  ...more,
});
afterEach(() => { vi.restoreAllMocks(); });

describe('ride-live-route', () => {
  it('answers only to the credential of the rides, before reading anything', async () => {
    const d = deps();
    for (const secret of [null, 'outro']) expect((await liveRoute(call(undefined, secret), d)).status).toBe(401);
    expect((await liveRoute(call(undefined, null, 'HEAD'), d)).status).toBe(401);
    expect((await liveRoute(call(undefined, SECRET, 'HEAD'), d)).status).toBe(204);
    expect((await liveRoute(call(undefined, SECRET, 'GET'), d)).status).toBe(405);
    expect((await liveRoute(call(undefined, SECRET), { ...d, secret: undefined })).status).toBe(401);
    expect(d.claim).not.toHaveBeenCalled();
  });

  it('measures between the points of the database, and stores the seconds and the line', async () => {
    const d = deps();
    expect(await (await liveRoute(call({ leg: LEG, request: REQUEST, from: [0, 0] }), d)).json()).toEqual({ routed: true });
    expect(d.claim).toHaveBeenCalledWith(LEG, REQUEST);
    expect(d.commit).toHaveBeenCalledWith(LEG, REQUEST, 313, [from, to]);
    const url = String(vi.mocked(d.fetcher).mock.calls[0][0]);
    expect(url).toContain('-46.630000,-23.620000;-46.630000,-23.610000');
    expect(url).not.toContain(LEG);
  });

  it('asks no router for an order already taken, a bad order or without a router', async () => {
    for (const [body, more] of [
      [{ leg: LEG, request: REQUEST }, { claim: vi.fn(async () => null) }], [{}, {}], [null, {}], [{ leg: 'x', request: REQUEST }, {}], [{ leg: LEG, request: REQUEST }, { routers: [] }],
    ] as const) {
      const d = deps(more as Partial<LiveRouteDeps>);
      const response = await liveRoute(call(body), d);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ routed: false });
      expect(d.fetcher).not.toHaveBeenCalled();
      expect(d.commit).not.toHaveBeenCalled();
    }
  });

  it('a router that is down stores nothing, and the log has no place and no ride', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const d = deps({ fetcher: vi.fn<typeof fetch>(async () => new Response('busy', { status: 503 })) });
    expect(await (await liveRoute(call(), d)).json()).toEqual({ routed: false });
    expect(d.commit).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/23\.6|46\.6|1111/);
  });

  it('a long line goes thinner, with both ends', () => {
    const long = Array.from({ length: 5000 }, (_, i): Coordinate => [i / 1000, 0]);
    const short = thin(long);
    expect(short).toHaveLength(1000);
    expect([short[0], short.at(-1)]).toEqual([long[0], long.at(-1)]);
    expect(thin([from, to])).toEqual([from, to]);
  });
});
