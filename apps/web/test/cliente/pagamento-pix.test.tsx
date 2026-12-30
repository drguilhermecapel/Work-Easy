import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CLIENT_ID, bookingRow, newWorld, noAdmin, paymentRow, worldTables, type FakeSupabase, type World } from './fake';
import { pagamento as t } from '../../copy/cliente/pagamento';
import { atendimento } from '../../copy/cliente/atendimento';
import { combinado } from '../../copy/cliente/combinado';
import { ERROR_MESSAGES } from '../../copy/comum/erros';

// Pix in one tap on the booking screen (plan SC-09). The address comes first (DD237), so
// these bookings already have one.

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS }),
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

const ADDRESS = { street: 'Rua das Flores', number: '120', complement: null, reference: null, editable: true };

/** What payments-create answers when it refuses. */
const refuse = (code: string) => () => ({ data: { ok: false, error: { code, message: 'x' } }, error: null });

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
  fake.reset();
  world = newWorld();
  world.bookings = [bookingRow()];
  fake.tables = worldTables(world);
  fake.rpcs = { ...noAdmin, booking_address: () => ({ data: ADDRESS, error: null }) };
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
    expect(screen.getByText(new RegExp(t.devolucao('').slice(0, 40)))).toBeInTheDocument();
    expect(screen.queryByText(/pagamento seguro/i)).not.toBeInTheDocument();

    await user().click(screen.getByRole('button', { name: t.pagar }));
    expect(await screen.findByLabelText(t.copiaCola)).toHaveValue(CHARGE.pix.payload);
    expect(screen.getByAltText(t.qrAlt)).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');
    expect(fake.functionCalls).toEqual([{ name: 'payments-create', body: { booking_id: 'book-1', method: 'pix' } }]);
    expect(screen.queryByRole('link', { name: /página de pagamento/ })).not.toBeInTheDocument();
  });

  it('says that a kept payment waits for the confirmation (DD240)', async () => {
    world.payments = [{ ...PENDING, escrow: true }];
    renderDetail();
    expect(await screen.findByText(t.destinoRetido)).toBeInTheDocument();
    expect(screen.queryByText(t.destino)).not.toBeInTheDocument();
  });

  it('gives the number of the service to who will ask for the money back', async () => {
    renderDetail();
    expect(await screen.findByText(/^Se o serviço não acontecer, peça a devolução .* BOOK-1\.$/)).toBeInTheDocument();
  });

  it('moves on by itself when the payment arrives', async () => {
    world.payments = [PENDING];
    renderDetail();
    expect(await screen.findByText(t.esperando)).toBeInTheDocument();

    world.payments = [{ ...PENDING, status: 'received' }];
    world.bookings = [bookingRow({ status: 'paid' })];
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByText(atendimento.pago)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.copiaCola)).not.toBeInTheDocument();
  });

  it('asks the address first, and then shows the payment (DD237)', async () => {
    let address: typeof ADDRESS | null = null;
    fake.rpcs.booking_address = () => ({ data: address, error: null });
    fake.rpcs.set_booking_address = () => {
      address = ADDRESS;
      return { data: null, error: null };
    };
    renderDetail();
    const u = user();
    // Sent empty: each missing line says what to write, the focus goes to the first and nothing leaves
    await u.click(await screen.findByRole('button', { name: combinado.salvar }));
    expect(screen.getByText(combinado.faltaRua)).toBeInTheDocument();
    expect(screen.getByText(combinado.faltaNumero)).toBeInTheDocument();
    expect(screen.getByLabelText(combinado.rua)).toHaveFocus();
    expect(address).toBeNull();
    await u.type(screen.getByLabelText(combinado.rua), 'Rua das Flores');
    expect(screen.queryByText(combinado.faltaRua)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.pagar })).not.toBeInTheDocument();
    await u.type(screen.getByLabelText(combinado.numero), '120');
    await u.click(screen.getByRole('button', { name: combinado.salvar }));
    expect(await screen.findByText(combinado.salvo)).toHaveFocus();
    expect(await screen.findByRole('button', { name: t.pagar })).toBeInTheDocument();
    expect(screen.getByText('Rua das Flores, 120')).toBeInTheDocument();
    expect(screen.queryByLabelText(combinado.rua)).not.toBeInTheDocument();
  });

  it('lets the client pay now and tell the address later', async () => {
    fake.rpcs.booking_address = () => ({ data: null, error: null });
    renderDetail();
    const u = user();
    await u.click(await screen.findByRole('button', { name: combinado.depois }));
    expect(screen.getByRole('button', { name: t.pagar })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: atendimento.informarEndereco }));
    expect(screen.getByLabelText(combinado.rua)).toBeInTheDocument();
  });

  it('takes the focus to the payment that opens in the place of the address', async () => {
    fake.rpcs.booking_address = () => ({ data: null, error: null });
    renderDetail();
    await user().click(await screen.findByRole('button', { name: combinado.depois }));
    expect(screen.getByRole('heading', { name: /^Pagamento: / })).toHaveFocus();
  });

  it('shows the payment even when the address cannot be read', async () => {
    fake.rpcs.booking_address = () => ({ data: null, error: { message: 'Failed to fetch' } });
    renderDetail();
    expect(await screen.findByRole('button', { name: t.pagar })).toBeInTheDocument();
    expect(screen.getByText(combinado.enderecoFalhou)).toBeInTheDocument();
    expect(screen.queryByLabelText(combinado.rua)).not.toBeInTheDocument();
    fake.rpcs.booking_address = () => ({ data: ADDRESS, error: null });
    await user().click(screen.getByRole('button', { name: combinado.tentar }));
    expect(await screen.findByText('Rua das Flores, 120')).toBeInTheDocument();
  });

  it('keeps the address being typed when the payment arrives', async () => {
    fake.rpcs.booking_address = () => ({ data: null, error: null });
    world.payments = [PENDING];
    renderDetail();
    const u = user();
    await u.type(await screen.findByLabelText(combinado.rua), 'Rua de Teste');
    world.payments = [{ ...PENDING, status: 'received' }];
    world.bookings = [bookingRow({ status: 'paid' })];
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByText(atendimento.pago)).toBeInTheDocument();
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
    expect(screen.queryByText(atendimento.pago)).not.toBeInTheDocument();
    fake.tables.bookings = read;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByText(atendimento.pago)).toBeInTheDocument();
  });

  it('shows the open charge again without creating another', async () => {
    world.payments = [PENDING];
    renderDetail();
    expect(await screen.findByLabelText(t.copiaCola)).toHaveValue(CHARGE.pix.payload);
    expect(screen.queryByRole('button', { name: t.pagar })).not.toBeInTheDocument();
    expect(fake.functionCalls).toEqual([]);
  });

  it.each(['in_progress', 'completed', 'released'])('a Pix that was open when the job started can still be paid (%s), and no other is made', async status => {
    world.bookings = [bookingRow({ status })];
    world.payments = [PENDING];
    renderDetail();
    expect(await screen.findByLabelText(t.copiaCola)).toHaveValue(CHARGE.pix.payload);
    // The server refuses a new charge from here on
    expect(screen.queryByRole('button', { name: t.maisOpcoes })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.pagar })).not.toBeInTheDocument();

    world.payments = [{ ...PENDING, status: 'received' }];
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    await waitFor(() => expect(screen.queryByLabelText(t.copiaCola)).not.toBeInTheDocument());
  });

  it('after its day, the Pix of a job that started leaves the screen', async () => {
    world.bookings = [bookingRow({ status: 'in_progress' })];
    world.payments = [{ ...PENDING, due_date: '2030-01-10' }];
    renderDetail();
    expect(await screen.findByText(atendimento.andamento)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.copiaCola)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.pagar })).not.toBeInTheDocument();
  });

  it('a canceled service with a Pix still open says not to pay it', async () => {
    world.bookings = [bookingRow({ status: 'canceled' })];
    world.payments = [PENDING];
    renderDetail();
    expect(await screen.findByText(`${atendimento.cancelado} ${atendimento.cancelarPixAberto}`)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.copiaCola)).not.toBeInTheDocument();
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
    // A question, not a mistake: no red line, and the focus is in the field
    expect(await screen.findByLabelText(t.documentoTitulo)).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Without the number, the button says what is missing and asks nothing to the server
    await u.click(screen.getByRole('button', { name: t.pagar }));
    expect(screen.getByRole('alert')).toHaveTextContent(t.documentoFalta);
    expect(fake.functionCalls).toHaveLength(1);
    await u.type(screen.getByLabelText(t.documentoTitulo), '529.982.247-25');
    await u.click(screen.getByRole('button', { name: t.pagar }));
    await screen.findByLabelText(t.copiaCola);
    expect(fake.functionCalls[1]).toEqual({ name: 'payments-create', body: { booking_id: 'book-1', method: 'pix', cpf_cnpj: '52998224725' } });
  });

  it('rejects a malformed CPF before asking the server again', async () => {
    fake.functionsHandlers['payments-create'] = refuse('cpf_cnpj_required');
    renderDetail();
    const u = user();
    await u.click(await screen.findByRole('button', { name: t.pagar }));
    await u.type(await screen.findByLabelText(t.documentoTitulo), '123');
    await u.click(screen.getByRole('button', { name: t.pagar }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Informe um CPF (11 números) ou CNPJ (14 números) válido.'));
    expect(fake.functionCalls).toHaveLength(1);
  });

  it.each([
    ['provider_payment_account_missing', 'Este profissional ainda não ativou o recebimento pelo app.'],
    ['already_paid', ERROR_MESSAGES.already_paid],
  ])('says why there is no Pix (%s)', async (code, message) => {
    fake.functionsHandlers['payments-create'] = refuse(code);
    renderDetail();
    await user().click(await screen.findByRole('button', { name: t.pagar }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    // The way to combine it with the professional is on the same screen
    expect(screen.getByRole('heading', { name: combinado.contatoTitulo })).toBeInTheDocument();
  });

  it('takes the ways to pay away when the professional has no account to receive', async () => {
    fake.functionsHandlers['payments-create'] = refuse('provider_payment_account_missing');
    renderDetail();
    await user().click(await screen.findByRole('button', { name: t.pagar }));
    await screen.findByRole('alert');
    for (const name of [t.pagar, t.maisOpcoes]) expect(screen.queryByRole('button', { name }), name).not.toBeInTheDocument();
    // The button that was tapped is gone: the focus goes to why
    expect(screen.getByRole('alert').parentElement).toHaveFocus();
  });

  it('keeps the page of a card charge that was open when the professional has no account to receive', async () => {
    world.payments = [paymentRow({ status: 'pending', method: 'credit_card', invoice_url: CHARGE.invoice_url, due_date: '2030-01-12' })];
    fake.functionsHandlers['payments-create'] = refuse('provider_payment_account_missing');
    renderDetail();
    await user().click(await screen.findByRole('button', { name: t.pagar }));
    await screen.findByRole('alert');
    expect(screen.getByRole('link', { name: t.abrirPagina })).toHaveAttribute('href', CHARGE.invoice_url);
  });

  it('says that the payment is not ready yet when it was not set up', async () => {
    fake.functionsHandlers['payments-create'] = refuse('payments_not_configured');
    renderDetail();
    await user().click(await screen.findByRole('button', { name: t.pagar }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_MESSAGES.not_configured);
  });

  it('leads to the account when the name is missing', async () => {
    fake.functionsHandlers['payments-create'] = refuse('profile_incomplete');
    renderDetail();
    await user().click(await screen.findByRole('button', { name: t.pagar }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_MESSAGES.profile_incomplete);
    expect(screen.getByRole('link', { name: t.minhaConta })).toHaveAttribute('href', '/conta');
  });

  it('copies the code of the Pix', async () => {
    fake.functionsHandlers['payments-create'] = () => ({ data: { ok: true, data: CHARGE }, error: null });
    renderDetail();
    const u = user();
    await u.click(await screen.findByRole('button', { name: t.pagar }));
    await u.click(await screen.findByRole('button', { name: t.copiar }));
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe(CHARGE.pix.payload));
  });

  it('only opens the page of a payment over https', async () => {
    fake.functionsHandlers['payments-create'] = () => ({
      data: { ok: true, data: { ...CHARGE, method: 'credit_card', pix: null, invoice_url: 'javascript:alert(1)' } },
      error: null,
    });
    renderDetail();
    const u = user();
    await u.click(await screen.findByRole('button', { name: t.maisOpcoes }));
    await u.click(screen.getByRole('button', { name: t.cartao }));
    await waitFor(() => expect(fake.functionCalls).toHaveLength(1));
    expect(screen.queryByRole('link', { name: t.abrirPagina })).not.toBeInTheDocument();
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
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
    // The card is typed on the page of the payment, never here
    expect(screen.getByText(t.outraPagina)).toBeInTheDocument();
    expect(screen.queryByLabelText(/número do cartão|cvv|validade/i)).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: t.cartao }));
    expect(await screen.findByRole('link', { name: t.abrirPagina })).toHaveAttribute('href', CHARGE.invoice_url);
    expect(fake.functionCalls[0]).toEqual({ name: 'payments-create', body: { booking_id: 'book-1', method: 'credit_card' } });
  });
});
