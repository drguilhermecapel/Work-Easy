import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { aprovacao } from '../../copy/trabalho/aprovacao';
import { cobrancas as t } from '../../copy/trabalho/cobrancas';
import { ganhos } from '../../copy/trabalho/ganhos';
import { inicio } from '../../copy/trabalho/inicio';
import { simples } from '../../copy/trabalho/simples';
import { ERROR_MESSAGES } from '../../lib/errors';
import { formatCents } from '../../lib/money';
import { expectAccessibleScreen } from '../a11y/contract';
import { blobText, captureDownloads } from './download';
import { baseTables, functionData, functionError, isEq, ok, providerRow, signInProvider, type ProFake, type TableCall } from './fake';

// "Cobranças": what to charge, who pays and the message ready to send.

// Whether who works can open a receiving account (DD258)
const receiving = vi.hoisted(() => ({ open: true }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, receivingAccountsEnabled: receiving.open }) };
});
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

const CPF = '529.982.247-25';
const PIX = '00020126580014br.gov.bcb.pix-codigo-de-teste';
const PAGE = 'https://pagamento.example.com/i/abc123';
// The money format has a space that does not break, and the queries read every space as a plain one
const plain = (text: string | null) => (text ?? '').replace(/\s/g, ' ');
const money = (cents: number) => plain(formatCents(cents));
const [R150, R4500] = [money(15000), money(450000)];

const booking = (over: Record<string, unknown> = {}) => ({
  id: 'b-1', client_id: null, provider_client_id: 'cli-1', occupation_slug: 'diarista', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)', price_cents: 15000,
  status: 'completed', origin: 'own', platform_fee_cents: 0, notes: null, canceled_reason: null, created_at: '2030-01-01T12:00:00Z', ...over,
});
const quote = (over: Record<string, unknown> = {}) => ({
  id: 'q-1', provider_id: 'prov-1', provider_client_id: null, client_name: 'Marta Lima', client_phone: '+5511988887777', title: 'Reforma do banheiro', items: [], total_cents: 450000,
  valid_until: null, notes: null, status: 'accepted', public_token: 'tok', created_at: '2030-01-01T12:00:00Z', updated_at: '2030-01-01T12:00:00Z', ...over,
});
const client = (over: Record<string, unknown> = {}) => ({
  id: 'cli-1', client_id: null, name: 'Carlos Dias', phone: '+5511987654321', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z', cpf_cnpj: null, ...over,
});
const payment = (over: Record<string, unknown> = {}) => ({
  id: 'pay-0', booking_id: 'b-1', quote_id: null, method: 'pix', amount_cents: 15000, platform_fee_cents: 0, status: 'pending', invoice_url: PAGE, pix_qr_code: null, pix_payload: PIX,
  due_date: '2030-01-20', created_at: '2030-01-05T12:00:00Z', ...over,
});
const charge = (over: Record<string, unknown> = {}) => ({
  payment_id: 'pay-1', asaas_payment_id: 'x', method: 'pix', status: 'pending', amount_cents: 15000, due_date: '2030-01-16', invoice_url: PAGE, pix: { payload: PIX, qr_code_base64: 'iVBORw0KGgo=' }, reused: false, ...over,
});

let account: Record<string, unknown> | null;
let bookings: unknown[];
let quotes: unknown[];
let payments: unknown[];
let clients: Array<Record<string, unknown>>;

const open = (path = '/pro/cobrancas', provider = providerRow()) => {
  fake.tables = {
    ...baseTables({ provider }),
    provider_payment_accounts: () => ok(account),
    payments: () => ok(payments),
    bookings: () => ok(bookings),
    quotes: () => ok(quotes),
    provider_clients: (call: TableCall) => {
      if (call.op === 'insert') {
        clients = [...clients, client({ id: 'cli-new', ...(call.payload as object) })];
        return ok(clients.at(-1));
      }
      if (call.op === 'update') {
        clients = clients.map(item => (isEq(call, 'id', item.id) ? { ...item, ...(call.payload as object) } : item));
        return ok(clients.find(item => isEq(call, 'id', item.id)) ?? null);
      }
      return ok(clients);
    },
  };
  return renderPro(path);
};

const what = () => screen.queryByRole('group', { name: t.oQue });
const answers = (group: HTMLElement | null) => within(group as HTMLElement).getAllByRole('radio').map(radio => [radio.closest('label')?.textContent, (radio as HTMLInputElement).checked]);
const writes = () => fake.tableCalls.filter(call => call.table === 'provider_clients' && call.op !== 'select').map(call => [call.op, call.payload]);
const send = () => screen.getByRole('button', { name: t.fazer });

beforeEach(() => {
  receiving.open = true;
  localStorage.clear();
  sessionStorage.clear();
  fake.reset();
  signInProvider(fake);
  account = { status: 'active', created_at: '2026-10-01T00:00:00Z' };
  bookings = [booking()];
  quotes = [];
  payments = [];
  clients = [client()];
  fake.functionsHandlers['charges-create'] = () => functionData(charge());
});

describe('/pro/cobrancas: before the first charge', () => {
  it('says that it opens after the approval, and reads no payment before it', async () => {
    const review = open('/pro/cobrancas', providerRow({ status: 'pending_review' }));
    expect(await screen.findByRole('heading', { name: aprovacao.emAnalise })).toBeInTheDocument();
    expect(screen.getByText(aprovacao.cobrancas.depois)).toBeInTheDocument();
    review.unmount();

    const draft = open('/pro/cobrancas', providerRow({ status: 'draft' }));
    expect(await screen.findByRole('heading', { name: aprovacao.cobrancas.falta })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: aprovacao.terminar })).toHaveAttribute('href', '/pro/cadastro');
    draft.unmount();

    open('/pro/cobrancas', providerRow({ status: 'suspended' }));
    expect(await screen.findByRole('heading', { name: inicio.passos.suspenso.titulo })).toBeInTheDocument();
    expect(fake.tableCalls.filter(call => call.table === 'payments')).toEqual([]);
  });

  it('asks where to receive first, with the way there', async () => {
    account = null;
    open();
    expect(await screen.findByRole('heading', { name: t.semConta })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.cadastrar })).toHaveAttribute('href', '/pro/ganhos#conta');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByAltText('Serviços financeiros Asaas')).toBeVisible();
    expect(document.body.textContent).not.toMatch(/dados fiscais|CRM|vencimento|fatura/i);
  });

  it('says that nobody is charged here while no account can be opened, without a way to open one (DD258)', async () => {
    receiving.open = false;
    account = null;
    open();
    expect(await screen.findByRole('heading', { name: t.fechada })).toBeInTheDocument();
    expect(screen.getByText(ganhos.conta.direto)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: t.cadastrar })).not.toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('says that the account is being prepared, or that somebody has to help, without a form', async () => {
    account = { status: 'creating', created_at: new Date().toISOString() };
    const preparing = open();
    expect(await screen.findByText(ganhos.conta.preparando)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    preparing.unmount();

    account = { status: 'rejected', created_at: '2026-10-01T00:00:00Z' };
    open();
    expect(await screen.findByText(ganhos.conta.ajuda)).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('says what makes something to charge appear when there is nothing', async () => {
    // A job of the platform is paid by the client in the request, and a canceled one is not charged
    bookings = [booking({ id: 'b-2', origin: 'platform' }), booking({ id: 'b-3', status: 'canceled' })];
    open();
    expect(await screen.findByRole('heading', { name: t.nada })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.verClientes })).toHaveAttribute('href', '/pro/clientes');
    expect(screen.queryByRole('heading', { name: t.suas })).not.toBeInTheDocument();
  });

  it('says the data could not be read and offers to try again', async () => {
    open();
    fake.tables.payments = () => ({ data: null, error: { code: '08006', message: 'connection failure', details: null, hint: null } });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fake.tables.payments = () => ok([]);
    await userEvent.setup().click(screen.getByRole('button', { name: /Tentar de novo/ }));
    expect(await screen.findByRole('heading', { name: t.nova })).toBeInTheDocument();
  });
});

describe('/pro/cobrancas: charging', () => {
  it('has the only job chosen, asks just for the CPF and leaves the message ready to send', async () => {
    const user = userEvent.setup();
    open();
    expect(await screen.findByText(t.vaiCobrar(R150, 'Carlos Dias'))).toBeInTheDocument();
    expect(screen.getByText('Diarista, 15/01/2030, 09:00 às 13:00')).toBeInTheDocument();
    // Nothing to choose from: neither question is asked
    expect(what()).not.toBeInTheDocument();
    expect(screen.queryByText(t.quemPaga)).not.toBeInTheDocument();
    // What few people change is folded
    expect(screen.getByText(t.forma)).not.toBeVisible();
    expectAccessibleScreen();
    await user.type(screen.getByLabelText(t.cpf), CPF);
    await user.click(send());

    const ready = (await screen.findByText(t.pronta(R150))).closest('[role="status"]');
    expect(ready).toHaveFocus();
    expect(ready).toHaveTextContent(t.mande);
    // The document goes to the list of clients first; the charge names neither it nor the client
    expect(writes()).toEqual([['update', { cpf_cnpj: '52998224725' }]]);
    expect(fake.functionCalls).toEqual([{ name: 'charges-create', body: { booking_id: 'b-1', method: 'pix' } }]);
    const whatsapp = screen.getByRole('link', { name: t.whatsapp });
    expect(whatsapp).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(decodeURIComponent(whatsapp.getAttribute('href') ?? '')).toContain(PAGE);
    expect(decodeURIComponent(whatsapp.getAttribute('href') ?? '')).toContain('prestados pelo Asaas');
    expect(screen.getByAltText(t.codigoQr)).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');

    await user.click(screen.getByText(t.outrosJeitos));
    expect(screen.getByLabelText(t.copiaCola)).toHaveValue(PIX);
    await user.click(screen.getByRole('button', { name: t.copiar }));
    expect(await navigator.clipboard.readText()).toBe(PIX);
    expect(screen.getByRole('link', { name: t.pagina })).toHaveAttribute('href', PAGE);
    // Nothing else to charge: nothing else is offered
    expect(screen.queryByRole('button', { name: t.outra })).not.toBeInTheDocument();
    expectAccessibleScreen();
    expect(screen.getByAltText('Serviços financeiros Asaas')).toBeVisible();
    expect(document.body.textContent).not.toMatch(/CRM/);
  });

  it('says under each field what is missing and sends nothing', async () => {
    quotes = [quote({ client_name: null })];
    const user = userEvent.setup();
    open();
    const job = await screen.findByLabelText('Carlos Dias, 15/01/2030');
    expect(answers(what())).toEqual([['Carlos Dias, 15/01/2030', false], [`${ganhos.cliente}, Reforma do banheiro`, false]]);
    await user.click(send());
    expect(job).toHaveFocus();
    expect(what()).toHaveAccessibleDescription(t.problemas.target);

    // A quote without a name says who will pay in the main part of the form
    await user.click(screen.getByLabelText(`${ganhos.cliente}, Reforma do banheiro`));
    expect(screen.getByText(t.vaiCobrar(R4500))).toBeInTheDocument();
    expect(screen.queryByLabelText(t.cpf)).not.toBeInTheDocument();
    await user.click(send());
    const who = screen.getByRole('group', { name: t.quemPaga });
    expect(who).toHaveAccessibleDescription(t.problemas.payer);
    expect(within(who).getByLabelText('Carlos Dias')).toHaveFocus();
    expectAccessibleScreen();

    await user.click(within(who).getByLabelText('Carlos Dias'));
    await user.click(send());
    const cpf = screen.getByLabelText(t.cpf);
    expect(cpf).toHaveFocus();
    expect(cpf).toHaveAccessibleDescription(`${t.cpfDica} ${t.problemas.document}`);
    expect(fake.functionCalls).toEqual([]);

    await user.type(cpf, CPF);
    expect(screen.queryByText(t.problemas.document)).not.toBeInTheDocument();
    fake.functionsHandlers['charges-create'] = () => functionData(charge({ amount_cents: 450000 }));
    await user.click(send());
    await screen.findByText(t.pronta(R4500));
    expect(fake.functionCalls).toEqual([{ name: 'charges-create', body: { quote_id: 'q-1', method: 'pix', provider_client_id: 'cli-1' } }]);
  });

  it('charges the person named in the quote without another question, and puts the client in the list only once', async () => {
    bookings = [];
    quotes = [quote()];
    clients = [];
    let tries = 0;
    fake.functionsHandlers['charges-create'] = () => (++tries === 1 ? functionError(503, 'asaas_unavailable') : functionData(charge({ amount_cents: 450000 })));
    const user = userEvent.setup();
    open('/pro/cobrancas?orcamento=q-1');
    expect(await screen.findByText(t.vaiCobrar(R4500, 'Marta Lima'))).toBeInTheDocument();
    // Who pays can still be changed, out of the way
    expect(screen.getByText(t.quemPaga)).not.toBeVisible();
    expect(screen.getByLabelText(t.clienteNovo('Marta Lima'))).toBeChecked();
    await user.type(screen.getByLabelText(t.cpf), CPF);
    await user.click(send());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await waitFor(() => expect(send()).toBeEnabled());

    await user.click(send());
    await screen.findByText(t.pronta(R4500));
    expect(writes()).toEqual([['insert', { id: expect.any(String), name: 'Marta Lima', phone: '+5511988887777', email: null, notes: null, cpf_cnpj: '52998224725', provider_id: 'prov-1' }]]);
    expect(fake.functionCalls.map(call => call.body)).toEqual(Array(2).fill({ quote_id: 'q-1', method: 'pix', provider_client_id: clients[0].id }));
  });

  it('asks who pays when the list already has somebody with the name of the quote', async () => {
    bookings = [];
    quotes = [quote({ client_name: 'carlos dias' })];
    open();
    const who = await screen.findByRole('group', { name: t.quemPaga });
    expect(who).toBeVisible();
    expect(answers(who)).toEqual([[t.clienteNovo('carlos dias'), false], ['Carlos Dias', false]]);
  });

  it('sends the person to the list of clients when a quote has no name and nobody is there to choose', async () => {
    bookings = [];
    quotes = [quote({ client_name: null })];
    clients = [];
    open();
    expect(await screen.findByText(t.semNome)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.verClientes })).toHaveAttribute('href', '/pro/clientes');
    expect(screen.queryByText(t.quemPaga)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.fazer })).not.toBeInTheDocument();
  });

  it('opens a list for many jobs, with the ones nearest to today first', async () => {
    const away = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    bookings = [-300, -40, -6, -1, 3, 20].map((days, index) => booking({ id: `b-${index}`, provider_client_id: `cli-${index}`, period: `[${away(days)},${away(days + 0.1)})` }));
    clients = ['Ana', 'Bia', 'Carla', 'Davi', 'Eva', 'Fábio'].map((name, index) => client({ id: `cli-${index}`, name, cpf_cnpj: '52998224725' }));
    const user = userEvent.setup();
    open();
    await screen.findByRole('heading', { name: t.nova });
    await user.click(send());
    const list = screen.getByRole('button', { name: new RegExp(`^${t.oQue.replace('?', '\\?')}`) });
    expect(list).toHaveFocus();
    expect(list).toHaveAccessibleDescription(t.problemas.target);
    await user.click(list);
    const rows = within(screen.getByRole('dialog', { name: t.oQue })).getAllByRole('listitem');
    expect(rows.map(row => row.textContent?.split(',')[0])).toEqual(['Davi', 'Eva', 'Carla', 'Fábio', 'Bia', 'Ana']);
    await user.click(within(rows[0]).getByRole('button'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(send());
    await screen.findByText(t.pronta(R150));
    expect(fake.functionCalls).toEqual([{ name: 'charges-create', body: { booking_id: 'b-3', method: 'pix' } }]);
  });

  it('takes the way of paying and the last day from "Mais opções"', async () => {
    fake.functionsHandlers['charges-create'] = () => functionData(charge({ method: 'credit_card', pix: null, reused: true }));
    clients = [client({ cpf_cnpj: '52998224725' })];
    const user = userEvent.setup();
    open();
    // The CPF is already saved: nothing to type
    expect(await screen.findByLabelText(t.trocarCpf)).not.toBeVisible();
    await user.click(screen.getByText(simples.maisOpcoes));
    expect(answers(screen.getByRole('group', { name: t.forma }))).toEqual([['Pix', true], ['Boleto', false], ['Cartão', false], ['O cliente escolhe', false]]);
    await user.click(screen.getByLabelText(t.formas.credit_card));
    fireEvent.change(screen.getByLabelText(t.ate), { target: { value: '2030-02-01' } });
    await user.click(send());

    expect(await screen.findByText(t.jaExistia)).toBeInTheDocument();
    expect(screen.getByText(t.cartao)).toBeInTheDocument();
    expect(writes()).toEqual([]);
    expect(fake.functionCalls).toEqual([{ name: 'charges-create', body: { booking_id: 'b-1', method: 'credit_card', due_date: '2030-02-01' } }]);
    expect(screen.queryByAltText(t.codigoQr)).not.toBeInTheDocument();
    // The card is never written here
    expect(screen.queryByLabelText(/número do cartão|cvv/i)).not.toBeInTheDocument();
  });

  it('says under the field that the CPF is wrong, before anything is saved or charged', async () => {
    const user = userEvent.setup();
    open();
    const cpf = await screen.findByLabelText(t.cpf);
    await user.type(cpf, '529.982.247-26');
    await user.click(send());
    await waitFor(() => expect(cpf).toHaveAccessibleDescription(`${t.cpfDica} ${t.problemas.wrongDocument}`));
    expect(cpf).toHaveFocus();
    expect(cpf).toHaveValue('529.982.247-26');
    expect([writes(), fake.functionCalls]).toEqual([[], []]);
  });

  it('says why the charge was not made, keeps the choice and does not ask again for a CPF already saved', async () => {
    fake.functionsHandlers['charges-create'] = () => functionError(409, 'already_paid');
    const user = userEvent.setup();
    open();
    await user.type(await screen.findByLabelText(t.cpf), CPF);
    await user.click(send());
    expect(await screen.findByRole('alert')).toHaveTextContent(/já foi pago/);
    expect(screen.getByText(t.vaiCobrar(R150, 'Carlos Dias'))).toBeInTheDocument();
    expect(screen.queryByLabelText(t.cpf)).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.trocarCpf)).toHaveValue('');
    expect(screen.queryByText(t.mande)).not.toBeInTheDocument();
  });

  it('does not choose by itself what is waiting for the client to pay, and still lets it be charged in another way', async () => {
    clients = [client({ cpf_cnpj: '52998224725' })];
    payments = [payment({ due_date: '2999-01-01' })];
    const waiting = open();
    await screen.findByRole('heading', { name: t.nova });
    expect(answers(what())).toEqual([['Carlos Dias, 15/01/2030', false]]);
    await userEvent.setup().click(screen.getByLabelText('Carlos Dias, 15/01/2030'));
    expect(screen.getByText(t.vaiCobrar(R150, 'Carlos Dias'))).toBeInTheDocument();
    waiting.unmount();

    // With the last day behind, it is something to charge again
    payments = [payment({ due_date: '2026-01-02' })];
    open();
    expect(await screen.findByText(t.vaiCobrar(R150, 'Carlos Dias'))).toBeInTheDocument();
    expect(what()).not.toBeInTheDocument();
  });

  it('never charges one client in the place of another: what the person came to charge was already paid', async () => {
    quotes = [];
    payments = [payment({ booking_id: null, quote_id: 'q-1', status: 'held', amount_cents: 450000 })];
    // The only thing left is the job of somebody else
    bookings = [booking({ id: 'b-9' })];
    open('/pro/cobrancas?orcamento=q-1');
    expect(await screen.findByText(t.jaPago)).toHaveAttribute('role', 'status');
    expect(answers(what()).map(([, checked]) => checked)).toEqual([false]);
    expect(screen.queryByText(/Você vai cobrar/)).not.toBeInTheDocument();
    await userEvent.click(send());
    expect(what()).toHaveAccessibleDescription(t.problemas.target);
    expect(fake.functionCalls).toEqual([]);
  });

  it('starts another charge with an empty form and the focus on it', async () => {
    quotes = [quote()];
    const user = userEvent.setup();
    open('/pro/cobrancas?atendimento=b-1');
    const cpf = await screen.findByLabelText(t.cpf);
    expect(answers(what())).toEqual([['Carlos Dias, 15/01/2030', true], ['Marta Lima, Reforma do banheiro', false]]);
    await user.type(cpf, CPF);
    await user.click(send());
    await user.click(await screen.findByRole('button', { name: t.outra }));
    expect(await screen.findByRole('heading', { name: t.nova })).toHaveFocus();
    expect(answers(what())).toEqual([['Carlos Dias, 15/01/2030', false], ['Marta Lima, Reforma do banheiro', false]]);
    expect(screen.queryByText(t.pronta(R150))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.cpf)).not.toBeInTheDocument();
  });

  it('says that a client with an account and no CPF cannot be charged here yet, and who to talk to', async () => {
    clients = [client({ client_id: 'conta-1', origin: 'platform' })];
    open();
    expect(await screen.findByText(t.semCpf)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: ganhos.conta.falar })).toHaveAttribute('href', '/sac');
    expect(screen.queryByRole('button', { name: t.fazer })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.cpf)).not.toBeInTheDocument();
  });

  it('sends one charge for two quick taps', async () => {
    const user = userEvent.setup();
    open();
    await user.type(await screen.findByLabelText(t.cpf), CPF);
    await user.dblClick(send());
    await screen.findByText(t.pronta(R150));
    expect(fake.functionCalls).toHaveLength(1);
  });
});

describe('/pro/cobrancas: a charge that is on its way or did not go through', () => {
  it('keeps what is charged and who pays fixed until the answer', async () => {
    quotes = [quote()];
    let release: (value: ReturnType<typeof functionData>) => void = () => undefined;
    fake.functionsHandlers['charges-create'] = () => new Promise(resolve => (release = resolve));
    const user = userEvent.setup();
    open('/pro/cobrancas?atendimento=b-1');
    await user.type(await screen.findByLabelText(t.cpf), CPF);
    await user.click(send());
    await waitFor(() => expect(fake.functionCalls).toHaveLength(1));
    // A tap on another one now would give it the answer of this one
    await user.click(within(what() as HTMLElement).getAllByRole('radio')[1]);
    expect(answers(what())).toEqual([['Carlos Dias, 15/01/2030', true], ['Marta Lima, Reforma do banheiro', false]]);
    await act(async () => release(functionData(charge())));
    expect(await screen.findByText(t.pronta(R150))).toBeInTheDocument();
  });

  it('shows why the charge failed, not that the list of clients could not be read again', async () => {
    fake.functionsHandlers['charges-create'] = () => functionError(409, 'already_paid');
    const user = userEvent.setup();
    open();
    await user.type(await screen.findByLabelText(t.cpf), CPF);
    const table = fake.tables.provider_clients;
    fake.tables.provider_clients = (call: TableCall) => (call.op === 'select' ? { data: null, error: { code: '08006', message: 'connection failure' } } : table(call));
    await user.click(send());
    expect(await screen.findByRole('alert')).toHaveTextContent(/já foi pago/);
    expect(screen.getByText(t.vaiCobrar(R150, 'Carlos Dias'))).toBeInTheDocument();
    await waitFor(() => expect(send()).toBeEnabled());
  });

  it.each<[code: string, status: number, message: RegExp | string]>([
    ['pro_required', 403, /Esta operação está indisponível/],
    ['payments_not_configured', 503, ERROR_MESSAGES.not_configured],
    ['provider_payment_account_missing', 409, /Antes de cobrar, diga onde você quer receber/],
    ['booking_not_chargeable', 409, /não pode ser cobrado na situação atual/],
    ['customer_document_missing', 409, ERROR_MESSAGES.customer_document_missing],
  ])('says in words what %s means', async (code, status, message) => {
    clients = [client({ cpf_cnpj: '52998224725' })];
    fake.functionsHandlers['charges-create'] = () => functionError(status, code);
    open();
    await screen.findByText(t.vaiCobrar(R150, 'Carlos Dias'));
    await userEvent.click(send());
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});

describe('/pro/cobrancas: the charges already made', () => {
  const cards = async () => within((await screen.findByRole('heading', { name: t.suas })).closest('section') as HTMLElement);

  it('tells who, how much and what is happening, with the words of "Ganhos"', async () => {
    payments = [
      payment(),
      payment({ id: 'pay-2', booking_id: null, quote_id: 'q-1', amount_cents: 450000, status: 'received', platform_fee_cents: 45000, pix_payload: null, invoice_url: null }),
      payment({ id: 'pay-3', status: 'confirmed', method: 'credit_card', pix_payload: null, invoice_url: null }),
      payment({ id: 'pay-4', status: 'pending', due_date: '2026-01-02', pix_payload: null, invoice_url: null }),
      payment({ id: 'pay-5', status: 'refunded', platform_fee_cents: 1500, method: 'undefined' }),
      payment({ id: 'pay-6', status: 'failed', booking_id: null }),
    ];
    quotes = [quote()];
    open();
    const items = (await cards()).getAllByRole('listitem');
    const text = items.map(item => plain(item.textContent));
    expect(text[0]).toContain('Carlos Dias');
    expect(text[0]).toContain('Pix. Feita em 05/01/2030.');
    expect(text[0]).toContain(t.podePagarAte('20/01/2030'));
    expect(text[0]).toContain(ganhos.situacao.esperando);
    expect(text[1]).toContain('Marta Lima');
    expect(text[1]).toContain(ganhos.situacao.recebido);
    // With a fee: what goes out and what is left
    expect(text[1]).toContain(`${ganhos.comissao(money(45000))} ${ganhos.recebe(money(405000))}`);
    expect(text[2]).toContain(ganhos.situacao.pago);
    expect(text[3]).toContain(t.prazoPassou('02/01/2026'));
    // Money given back: neither "you receive" nor "send again"
    expect(text[4]).toContain(ganhos.situacao.devolvido);
    expect(text[4]).not.toMatch(/Você recebe/);
    // The client was free to choose how to pay: there is no way of paying to tell
    expect(text[4]).toContain('Feita em 05/01/2030.');
    expect(text[4]).not.toContain(t.formas.undefined);
    expect(text[5]).toContain(t.situacao.failed);
    expect(text[5]).toContain(ganhos.cliente);
    expect(items.map(item => within(item).queryByText(t.mandarDeNovo) !== null)).toEqual([true, false, false, false, false, false]);
    expectAccessibleScreen();
  });

  it('sends again a charge that was not paid', async () => {
    payments = [payment()];
    const user = userEvent.setup();
    open();
    await user.click((await cards()).getByText(t.mandarDeNovo));
    const again = (await cards()).getByRole('link', { name: t.whatsapp });
    expect(again).toBeVisible();
    expect(decodeURIComponent(again.getAttribute('href') ?? '')).toContain(PAGE);
  });

  it('downloads the list in the words of the screen, and points to the invoice only after money came in', async () => {
    const downloads = captureDownloads();
    payments = [payment()];
    const user = userEvent.setup();
    const waiting = open();
    expect((await cards()).queryByRole('link', { name: t.nota })).not.toBeInTheDocument();
    waiting.unmount();

    payments = [payment({ status: 'received' })];
    open();
    const list = await cards();
    await user.click(list.getAllByText(simples.maisOpcoes).at(-1)!);
    expect(list.getByRole('link', { name: t.nota })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/www\.nfse\.gov\.br/));
    await user.click(list.getByRole('button', { name: t.baixar }));
    const text = await blobText(downloads[0].blob);
    expect(text).toContain(ganhos.situacao.recebido);
    expect(text).toContain('Prestador financeiro');
    expect(text).toContain('Asaas');
  });
});
