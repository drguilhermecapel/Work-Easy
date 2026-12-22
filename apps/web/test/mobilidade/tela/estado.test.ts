import { describe, expect, it } from 'vitest';
import { rideScreenState, type RideScreenDashboard } from '../../../pages/mobilidade/rideScreenState';

// Plan CP-01: the single ride screen reads its state only from what the server said.
const base: RideScreenDashboard = { enabled: false, quote_enabled: false, external_direct: false, rides: [] };
const leg = (status: string) => ({ status, legs: [] }) as never;
const ride = (passenger: string, status: string) => ({ passenger_id: passenger, legs: [leg(status)] }) as never;
const run = (dashboard: Partial<RideScreenDashboard> | null, extra: { guest?: boolean; offlineDemo?: boolean } = {}) =>
  rideScreenState({ guest: false, offlineDemo: false, userId: 'eu', ...extra, dashboard: dashboard && { ...base, ...dashboard } });

describe('single ride screen state (plan CP-01)', () => {
  it('without a backend shows the demonstration, whatever else is known', () => {
    expect(run(null, { offlineDemo: true })).toBe('demo');
    expect(run(null, { offlineDemo: true, guest: true })).toBe('demo');
  });

  it('a visitor chooses the points before any reading', () => {
    expect(run(null, { guest: true })).toBe('visitante');
  });

  it('waits for the dashboard of a signed-in person', () => {
    expect(run(null)).toBeNull();
  });

  it('covers every combination of network, other apps and a ride under way', () => {
    const cases: Array<[Partial<RideScreenDashboard>, string]> = [];
    for (const enabled of [false, true]) for (const quote of [false, true]) for (const direct of [false, true, undefined]) for (const riding of [false, true]) {
      const expected = riding ? 'em_viagem' : enabled && quote ? 'com_rede' : direct === true ? 'outros_apps' : 'sem_rede';
      cases.push([{ enabled, quote_enabled: quote, external_direct: direct, rides: riding ? [ride('eu', 'accepted')] : [] }, expected]);
    }
    expect(cases).toHaveLength(24);
    for (const [dashboard, expected] of cases) expect(run(dashboard)).toBe(expected);
  });

  it('a price waiting for an answer keeps the page that shows it, until it expires (plan CP-04)', () => {
    const quote = (extra: object) => ({ id: 'q', booking_id: null, status: 'awaiting_consent', expires_at: '2099-01-01T00:00:00Z', legs: [], ...extra }) as never;
    const open = { enabled: true, quote_enabled: true };
    expect(run({ ...open, quotes: [quote({})] })).toBe('com_pedido');
    expect(run({ ...open, quotes: [quote({ expires_at: '2020-01-01T00:00:00Z' })] })).toBe('com_rede');
    expect(run({ ...open, quotes: [quote({ status: 'superseded' })] })).toBe('com_rede');
    expect(run({ ...open, quotes: [quote({ booking_id: 'b' })] })).toBe('com_rede');
  });

  it('an immediate ride of the passenger alone, without a driver, is a search (plan CP-06)', () => {
    const search = (extra: object = {}, own: object = {}) => ({ passenger_id: 'eu', booking_id: null, scheduled_at: null, ...extra,
      legs: [{ id: 'l1', status: 'requested', payer: 'passenger', ...own }] }) as never;
    expect(run({ rides: [search()] })).toBe('buscando');
    for (const other of [search({ booking_id: 'b' }), search({ scheduled_at: '2099-01-01T00:00:00Z' }), search({}, { payer: 'family' }), search({}, { funding: { kind: 'voucher' } })])
      expect(run({ rides: [other] })).toBe('em_viagem');
    expect(run({ rides: [search({ passenger_id: 'outra' })] })).toBe('sem_rede');
    // With a driver, the same ride is on the way; anybody else's payment or a booking keeps the current page (plan CP-07)
    for (const status of ['accepted', 'arriving']) {
      expect(run({ rides: [search({}, { status })] })).toBe('a_caminho');
      expect(run({ rides: [search({ booking_id: 'b' }, { status })] })).toBe('em_viagem');
    }
    expect(run({ rides: [search({}, { status: 'boarded' })] })).toBe('em_viagem');
    expect(rideScreenState({ guest: false, offlineDemo: false, userId: 'eu', dashboard: { ...base, rides: [search()] }, endedLeg: 'l1' })).toBe('sem_rede');
  });

  it("only the passenger's own ride in an active stage counts as under way", () => {
    expect(run({ rides: [ride('outra', 'boarded')] })).toBe('sem_rede');
    expect(run({ rides: [ride('eu', 'completed')], external_direct: true })).toBe('outros_apps');
    expect(run({ rides: [ride('eu', 'cancelled')] })).toBe('sem_rede');
    for (const status of ['boarded', 'arriving', 'accepted', 'assigned', 'offered', 'requested', 'scheduled'])
      expect(run({ rides: [ride('eu', status)] })).toBe('em_viagem');
  });
});
