import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import ToastProvider from '../../components/ui/ToastProvider';
import { falha } from '../../copy/comum/falha';
import { kit } from '../../copy/comum/kit';
import { cadastroRapido } from '../../copy/trabalho/cadastro';
import { clientes } from '../../copy/trabalho/clientes';
import { cobrancas } from '../../copy/trabalho/cobrancas';
import { documentos } from '../../copy/trabalho/documentos';
import { pedidos } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import { errorMessage } from '../../lib/errors';
import { baseTables, functionData, functionError, isEq, NEIGHBORHOODS, ok, policyRow, profileRow, providerRow, signInProvider, USER_ID, verificationPlanOf, type ProFake, type TableCall } from './fake';

// DD248: what fails after the person left is told wherever they are, what they were writing is kept, and the phone's Back
// goes past the questions already answered. With the router of the site, the one in memory has no history of the browser.
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { proRoutes } = await import('../../pages/pro/routes');
const fake = supabase as unknown as ProFake;
configure({ asyncUtilTimeout: 5000 });

const OFFLINE = { data: null, error: { name: 'TypeError', message: 'Failed to fetch' } };
const said = (what: string) => falha.depois(what, errorMessage(OFFLINE.error));

const open = () =>
  render(
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Suspense fallback={null}>
            <Routes>
              {proRoutes}
              <Route path="*" element={<p>outra coisa</p>} />
            </Routes>
          </Suspense>
          <Link to="/outra">outra tela</Link>
          <Link to="/pro/cadastro">quero trabalhar</Link>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>,
  );
const visit = (path: string) => {
  window.history.replaceState(null, '', '/antes');
  window.history.pushState(null, '', path);
  open();
};
const again = () => {
  cleanup();
  open();
};
const leave = () => userEvent.click(screen.getByRole('link', { name: 'outra tela' }));
const tap = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
const phoneBack = async () => {
  const gone = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
  await act(async () => {
    window.history.back();
    await gone;
    await new Promise(resolve => setTimeout(resolve, 150));
  });
};
const toasts = () => document.querySelector('[data-toast-region]') as HTMLElement;

let answer: ((failed?: unknown) => void) | null;
const later = (result: () => unknown) => new Promise(resolve => { answer = failed => resolve(failed ?? result()); }) as never;
const arrives = async (failed?: unknown) => {
  await waitFor(() => expect(answer).not.toBeNull());
  await act(async () => {
    answer!(failed);
    await new Promise(resolve => setTimeout(resolve, 100));
  });
};

const CLIENT = { id: 'cli-1', client_id: null, name: 'Carlos Dias', phone: '+5511987654321', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z', cpf_cnpj: '52998224725' };
let clients: Array<Record<string, unknown>>;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fake.reset();
  signInProvider(fake);
  answer = null;
  clients = [];
  fake.tables = { ...baseTables({ provider: providerRow() }), provider_clients: () => ok(clients) };
});

describe('a client', () => {
  const write = async () => {
    visit('/pro/clientes');
    await tap(clientes.novo);
    await userEvent.clear(await screen.findByLabelText(clientes.nome));
    await userEvent.type(screen.getByLabelText(clientes.nome), 'Ana Lima');
    await tap(clientes.salvar);
  };

  it('is told as saved, or as not saved, to who went to another screen', async () => {
    fake.tables.provider_clients = (call: TableCall) => (call.op === 'insert' ? later(() => ok({ ...CLIENT, ...(call.payload as object) })) : ok(clients));
    await write();
    await leave();
    await arrives();
    expect(within(toasts()).getByText(clientes.salvo('Ana Lima'))).toBeInTheDocument();
    cleanup();
    answer = null;
    await write();
    await leave();
    await arrives(OFFLINE);
    expect(within(toasts()).getByText(said(falha.oQue.cliente('Ana Lima')))).toBeInTheDocument();
  });

  it('says nothing over the screen that already says it', async () => {
    fake.tables.provider_clients = (call: TableCall) => (call.op === 'insert' ? OFFLINE : ok(clients));
    await write();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(toasts()).toBeEmptyDOMElement();
  });

  it('is only one when the first answer was lost', async () => {
    let lost = true;
    fake.tables.provider_clients = (call: TableCall) => {
      if (call.op === 'select') return ok(clients);
      const row = call.payload as Record<string, unknown>;
      if (call.op === 'update') {
        clients = clients.map(item => (isEq(call, 'id', item.id) ? { ...item, ...row } : item));
        return ok(clients[0]);
      }
      if (clients.some(item => item.id === row.id)) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "provider_clients_pkey"' } };
      clients = [{ ...CLIENT, ...row }];
      if (!lost) return ok(clients[0]);
      lost = false;
      return OFFLINE;
    };
    await write();
    await screen.findByRole('alert');
    await userEvent.type(screen.getByLabelText(clientes.nome), ' Souza');
    await tap(clientes.salvar);
    expect(await screen.findByText(clientes.salvo('Ana Lima Souza'))).toBeInTheDocument();
    expect(clients.map(item => item.name)).toEqual(['Ana Lima Souza']);
  });
});

describe('a price written for a request', () => {
  const t = simples.orcamento;
  const PRICE = 'Seu preço (R$)';
  const request = {
    id: 'req-1', occupation_slug: 'diarista', description: 'Faxina', neighborhood_name: 'Lapa', neighborhood_zone: 'Oeste', city: 'São Paulo', preferred_period: null,
    created_at: '2030-02-01T12:00:00Z', expires_at: '2099-02-01T12:00:00Z', proposal_count: 1, my_proposal_id: null, my_proposal_status: null,
  };
  const write = async () => {
    visit('/pro/pedidos');
    await tap(pedidos.mandarPreco);
    await userEvent.type(await screen.findByLabelText(PRICE), '180');
    await userEvent.click(screen.getByRole('radio', { name: 'Amanhã' }));
  };
  beforeEach(() => {
    fake.tables.proposals = () => ok([]);
    fake.rpcs.open_requests_for_me = () => ok([request]);
  });

  it('comes back after a reload, and is gone when the person starts again or gives up', async () => {
    await write();
    again();
    await tap(pedidos.mandarPreco);
    expect(await screen.findByLabelText(PRICE)).toHaveValue('180');
    expect(screen.getByRole('radio', { name: 'Amanhã' })).toBeChecked();
    expect(screen.getByText(t.guardado)).toBeInTheDocument();
    await tap(t.doZero);
    expect(screen.getByLabelText(PRICE)).toHaveValue('');
    expect(screen.getByRole('radio', { name: 'Amanhã' })).not.toBeChecked();
    expect(Object.keys(localStorage).filter(key => key.includes('resposta:'))).toEqual([]);
  });

  it('keeps the price and asks the day again when it was written on another day', async () => {
    await write();
    const key = Object.keys(localStorage).find(name => name.includes('resposta:'))!;
    const kept = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...kept, value: { ...kept.value, savedDay: '2026-01-01' } }));
    again();
    await tap(pedidos.mandarPreco);
    expect(await screen.findByLabelText(PRICE)).toHaveValue('180');
    expect(screen.getByRole('radio', { name: 'Amanhã' })).not.toBeChecked();
  });

  it('that fails is told in the other screen, and is kept', async () => {
    fake.tables.proposals = (call: TableCall) => (call.op === 'insert' ? later(() => ok(null)) : ok([]));
    await write();
    await tap(pedidos.enviarPreco);
    await leave();
    await arrives(OFFLINE);
    expect(within(toasts()).getByText(said(falha.oQue.resposta))).toBeInTheDocument();
    await phoneBack();
    await tap(pedidos.mandarPreco);
    expect(await screen.findByLabelText(PRICE)).toHaveValue('180');
  });
});

describe('a charge', () => {
  const t = cobrancas;
  const booking = {
    id: 'b-1', client_id: null, provider_client_id: 'cli-1', occupation_slug: 'diarista', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)', price_cents: 15000,
    status: 'completed', origin: 'own', platform_fee_cents: 0, notes: null, canceled_reason: null, created_at: '2030-01-01T12:00:00Z',
  };
  const DAY = '2099-03-10';
  const choose = async () => {
    visit('/pro/cobrancas?atendimento=b-1');
    await userEvent.click(await screen.findByText(simples.maisOpcoes));
    await userEvent.type(await screen.findByLabelText(t.ate), DAY);
  };
  beforeEach(() => {
    clients = [CLIENT];
    Object.assign(fake.tables, {
      provider_payment_accounts: () => ok({ status: 'active', created_at: '2026-10-01T00:00:00Z' }),
      payments: () => ok([]),
      bookings: () => ok([booking]),
      quotes: () => ok([]),
    });
  });

  it('keeps what was chosen after a reload, without the CPF, and forgets it once made', async () => {
    await choose();
    again();
    expect(await screen.findByLabelText(t.ate)).toHaveValue(DAY);
    expect(screen.getByLabelText(t.ate)).toBeVisible();
    expect(JSON.stringify(Object.entries(localStorage))).not.toMatch(/529|cpf/i);
    fake.functionsHandlers['charges-create'] = () =>
      functionData({ payment_id: 'pay-1', asaas_payment_id: 'x', method: 'pix', status: 'pending', amount_cents: 15000, due_date: DAY, invoice_url: 'https://x.example.com', pix: { payload: 'p', qr_code_base64: 'iVBORw0KGgo=' }, reused: false });
    await tap(t.fazer);
    await waitFor(() => expect(fake.functionCalls).toHaveLength(1));
    await waitFor(() => expect(Object.keys(localStorage).filter(key => key.includes('cobranca:'))).toEqual([]));
  });

  it('that fails is told in the other screen', async () => {
    await choose();
    fake.functionsHandlers['charges-create'] = () => later(() => functionError(503, 'asaas_unavailable'));
    await tap(t.fazer);
    await waitFor(() => expect(answer).not.toBeNull());
    await leave();
    await arrives();
    expect(toasts()).toHaveTextContent(`Não deu certo ${falha.oQue.cobranca}.`);
  });
});

it("the phone's Back leaves the registration at once after it is made, and no question shows the documents again", async () => {
  const t = cadastroRapido;
  let provider: ReturnType<typeof providerRow> | null = null;
  fake.tables = {
    ...baseTables({ provider: null }),
    providers: () => ok(provider),
    profiles: () => ok(profileRow(USER_ID, { role: 'client', full_name: 'Joana Lima', phone: '+5511912345678' })),
    neighborhoods: () => ok(NEIGHBORHOODS),
    occupation_policies: () => ok([policyRow('passadeira')]),
    provider_documents: () => ok([]),
  };
  fake.rpcs.my_worker_waitlist = () => ok(null);
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], [], true));
  fake.rpcs.start_provider = () => {
    provider = providerRow({ status: 'draft' });
    return ok(null);
  };
  visit('/outra');
  await userEvent.click(await screen.findByRole('link', { name: 'quero trabalhar' }));
  await userEvent.type(await screen.findByLabelText(t.oQue), 'passadeira');
  await tap('Passadeira');
  await userEvent.type(await screen.findByLabelText(t.onde), 'Lapa');
  await tap(/^Lapa/);
  if (!screen.queryByLabelText(t.nome)) await tap(kit.next);
  expect(await screen.findByLabelText(t.nome)).toHaveValue('Joana Lima');
  await tap(kit.next);
  await screen.findByLabelText(t.celular);
  await tap(t.criar);
  expect(await screen.findByRole('heading', { name: documentos.partes.documento.titulo })).toBeInTheDocument();
  await phoneBack();
  await waitFor(() => expect(window.location.pathname).toBe('/outra'));
  expect(await screen.findByText('outra coisa')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: documentos.partes.documento.titulo })).not.toBeInTheDocument();
});
