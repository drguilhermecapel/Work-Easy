import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CLIENT_ID, bookingRow, newWorld, noAdmin, paymentRow, worldTables, type FakeSupabase, type World } from './fake';
import { pagamento as t } from '../../copy/cliente/pagamento';
import { combinado } from '../../copy/cliente/combinado';

// Pix in one tap on the booking screen (plan SC-09), behind ui_journeys.cliente.
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on' }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: state.journey } }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: AtendimentoDetalhe } = await import('../../pages/cliente/AtendimentoDetalhe');
const fake = supabase as unknown as FakeSupabase;

let world: World;

const CHARGE = {
  payment_id: 'pay-1',
  method: 'pix',
  status: 'pending',
  amount_cents: 18000,
  due_date: '2030-01-12',
  invoice_url: 'https://sandbox.asaas.com/i/abc123',
  pix: { payload: '00020126580014br.gov.bcb.pix0136abc', qr_code_base64: 'iVBORw0KGgo=' },
  reused: false,
};
const PENDING = paymentRow({
  status: 'pending',
  pix_payload: CHARGE.pix.payload,
  pix_qr_code: CHARGE.pix.qr_code_base64,
  invoice_url: CHARGE.invoice_url,
  due_date: '2030-01-12',
});

const renderDetail = () =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/atendimentos/book-1']}>
        <Routes>
          <Route path="/atendimentos/:id" element={<AtendimentoDetalhe />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2030-01-11T15:00:00Z') });
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  fake.reset();
  world = newWorld();
  world.bookings = [bookingRow()];
  fake.tables = worldTables(world);
  fake.rpcs = { ...noAdmin };
  fake.session = { access_token: 't', user: { id: CLIENT_ID, email: 'maria@example.com' } };
});

afterEach(() => {
  vi.useRealTimers();
});

describe('paying with Pix (plan SC-09)', () => {
  it('one tap shows the QR code and the copy-and-paste code, with the two sentences before', async () => {
    fake.functionsHandlers['payments-create'] = () => ({ data: { ok: true, data: CHARGE }, error: null });
    renderDetail();
    expect(await screen.findByText(t.destino)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(t.devolucao))).toBeInTheDocument();
    expect(screen.queryByText(/pagamento seguro/i)).not.toBeInTheDocument();

    await user().click(screen.getByRole('button', { name: t.pagar }));
    expect(await screen.findByLabelText(t.copiaCola)).toHaveValue(CHARGE.pix.payload);
    expect(screen.getByAltText(t.qrAlt)).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');
    expect(fake.functionCalls).toEqual([{ name: 'payments-create', body: { booking_id: 'book-1', method: 'pix' } }]);
    expect(screen.queryByRole('link', { name: /página de pagamento/ })).not.toBeInTheDocument();
  });

  it('moves on by itself when the payment arrives', async () => {
    world.payments = [PENDING];
    renderDetail();
    expect(await screen.findByText(t.esperando)).toBeInTheDocument();

    world.payments = [{ ...PENDING, status: 'received' }];
    world.bookings = [bookingRow({ status: 'paid' })];
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByText(t.recebidoTitulo)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.copiaCola)).not.toBeInTheDocument();
  });

  it('keeps the address being typed when the payment arrives', async () => {
    world.payments = [PENDING];
    renderDetail();
    const u = user();
    await u.type(await screen.findByLabelText(combinado.rua), 'Rua de Teste');
    world.payments = [{ ...PENDING, status: 'received' }];
    world.bookings = [bookingRow({ status: 'paid' })];
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByText(t.recebidoTitulo)).toBeInTheDocument();
    expect(screen.getByLabelText(combinado.rua)).toHaveValue('Rua de Teste');
  });

  it('asks again when the page could not be read right after the payment', async () => {
    world.payments = [PENDING];
    renderDetail();
    expect(await screen.findByText(t.esperando)).toBeInTheDocument();
    world.payments = [{ ...PENDING, status: 'received' }];
    world.bookings = [bookingRow({ status: 'paid' })];
    const read = fake.tables.bookings;
    fake.tables.bookings = () => ({ data: null, error: { message: 'Failed to fetch' } });
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.queryByText(t.recebidoTitulo)).not.toBeInTheDocument();
    fake.tables.bookings = read;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByText(t.recebidoTitulo)).toBeInTheDocument();
  });

  it('shows the open charge again without creating another', async () => {
    world.payments = [PENDING];
    renderDetail();
    expect(await screen.findByLabelText(t.copiaCola)).toHaveValue(CHARGE.pix.payload);
    expect(screen.queryByRole('button', { name: t.pagar })).not.toBeInTheDocument();
    expect(fake.functionCalls).toEqual([]);
  });

  it('a card charge left open still lets the client pay with Pix', async () => {
    world.payments = [paymentRow({ status: 'pending', method: 'credit_card', invoice_url: CHARGE.invoice_url, due_date: '2030-01-12' })];
    fake.functionsHandlers['payments-create'] = () => ({ data: { ok: true, data: CHARGE }, error: null });
    renderDetail();
    expect(await screen.findByRole('link', { name: t.abrirPagina })).toHaveAttribute('href', CHARGE.invoice_url);
    await user().click(screen.getByRole('button', { name: t.pagar }));
    expect(await screen.findByLabelText(t.copiaCola)).toHaveValue(CHARGE.pix.payload);
    expect(screen.getByRole('heading', { name: t.qrTitulo })).toHaveFocus();
  });

  it('"Verificar agora" says when nothing arrived yet', async () => {
    world.payments = [PENDING];
    renderDetail();
    await user().click(await screen.findByRole('button', { name: t.verificar }));
    expect(await screen.findByText(t.aindaNao)).toBeInTheDocument();
  });

  it('asks the CPF in the same panel only when the server needs it, then tries again', async () => {
    let calls = 0;
    fake.functionsHandlers['payments-create'] = () => {
      calls += 1;
      return calls === 1
        ? { data: { ok: false, error: { code: 'cpf_cnpj_required', message: 'Informe o CPF ou CNPJ' } }, error: null }
        : { data: { ok: true, data: CHARGE }, error: null };
    };
    renderDetail();
    expect(screen.queryByLabelText(t.documentoTitulo)).not.toBeInTheDocument();
    const u = user();
    await u.click(await screen.findByRole('button', { name: t.pagar }));
    await u.type(await screen.findByLabelText(t.documentoTitulo), '529.982.247-25');
    await u.click(screen.getByRole('button', { name: t.pagar }));
    await screen.findByLabelText(t.copiaCola);
    expect(fake.functionCalls[1]).toEqual({ name: 'payments-create', body: { booking_id: 'book-1', method: 'pix', cpf_cnpj: '52998224725' } });
  });

  it('keeps card and boleto under "Outras formas de pagar"', async () => {
    fake.functionsHandlers['payments-create'] = () => ({
      data: { ok: true, data: { ...CHARGE, method: 'credit_card', pix: null } },
      error: null,
    });
    renderDetail();
    await screen.findByRole('button', { name: t.pagar });
    expect(screen.queryByRole('button', { name: t.cartao })).not.toBeInTheDocument();
    const u = user();
    await u.click(screen.getByRole('button', { name: t.maisOpcoes }));
    expect(screen.getByRole('button', { name: t.boleto })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: t.cartao }));
    expect(await screen.findByRole('link', { name: t.abrirPagina })).toHaveAttribute('href', CHARGE.invoice_url);
    expect(fake.functionCalls[0]).toEqual({ name: 'payments-create', body: { booking_id: 'book-1', method: 'credit_card' } });
  });

  it('with the switch off, keeps the old panel', async () => {
    state.journey = 'off';
    localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'off' }));
    renderDetail();
    expect(await screen.findByRole('button', { name: 'Gerar cobrança' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: t.pagar })).not.toBeInTheDocument());
  });
});
