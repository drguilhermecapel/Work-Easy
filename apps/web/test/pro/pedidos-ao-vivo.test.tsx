import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { aoVivo } from '../../copy/comum/ao-vivo';
import { ganhos } from '../../copy/trabalho/ganhos';
import { inicio } from '../../copy/trabalho/inicio';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, isEq, ok, providerRow, ruleError, signInProvider, type ProFake, type TableCall } from './fake';

// Whether who works can open a receiving account (DD258)
const receiving = vi.hoisted(() => ({ open: true }));
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, receivingAccountsEnabled: receiving.open, callNowEnabled: callNow.on }) };
});
const callNow = vi.hoisted(() => ({ on: false }));
const cue = vi.hoisted(() => vi.fn());
vi.mock('../../platform/newOrderCue', () => ({ newOrderCue: cue }));
const steps = vi.hoisted(() => vi.fn());
vi.mock('../../lib/journey', async importOriginal => ({ ...(await importOriginal<object>()), trackStep: steps }));

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// Plan QT-09: the requests of who works, live, with what needs only a "yes" on top.

const request = (id: string, overrides: Record<string, unknown> = {}) => ({
  id, occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', neighborhood_name: 'Lapa', description: `Faxina ${id}`,
  preferred_dates: 'Sábado de manhã', urgent: false, expires_at: '2030-02-08T12:00:00Z', created_at: '2030-02-01T12:00:00Z',
  proposal_count: 1, my_proposal_id: null, my_proposal_status: null, ...overrides,
});
const booking = (id: string, overrides: Record<string, unknown> = {}) => ({
  id, client_id: null, provider_client_id: null, occupation_slug: 'diarista', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)',
  price_cents: 15000, status: 'requested', origin: 'platform', platform_fee_cents: 0, notes: null, canceled_reason: null,
  created_at: '2030-01-01T12:00:00Z', ...overrides,
});

const ACTIVE = { status: 'active', created_at: '2030-01-01T12:00:00Z' };

let requests: ReturnType<typeof request>[];
let bookings: ReturnType<typeof booking>[];
let proposals: Record<string, unknown>[];
let account: typeof ACTIVE | null;
let provider: Record<string, unknown>;

beforeEach(() => {
  receiving.open = true;
  localStorage.clear();
  callNow.on = false;
  cue.mockReset();
  steps.mockReset();
  fake.reset();
  signInProvider(fake);
  requests = [];
  bookings = [];
  proposals = [];
  account = ACTIVE;
  provider = providerRow();
  fake.rpcs.open_requests_for_me = () => ok(requests);
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    providers: (call: TableCall) => {
      if (call.op === 'update') provider = { ...provider, ...(call.payload as object) };
      return ok(provider);
    },
    proposals: (call: TableCall) => {
      if (call.op === 'insert') {
        const row = { id: `p-${proposals.length + 1}`, status: 'sent', created_at: '2030-02-01T12:00:00Z', ...(call.payload as { request_id: string }) };
        proposals = [row, ...proposals];
        // The database marks the request as answered by this person
        requests = requests.map(item => (item.id === row.request_id ? { ...item, my_proposal_id: row.id as never, my_proposal_status: 'sent' as never } : item));
        return ok(row);
      }
      if (call.op === 'update') proposals = proposals.map(item => (isEq(call, 'id', item.id) ? { ...item, ...(call.payload as object) } : item));
      return ok(proposals);
    },
    provider_payment_accounts: () => ok(account),
    bookings: (call: TableCall) => ok(bookings.filter(item => isEq(call, 'status', item.status))),
  };
  fake.rpcs.compute_platform_fee = () => ok(1500);
  fake.rpcs.transition_booking = args => {
    bookings = bookings.map(item => (item.id === args?.p_booking ? { ...item, status: args?.p_to as string } : item));
    return ok(args?.p_to);
  };
});
afterEach(() => {
  vi.useRealTimers();
});

const moves = () => fake.rpcCalls.filter(call => call.name === 'transition_booking').map(call => call.args);
/** The person comes back to the tab: the list is read again at once. */
const comeBack = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));

describe('to accept now', () => {
  it('shows what the person receives and accepts in one tap, once', async () => {
    bookings = [booking('b1', { neighborhoods: { name: 'Lapa' } })];
    renderPro('/pro/pedidos');
    const card = within((await screen.findByRole('region', { name: 'Para aceitar agora' })) as HTMLElement);
    expect(card.getByText('15/01/2030, 09:00 às 13:00')).toBeInTheDocument();
    // Where it will be, before the yes (DD248)
    expect(card.getByText(t.bairro('Lapa'))).toBeInTheDocument();
    expect(await card.findByText(/Você recebe R\$\s135,00/)).toBeInTheDocument();
    expect(card.getByText(/comissão de R\$\s15,00/)).toBeInTheDocument();
    expectAccessibleScreen();
    await userEvent.dblClick(card.getByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByText(/O cliente precisa pagar antes de você começar/)).toBeInTheDocument();
    expect(moves()).toEqual([{ p_booking: 'b1', p_to: 'accepted', p_reason: null }]);
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Para aceitar agora' })).not.toBeInTheDocument());
    expect(steps).toHaveBeenCalledWith('resposta', 'jornada', 'done', { hasAccount: true });
  });

  it('without commission says what the client pays, and that the fee of the payment is taken from it', async () => {
    bookings = [booking('b1')];
    fake.rpcs.compute_platform_fee = () => ok(0);
    renderPro('/pro/pedidos');
    expect(await screen.findByText(/O cliente paga R\$\s150,00/)).toBeInTheDocument();
    expect(screen.getByText(t.tarifa)).toBeInTheDocument();
    expect(screen.queryByText(/Você recebe/)).not.toBeInTheDocument();
    expect(screen.queryByText(/comissão/i)).not.toBeInTheDocument();
  });

  it('asks where to receive right after the yes, when there is no account', async () => {
    account = null;
    bookings = [booking('b1')];
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    const notice = (await screen.findByText(t.aceitoConta)).closest('[role="status"]') as HTMLElement;
    expect(notice).toHaveFocus();
    expect(within(notice).getByRole('link', { name: t.cadastrar })).toHaveAttribute('href', '/pro/ganhos#recebimento');
    expect(within(notice).getByRole('link', { name: t.verAgenda })).toHaveAttribute('href', '/pro/agenda');
    // Nothing else asks for attention at that moment
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Para aceitar agora' })).not.toBeInTheDocument());
    expect(screen.queryByText(t.vazioTitulo)).not.toBeInTheDocument();
  });

  it('says that the client pays directly while no account can be opened (DD258)', async () => {
    receiving.open = false;
    account = null;
    bookings = [booking('b1')];
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByText(`${t.aceito} ${ganhos.conta.direto}`)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: t.cadastrar })).not.toBeInTheDocument();
    expect(screen.queryByText(t.aceitoPagar)).not.toBeInTheDocument();
  });

  it('keeps the ordinary sentence when the account cannot be read, and never asks for one in a job without a price', async () => {
    fake.tables.provider_payment_accounts = () => ruleError('not_allowed');
    bookings = [booking('b1')];
    const view = renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByText(t.aceitoPagar)).toBeInTheDocument();
    view.unmount();
    fake.tables.provider_payment_accounts = () => ok(null);
    fake.rpcs.compute_platform_fee = () => ok(0);
    bookings = [booking('b2', { price_cents: 0 })];
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByText(t.aceito)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: t.cadastrar })).not.toBeInTheDocument();
  });

  it('asks before refusing, and says when the answer did not go through', async () => {
    bookings = [booking('b1')];
    fake.rpcs.transition_booking = () => ruleError('slot_unavailable');
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Não posso' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Voltar' }));
    expect(moves()).toEqual([]);
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fake.rpcs.transition_booking = () => ok('canceled');
    await userEvent.click(screen.getByRole('button', { name: 'Não posso' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sim, recusar' }));
    expect(await screen.findByText(/Você recusou este horário/)).toBeInTheDocument();
    expect(moves().at(-1)).toMatchObject({ p_to: 'canceled' });
  });

  it('does not offer to accept while the commission is unknown, and leaves out a time that passed', async () => {
    bookings = [booking('b1'), booking('b2', { period: '[2020-01-15T12:00:00Z,2020-01-15T16:00:00Z)' })];
    fake.rpcs.compute_platform_fee = () => ruleError('not_allowed');
    renderPro('/pro/pedidos');
    expect(await screen.findByText(t.semValor)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Não posso' })).toHaveLength(1);
    fake.rpcs.compute_platform_fee = () => ok(1500);
    await userEvent.click(screen.getByRole('button', { name: t.verValor }));
    expect(await screen.findByRole('button', { name: 'Aceitar' })).toBeInTheDocument();
  });
});

describe('open requests', () => {
  const titles = () => screen.getAllByText(/^Faxina /).map(item => item.textContent);

  it('puts what arrives on top, marked, with sound, and measures that it was seen', async () => {
    requests = [request('r1')];
    renderPro('/pro/pedidos');
    expect(await screen.findByText('Faxina r1')).toBeInTheDocument();
    expect(cue).not.toHaveBeenCalled();
    await waitFor(() => expect(steps).toHaveBeenCalledWith('resposta', 'pedido_visto', 'done', { hasAccount: true }));
    requests = [request('r1'), request('r2')];
    await comeBack();
    expect(await screen.findByText('Chegou um pedido novo.')).toBeInTheDocument();
    expect(titles()).toEqual(['Faxina r2', 'Faxina r1']);
    expect(screen.getAllByText('Novo')).toHaveLength(1);
    expect(cue).toHaveBeenCalledTimes(1);
    await comeBack();
    expect(cue).toHaveBeenCalledTimes(1);
  });

  it('reads the list again by itself, but not while a price is being written', async () => {
    requests = [request('r1')];
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar o meu preço' }));
    await userEvent.type(screen.getByLabelText('Seu preço (R$)'), '180');
    requests = [];
    await comeBack();
    expect(screen.getByLabelText('Seu preço (R$)')).toHaveValue('180');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await comeBack();
    expect(await screen.findByText(t.vazioTitulo)).toBeInTheDocument();
  });

  it('says where and how many prices the client already has, in everyday words', async () => {
    requests = [request('r1'), request('r2', { proposal_count: 0, urgent: true })];
    renderPro('/pro/pedidos');
    expect(await screen.findAllByText('Onde: Lapa')).toHaveLength(2);
    expect(screen.getByText('O cliente já tem 1 preço. O máximo é 3.')).toBeInTheDocument();
    expect(screen.getByText('Ninguém mandou preço ainda.')).toBeInTheDocument();
    expect(screen.queryByText(/proposta/i)).not.toBeInTheDocument();
  });

  it('opens the request of the notice on top and in focus, and says when it is gone', async () => {
    requests = [request('r1'), request('r2')];
    const view = renderPro('/pro/pedidos?pedido=r2');
    const linked = (await screen.findByText('Faxina r2')).closest('li');
    expect(titles()).toEqual(['Faxina r2', 'Faxina r1']);
    // The focus moves in an effect, which may run just after the text shows
    await waitFor(() => expect(linked).toHaveFocus());
    view.unmount();
    renderPro('/pro/pedidos?pedido=r9');
    expect(await screen.findByText(/já foi encerrado ou saiu da sua lista/)).toBeInTheDocument();
  });
});

describe('after sending a price', () => {
  const card = (id: string) => screen.getByText(`Faxina ${id}`).closest('li') as HTMLElement;
  const send = async (id: string, price = '180') => {
    await userEvent.click(within(card(id)).getByRole('button', { name: t.mandarPreco }));
    // The keyboard is already in the price: nothing to tap before writing
    expect(within(card(id)).getByLabelText('Seu preço (R$)')).toHaveFocus();
    await userEvent.keyboard(price);
    await userEvent.click(within(card(id)).getByRole('radio', { name: 'Hoje' }));
    await userEvent.click(within(card(id)).getByRole('button', { name: t.enviarPreco }));
  };
  const titles = () => screen.getAllByText(/^Faxina /).map(item => item.textContent);

  it('says so on the card, in focus, and the next request does not take its place', async () => {
    requests = [request('r1'), request('r2')];
    renderPro('/pro/pedidos');
    await screen.findByText('Faxina r1');
    await send('r1');
    const status = (await screen.findByText('Preço enviado. A resposta do cliente aparece aqui.')).closest('[role="status"]') as HTMLElement;
    expect(status).toHaveFocus();
    expect(status).toHaveTextContent(/Você mandou R\$\s180,00\./);
    expect(card('r1')).toContainElement(status);
    // Also after the list is read again, with the answer already in the database
    await waitFor(() => expect(screen.getByText(t.enviadas(1))).toBeInTheDocument());
    await comeBack();
    expect(titles()).toEqual(['Faxina r1', 'Faxina r2']);
    expect(card('r1')).toHaveTextContent('Preço enviado.');
    expect(within(card('r1')).queryByRole('button', { name: t.mandarPreco })).not.toBeInTheDocument();
    expect(within(card('r2')).getByRole('button', { name: t.mandarPreco })).toBeEnabled();
    expectAccessibleScreen();
  });

  it('shows there the answer of the client, also when the request leaves the list', async () => {
    // The database sends the newest first
    requests = [request('r1', { created_at: '2030-02-01T13:00:00Z' }), request('r2')];
    renderPro('/pro/pedidos');
    await screen.findByText('Faxina r1');
    await send('r1');
    await screen.findByText(t.precoEnviado);
    // The client chose this price: the request is not open anymore
    requests = requests.filter(item => item.id === 'r2');
    proposals = proposals.map(item => ({ ...item, status: 'accepted' }));
    await comeBack();
    expect(await within(card('r1')).findByText('O cliente escolheu o seu preço.')).toBeInTheDocument();
    expect(within(card('r1')).getByRole('link', { name: t.verAgenda })).toHaveAttribute('href', '/pro/agenda');
    expect(titles()).toEqual(['Faxina r1', 'Faxina r2']);
    // The closed list says it too, for who comes back later
    expect(screen.getByText('1 cliente escolheu o seu preço.')).toBeVisible();
  });

  it('says when the client closed the request without choosing', async () => {
    requests = [request('r1')];
    renderPro('/pro/pedidos');
    await screen.findByText('Faxina r1');
    await send('r1');
    await screen.findByText(t.precoEnviado);
    requests = [];
    await comeBack();
    expect(await within(card('r1')).findByText(t.fechado)).toBeInTheDocument();
    expect(card('r1')).not.toHaveTextContent('A resposta do cliente aparece aqui');
  });

  it('keeps the form and what was written when the price did not go through', async () => {
    requests = [request('r1')];
    const table = fake.tables.proposals;
    fake.tables.proposals = (call: TableCall) => (call.op === 'insert' ? ruleError('proposal_limit_reached') : table(call));
    renderPro('/pro/pedidos');
    await screen.findByText('Faxina r1');
    await send('r1');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Seu preço (R$)')).toHaveValue('180');
    expect(screen.queryByText(t.precoEnviado)).not.toBeInTheDocument();
  });

  it('in the next visit the answered request goes below the ones that wait, with its answer', async () => {
    requests = [request('r1', { my_proposal_id: 'p1', my_proposal_status: 'sent' }), request('r2')];
    proposals = [{ id: 'p1', request_id: 'r1', provider_id: 'prov-1', price_cents: 18000, message: null, valid_until: null, available_from: null, status: 'sent', created_at: '2030-02-01T12:00:00Z' }];
    renderPro('/pro/pedidos');
    await screen.findByText('Faxina r2');
    expect(titles()).toEqual(['Faxina r2', 'Faxina r1']);
    expect(card('r1')).toHaveTextContent(t.resposta.sent);
    expect(card('r1')).toHaveTextContent(/Você mandou R\$\s180,00\./);
  });

  it('lists the prices sent with the answer of each client, and takes one back after asking', async () => {
    const row = (id: string, status: string, extra: object = {}) => ({ id, request_id: `x-${id}`, provider_id: 'prov-1', price_cents: 18000, message: null, valid_until: null, available_from: null, status, created_at: '2030-02-01T12:00:00Z', ...extra });
    proposals = [row('p1', 'sent', { request_id: 'r1', message: 'Levo os produtos.', available_from: '2030-02-09', valid_until: '2030-02-10T02:59:59Z' }), row('p2', 'declined'), row('p3', 'accepted')];
    requests = [request('r1', { my_proposal_id: 'p1', my_proposal_status: 'sent' })];
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByText('Preços que você mandou (3)'));
    const list = screen.getByText('Preços que você mandou (3)').closest('details') as HTMLElement;
    const [first, second, third] = within(list).getAllByRole('listitem');
    expect(first).toHaveTextContent(t.resposta.sent);
    expect(first).toHaveTextContent('Diarista · Lapa');
    expect(first).toHaveTextContent('Levo os produtos.');
    expect(first).toHaveTextContent('Você pode ir a partir de 09/02/2030');
    expect(first).toHaveTextContent('O preço vale até 09/02/2030.');
    expect(second).toHaveTextContent(t.resposta.declined);
    expect(third).toHaveTextContent(t.resposta.accepted);
    expect(within(list).getAllByRole('button', { name: t.retirar })).toHaveLength(1);
    await userEvent.click(within(first).getByRole('button', { name: t.retirar }));
    expect(proposals[0].status).toBe('sent');
    await userEvent.click(within(first).getByRole('button', { name: t.retirarSim }));
    await waitFor(() => expect(first).toHaveTextContent(t.resposta.withdrawn));
    expect(proposals[0].status).toBe('withdrawn');
  });
});

describe('nothing to answer', () => {
  it('is honest and offers to share the page', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    renderPro('/pro/pedidos');
    const button = await screen.findByRole('button', { name: 'Compartilhar minha página' });
    expect(screen.getByRole('heading', { name: 'Nenhum pedido agora' })).toBeInTheDocument();
    expect(screen.getByText('Quando chegar, ele aparece aqui.')).toBeInTheDocument();
    // Said once: the line about the screen updating by itself only comes when it has something to say
    expect(screen.queryByText(new RegExp(aoVivo.sozinha))).not.toBeInTheDocument();
    expect(steps).not.toHaveBeenCalledWith('resposta', 'pedido_visto', 'done', expect.anything());
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(button);
    expect(await screen.findByText(/Endereço copiado/)).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain('/p/ana-souza');
  });

  it('says when there is no internet, and when it is back', async () => {
    renderPro('/pro/pedidos');
    await screen.findByText(t.vazioTitulo);
    expect(screen.queryByText(aoVivo.semInternet)).not.toBeInTheDocument();
    const network = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await act(async () => void window.dispatchEvent(new Event('offline')));
    expect(screen.getByText(aoVivo.semInternet)).toBeInTheDocument();
    network.mockRestore();
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(screen.queryByText(aoVivo.semInternet)).not.toBeInTheDocument();
  });

  it('keeps the list and offers to try again when it cannot be read again', async () => {
    requests = [request('r1')];
    renderPro('/pro/pedidos');
    await screen.findByText('Faxina r1');
    const read = fake.rpcs.open_requests_for_me;
    fake.rpcs.open_requests_for_me = () => ({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    await comeBack();
    const alert = await screen.findByRole('alert');
    expect(screen.getByText('Faxina r1')).toBeInTheDocument();
    fake.rpcs.open_requests_for_me = read;
    await userEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});

describe('requests turned off', () => {
  beforeEach(() => {
    provider = providerRow({ accepts_platform_requests: false });
    // The database answers empty while they are off
    fake.rpcs.open_requests_for_me = () => ok(provider.accepts_platform_requests ? [request('r1')] : []);
  });

  it('turns them on again right there, and shows what was waiting', async () => {
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('heading', { name: 'Você não está recebendo pedidos novos' })).toBeInTheDocument();
    expect(screen.queryByText(t.vazioTitulo)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /cadastro/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Voltar a receber pedidos' }));
    expect(await screen.findByText('Faxina r1')).toBeInTheDocument();
    expect(fake.tableCalls.filter(call => call.table === 'providers' && call.op === 'update').map(call => call.payload)).toEqual([{ accepts_platform_requests: true }]);
    expect(screen.getByText(t.ligado).closest('[role="status"]')).toHaveFocus();
    expect(screen.queryByText(t.desligado)).not.toBeInTheDocument();
  });

  it('stays off, and says why, when it could not be saved', async () => {
    const table = fake.tables.providers;
    fake.tables.providers = (call: TableCall) => (call.op === 'update' ? ruleError('not_allowed') : table(call));
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: t.ligar }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.ligar })).toBeEnabled();
    expect(screen.queryByText(t.ligado)).not.toBeInTheDocument();
  });

  it('still shows the times a client already asked for', async () => {
    bookings = [booking('b1')];
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('button', { name: 'Aceitar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.ligar })).toBeInTheDocument();
  });
});

describe('before the approval', () => {
  const asked = () => fake.rpcCalls.filter(call => call.name === 'open_requests_for_me');

  it('says it is in review and when the requests come, and asks nothing', async () => {
    provider = providerRow({ status: 'pending_review' });
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('heading', { name: 'O seu cadastro está em análise.' })).toBeInTheDocument();
    expect(screen.getByText('Os pedidos aparecem aqui depois da aprovação.')).toBeInTheDocument();
    expect(asked()).toEqual([]);
  });

  it('sends who did not finish the registration to it', async () => {
    provider = providerRow({ status: 'draft' });
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('heading', { name: 'Termine o seu cadastro para receber pedidos.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Terminar o cadastro' })).toHaveAttribute('href', '/pro/cadastro');
    expect(asked()).toEqual([]);
  });

  it('gives a person to talk to when the registration is suspended', async () => {
    provider = providerRow({ status: 'suspended' });
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('heading', { name: inicio.passos.suspenso.titulo })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: inicio.passos.suspenso.botao })).toHaveAttribute('href', '/sac');
    expect(asked()).toEqual([]);
  });
});

describe('a call for now (plan SC-12)', () => {
  const offer = {
    id: 'o1', request_id: 'r1', occupation_slug: 'diarista', neighborhood_name: 'Lapa', description: 'Faxina r1',
    price_cents: 9000, fee_cents: 900, duration_minutes: 60, expires_at: '2030-02-01T12:05:00Z',
  };
  const accepted = () => fake.rpcCalls.filter(call => call.name === 'accept_request_offer').map(call => call.args);
  let offers: (typeof offer)[];
  beforeEach(() => {
    callNow.on = true;
    offers = [offer];
    requests = [request('r1')];
    fake.rpcs.my_request_offers = () => ok(offers);
  });

  it('comes first, once, with what the person receives, and one tap accepts with the arrival', async () => {
    fake.rpcs.accept_request_offer = () => {
      offers = [];
      requests = [];
      return ok('b9');
    };
    renderPro('/pro/pedidos');
    const card = within((await screen.findByRole('region', { name: 'Chamando agora' })) as HTMLElement);
    expect(card.getByText(/Você recebe R\$\s81,00/)).toBeInTheDocument();
    expect(card.getByText(/comissão de R\$\s9,00/)).toBeInTheDocument();
    expect(card.getByText('Onde: Lapa')).toBeInTheDocument();
    expect(screen.getAllByText('Faxina r1')).toHaveLength(1);
    expectAccessibleScreen();
    await userEvent.dblClick(card.getByRole('button', { name: 'Aceitar e chegar em até 1 hora' }));
    expect(await screen.findByText(/O serviço é seu/)).toBeInTheDocument();
    expect(accepted()).toEqual([{ p_offer: 'o1', p_arrival_minutes: 60 }]);
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Chamando agora' })).not.toBeInTheDocument());
  });

  it('without commission says what the client pays', async () => {
    offers = [{ ...offer, fee_cents: 0 }];
    renderPro('/pro/pedidos');
    const card = within((await screen.findByRole('region', { name: 'Chamando agora' })) as HTMLElement);
    expect(card.getByText(/O cliente paga R\$\s90,00/)).toBeInTheDocument();
    expect(card.getByText(t.tarifa)).toBeInTheDocument();
    expect(card.queryByText(/Você recebe/)).not.toBeInTheDocument();
  });

  it('says when someone else was first', async () => {
    fake.rpcs.accept_request_offer = () => ruleError('request_not_open');
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar e chegar em até 30 minutos' }));
    expect(await screen.findByText(/não está mais aberto/)).toBeInTheDocument();
  });

  it('a refusal gives the ordinary request back', async () => {
    fake.rpcs.decline_request_offer = () => {
      offers = [];
      return ok(null);
    };
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Não posso' }));
    expect(await screen.findByRole('button', { name: 'Mandar o meu preço' })).toBeInTheDocument();
  });

  it('is not asked with the switch off', async () => {
    callNow.on = false;
    renderPro('/pro/pedidos');
    expect(await screen.findByText('Faxina r1')).toBeInTheDocument();
    expect(fake.rpcCalls.some(call => call.name === 'my_request_offers')).toBe(false);
  });
});
