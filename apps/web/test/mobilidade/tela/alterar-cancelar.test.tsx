import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelar, mudar as t } from '../../../copy/corrida/mudar';
import type { AddressPoint } from '../../../services/addressSearch';
import type { RideAmendment } from '../../../services/rideAmendments';
import { expectAccessibleScreen } from '../../a11y/contract';

// Plan CP-12: the difference of price before the tap that accepts it, and giving up with the rule in one sentence.
const state = vi.hoisted(() => ({
  answers: {} as Record<string, (args: Record<string, unknown>) => unknown>,
  rpcs: [] as { name: string; args: Record<string, unknown> }[],
  areas: ['Bairro A', 'Bairro B'] as (string | null)[],
  asked: [] as unknown[],
}));
vi.mock('../../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/client')>()),
  db: () => ({ rpc: async (name: string, args: Record<string, unknown> = {}) => {
    state.rpcs.push({ name, args });
    try { return { data: (await state.answers[name]?.(args)) ?? null, error: null }; } catch (error) { return { data: null, error: { message: (error as Error).message } }; }
  } }),
  invokeFunction: async (name: string, body: { area_points?: unknown[] }) => {
    if (!body.area_points) return name === 'ride-route-measure' ? { status: 'verified' } : {};
    state.asked.push(body.area_points);
    return { areas: state.areas.slice(-body.area_points.length) };
  },
}));
const chosen: AddressPoint = { label: 'Rua Nova, 5', context: '', lat: -23.7, lng: -46.7 };
vi.mock('../../../components/address/AddressSearch', () => ({
  default: ({ label, onChange }: { label: string; onChange: (point: AddressPoint) => void }) => <button type="button" onClick={() => onChange(chosen)}>{label}</button>,
}));
const { default: RideChangeTrip } = await import('../../../components/mobility/screen/RideChangeTrip');
const { default: RideCancelDialog } = await import('../../../components/mobility/screen/RideCancelDialog');

const flags = { autosearch: false, reverse: false, guest: false };
const trip = { origin: { label: 'Rua A, 10', lat: -23.6, lng: -46.6 }, destination: { label: 'Rua B, 20', lat: -23.65, lng: -46.64 } };
const stop = { label: 'Farmácia', lat: -23.62, lng: -46.61 };
let change: Partial<RideAmendment>;
let changes: Partial<RideAmendment>[];
let status: string;
let canPropose: boolean;
let anchor: object | null;
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tap = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const calls = (name: string) => state.rpcs.filter(call => call.name === name);
const onApplied = vi.fn();
const open = async (extra: object = {}) => {
  const view = render(<RideChangeTrip leg="l1" trip={trip} stops={[]} flags={flags} onApplied={onApplied} {...extra} />);
  await settle();
  return view;
};

beforeEach(() => {
  vi.useFakeTimers();
  onApplied.mockClear();
  status = 'arriving'; canPropose = true; anchor = trip.origin; changes = [];
  change = { id: 'c1', status: 'pending', old_cents: 2000, fare_cents: 2650, may_decide: true, accepted_by_me: false, destination: 'Rua Nova, 5', stops: [] };
  Object.assign(state, { rpcs: [], asked: [], areas: ['Bairro A', 'Bairro B'] });
  state.answers = {
    ride_amendment_state: () => ({ status, can_propose: canPropose, can_reschedule: false, anchor, origin_area: 'Bairro A', destination_area: 'Bairro B', current_cents: 2000, changes }),
    ride_prepare_route: () => ({ id: 'r1' }),
    ride_propose_amendment: () => { changes = [change]; return { id: 'c1', status: 'pending' }; },
    ride_decide_amendment: ({ p_accept }) => {
      changes = [{ ...change, accepted_by_me: !!p_accept, status: p_accept ? 'pending' : 'declined' }];
      return { status: changes[0].status };
    },
    ride_transition: () => ({ status: 'cancelled' }),
  };
});
afterEach(() => { vi.useRealTimers(); });

describe('changing the trip (plan CP-12)', () => {
  it('shows the difference of price in two taps, and nothing is accepted before the third', async () => {
    const { container } = await open();
    await tap(t.mudarDestino);
    await tap(t.novoDestino);
    expect(screen.getByRole('group', { name: t.confira }).textContent).toMatch(/R\$\s26,50 \(R\$\s6,50 a mais\)/);
    expect(screen.getByText(t.motoristaConfirma)).toBeInTheDocument();
    expect(calls('ride_decide_amendment')).toHaveLength(0);
    await expectAccessibleScreen(container);
    await tap(t.confirmar);
    expect(calls('ride_decide_amendment').map(call => call.args)).toEqual([{ p_change: 'c1', p_accept: true }]);
    expect(screen.getByText(t.esperando)).toBeInTheDocument();
    changes = [{ ...change, status: 'applied' }];
    await settle(5000);
    expect(screen.getByText(t.mudou)).toBeInTheDocument();
    expect(onApplied).toHaveBeenCalledTimes(1);
  });

  it('says when it gets cheaper', async () => {
    change.fare_cents = 1500;
    await open();
    await tap(t.mudarDestino);
    await tap(t.novoDestino);
    expect(screen.getByRole('group', { name: t.confira }).textContent).toMatch(/R\$\s15,00 \(R\$\s5,00 a menos\)/);
  });

  it('a new stop goes after the ones ahead and keeps the destination; the pickup keeps its area', async () => {
    await open({ stops: [stop] });
    await tap(t.adicionarParada);
    await tap(t.ondeParar);
    expect(calls('ride_route_waypoints')[0].args).toMatchObject({ p_stops: [stop, { label: chosen.label, lat: chosen.lat, lng: chosen.lng }] });
    expect(calls('ride_prepare_route')[0].args).toMatchObject({ p_destination: trip.destination });
    expect(state.asked).toEqual([[{ lat: trip.destination.lat, lng: trip.destination.lng }]]);
  });

  it('on the trip, leaves from where the car is and says what the price counts', async () => {
    status = 'boarded'; anchor = { label: 'Posição', lat: -23.61, lng: -46.62 };
    await open({ riding: true, stops: [stop] });
    await tap(t.mudarDestino);
    await tap(t.novoDestino);
    expect(state.asked).toEqual([[{ lat: -23.61, lng: -46.62 }, { lat: chosen.lat, lng: chosen.lng }]]);
    expect(calls('ride_route_waypoints')[0].args).toMatchObject({ p_stops: [stop] });
    expect(screen.getByText(t.jaConta)).toBeInTheDocument();
  });

  it.each([['declined', t.recusada], ['expired', t.venceu]] as const)('goes back to the ride as it was when the change is %s', async (end, text) => {
    changes = [{ ...change, accepted_by_me: true }];
    await open();
    expect(screen.getByText(t.esperando)).toBeInTheDocument();
    changes = [{ ...change, status: end }];
    await settle(5000);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.mudarDestino })).toBeInTheDocument();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('keeping it as it is says so once, even if an older read still shows the change', async () => {
    changes = [change];
    await open();
    const answer = state.answers.ride_decide_amendment;
    state.answers.ride_decide_amendment = args => { const said = answer(args); changes = [change]; return said; };
    await tap(t.manter);
    expect(screen.getByText(t.mantida)).toBeInTheDocument();
    await settle(20_000);
    expect(screen.queryByRole('group', { name: t.confira })).not.toBeInTheDocument();
  });

  it('says in plain words when there is no price', async () => {
    state.areas = ['Bairro A', null];
    await open();
    await tap(t.mudarDestino);
    await tap(t.novoDestino);
    expect(screen.getByRole('alert')).toHaveTextContent(t.fora);
    state.areas = ['Bairro A', 'Bairro B'];
    state.answers.ride_propose_amendment = () => { throw new Error('quote_unavailable'); };
    await tap(t.novoDestino);
    expect(screen.getByRole('alert')).toHaveTextContent(t.naoDeu);
    anchor = null;
    await tap(t.novoDestino);
    expect(screen.getByRole('alert')).toHaveTextContent(t.semPosicao);
    expect(calls('ride_decide_amendment')).toHaveLength(0);
  });

  it('offers nothing when the server does not allow it', async () => {
    canPropose = false;
    const { container } = await open();
    expect(container).toBeEmptyDOMElement();
  });
});

describe('giving up the ride (plan CP-12)', () => {
  const onCancelled = vi.fn();
  const onChanged = vi.fn();
  const show = async () => {
    onCancelled.mockClear(); onChanged.mockClear();
    render(<RideCancelDialog leg="l1" onCancelled={onCancelled} onChanged={onChanged} />);
    await tap(cancelar.botao);
  };

  it('shows the rule in one sentence, and two taps cancel once', async () => {
    await show();
    expect(screen.getByRole('dialog', { name: cancelar.titulo })).toHaveTextContent(cancelar.regra);
    expect(cancelar.regra.match(/[.!?]/g)).toHaveLength(1);
    expect(calls('ride_transition')).toHaveLength(0);
    const yes = screen.getByRole('button', { name: cancelar.sim });
    fireEvent.click(yes);
    fireEvent.click(yes);
    await settle();
    expect(calls('ride_transition')).toHaveLength(1);
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  // Plan DM-13: the amount of the rule, by the clock of the market
  const cost = (extra: object = {}) => ({ now: new Date().toISOString(), fee_cents: 0, later_cents: 0, free_until: null, no_show_at: null, no_show_cents: 0, ...extra });
  const said = () => (screen.getByRole('dialog').textContent ?? '').replace(/\u00a0/g, ' ');

  it('with a rule that charges nothing, says the same sentence and asks once', async () => {
    state.answers.ride_cancel_preview = () => cost();
    await show();
    expect(said()).toContain(cancelar.regra);
    await tap(cancelar.sim);
    expect(calls('ride_cancel_preview')).toHaveLength(1);
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  it('shows the amount before the last tap', async () => {
    state.answers.ride_cancel_preview = () => cost({ fee_cents: 500, later_cents: 500, free_until: '2026-12-23T17:05:00Z' });
    await show();
    expect(said()).toContain(cancelar.custa('R$ 5,00'));
    expect(calls('ride_transition')).toHaveLength(0);
    await tap(cancelar.sim);
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  it('when the free time ends with the question open, shows the new amount instead of cancelling', async () => {
    let fee = 0;
    state.answers.ride_cancel_preview = () => cost({ fee_cents: fee, later_cents: 500, free_until: '2026-12-23T17:05:00Z' });
    await show();
    expect(said()).toContain(cancelar.gratisAte('14:05', 'R$ 5,00'));
    fee = 500;
    await tap(cancelar.sim);
    expect(calls('ride_transition')).toHaveLength(0);
    expect(said()).toContain(cancelar.custa('R$ 5,00'));
    await tap(cancelar.sim);
    expect(calls('ride_transition')).toHaveLength(1);
  });

  it('does not promise that it is free when it could not check, and still lets the person leave', async () => {
    state.answers.ride_cancel_preview = () => { throw new Error('Failed to fetch'); };
    await show();
    expect(said()).toContain(cancelar.semConferir);
    expect(said()).not.toContain(cancelar.regra);
    await tap(cancelar.sim);
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  it('after a lost answer, tries again with the same key', async () => {
    await show();
    const answer = state.answers.ride_transition;
    state.answers.ride_transition = () => { throw new Error('Failed to fetch'); };
    await tap(cancelar.sim);
    expect(screen.getByRole('alert')).toHaveTextContent(cancelar.falhou);
    state.answers.ride_transition = answer;
    await tap(cancelar.botao);
    await tap(cancelar.sim);
    const keys = calls('ride_transition').map(call => call.args.p_key);
    expect(new Set(keys).size).toBe(1);
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  it('does not say cancelled when the server says something else', async () => {
    state.answers.ride_transition = () => ({ status: 'unknown' });
    await show();
    await tap(cancelar.sim);
    expect(onCancelled).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalledWith('unknown');
  });
});
