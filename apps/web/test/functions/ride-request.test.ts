import { describe, expect, it, vi } from 'vitest';
import { rideRequest, type Rider } from '../../supabase/functions/ride-request/handler.ts';
import { HttpError } from '../../supabase/functions/_shared/http.ts';
import { osrmRouter } from '../../supabase/functions/_shared/ride-router.ts';

// Plan CP-05: one call asks for the ride. The world below keeps what each link of the database keeps (the same key
// finds the same row, as pgTAP 238 proves on the real functions) and can lose the answer after any link.
const key = '11111111-1111-4111-8111-111111111111';
const origin = { lat: -23.61, lng: -46.63, label: 'Rua A, 10' };
const destination = { lat: -23.65, lng: -46.64, label: 'Rua B, 20' };
const body = { key, origin, destination, option: 'comum', expected_cents: 2350, notice: '2026-12' };
const line = [[-46.63, -23.61], [-46.64, -23.65]];
const LINKS = ['begin', 'getInput', 'commit', 'choose', 'quote', 'confirm'];

function world(price = 2350, failAfter = '') {
  const routes = new Map<string, { id: string; measured: boolean; option?: string }>();
  const quotes = new Map<string, { id: string; ride?: string }>();
  const rides: string[] = [];
  const calls: string[] = [];
  let pending = failAfter;
  // The link did its work, and then the answer was lost
  const done = <T>(link: string, value: T): T => {
    calls.push(link);
    if (pending === link) {
      pending = '';
      throw new Error('connection lost');
    }
    return value;
  };
  const routeOf = (id: string) => [...routes.values()].find((r) => r.id === id)!;
  const rider: Rider = {
    id: 'passenger',
    begin: vi.fn(async (k: string) => {
      if (!routes.has(k)) routes.set(k, { id: `route-${routes.size + 1}`, measured: false });
      return done('begin', { route: routes.get(k)!.id, origin: 'A', destination: 'B' });
    }),
    choose: vi.fn(async (id: string, option: string) => {
      routeOf(id).option = option;
      done('choose', null);
    }),
    quote: vi.fn(async (k: string) => {
      if (!quotes.has(k)) quotes.set(k, { id: `quote-${quotes.size + 1}` });
      return done('quote', quotes.get(k)!.id);
    }),
    confirm: vi.fn(async (id: string, expected: number) => {
      const quote = [...quotes.values()].find((q) => q.id === id)!;
      if (!quote.ride && price > expected) return done('confirm', { status: 'price_changed', total_cents: price });
      if (!quote.ride) {
        quote.ride = `ride-${rides.length + 1}`;
        rides.push(quote.ride);
      }
      return done('confirm', { status: 'requested', ride_id: quote.ride });
    }),
  };
  return {
    rider, rides, calls, routes,
    deps: {
      cors: {},
      rider: vi.fn(async (): Promise<Rider | null> => rider),
      getInput: vi.fn(async (id: string) =>
        done('getInput', routeOf(id).measured ? { verified: true as const } : { version: 1, coordinates: line as [number, number][] })),
      commit: vi.fn(async (id: string) => {
        routeOf(id).measured = true;
        done('commit', null);
      }),
      routers: [osrmRouter('http://router.test')],
      fetcher: vi.fn<typeof fetch>(async () =>
        Response.json({ code: 'Ok', routes: [{ distance: 2000.4, duration: 700, geometry: { type: 'LineString', coordinates: line } }] })),
    },
  };
}
const send = (deps: ReturnType<typeof world>['deps'], sent: unknown = body) =>
  rideRequest(new Request('https://workeasy.test/ride-request', { method: 'POST', body: JSON.stringify(sent) }), deps);

describe('ride request in one tap (plan CP-05)', () => {
  it('runs the whole chain in order and answers the ride', async () => {
    const w = world();
    const response = await send(w.deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: { status: 'requested', ride_id: 'ride-1' } });
    expect(w.calls).toEqual(LINKS);
    expect(w.rider.begin).toHaveBeenCalledWith(key, origin, destination, '2026-12');
    expect(w.rider.choose).toHaveBeenCalledWith('route-1', 'comum');
  });

  it('the same key again answers the same ride, without measuring again', async () => {
    const w = world();
    await send(w.deps);
    expect(await (await send(w.deps)).json()).toEqual({ ok: true, data: { status: 'requested', ride_id: 'ride-1' } });
    expect(w.rides).toEqual(['ride-1']);
    expect(w.deps.fetcher).toHaveBeenCalledTimes(1);
  });

  it('an answer lost after any link, and a new try, end in one ride', async () => {
    for (const link of LINKS) {
      const w = world(2350, link);
      expect((await send(w.deps)).status).toBe(500);
      expect(await (await send(w.deps)).json()).toEqual({ ok: true, data: { status: 'requested', ride_id: 'ride-1' } });
      expect(w.rides).toEqual(['ride-1']);
      expect(w.routes.size).toBe(1);
    }
  });

  it('a price above the one shown is not accepted; the new one comes back and needs its own tap', async () => {
    const w = world(2600);
    expect(await (await send(w.deps)).json()).toEqual({ ok: true, data: { status: 'price_changed', quote_id: 'quote-1', total_cents: 2600 } });
    expect(w.rides).toEqual([]);
    expect(await (await send(w.deps, { ...body, expected_cents: 2600 })).json()).toEqual({ ok: true, data: { status: 'requested', ride_id: 'ride-1' } });
  });

  it('sends the database no distance, time or price of the client besides the ceiling', async () => {
    const w = world();
    await send(w.deps, { ...body, meters: 1, minutes: 1, fare_cents: 1, origin: { ...origin, price: 1 } });
    expect(w.rider.begin).toHaveBeenCalledWith(key, origin, destination, '2026-12');
    expect(w.rider.quote).toHaveBeenCalledWith(key, { route: 'route-1', origin: 'A', destination: 'B' });
    expect(w.rider.confirm).toHaveBeenCalledWith('quote-1', 2350);
    expect(w.deps.commit).toHaveBeenCalledWith('route-1', 'passenger', 1, { meters: 2000, minutes: 12, geometry: { type: 'LineString', coordinates: line } });
  });

  it('when somebody else has to agree, hands over to the full screen', async () => {
    const w = world();
    w.rider.confirm = vi.fn(async () => ({ status: 'other_screen' }));
    expect(await (await send(w.deps)).json()).toEqual({ ok: true, data: { status: 'other_screen' } });
  });

  it('keeps the code of a refusal and stops there', async () => {
    const w = world();
    w.rider.begin = vi.fn(async () => {
      throw new HttpError(409, 'ride_notice_required', 'O pedido não foi concluído.');
    });
    const response = await send(w.deps);
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('ride_notice_required');
    expect(w.deps.fetcher).toHaveBeenCalledTimes(0);
  });

  it('refuses a visitor and a malformed request before anything', async () => {
    const visitor = world();
    visitor.deps.rider = vi.fn(async () => null);
    expect((await send(visitor.deps)).status).toBe(401);
    for (const wrong of [
      null, {}, { ...body, key: 'x' }, { ...body, origin: { lat: 1, lng: 2 } }, { ...body, destination: { ...destination, lat: 91 } },
      { ...body, option: '' }, { ...body, expected_cents: 0 }, { ...body, expected_cents: 10.5 }, { ...body, expected_cents: '2350' },
    ]) {
      const w = world();
      expect((await send(w.deps, wrong)).status).toBe(400);
      expect(w.calls).toEqual([]);
    }
  });
});
