import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ganhos as g } from '../../copy/corrida/ganhos';
import { motorista as t } from '../../copy/corrida/motorista';
import { currentMarket } from '../../lib/market';
import { formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import type { DriverBookEntry, DriverStatement } from '../../services/driverEconomics';
import type { RideDashboard } from '../../services/rides';
import { summarize } from '../../pages/motorista/weekSummary';
import { expectAccessibleScreen } from '../a11y/contract';
import { leg, offer, panel, ride } from './fixtures';

// Plan DM-10: today, the week and what is still to receive, all from the statement of the week.
const world = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, calls: [] as { name: string; args?: Record<string, unknown> }[] }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'driver-a' }, isAuthenticated: true, loading: false, mode: 'backend' }) }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: async () => ({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, motorista: 'on' } }) };
});
vi.mock('../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      world.calls.push({ name, args });
      const found = name in world.answers ? world.answers[name] : {};
      const answer = typeof found === 'function' ? found(args) : found;
      return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: answer, error: null };
    },
    channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
    removeChannel: () => undefined,
  }),
}));
vi.mock('../../components/mobility/RideAmendmentPanel', () => ({ RideAmendmentPanel: () => null }));
vi.mock('../../components/mobility/RideCityMap', () => ({ default: () => null }));
const { default: DriveMode } = await import('../../pages/motorista/DriveMode');

const entry = (leg_id: string, kind: string, at_time: string, extra: Partial<DriverBookEntry> = {}): DriverBookEntry => ({
  operation_id: `${leg_id}-${kind}-${at_time}`, leg_id, kind, at_time, gross: 0, income: 0, reward: 0, paid: 0, fee: 0, extras: 0, toll_cents: 0,
  status: 'completed', protocol: null, ...extra,
});
/** As the database sums it: the entries of the week, plus what was left from before. */
const statement = (entries: DriverBookEntry[], opening = 0): DriverStatement => {
  const sum = (pick: (e: DriverBookEntry) => number) => entries.reduce((total, e) => total + pick(e), 0);
  const [income, rewards, paid] = [sum(e => e.income), sum(e => e.reward), sum(e => e.paid)];
  return {
    from_day: '', until_day: '', simulation: true, diary: null, entries, trends: { as_of: '2030-01-01T03:00:00Z', cells: [] },
    metrics: {
      income, rewards, paid, opening, closing: opening + income + rewards - paid, reimbursements: 0, online_seconds: 0, committed_seconds: 0, approach_seconds: 0,
      wait_seconds: 0, passenger_seconds: 0, service_seconds: 0, time_incomplete: false, missing_days: 0, paid_meters: 0, empty_meters: 0, costs: 0, base_net: 0,
      total_net: 0, per_online_hour: null, per_committed_hour: null, per_km: null,
    },
  };
};

describe('as contas da tela', () => {
  // 22h of Thursday in the market is already Friday in UTC
  const now = new Date('2030-05-03T01:00:00Z');
  const today = '2030-05-02T15:00:00Z';
  const read = (entries: DriverBookEntry[], opening = 0, before: DriverBookEntry[] = []) => summarize(statement(entries, opening), before, currentMarket().timeZone, now);

  it('separa hoje da semana pelo dia da praça', () => {
    const data = read([
      entry('a', 'earned', '2030-05-03T00:30:00Z', { income: 1800 }), entry('b', 'earned', today, { income: 1000 }),
      entry('c', 'earned', '2030-05-02T02:30:00Z', { income: 5000 }),
    ], 700);
    expect(data).toMatchObject({ today: 2800, week: 7800, toReceive: 8500, finished: 2, review: { cents: 0, unknown: 0 } });
    expect(data.rides.map(r => [r.leg, r.cents, r.state])).toEqual([['a', 1800, 'receber'], ['b', 1000, 'receber']]);
  });

  it('o que está em apuração sai do total a receber', () => {
    const data = read([
      entry('a', 'earned', today, { income: 1800 }), entry('a', 'dispute_open', '2030-05-02T16:00:00Z'),
      entry('b', 'earned', today, { income: 1000 }), entry('b', 'payout_unknown', '2030-05-02T16:00:00Z'),
      entry('c', 'cancel_pending', today, { gross: null }), entry('d', 'earned', today, { income: 500 }),
    ]);
    expect(data).toMatchObject({ today: 3300, toReceive: 500, review: { cents: 2800, unknown: 1 } });
    expect(Object.fromEntries(data.rides.map(r => [r.leg, [r.cents, r.kind, r.state]]))).toEqual({
      a: [1800, 'corrida', 'apuracao'], b: [1000, 'corrida', 'apuracao'], c: [null, 'cancelada', 'apuracao'], d: [500, 'corrida', 'receber'],
    });
  });

  it('a apuração termina com a resposta', () => {
    const later = '2030-05-02T17:00:00Z';
    const data = read([
      entry('a', 'earned', today, { income: 1800 }), entry('a', 'dispute_open', '2030-05-02T16:00:00Z'), entry('a', 'dispute_release', later),
      entry('b', 'earned', today, { income: 1000 }), entry('b', 'payout_unknown', '2030-05-02T16:00:00Z'), entry('b', 'payout', later, { paid: 1000 }),
      entry('c', 'cancel_pending', today, { gross: null }), entry('c', 'cancel_cost', later, { income: 600 }),
    ]);
    expect(data).toMatchObject({ toReceive: 2400, review: { cents: 0, unknown: 0 } });
    expect(Object.fromEntries(data.rides.map(r => [r.leg, [r.cents, r.state]]))).toEqual({ a: [1800, 'receber'], b: [1000, 'pago'], c: [600, 'receber'] });
  });

  it('o que entrou em apuração na semana passada continua separado, sem somar nesta', () => {
    const sunday = '2030-04-28T15:00:00Z';
    const data = read([], 2300, [
      entry('a', 'earned', sunday, { income: 1800 }), entry('a', 'dispute_open', '2030-04-28T16:00:00Z'), entry('b', 'earned', sunday, { income: 500 }),
    ]);
    expect(data).toMatchObject({ today: 0, week: 0, toReceive: 500, review: { cents: 1800, unknown: 0 }, rides: [] });
  });

  it('pagamento de ontem não vira corrida de hoje, e a devolução aparece como ajuste', () => {
    const yesterday = '2030-05-01T15:00:00Z';
    const data = read([
      entry('a', 'earned', yesterday, { income: 1800 }), entry('a', 'payout', today, { paid: 1800 }),
      entry('b', 'refund', today, { income: -900 }),
    ]);
    expect(data).toMatchObject({ today: -900, week: 900, toReceive: -900, finished: 0 });
    expect(data.rides).toMatchObject([{ leg: 'b', cents: -900, kind: 'ajuste' }]);
  });
});

const current = todayInSaoPaulo();
/** The week before is empty, unless the test says otherwise. */
const thisWeek = (now: DriverStatement) => ({ p_day }: { p_day: string }) => p_day === current ? now : statement([]);
const called = (name: string) => world.calls.filter(call => call.name === name).map(call => call.args);
const open = (dashboard: RideDashboard, at = '/motorista') => {
  world.answers.ride_dashboard = dashboard;
  return render(<MemoryRouter initialEntries={[at]}><Routes><Route path="/motorista" element={<DriveMode />} /></Routes></MemoryRouter>);
};
const button = (name: string) => screen.findByRole('button', { name });
const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
const near = (label: string) => screen.getAllByText(label).find(item => item.tagName === 'DT')!.parentElement;

describe('meus ganhos', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('we-ui-journeys', JSON.stringify({ motorista: 'on' }));
    const now = new Date().toISOString();
    Object.assign(world, { calls: [], answers: { driver_navigation: null, ride_offer_assistance: null, ride_driver_statement: thisWeek(statement([
      entry('leg-1', 'earned', now, { income: 1800 }), entry('leg-2', 'cancel_pending', now, { gross: null }),
    ], 5000)) } });
  });

  it('abre em um toque, com os totais e as corridas do dia, e volta', async () => {
    open(panel({ rides: [ride(leg('completed'))] }, { online: true }));
    fireEvent.click(await button(g.ver));
    expect(await heading(g.titulo)).toHaveFocus();
    await screen.findByText(g.hoje);
    expect(near(g.hoje)).toHaveTextContent('18,00');
    expect(near(g.semana)).toHaveTextContent('18,00');
    expect(near(g.aReceber)).toHaveTextContent('68,00');
    expect(near(g.emApuracao)).toHaveTextContent(g.semValor(1));
    const rides = within(screen.getByRole('region', { name: g.corridas })).getAllByRole('listitem');
    expect(rides).toHaveLength(2);
    expect(rides[0]).toHaveTextContent('Bairro A → Bairro B');
    expect(rides[1]).toHaveTextContent(g.valorDepois);
    expect(called('ride_driver_statement')).toEqual([{ p_day: current, p_week: true }, { p_day: expect.not.stringMatching(current), p_week: true }]);
    expectAccessibleScreen();
    fireEvent.click(await button(g.voltar));
    expect(await heading(t.online.titulo)).toBeVisible();
  });

  it('dia sem corrida: diz isso e oferece ficar online', async () => {
    world.answers.ride_driver_statement = statement([]);
    open(panel(), '/motorista?ver=ganhos');
    expect(await screen.findByText(g.vazio)).toBeVisible();
    fireEvent.click(await button(t.offline.ficar));
    await waitFor(() => expect(called('ride_set_online')).toEqual([{ p_online: true }]));
  });

  it('uma oferta passa na frente dos ganhos', async () => {
    open(panel({ offers: [offer({ expires_at: new Date(Date.now() + 20000).toISOString() })] }, { online: true }), '/motorista?ver=ganhos');
    expect(await heading(t.oferta.titulo)).toBeVisible();
    expect(screen.queryByText(g.hoje)).toBeNull();
  });

  it('sem o extrato, oferece tentar de novo', async () => {
    world.answers.ride_driver_statement = new Error('Failed to fetch');
    open(panel(), '/motorista?ver=ganhos');
    const again = await button(g.tentar);
    world.answers.ride_driver_statement = statement([]);
    fireEvent.click(again);
    expect(await screen.findByText(g.vazio)).toBeVisible();
  });
});

describe('ao finalizar a corrida', () => {
  const finish = async () => {
    open(panel({ rides: [ride(leg('boarded'))] }, { online: true }));
    const end = await button(t.viagem.finalizar);
    world.answers.ride_dashboard = panel({ rides: [ride(leg('completed'))] }, { online: true });
    fireEvent.click(end);
    expect(await heading(t.resumo.titulo)).toBeVisible();
  };
  beforeEach(() => {
    localStorage.setItem('we-ui-journeys', JSON.stringify({ motorista: 'on' }));
    Object.assign(world, { calls: [], answers: { driver_navigation: null } });
  });

  it('mostra o valor da corrida e a soma do dia, e leva aos ganhos', async () => {
    const now = new Date().toISOString();
    world.answers.ride_driver_statement = statement([entry('leg-0', 'earned', now, { income: 700 }), entry('leg-1', 'earned', now, { income: 1800 })]);
    await finish();
    expect(await screen.findByText(g.resumoHoje(formatCents(2500).replace(/\s/g, ' '), 2))).toBeVisible();
    fireEvent.click(await button(g.ver));
    expect(await heading(g.titulo)).toBeVisible();
  });

  it('sem o extrato, o valor da corrida continua', async () => {
    world.answers.ride_driver_statement = new Error('Failed to fetch');
    await finish();
    await waitFor(() => expect(called('ride_driver_statement')).toHaveLength(1));
    expect(screen.getByText(/18,00/)).toBeVisible();
    expect(screen.queryByText(/Hoje você/)).toBeNull();
  });
});
