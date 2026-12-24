import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { profileRow, type FakeSupabase, type TableCall } from './fakeSupabase';
import { pedido as t } from '../../copy/cliente/pedido';

// The request in 3 decisions (plan SC-05), behind ui_journeys.cliente. The old screen stays when the switch is off.
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on', pilot: [] as string[], measure: false }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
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
        journeyTrackingEnabled: state.measure,
        searchMissLogEnabled: state.measure,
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
          <Route path="/entrar" element={<p>Tela de entrar</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

type User = ReturnType<typeof userEvent.setup>;
const next = (user: User) => user.click(screen.getByRole('button', { name: 'Continuar' }));

/** Where and when by touch only: Pinheiros, tomorrow afternoon. */
const answerWhereAndWhen = async (user: User) => {
  await user.click(await screen.findByRole('radio', { name: 'Pinheiros' }));
  await next(user);
  await user.click(await screen.findByRole('radio', { name: t.dias.tomorrow }));
  await user.click(screen.getByRole('radio', { name: t.periodos.tarde }));
  await next(user);
};

const signIn = () => {
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  state.pilot = [];
  state.measure = false;
  fake.reset();
  fake.tables = tables();
  fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
});

describe('guided request (plan SC-05)', () => {
  it('sends with 3 answers and no description typed', async () => {
    signIn();
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'diarista');
    await user.click(await screen.findByRole('radio', { name: 'Diarista' }));
    expect(screen.getByText(t.entendi('Diarista'))).toBeInTheDocument();
    await next(user);
    await answerWhereAndWhen(user);
    expect(await screen.findByText(t.confirmar)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.enviar }));
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(inserts()).toHaveLength(1);
    const payload = inserts()[0].payload as Record<string, unknown>;
    expect(payload).toMatchObject({
      occupation_slug: 'diarista',
      neighborhood_id: 'nb-pinheiros',
      wanted_period: 'tarde',
      urgent: false,
    });
    expect(payload.wanted_day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(String(payload.description)).toMatch(/^Diarista em Pinheiros\. Amanhã \(\d{2}\/\d{2}\/\d{4}\), à tarde\.$/);
    expect(String(payload.preferred_dates)).toMatch(/^Amanhã/);
  });

  it('a link to another service drops what was said about the first one, and survives the sign-in', async () => {
    localStorage.clear();
    localStorage.setItem('we-ui', 'nova');
    localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'opt_in' }));
    const user = userEvent.setup();
    const first = renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'diarista');
    await user.click(await screen.findByRole('radio', { name: 'Diarista' }));
    first.unmount();
    sessionStorage.removeItem('pedido-guiado:passo');
    localStorage.removeItem('pedido-guiado:passo');
    const second = renderAt('/pedido?servico=encanador');
    await answerWhereAndWhen(user);
    await user.click(await screen.findByRole('button', { name: t.entrarEnviar }));
    expect(await screen.findByText('Tela de entrar')).toBeInTheDocument();
    second.unmount();
    signIn();
    renderAt('/pedido?servico=encanador');
    await user.click(await screen.findByRole('button', { name: t.enviar }));
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    const payload = inserts()[0].payload as Record<string, unknown>;
    expect(payload.occupation_slug).toBe('encanador');
    expect(String(payload.description)).not.toMatch(/diarista/i);
  });

  it('skips the first question when the link names the service', async () => {
    renderAt('/pedido?servico=encanador');
    expect(await screen.findByText(t.onde)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: t.oQue })).not.toBeInTheDocument();
  });

  it('goes to sign in and comes back to the confirmation with everything filled', async () => {
    const user = userEvent.setup();
    const first = renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    expect(screen.getByText(t.entrarAviso)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.entrarEnviar }));
    expect(await screen.findByText('Tela de entrar')).toBeInTheDocument();
    expect(inserts()).toHaveLength(0);
    first.unmount();

    signIn();
    renderAt('/pedido?servico=diarista');
    // The screen is drawn again once the account loads (TermsGate): wait for the settled one
    await waitFor(() => expect(screen.getByRole('button', { name: t.enviar })).toBeInTheDocument());
    expect(screen.getByText(t.confirmar)).toBeInTheDocument();
    expect(await screen.findByText('Pinheiros')).toBeInTheDocument();
    expect(screen.getByText(/^Amanhã \(/)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: t.enviar }));
    await waitFor(() => expect(inserts()).toHaveLength(1));
  });

  it('creates one request on a double tap', async () => {
    signIn();
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    const send = await screen.findByRole('button', { name: t.enviar });
    await user.dblClick(send);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(inserts()).toHaveLength(1);
  });

  it('shows the waiting list for a district outside the pilot', async () => {
    state.pilot = ['pinheiros'];
    renderAt('/pedido?servico=diarista');
    expect(await screen.findByRole('radio', { name: 'Pinheiros' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Lapa' })).not.toBeInTheDocument();
    expect(screen.getByText('Meu bairro não está na lista')).toBeInTheDocument();
  });

  it('keeps the old screen when the switch is off', async () => {
    state.journey = 'off';
    localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'off' }));
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await user.click(await screen.findByRole('button', { name: 'Continuar' }));
    expect(await screen.findByLabelText(/Bairro onde/)).toBeInTheDocument();
    expect(screen.queryByText(t.onde)).not.toBeInTheDocument();
  });

  it('measures each question seen and answered, without what was answered (plan SC-14)', async () => {
    signIn();
    state.measure = true;
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    const steps = fake.rpcCalls.filter(call => call.name === 'track_journey_step').map(call => `${call.args?.p_step}:${call.args?.p_phase}`);
    expect(steps).toEqual(expect.arrayContaining(['jornada:start', 'onde:start', 'onde:done', 'quando:start', 'quando:done', 'confirmar:start']));
    expect(JSON.stringify(fake.rpcCalls.filter(call => call.name === 'track_journey_step'))).not.toMatch(/pinheiros|diarista/i);
  });

  it('counts the words of a search with no result once the person stops typing (plan SC-14)', async () => {
    state.measure = true;
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByLabelText(t.oQue), 'zzkwq 123');
    await waitFor(() => expect(fake.rpcCalls.filter(call => call.name === 'log_search_miss')).toHaveLength(1), { timeout: 4000 });
    expect(fake.rpcCalls.find(call => call.name === 'log_search_miss')?.args).toEqual({ p_term: 'zzkwq' });
    expect(fake.rpcCalls.filter(call => call.name === 'track_journey_step').map(call => call.args?.p_step)).toEqual(expect.arrayContaining(['busca', 'sem_resultado']));
  });
});
