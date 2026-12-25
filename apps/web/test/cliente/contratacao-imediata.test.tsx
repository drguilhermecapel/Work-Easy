import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { profileRow, type FakeSupabase, type TableCall } from '../web/fakeSupabase';
import { naHora } from '../../copy/cliente/naHora';
import { pedido as t } from '../../copy/cliente/pedido';

// Booking at once for a closed price, inside the guided request (plan SC-11).
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on', pilot: [] as string[], instant: true }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({
        ...original.DEFAULT_SETTINGS,
        uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: state.journey },
        pilotNeighborhoods: state.pilot,
        instantBookingEnabled: state.instant,
      }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { CONSENT_VERSIONS } = await import('../../config/legal');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: Pedido } = await import('../../pages/cliente/Pedido');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';
const ACCEPTED_TERMS = (['terms', 'privacy', 'age_declaration'] as const).map(purpose => ({
  id: `c-${purpose}`,
  user_id: USER_ID,
  purpose,
  version: CONSENT_VERSIONS[purpose],
  granted: true,
  at: '2030-01-01T10:00:00Z',
}));

const inserts = () => fake.tableCalls.filter(call => call.table === 'requests' && call.op === 'insert');

const tables = (): FakeSupabase['tables'] => ({
  profiles: () => ({ data: profileRow(USER_ID), error: null }),
  neighborhoods: () => ({
    data: [
      { id: 'nb-lapa', city: 'São Paulo', name: 'Lapa', slug: 'lapa', zone: 'Oeste' },
      { id: 'nb-pinheiros', city: 'São Paulo', name: 'Pinheiros', slug: 'pinheiros', zone: 'Oeste' },
    ],
    error: null,
  }),
  requests: (call: TableCall) =>
    call.op === 'insert'
      ? { data: { id: 'req-1', status: 'open', created_at: '2030-01-01T12:00:00Z', ...(call.payload as object) }, error: null }
      : { data: [], error: null },
  consents: (call: TableCall) =>
    call.op === 'insert'
      ? { data: { id: 'c-new', at: '2030-01-01T12:00:00Z', ...(call.payload as object) }, error: null }
      : { data: ACCEPTED_TERMS, error: null },
});

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/pedido" element={<Pedido />} />
          <Route path="/pedidos/:id" element={<p>Tela do pedido</p>} />
          <Route path="/atendimentos/:id" element={<p>Tela do atendimento</p>} />
          <Route path="/entrar" element={<p>Tela de entrar</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

type User = ReturnType<typeof userEvent.setup>;

/** Where and when by touch only: Pinheiros, tomorrow afternoon. */
const answerWhereAndWhen = async (user: User) => {
  await user.type(await screen.findByRole('textbox', { name: t.onde }), 'pinheiros');
  await user.click(await screen.findByRole('button', { name: 'Pinheiros' }));
  await user.click(await screen.findByRole('button', { name: /^Amanhã/ }));
  await user.click(screen.getByRole('button', { name: t.periodos.tarde }));
};

const signIn = () => {
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
};

const option = (overrides: Record<string, unknown> = {}) => ({
  provider_id: 'prov-1', display_name: 'Ana Souza', slug: 'ana', avatar_path: null, rating_avg: 4.8, rating_count: 12,
  service_id: 'svc-1', title: 'Faxina completa', price_cents: 18000, duration_minutes: 240,
  slots: ['["2030-01-15 16:00:00+00","2030-01-15 20:00:00+00")'],
  ...overrides,
});
const calls = (name: string) => fake.rpcCalls.filter(call => call.name === name);
const slotButton = () => screen.findByRole('button', { name: /^Ana Souza, .*às 13:00$/ });

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  state.pilot = [];
  state.instant = true;
  fake.reset();
  fake.tables = tables();
  fake.rpcs = {
    is_admin: () => ({ data: false, error: null }),
    instant_options: () => ({ data: [option()], error: null }),
    book_instant: () => ({ data: 'book-1', error: null }),
  };
});

describe('booking at once (plan SC-11)', () => {
  it('goes from "when" to a confirmed booking in two taps', async () => {
    signIn();
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    const slot = await slotButton();
    expect(screen.getByText(/R\$\s180,00/)).toBeInTheDocument();
    expect(screen.getByText('Nota 4,8 (12)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.enviar })).not.toBeInTheDocument();
    expect(calls('instant_options').at(-1)?.args).toMatchObject({ p_occupation: 'diarista', p_neighborhood: 'nb-pinheiros', p_period: 'tarde' });

    await user.click(slot);
    expect(screen.getByRole('heading', { name: naHora.confirmar })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: naHora.agendar }));
    expect(await screen.findByText('Tela do atendimento')).toBeInTheDocument();
    expect(calls('book_instant')).toHaveLength(1);
    expect(calls('book_instant')[0].args).toMatchObject({
      p_provider: 'prov-1', p_service: 'svc-1', p_price_cents: 18000, p_neighborhood: 'nb-pinheiros', p_period: '[2030-01-15T16:00:00.000Z,2030-01-15T20:00:00.000Z)',
    });
    expect(inserts()).toHaveLength(0);
  });

  it('keeps the usual request one tap away', async () => {
    signIn();
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await user.click(await screen.findByRole('button', { name: naHora.propostas }));
    await user.click(await screen.findByRole('button', { name: t.enviar }));
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(calls('book_instant')).toHaveLength(0);
  });

  it.each([
    ['nobody is free', () => ({ data: [], error: null })],
    ['the search fails', () => ({ data: null, error: { message: 'boom' } })],
  ])('falls back to the usual request when %s', async (_name, answer) => {
    signIn();
    fake.rpcs.instant_options = answer;
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    expect(await screen.findByRole('button', { name: t.enviar })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks nothing of the server while the switch is off', async () => {
    signIn();
    state.instant = false;
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    expect(await screen.findByRole('button', { name: t.enviar })).toBeInTheDocument();
    expect(calls('instant_options')).toHaveLength(0);
  });

  it('keeps the chosen hour through the sign-in', async () => {
    const user = userEvent.setup();
    const first = renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await user.click(await slotButton());
    await user.click(screen.getByRole('button', { name: naHora.entrarAgendar }));
    expect(await screen.findByText('Tela de entrar')).toBeInTheDocument();
    expect(calls('book_instant')).toHaveLength(0);
    first.unmount();

    signIn();
    renderAt('/pedido?servico=diarista');
    await user.click(await screen.findByRole('button', { name: naHora.agendar }));
    expect(await screen.findByText('Tela do atendimento')).toBeInTheDocument();
  });

  it('keeps the hour when the answer is lost: it may be booked, and the same tap again finds that out', async () => {
    signIn();
    let lost = true;
    fake.rpcs.book_instant = () => {
      const answer = lost ? { data: null, error: { name: 'TypeError', message: 'Failed to fetch' } } : { data: 'book-1', error: null };
      lost = false;
      return answer;
    };
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await user.click(await slotButton());
    await user.click(screen.getByRole('button', { name: naHora.agendar }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: naHora.agendar }));
    expect(await screen.findByText('Tela do atendimento')).toBeInTheDocument();
    expect(calls('book_instant').map(call => call.args)).toEqual([calls('book_instant')[0].args, calls('book_instant')[0].args]);
  });

  it('says the hour is gone and reads the list again', async () => {
    signIn();
    fake.rpcs.book_instant = () => ({ data: null, error: { code: 'P0001', message: 'slot_unavailable' } });
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await user.click(await slotButton());
    const before = calls('instant_options').length;
    await user.click(screen.getByRole('button', { name: naHora.agendar }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este horário não está mais livre');
    expect(await slotButton()).toBeInTheDocument();
    await waitFor(() => expect(calls('instant_options').length).toBeGreaterThan(before));
  });
});
