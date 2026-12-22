import { describe, expect, it, vi } from 'vitest';
import { rideEstimate, type Gate } from '../../supabase/functions/ride-estimate/handler.ts';
import { errors } from '../../supabase/functions/_shared/http.ts';
import { osrmRouter } from '../../supabase/functions/_shared/ride-router.ts';

// Plan CP-04: two points in; route, price and arrival out. The router is reached only when the database says the
// WorkEasy network serves both points.
const origin = { lat: -23.61, lng: -46.63 };
const destination = { lat: -23.65, lng: -46.64 };
const line = [[-46.63, -23.61], [-46.64, -23.65]];
const priced = {
  market: 'sao-paulo',
  currency: 'BRL',
  options: [{ code: 'comum', label: 'Comum', fare_cents: 1230, available: true, approach_minutes: 5, duration_minutes: 12 }],
};
const request = (body: unknown = { origin, destination }) =>
  new Request('https://workeasy.test/ride-estimate', { method: 'POST', body: JSON.stringify(body) });
function dependencies(user: string | null = 'signed-user') {
  return {
    cors: {},
    authenticate: vi.fn(async () => user),
    visitorKey: vi.fn(async (): Promise<string | null> => 'digest'),
    gate: vi.fn(async (): Promise<Gate> => ({ network: true, origin: 'A', destination: 'B' })),
    options: vi.fn(async () => priced),
    routers: [osrmRouter('http://router.test')],
    fetcher: vi.fn<typeof fetch>(async () =>
      Response.json({ code: 'Ok', routes: [{ distance: 2000.4, duration: 700, geometry: { type: 'LineString', coordinates: line } }] })),
  };
}

describe('ride estimate (plan CP-04)', () => {
  it('answers route, options, currency and market in one call', async () => {
    const deps = dependencies();
    const response = await rideEstimate(request(), deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      data: { network: true, route: { meters: 2000, minutes: 12, geometry: { type: 'LineString', coordinates: line } }, ...priced },
    });
    expect(deps.gate).toHaveBeenCalledWith({ user: 'signed-user' }, origin, destination);
    expect(deps.options).toHaveBeenCalledWith({ user: 'signed-user' }, { origin: 'A', destination: 'B' }, { meters: 2000, minutes: 12 }, origin);
    expect(deps.visitorKey).toHaveBeenCalledTimes(0);
  });

  it('without a network, or outside the areas, reaches no router', async () => {
    const deps = dependencies();
    deps.gate = vi.fn(async (): Promise<Gate> => ({ network: false }));
    const response = await rideEstimate(request(), deps);
    expect(await response.json()).toEqual({ ok: true, data: { network: false } });
    expect(deps.fetcher).toHaveBeenCalledTimes(0);
    expect(deps.options).toHaveBeenCalledTimes(0);
  });

  it('without a router configured says there is no network, not an error', async () => {
    const deps = { ...dependencies(), routers: [] };
    const response = await rideEstimate(request(), deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: { network: false } });
    expect(deps.gate).toHaveBeenCalledTimes(0);
  });

  it('knows a visitor only by the digest, and sends the router nothing but the two points', async () => {
    const deps = dependencies(null);
    expect((await rideEstimate(request({ origin: { ...origin, label: 'Casa' }, destination, price: 1 }), deps)).status).toBe(200);
    expect(deps.gate).toHaveBeenCalledWith({ key: 'digest' }, origin, destination);
    const sent = JSON.stringify(deps.fetcher.mock.calls);
    expect(sent).not.toContain('Casa');
    expect(sent).not.toContain('digest');
  });

  it('refuses a visitor while the switch is off, one without a digest, and one over the limit', async () => {
    const off = dependencies(null);
    off.gate = vi.fn(async (): Promise<Gate> => { throw errors.unauthorized(); });
    expect((await rideEstimate(request(), off)).status).toBe(401);
    const unknown = dependencies(null);
    unknown.visitorKey = vi.fn(async () => null);
    expect((await rideEstimate(request(), unknown)).status).toBe(401);
    const many = dependencies(null);
    many.gate = vi.fn(async (): Promise<Gate> => { throw errors.tooMany('rate_limited', 'Muitas consultas de preço hoje.'); });
    expect((await rideEstimate(request(), many)).status).toBe(429);
    for (const deps of [off, unknown, many]) expect(deps.fetcher).toHaveBeenCalledTimes(0);
  });

  it('refuses points that are missing or outside the world', async () => {
    for (const body of [null, {}, { origin }, { origin, destination: { lat: '1', lng: 2 } }, { origin: { lat: 91, lng: 0 }, destination }]) {
      const deps = dependencies();
      expect((await rideEstimate(request(body), deps)).status).toBe(400);
      expect(deps.gate).toHaveBeenCalledTimes(0);
    }
  });

  it('passes on "no road between the points" and gives no price', async () => {
    const deps = dependencies();
    deps.fetcher = vi.fn<typeof fetch>(async () => Response.json({ code: 'NoRoute', routes: [] }));
    const response = await rideEstimate(request(), deps);
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('route_unavailable');
    expect(deps.options).toHaveBeenCalledTimes(0);
  });
});
