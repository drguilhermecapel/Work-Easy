import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { expectAccessibleScreen } from '../a11y/contract';
import { profileRow, type FakeSupabase, type TableCall } from '../web/fakeSupabase';
import { chamarAgora as t } from '../../copy/cliente/chamarAgora';
import { pedido } from '../../copy/cliente/pedido';
import { pedidoVivo } from '../../copy/cliente/pedidoVivo';

// Plan SC-12: "Agora" in the guided request, the live call and the return to proposals.
const state = vi.hoisted(() => ({ on: true }));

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
        callNowEnabled: state.on,
        instantBookingEnabled: true,
      }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { CONSENT_VERSIONS } = await import('../../config/legal');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: Pedido } = await import('../../pages/cliente/Pedido');
const { default: PedidoDetalhe } = await import('../../pages/cliente/PedidoDetalhe');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';
const REQUEST = {
  id: 'req-1', client_id: USER_ID, occupation_slug: 'encanador', neighborhood_id: 'nb-lapa', description: 'Torneira vazando agora',
  preferred_dates: 'Agora', urgent: true, wanted_day: null, wanted_period: null, status: 'open',
  expires_at: '2030-01-08T12:00:00Z', created_at: '2030-01-02T11:59:00Z',
};
const calling = { told: 2, ends_at: '2030-01-02T15:05:00Z', live: true, booking: null as unknown };
let request: typeof REQUEST;
let call: typeof calling | null;
let range: Array<{ price_min_cents: number; price_max_cents: number }>;
let told: { data: unknown; error: unknown };

const calls = (name: string) => fake.rpcCalls.filter(item => item.name === name);
const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/pedido" element={<Pedido />} />
          <Route path="/pedidos/:id" element={<PedidoDetalhe />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  state.on = true;
  request = REQUEST;
  call = calling;
  range = [{ price_min_cents: 9000, price_max_cents: 12000 }];
  told = { data: 2, error: null };
  fake.reset();
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
  fake.tables = {
    profiles: () => ({ data: profileRow(USER_ID), error: null }),
    neighborhoods: () => ({ data: [{ id: 'nb-lapa', city: 'São Paulo', name: 'Lapa', slug: 'lapa', zone: 'Oeste' }], error: null }),
    requests: (item: TableCall) => ({ data: item.op === 'insert' ? { ...REQUEST, ...(item.payload as object), id: 'req-1' } : request, error: null }),
    proposals: () => ({ data: [], error: null }),
    consents: () => ({
      data: (['terms', 'privacy', 'age_declaration'] as const).map(purpose => ({
        id: purpose, user_id: USER_ID, purpose, version: CONSENT_VERSIONS[purpose], granted: true, at: '2030-01-01T10:00:00Z',
      })),
      error: null,
    }),
  };
  fake.rpcs = {
    is_admin: () => ({ data: false, error: null }),
    instant_options: () => ({ data: [], error: null }),
    call_now_range: () => ({ data: range, error: null }),
    call_now: () => told,
    request_live_status: () => ({
      data: { status: request.status, expires_at: REQUEST.expires_at, notified: 2, proposals: 0, eligible: 'many', renotify_after: '2099-01-01T00:00:00Z', call },
      error: null,
    }),
  };
});

const toWhen = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(await screen.findByRole('textbox', { name: pedido.onde }), 'lapa');
  await user.click(await screen.findByRole('button', { name: 'Lapa' }));
  await screen.findByRole('button', { name: pedido.quantoAntes });
};

describe('calling', () => {
  it('shows the price range before calling and never calls above it', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=encanador');
    await toWhen(user);
    await user.click(await screen.findByRole('button', { name: t.opcao }));
    expect(await screen.findByText(/custa de R\$\s90,00 a R\$\s120,00/)).toBeInTheDocument();
    expect(screen.getByText(t.comoFunciona)).toBeInTheDocument();
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: t.chamar }));
    expect(await screen.findByText(t.avisados(2))).toBeInTheDocument();
    expect(calls('call_now').map(item => item.args)).toEqual([{ p_request: 'req-1', p_max_price_cents: 12000 }]);
    const insert = fake.tableCalls.find(item => item.table === 'requests' && item.op === 'insert');
    expect(insert?.payload).toMatchObject({ urgent: true, preferred_dates: 'Agora' });
  });

  it('left while the call goes out, opened again and tapped again, is the same request', async () => {
    const user = userEvent.setup();
    const going: Array<() => void> = [];
    fake.rpcs.call_now = (() => new Promise(resolve => { going.push(() => resolve(told)); })) as never;
    window.history.replaceState(null, '', '/pedido?servico=encanador');
    onTestFinished(() => window.history.replaceState(null, '', '/'));
    render(
      <AuthProvider>
        <BrowserRouter>
          <Link to="/outra">Outra tela</Link>
          <Link to="/pedido?servico=encanador">De volta</Link>
          <Routes>
            <Route path="/pedido" element={<Pedido />} />
            <Route path="*" element={<p>Tela do pedido</p>} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>,
    );
    await toWhen(user);
    await user.click(await screen.findByRole('button', { name: t.opcao }));
    await user.click(await screen.findByRole('button', { name: t.chamar }));
    await waitFor(() => expect(going).toHaveLength(1));
    await user.click(screen.getByRole('link', { name: 'Outra tela' }));
    await user.click(screen.getByRole('link', { name: 'De volta' }));
    await user.click(await screen.findByRole('button', { name: t.chamar }));
    await waitFor(() => expect(going).toHaveLength(2));
    await act(async () => going.forEach(answer => answer()));
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    const sent = fake.tableCalls.filter(item => item.table === 'requests' && item.op === 'insert').map(item => (item.payload as { id: string }).id);
    expect(sent).toHaveLength(2);
    expect(new Set(sent).size).toBe(1);
  });

  it('says so when the call does not go out, and the request goes on', async () => {
    const user = userEvent.setup();
    told = { data: null, error: { code: 'P0001', message: 'rate_limited' } };
    call = null;
    renderAt('/pedido?servico=encanador');
    await toWhen(user);
    await user.click(await screen.findByRole('button', { name: t.opcao }));
    await user.click(await screen.findByRole('button', { name: t.chamar }));
    expect(await screen.findByText(t.naoChamou)).toBeInTheDocument();
    expect(screen.getByText(t.segueAberto)).toBeInTheDocument();
  });

  it('is not offered with the switch off', async () => {
    state.on = false;
    renderAt('/pedido?servico=encanador');
    await toWhen(userEvent.setup());
    expect(screen.queryByRole('button', { name: t.opcao })).not.toBeInTheDocument();
    expect(calls('call_now_range')).toHaveLength(0);
  });

  it('nor without anyone to call', async () => {
    range = [];
    renderAt('/pedido?servico=encanador');
    await toWhen(userEvent.setup());
    await waitFor(() => expect(calls('call_now_range')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: t.opcao })).not.toBeInTheDocument();
  });
});

describe('the wait', () => {
  it('changes by itself when someone accepts', async () => {
    renderAt('/pedidos/req-1');
    expect(await screen.findByText(t.chamando)).toBeInTheDocument();
    expect(screen.getByText(t.avisados(2))).toBeInTheDocument();
    expect(screen.queryByText(pedidoVivo.enviado)).not.toBeInTheDocument();
    request = { ...REQUEST, status: 'matched' };
    call = { ...calling, live: false, booking: { id: 'book-1', first_name: 'Carla', arrives_by: '2030-01-02T18:10:00Z', price_cents: 9000 } };
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByText(t.aceitou('Carla'))).toBeInTheDocument();
    expect(screen.getByText(/Chega até 15:10\. Preço: R\$\s90,00\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.abrir })).toHaveAttribute('href', '/atendimentos/book-1');
    expectAccessibleScreen();
  });

  it('goes back to proposals when no one accepts', async () => {
    call = { ...calling, live: false };
    renderAt('/pedidos/req-1');
    expect(await screen.findByText(t.semAceite)).toBeInTheDocument();
    expect(screen.getByText(t.segueAberto)).toBeInTheDocument();
    expect(screen.getByText(pedidoVivo.enviado)).toBeInTheDocument();
  });

  it('while someone is being called, what was told does not change and the form says why', async () => {
    const user = userEvent.setup();
    renderAt('/pedidos/req-1');
    expect(await screen.findByText(t.avisados(2))).toBeInTheDocument();
    await user.click(screen.getByText(pedidoVivo.mais));
    await user.click(screen.getByRole('button', { name: pedidoVivo.editar }));
    expect(await screen.findByText(pedidoVivo.descricaoTravada)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('an ordinary request shows no call', async () => {
    call = null;
    renderAt('/pedidos/req-1');
    expect(await screen.findByText(pedidoVivo.enviado)).toBeInTheDocument();
    expect(screen.queryByText(t.naoChamou)).not.toBeInTheDocument();
  });
});
