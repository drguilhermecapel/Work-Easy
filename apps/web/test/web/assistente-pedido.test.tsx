import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { profileRow, type FakeSupabase, type TableCall } from './fakeSupabase';
import { palpite, pedido as t } from '../../copy/cliente/pedido';
import { REQUEST_CLARIFICATION_LABELS } from '../../supabase/functions/_shared/assist';

// Plan SC-13: the assistant gives a second opinion on the service only when the words did not settle it.
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on', pilot: [] as string[], consent: true, open: true }));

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

const asked = () => fake.functionCalls.filter(call => call.name === 'request-assist');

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
      : { data: [...ACCEPTED_TERMS, ...(state.consent ? [{ id: 'c-ai', user_id: USER_ID, purpose: 'ai_assist', version: CONSENT_VERSIONS.ai_assist, granted: true, at: '2030-01-01T10:00:00Z' }] : [])], error: null },
});

const renderPedido = (state?: { frase: string }) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[{ pathname: '/pedido', state }]}>
        <Routes>
          <Route path="/pedido" element={<Pedido />} />
          <Route path="/pedidos/:id" element={<p>Tela do pedido</p>} />
          <Route path="/entrar" element={<p>Tela de entrar</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const signIn = () => {
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
};

type Answer = ReturnType<FakeSupabase['functionsHandlers'][string]>;
let answer: () => Answer;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  state.pilot = [];
  state.consent = true;
  state.open = true;
  fake.reset();
  fake.tables = tables();
  fake.rpcs = { is_admin: () => ({ data: false, error: null }), ai_pilot_available: () => ({ data: state.open, error: null }) };
  answer = () => ({ data: { ok: true, data: { occupation_slug: 'jardineiro', urgent: false, summary: 'selva', suggestion_id: 's-1', clarification: 'quantidade' } }, error: null });
  fake.functionsHandlers = { 'request-assist': () => answer() };
});

const PHRASE = 'meu quintal virou uma selva';
/** Past the pause of 1.5 s after typing. */
const pause = () => act(() => new Promise(resolve => setTimeout(resolve, 1700)));
const open = async (phrase: string) => {
  const user = userEvent.setup();
  renderPedido();
  await user.type(await screen.findByLabelText(t.oQue), phrase);
  return user;
};

describe('a second opinion on the service (plan SC-13)', () => {
  it('names one service when the search is not sure; yes answers the question, goes on and sends nothing', async () => {
    signIn();
    const user = await open(PHRASE);
    expect(await screen.findByText(palpite.pergunta('Jardineiro'), undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(asked().map(call => (call.body as { text: string }).text)).toEqual([PHRASE]);
    await user.click(screen.getByRole('button', { name: palpite.sim }));
    expect(await screen.findByRole('heading', { name: t.onde })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Jardineiro' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: palpite.sim })).not.toBeInTheDocument();
    expect(fake.tableCalls.filter(call => call.table === 'requests' && call.op === 'insert')).toHaveLength(0);
    expect(fake.rpcCalls.filter(call => call.name === 'record_ai_pilot_event').map(call => (call.args as { p_event: string }).p_event)).toEqual(['shown', 'applied']);
  });

  it('no goes back to the list and does not ask again', async () => {
    signIn();
    const user = await open(PHRASE);
    await user.click(await screen.findByRole('button', { name: palpite.nao }, { timeout: 4000 }));
    expect(screen.queryByText(palpite.pergunta('Jardineiro'))).not.toBeInTheDocument();
    await pause();
    expect(asked()).toHaveLength(1);
  });

  it('is not asked when the search is sure', async () => {
    signIn();
    await open('minha pia está vazando');
    expect(await screen.findByRole('button', { name: 'Encanador' })).toBeInTheDocument();
    await pause();
    expect(asked()).toHaveLength(0);
  });

  it('is never asked for a visitor', async () => {
    await open(PHRASE);
    await pause();
    expect(asked()).toHaveLength(0);
    expect(fake.rpcCalls.filter(call => call.name === 'ai_pilot_available')).toHaveLength(0);
  });

  it('asks for the agreement first', async () => {
    signIn();
    state.consent = false;
    const user = await open(PHRASE);
    const agree = await screen.findByRole('button', { name: 'Concordo e quero usar' }, { timeout: 4000 });
    expect(asked()).toHaveLength(0);
    await user.click(agree);
    expect(await screen.findByText(palpite.pergunta('Jardineiro'))).toBeInTheDocument();
  });

  it('closed or out of service, the screen is the search as always, without an error', async () => {
    signIn();
    answer = () => ({ data: null, error: { message: 'x' } });
    const user = await open(PHRASE);
    await waitFor(() => expect(asked()).toHaveLength(1), { timeout: 4000 });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    state.open = false;
    await user.type(screen.getByLabelText(t.oQue), ' de novo');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks what is missing in the phrase over the phrase itself, at the end', async () => {
    signIn();
    const user = await open(PHRASE);
    await user.click(await screen.findByRole('button', { name: palpite.sim }, { timeout: 4000 }));
    await user.type(await screen.findByRole('textbox', { name: t.onde }), 'pinh');
    await user.click(await screen.findByRole('button', { name: 'Pinheiros' }));
    await user.click(await screen.findByRole('button', { name: t.quantoAntes }));
    const box = await screen.findByRole('textbox', { name: t.perguntaOpcional(REQUEST_CLARIFICATION_LABELS.quantidade) });
    expect(box).toHaveValue(PHRASE);
  });

  it('brings the phrase of another search', async () => {
    renderPedido({ frase: PHRASE });
    expect(await screen.findByLabelText(t.oQue)).toHaveValue(PHRASE);
  });
});
