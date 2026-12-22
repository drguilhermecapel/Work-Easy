import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { isEq, profileRow, type FakeSupabase, type TableCall } from '../web/fakeSupabase';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';

// The live wait of a request (plan SC-06), behind ui_journeys.cliente.
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on', live: false }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: state.journey }, liveUpdatesEnabled: state.live }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: PedidoDetalhe } = await import('../../pages/cliente/PedidoDetalhe');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';
const NOW = new Date('2030-01-02T12:00:00Z').getTime();
const REQUEST = {
  id: 'req-1',
  client_id: USER_ID,
  occupation_slug: 'diarista',
  neighborhood_id: 'nb-pinheiros',
  description: 'Faxina de apartamento de 2 quartos',
  preferred_dates: 'Amanhã, à tarde',
  urgent: false,
  wanted_day: null,
  wanted_period: null,
  status: 'open',
  expires_at: '2030-01-08T12:00:00Z',
  created_at: '2030-01-02T11:59:00Z',
};
const PROPOSAL = {
  id: 'prop-1',
  request_id: 'req-1',
  provider_id: 'prov-1',
  price_cents: 18000,
  message: 'Posso ir no sábado.',
  valid_until: null,
  available_from: null,
  status: 'sent',
  created_at: '2030-01-02T12:00:05Z',
};

const live = (overrides: Record<string, unknown> = {}) => ({
  status: 'open',
  expires_at: REQUEST.expires_at,
  notified: 3,
  proposals: 0,
  eligible: 'many',
  renotify_after: '2030-01-03T11:59:00Z',
  ...overrides,
});

let proposals: (typeof PROPOSAL)[] = [];
let status = live();

const setup = () => {
  fake.reset();
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
  fake.tables = {
    profiles: () => ({ data: profileRow(USER_ID), error: null }),
    neighborhoods: () => ({ data: [{ id: 'nb-pinheiros', city: 'São Paulo', name: 'Pinheiros', slug: 'pinheiros', zone: 'Oeste' }], error: null }),
    requests: (call: TableCall) =>
      call.op === 'update'
        ? { data: { ...REQUEST, ...(call.payload as object) }, error: null }
        : { data: isEq(call, 'id', 'req-1') ? REQUEST : [REQUEST], error: null },
    proposals: () => ({ data: proposals, error: null }),
    providers: () => ({ data: [{ id: 'prov-1', display_name: 'Ana Souza Diarista', slug: 'ana-diarista' }], error: null }),
    waitlist_entries: () => ({ data: null, error: null }),
  };
  fake.rpcs = {
    is_admin: () => ({ data: false, error: null }),
    request_live_status: () => ({ data: status, error: null }),
    renotify_request: () => ({ data: 2, error: null }),
    request_responders: () => ({
      data: [
        {
          provider_id: 'prov-1',
          first_name: 'Ana',
          neighborhood: 'Vila Mariana',
          approved_at: '2029-12-01T15:00:00Z',
          registry_confirmed: false,
          background_checked_at: '2029-12-02T15:00:00Z',
          rating_avg: 4.8,
          rating_count: 12,
        },
      ],
      error: null,
    }),
  };
};

const renderDetail = () =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/pedidos/req-1']}>
        <Routes>
          <Route path="/pedidos/:id" element={<PedidoDetalhe />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const statusCalls = () => fake.rpcCalls.filter(call => call.name === 'request_live_status').length;

const setVisibility = (value: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  state.live = false;
  proposals = [];
  status = live();
  vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '+55 11 90000-0000');
  setup();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  setVisibility('visible');
});

describe('live wait of a request (plan SC-06)', () => {
  it('shows how many were told and a new answer arrives without reloading', async () => {
    renderDetail();
    expect(await screen.findByText(t.avisados(3))).toBeInTheDocument();
    expect(screen.getByText(t.esperando)).toBeInTheDocument();
    expect(screen.queryByText(/se as notificações estiverem configuradas/)).not.toBeInTheDocument();

    proposals = [PROPOSAL];
    status = live({ proposals: 1 });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(await screen.findByText(t.primeira)).toBeInTheDocument();
    expect(screen.getByText(t.respostasTitulo(1))).toBeInTheDocument();
    const card = within(screen.getByRole('region', { name: t.respostasTitulo(1) })).getByRole('listitem');
    expect(within(card).getByText('Ana')).toBeInTheDocument();
    expect(within(card).getByText(/Vila Mariana/)).toBeInTheDocument();
    expect(within(card).getByText(/Cadastro conferido pela equipe em/)).toBeInTheDocument();
    expect(within(card).getByText(/Antecedentes conferidos em/)).toBeInTheDocument();
    expect(within(card).getByText(t.cartao.nota('4,8', 12))).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: t.escolher })).toBeInTheDocument();
  });

  it('with the live inbox on, the answer shows up in under 3 seconds (plan FD-07)', async () => {
    state.live = true;
    renderDetail();
    await screen.findByText(t.avisados(3));
    await waitFor(() => expect(fake.channels).toHaveLength(1));
    act(() => fake.channels[0].emit('system', { extension: 'postgres_changes', status: 'ok' }));
    await act(() => vi.advanceTimersByTimeAsync(300));
    proposals = [PROPOSAL];
    status = live({ proposals: 1 });
    act(() => fake.channels[0].emit('postgres_changes', { new: { user_id: USER_ID, topic: 'proposals', revision: 1 } }));
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(screen.getByText(t.respostasTitulo(1))).toBeInTheDocument();
  });

  it('offers a person after two hours without an answer', async () => {
    renderDetail();
    await screen.findByText(t.avisados(3));
    expect(screen.queryByRole('link', { name: t.pessoa })).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(2 * 60 * 60_000));
    expect(screen.getByRole('link', { name: t.pessoa })).toBeInTheDocument();
  });

  it('stops asking while the tab is hidden and asks again when it comes back', async () => {
    renderDetail();
    await screen.findByText(t.avisados(3));
    const before = statusCalls();
    setVisibility('hidden');
    await act(() => vi.advanceTimersByTimeAsync(40_000));
    expect(statusCalls()).toBe(before);
    setVisibility('visible');
    await waitFor(() => expect(statusCalls()).toBeGreaterThan(before));
  });

  it('with nobody to answer, offers the waiting list and a person', async () => {
    status = live({ notified: 0, eligible: 'none' });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderDetail();
    expect(await screen.findByText(t.semOfertaTitulo('Diarista', 'Pinheiros'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.pessoa })).toHaveAttribute('href', expect.stringContaining('wa.me/5511900000000'));
    await user.click(screen.getByRole('button', { name: t.avisarMe }));
    expect(await screen.findByText(t.avisarMeFeito)).toBeInTheDocument();
    expect(fake.tableCalls.find(call => call.table === 'waitlist_entries' && call.op === 'insert')?.payload).toEqual({
      user_id: USER_ID,
      neighborhood_id: 'nb-pinheiros',
      occupation_slug: 'diarista',
    });
  });

  it('hides the person button when no number is configured', async () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '');
    status = live({ notified: 0, eligible: 'none' });
    renderDetail();
    await screen.findByText(t.semOfertaTitulo('Diarista', 'Pinheiros'));
    expect(screen.queryByRole('link', { name: t.pessoa })).not.toBeInTheDocument();
  });

  it('after a day without answers, tells more providers', async () => {
    status = live({ renotify_after: '2030-01-02T11:00:00Z' });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderDetail();
    await user.click(await screen.findByRole('button', { name: t.reavisar }));
    expect(await screen.findByText(t.reavisados(2))).toBeInTheDocument();
    expect(fake.rpcCalls.find(call => call.name === 'renotify_request')?.args).toEqual({ p_request: 'req-1' });
  });

  it('cancels in 2 taps and a confirmation', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderDetail();
    await user.click(await screen.findByText(t.mais));
    await user.click(screen.getByRole('button', { name: t.cancelar }));
    await user.click(await screen.findByRole('button', { name: t.cancelarSim }));
    expect(await screen.findByText(t.cancelado)).toBeInTheDocument();
    expect(fake.tableCalls.find(call => call.table === 'requests' && call.op === 'update')?.payload).toEqual({ status: 'canceled' });
  });

  it('edits the day, the period and the urgency', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderDetail();
    await user.click(await screen.findByText(t.mais));
    await user.click(screen.getByRole('button', { name: t.editar }));
    await user.type(screen.getByLabelText(t.dia), '2030-01-05');
    await user.click(screen.getByRole('radio', { name: 'Manhã' }));
    await user.click(screen.getByLabelText(t.urgente));
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(await screen.findByText(t.salvo)).toBeInTheDocument();
    expect(fake.tableCalls.find(call => call.table === 'requests' && call.op === 'update')?.payload).toEqual({
      description: REQUEST.description,
      urgent: true,
      wanted_day: '2030-01-05',
      wanted_period: 'manha',
      preferred_dates: 'Dia 05/01/2030, de manhã',
    });
  });

  it('keeps the old screen when the switch is off', async () => {
    state.journey = 'off';
    localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'off' }));
    renderDetail();
    expect(await screen.findByText('Propostas recebidas (0)')).toBeInTheDocument();
    expect(statusCalls()).toBe(0);
  });
});
