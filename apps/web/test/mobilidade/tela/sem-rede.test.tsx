import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { simpleButton } from '../../../components/ui/classes';
import { caminho } from '../../../copy/corrida/caminho';
import { leitura } from '../../../copy/corrida/leitura';
import { aviseMe, tela as t, trajeto } from '../../../copy/corrida/tela';
import { forgetRideNetwork } from '../../../lib/useRideNetwork';
import { expectAccessibleScreen } from '../../a11y/contract';
import { onOldScreens } from '../../fixtures/telasAntigas';

// Where the WorkEasy has no drivers, the ride page says so before any address, the same for everybody, and promises
// nothing (plan CP-01, DD235). A server that does not answer is said to be so: never a form, never a wait with no end.
const state = vi.hoisted(() => ({
  auth: { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } as { id: string } | null },
  answers: {} as Record<string, unknown>,
  calls: [] as string[],
}));

vi.mock('../../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => state.auth }));
vi.mock('../../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/client')>()),
  db: () => ({
    rpc: async (name: string) => {
      state.calls.push(name);
      const value = state.answers[name];
      if (value instanceof Error) return { data: null, error: { code: 'P0001', message: value.message } };
      return { data: typeof value === 'function' ? await value() : value ?? null, error: null };
    },
  }),
}));

const { default: Corridas } = await import('../../../pages/mobilidade/Corridas');
await import('../../../pages/mobilidade/RideScreen');
await import('../../../components/mobility/screen/RideTripStep');

const dashboard = (extra: object = {}) => ({
  enabled: false, quote_enabled: false, dispatch_enabled: false, simulation: false, areas: [], extra_options: [],
  driver: null, rides: [], quotes: [], reviews: [], offers: [], ...extra,
});
const ready = dashboard({ enabled: true, quote_enabled: true });
const never = () => new Promise(() => undefined);
const called = (name: string) => state.calls.filter(call => call === name);
const visitor = () => { state.auth = { mode: 'backend', loading: false, isAuthenticated: false, authUser: null }; };
const people: [string, () => void][] = [['a visitor', visitor], ['an account', () => undefined]];
const open = () => render(<MemoryRouter initialEntries={['/corridas']}><Routes><Route path="/corridas" element={<Corridas />} /></Routes></MemoryRouter>);
const closed = () => screen.findByRole('heading', { level: 2, name: t.semRedeTitulo });
const form = () => screen.queryByRole('heading', { name: trajeto.paraOnde });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetRideNetwork();
  state.auth = { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } };
  state.answers = { ride_dashboard: dashboard(), ride_network_open: false, ride_notify_me_status: [] };
  state.calls = [];
});

describe('the rides are not open yet', () => {
  it.each(people)('%s reads two sentences and has one button', async (_, enter) => {
    enter();
    const { container } = open();
    await closed();
    expect(screen.getByRole('heading', { level: 1, name: t.titulo })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(t.semRedeTexto);
    const targets = [...container.querySelectorAll('a, button, input, summary')];
    expect(targets.map(target => target.textContent)).toEqual([t.voltarInicio]);
    expect(targets[0]).toHaveAttribute('href', '/');
    expect(targets[0]).toHaveClass(...simpleButton.split(' '));
    // No promise of a notice, no other company, no way to drive
    expect(container).not.toHaveTextContent(/avis|dirigir|Uber|inDrive|outros? (app|aplicativo)/i);
    expectAccessibleScreen();
  });

  it('a visitor is answered without reading an account', async () => {
    visitor();
    open();
    await closed();
    expect(state.calls).toEqual(['ride_network_open']);
  });

  it('an account is told the same when only the shared reading says closed', async () => {
    let answer: (open: boolean) => void = () => undefined;
    state.answers.ride_dashboard = ready;
    state.answers.ride_network_open = () => new Promise<boolean>(resolve => { answer = resolve; });
    open();
    await waitFor(() => expect(called('ride_dashboard')).toHaveLength(1));
    expect(await screen.findByText(t.carregando)).toBeInTheDocument();
    expect(form()).toBeNull();
    await act(async () => answer(false));
    await closed();
    expect(form()).toBeNull();
  });
});

describe('who asked for the notice while it was offered', () => {
  it('finds the way out, and one tap is enough', async () => {
    state.answers.ride_notify_me_status = [{ lat: -23.59, lng: -46.64 }];
    state.answers.ride_notify_me_cancel = 1;
    open();
    await userEvent.click(await screen.findByRole('button', { name: aviseMe.cancelar }));
    await waitFor(() => expect(screen.getByText(aviseMe.cancelado)).toHaveFocus());
    expect(called('ride_notify_me_cancel')).toHaveLength(1);
    expect(screen.queryByRole('button')).toBeNull();
    expectAccessibleScreen();
  });

  it('is told of a failure, with the button still there', async () => {
    state.answers.ride_notify_me_status = [{ lat: -23.59, lng: -46.64 }];
    state.answers.ride_notify_me_cancel = new Error('internal');
    open();
    await userEvent.click(await screen.findByRole('button', { name: aviseMe.cancelar }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('button', { name: aviseMe.cancelar })).toBeEnabled();
  });

  it('nobody else sees it, even if that reading fails', async () => {
    state.answers.ride_notify_me_status = new Error('internal');
    open();
    await closed();
    await waitFor(() => expect(called('ride_notify_me_status')).toHaveLength(1));
    await act(async () => {});
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the server does not answer', () => {
  it.each(people)('%s reads it and tries again, and the form never opens before "open"', async (_, enter) => {
    enter();
    Object.assign(state.answers, { ride_dashboard: ready, ride_network_open: new Error('network') });
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent(leitura.falhou);
    expect(form()).toBeNull();
    expectAccessibleScreen();
    state.answers.ride_network_open = true;
    await userEvent.click(screen.getByRole('button', { name: leitura.tentar }));
    expect(await screen.findByRole('heading', { name: trajeto.paraOnde })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['a visitor', 'ride_network_open', visitor],
    ['an account', 'ride_network_open', () => undefined],
    ['an account', 'ride_dashboard', () => undefined],
  ])('%s waits 8 seconds at most for %s', async (_, name, enter) => {
    enter();
    Object.assign(state.answers, { ride_dashboard: ready, ride_network_open: true, [name]: never });
    vi.useFakeTimers();
    try {
      open();
      await act(async () => { await vi.dynamicImportSettled(); });
      await act(() => vi.advanceTimersByTimeAsync(7900));
      expect(screen.queryByRole('alert')).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(screen.getByRole('alert')).toHaveTextContent(leitura.falhou);
      expect(form()).toBeNull();
      state.answers[name] = name === 'ride_dashboard' ? ready : true;
      act(() => screen.getByRole('button', { name: leitura.tentar }).click());
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(form()).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('an answer that comes after the 8 seconds still opens the screen', async () => {
    let answer: (value: object) => void = () => undefined;
    Object.assign(state.answers, { ride_network_open: true, ride_dashboard: () => new Promise(resolve => { answer = resolve; }) });
    vi.useFakeTimers();
    try {
      open();
      await act(async () => { await vi.dynamicImportSettled(); });
      await act(() => vi.advanceTimersByTimeAsync(8100));
      expect(screen.getByRole('alert')).toBeInTheDocument();
      await act(async () => { answer(ready); await vi.advanceTimersByTimeAsync(0); });
      expect(form()).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a device that saw the rides open keeps the form', async () => {
    visitor();
    localStorage.setItem('we-corrida-aberta', '1');
    state.answers.ride_network_open = new Error('network');
    open();
    expect(await screen.findByRole('heading', { name: trajeto.paraOnde })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('a ride under way does not depend on the network', () => {
  it.each([['closed', false], ['silent', new Error('network')]])('opens with the network %s', async (_, answer) => {
    state.answers.ride_network_open = answer;
    state.answers.ride_dashboard = dashboard({
      rides: [{ id: 'r1', booking_id: null, passenger_id: 'eu', in_my_journeys: true, scheduled_at: null,
        legs: [{ id: 'l1', seq: 1, status: 'boarded', origin: 'Rua A', destination: 'Rua B', payer: 'passenger', can_cancel: true }] }],
    });
    open();
    expect(await screen.findByRole('region', { name: caminho.emViagem })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.semRedeTitulo })).toBeNull();
    expect(screen.queryByText(leitura.falhou)).toBeNull();
  });
});

describe('the screens of before (?ui=antiga)', () => {
  onOldScreens();

  it('a visitor reads the same closed answer, before any address', async () => {
    visitor();
    open();
    const section = (await closed()).closest('section')!;
    expect(within(section).getByRole('link', { name: t.voltarInicio })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(state.calls).toEqual(['ride_network_open']);
  });

  it('with the network open, or if that reading fails, a visitor chooses the points', async () => {
    visitor();
    for (const answer of [true, new Error('network')]) {
      state.answers.ride_network_open = answer;
      const view = open();
      expect(await screen.findByRole('button', { name: 'Entrar para buscar endereços' })).toBeInTheDocument();
      expect(screen.getAllByRole('textbox')).toHaveLength(2);
      expect(screen.queryByRole('heading', { name: t.semRedeTitulo })).toBeNull();
      view.unmount();
    }
  });
});
