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
import { meuCadastro } from '../../copy/trabalho/meuCadastro';
import { pedidos } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import { errorMessage } from '../../lib/errors';
import { baseTables, functionData, functionError, isEq, NEIGHBORHOODS, occupationRow, ok, policyRow, profileRow, providerRow, signInProvider, USER_ID, verificationPlanOf, type ProFake, type TableCall } from './fake';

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

  /** The first new client arrives and its answer is lost. */
  const losing = () => {
    let lost = true;
    fake.tables.provider_clients = (call: TableCall) => {
      if (call.op === 'select') return ok(clients.find(item => isEq(call, 'id', item.id)) ?? clients);
      const row = call.payload as Record<string, unknown>;
      if (call.op === 'update') {
        clients = clients.map(item => (isEq(call, 'id', item.id) ? { ...item, ...row } : item));
        return ok(clients.find(item => isEq(call, 'id', item.id)));
      }
      if (clients.some(item => item.id === row.id)) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "provider_clients_pkey"' } };
      const added = { ...CLIENT, ...row, id: (row.id as string | undefined) ?? 'c-novo' };
      clients = [...clients, added];
      if (!lost) return ok(added);
      lost = false;
      return OFFLINE;
    };
  };

  it('is only one when the first answer was lost', async () => {
    losing();
    await write();
    await screen.findByRole('alert');
    await userEvent.type(screen.getByLabelText(clientes.nome), ' Souza');
    await tap(clientes.salvar);
    expect(await screen.findByText(clientes.salvo('Ana Lima Souza'))).toBeInTheDocument();
    expect(clients.map(item => item.name)).toEqual(['Ana Lima Souza']);
  });

  it('never goes over another one, saved before without an answer', async () => {
    losing();
    await write();
    await screen.findByRole('alert');
    await userEvent.clear(screen.getByLabelText(clientes.nome));
    await userEvent.type(screen.getByLabelText(clientes.nome), 'Bruno Reis');
    await tap(clientes.salvar);
    expect(await screen.findByText(clientes.salvo('Bruno Reis'))).toBeInTheDocument();
    expect(clients.map(item => item.name)).toEqual(['Ana Lima', 'Bruno Reis']);
  });

  it('is told to nobody else who enters on the same phone', async () => {
    fake.tables.provider_clients = (call: TableCall) => (call.op === 'insert' ? later(() => OFFLINE) : ok(clients));
    await write();
    await leave();
    await arrives();
    expect(within(toasts()).getByText(said(falha.oQue.cliente('Ana Lima')))).toBeInTheDocument();
    await act(async () => { await (supabase as unknown as { auth: { signOut: () => Promise<unknown> } }).auth.signOut(); });
    await waitFor(() => expect(toasts()).toBeEmptyDOMElement());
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
  await screen.findByRole('heading', { name: t.outros });
  await tap(kit.next);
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

it('a registry number the team had already refused is told to who left before the answer', async () => {
  const t = meuCadastro.registro;
  const refused = occupationRow('enfermeiro', { registry_number: '12345', registry_uf: 'SP', registry_status: 'rejected' });
  fake.tables.provider_occupations = (call: TableCall) => (call.op === 'update' ? later(() => ok({ registry_status: 'rejected' })) : ok([refused]));
  visit('/pro/cadastro?parte=registro');
  await userEvent.clear(await screen.findByLabelText(t.numero));
  await userEvent.type(screen.getByLabelText(t.numero), '777');
  await tap(t.enviar);
  await leave();
  await arrives();
  expect(within(toasts()).getByText(falha.depois(falha.oQue.registro, t.jaRecusadoErro))).toBeInTheDocument();
});

it("a part of the registration opened again after a reload goes back to the registration, not out of it", async () => {
  fake.tables = { ...fake.tables, provider_documents: () => ok([]), neighborhoods: () => ok(NEIGHBORHOODS), occupation_policies: () => ok([policyRow('passadeira')]) };
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], [], true));
  window.history.replaceState({ idx: 0 }, '', '/antes');
  // As the sign-in leaves it (EntrarSimples), and then a part of it, where the page was loaded again
  window.history.pushState({ usr: { entrou: true }, key: 'k1', idx: 1 }, '', '/pro/cadastro');
  window.history.pushState({ usr: null, key: 'k2', idx: 2 }, '', '/pro/cadastro?parte=nome');
  open();
  await screen.findByRole('heading', { level: 1 });
  await phoneBack();
  expect(window.location.pathname).toBe('/pro/cadastro');
});
