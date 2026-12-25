import { lazy, Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { cadastroRapido } from '../../copy/trabalho/cadastro';
import { clientes } from '../../copy/trabalho/clientes';
import { documentos } from '../../copy/trabalho/documentos';
import { meuCadastro } from '../../copy/trabalho/meuCadastro';
import { simples } from '../../copy/trabalho/simples';
import { EMPTY_WORKER } from '../../pages/pro/cadastroRapidoModel';
import { baseTables, functionData, NEIGHBORHOODS, occupationRow, ok, policyRow, profileRow, providerRow, signInProvider, USER_ID, verificationPlanOf, type ProFake, type TableCall } from './fake';

// Saving takes seconds on a weak network, and the person may go to another screen meanwhile: the answer that arrives
// then must not take them out of there. With the router of the site, as the one in memory has no history of the browser.

let pilotNeighborhoods: string[];
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, pilotNeighborhoods, featuredOccupations: [] }) };
});
const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { latest, onTheirWay, QUOTE_DRAFT } = await import('../../services/quoteDrafts');
const { draftKeys, readDraft } = await import('../../lib/useDraft');
const { proRoutes } = await import('../../pages/pro/routes');
const fake = supabase as unknown as ProFake;
configure({ asyncUtilTimeout: 5000 });

/** The file of this screen never arrives: the address changes and the screen before it stays drawn. */
const Slow = lazy(() => new Promise<never>(() => {}));
const visit = (path: string) => {
  window.history.replaceState(null, '', '/antes');
  window.history.pushState(null, '', path);
  render(
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            {proRoutes}
            <Route path="/outra" element={<textarea aria-label="Escreva aqui" />} />
            <Route path="/demora" element={<Slow />} />
            <Route path="*" element={null} />
          </Routes>
        </Suspense>
        <Link to="/outra">outra tela</Link>
        <Link to="/demora">tela que demora</Link>
      </BrowserRouter>
    </AuthProvider>,
  );
};
const where = () => window.location.pathname + window.location.hash;
const phoneBack = async () => {
  const gone = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
  await act(async () => {
    window.history.back();
    await gone;
  });
};

let answer: ((failed?: unknown) => void) | null;
/** What the backend answers only when the test says so. */
const later = (result: () => unknown) => new Promise(resolve => { answer = failed => resolve(failed ?? result()); }) as never;
const onItsWay = () => waitFor(() => expect(answer).not.toBeNull());
const arrives = (failed?: unknown) => act(async () => {
  answer!(failed);
  await new Promise(resolve => setTimeout(resolve, 100));
});
/** The person goes to another screen before the answer, and it finds them there. */
const staysElsewhere = async () => {
  await onItsWay();
  await userEvent.click(screen.getByRole('link', { name: 'outra tela' }));
  await userEvent.type(await screen.findByLabelText('Escreva aqui'), 'texto');
  await arrives();
  expect(where()).toBe('/outra');
  expect(screen.getByLabelText('Escreva aqui')).toHaveValue('texto');
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fake.reset();
  signInProvider(fake);
  onTheirWay.clear();
  latest.clear();
  answer = null;
  pilotNeighborhoods = [];
  fake.tables = { ...baseTables({ provider: providerRow() }), provider_clients: () => ok([]) };
});

describe('a client being saved', () => {
  beforeEach(async () => {
    let clients: object[] = [];
    fake.tables.provider_clients = (call: TableCall) => {
      if (call.op !== 'insert') return ok(clients);
      const row = { id: 'cli-1', client_id: null, origin: 'own', created_at: '2026-10-01T12:00:00Z', cpf_cnpj: null, ...(call.payload as object) };
      return later(() => {
        clients = [row];
        return ok(row);
      });
    };
    visit('/pro/clientes');
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await userEvent.type(await screen.findByLabelText(clientes.nome), 'Carlos Dias');
    await userEvent.click(screen.getByRole('button', { name: clientes.salvar }));
    await onItsWay();
  });

  it('closes the form of who waited', async () => {
    await arrives();
    await waitFor(() => expect(where()).toBe('/pro/clientes'));
    expect(await screen.findByText(clientes.salvo('Carlos Dias'))).toBeInTheDocument();
  });

  it('leaves in the list who went back to it, with what was saved', async () => {
    await phoneBack();
    expect(where()).toBe('/pro/clientes');
    await arrives();
    expect(where()).toBe('/pro/clientes');
    expect(await screen.findByText(clientes.salvo('Carlos Dias'))).toBeInTheDocument();
  });

  it('leaves in another screen who went there', staysElsewhere);

  it('leaves alone who waits for the file of another screen', async () => {
    await userEvent.click(screen.getByRole('link', { name: 'tela que demora' }));
    expect(screen.getByLabelText(clientes.nome)).toBeInTheDocument();
    await arrives();
    expect(where()).toBe('/demora');
  });
});

describe('a new quote being saved', () => {
  const t = simples.orcamento;
  const drafts = () => draftKeys(QUOTE_DRAFT).map(key => readDraft(key));
  let quotes: Array<Record<string, unknown>>;
  let ops: string[];
  const write = async (name: string, what: string, price: string) => {
    await userEvent.type(await screen.findByLabelText(t.cliente), name);
    await userEvent.type(screen.getByLabelText(t.oQue), what);
    await userEvent.type(screen.getByLabelText('Quanto custa (R$)'), price);
  };
  const save = () => userEvent.click(screen.getByRole('button', { name: t.salvar }));
  const toTheList = async () => {
    await userEvent.click(screen.getByRole('button', { name: t.voltar }));
    expect(await screen.findByText(t.salvando('Faxina', 'Ana'))).toBeInTheDocument();
  };
  beforeEach(async () => {
    quotes = [];
    ops = [];
    fake.tables.quotes = (call: TableCall) => {
      if (call.op === 'select') return ok(quotes);
      ops.push(call.op);
      if (call.op === 'update') return ok({ ...quotes[0], ...(call.payload as object) });
      const row = { public_token: 't', completed_at: null, created_at: '2026-10-22T12:00:00Z', updated_at: '2026-10-22T12:00:00Z', total_cents: 18000, ...(call.payload as object) };
      const keep = () => {
        quotes = [row, ...quotes];
        return ok(row);
      };
      return answer ? keep() : later(keep);
    };
    visit('/pro/orcamentos');
    await userEvent.click(await screen.findByRole('button', { name: 'Novo orçamento' }));
    await write('Ana', 'Faxina', '180');
    await save();
    await onItsWay();
  });

  it('is the same one for who left and came back before the answer', async () => {
    await userEvent.click(screen.getByRole('link', { name: 'outra tela' }));
    await phoneBack();
    expect(await screen.findByLabelText(t.oQue)).toHaveValue('Faxina');
    // What changed now would show here, and not to the client
    expect(screen.getByLabelText(t.oQue)).toBeDisabled();
    expect(screen.getByRole('heading', { name: 'Novo orçamento' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.doZero })).not.toBeInTheDocument();
    await arrives();
    expect(await screen.findByRole('heading', { name: 'Orçamento' })).toBeInTheDocument();
    expect(screen.getByLabelText(t.oQue)).toBeEnabled();
    await save();
    await waitFor(() => expect(ops).toEqual(['insert', 'update']));
  });

  it('does not take the place of the one of the next client, nor its draft', async () => {
    await toTheList();
    await userEvent.click(screen.getByRole('button', { name: 'Novo orçamento' }));
    expect(screen.getByLabelText(t.oQue)).toHaveValue('');
    await write('Bruno', 'Faxina', '200');
    await arrives();
    expect(drafts()).toEqual([expect.objectContaining({ clientName: 'Bruno', title: 'Faxina' })]);
    await save();
    await waitFor(() => expect(quotes.map(quote => quote.client_name)).toEqual(['Bruno', 'Ana']));
    expect(drafts()).toEqual([]);
  });

  it('shows in the list, also to who comes back to it from another screen', async () => {
    await toTheList();
    expect(screen.queryByText(/Você ainda não fez orçamentos/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'outra tela' }));
    await phoneBack();
    expect(await screen.findByText(t.salvando('Faxina', 'Ana'))).toBeInTheDocument();
    await arrives();
    expect(await screen.findByRole('button', { name: 'Abrir Faxina' })).toBeInTheDocument();
    expect(screen.queryByText(t.salvando('Faxina', 'Ana'))).not.toBeInTheDocument();
  });

  it('waits to be opened again when it is not saved', async () => {
    await toTheList();
    await arrives({ data: null, error: { message: 'Failed to fetch' } });
    // It may have got there: the next quote is another one, and this one is a tap away
    await userEvent.click(await screen.findByRole('button', { name: 'Novo orçamento' }));
    expect(screen.getByLabelText(t.oQue)).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: t.tentar }));
    expect(await screen.findByDisplayValue('Faxina')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.doZero })).toBeInTheDocument();
  });

  it('is never shown to who signs in on the same phone', async () => {
    cleanup();
    localStorage.clear();
    fake.tables.providers = () => ok(providerRow({ id: 'prov-2' }));
    visit('/pro/orcamentos');
    expect(await screen.findByText(/Você ainda não fez orçamentos/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Ana');
    await arrives();
  });
});

it('a quote written by hand keeps the phone of the client whose name is corrected after coming back', async () => {
  const t = simples.orcamento;
  fake.tables.quotes = () => ok([]);
  visit('/pro/orcamentos');
  await userEvent.click(await screen.findByRole('button', { name: 'Novo orçamento' }));
  await userEvent.type(await screen.findByLabelText(t.cliente), 'Ana Prada');
  await userEvent.click(screen.getByText('Mais opções'));
  await userEvent.type(screen.getByLabelText('Celular do cliente (opcional)'), '11 91234-5678');
  await userEvent.click(screen.getByRole('link', { name: 'outra tela' }));
  await phoneBack();
  await userEvent.type(await screen.findByLabelText(t.cliente), '{Backspace}o');
  expect(screen.getByLabelText(t.cliente)).toHaveValue('Ana Prado');
  expect(screen.getByLabelText('Celular do cliente (opcional)')).toHaveValue('11 91234-5678');
});

it('a district being saved leaves in another screen who went there, and "Pronto" ends when they come back before it opens', async () => {
  const t = meuCadastro;
  fake.tables.provider_neighborhoods = (call: TableCall) => (call.op === 'insert' ? later(() => ok(null)) : ok([]));
  visit('/pro/cadastro?parte=bairros');
  await userEvent.type(await screen.findByLabelText(t.bairros.procurar), 'Santana');
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Santana' }));
  await userEvent.click(screen.getByRole('button', { name: t.bairros.pronto }));
  await onItsWay();
  await userEvent.click(screen.getByRole('link', { name: 'tela que demora' }));
  expect(screen.getByRole('button', { name: t.nome.salvando })).toBeDisabled();
  await arrives();
  expect(where()).toBe('/demora');
  expect(screen.getByRole('button', { name: t.bairros.pronto })).toBeEnabled();
  await phoneBack();
  await waitFor(() => expect(screen.queryByLabelText(t.bairros.procurar)).not.toBeInTheDocument());
  expect(where()).toBe('/pro/cadastro');
});

it('a district marked after "Pronto" keeps the person there until "Pronto" again', async () => {
  const t = meuCadastro;
  const waiting: Array<() => void> = [];
  fake.tables.provider_neighborhoods = (call: TableCall) => (call.op === 'insert' ? new Promise(resolve => { waiting.push(() => resolve(ok(null))); }) as never : ok([]));
  visit('/pro/cadastro?parte=bairros');
  const mark = async (name: string) => {
    await userEvent.clear(await screen.findByLabelText(t.bairros.procurar));
    await userEvent.type(screen.getByLabelText(t.bairros.procurar), name);
    await userEvent.click(await screen.findByRole('checkbox', { name }));
  };
  await mark('Santana');
  await userEvent.click(screen.getByRole('button', { name: t.bairros.pronto }));
  await mark('Lapa');
  await act(async () => {
    waiting.forEach(answered => answered());
    await new Promise(resolve => setTimeout(resolve, 100));
  });
  expect(waiting).toHaveLength(2);
  expect(screen.getByRole('checkbox', { name: 'Lapa' })).toBeChecked();
  await userEvent.click(screen.getByRole('button', { name: t.bairros.pronto }));
  await waitFor(() => expect(screen.queryByLabelText(t.bairros.procurar)).not.toBeInTheDocument());
});

it('a receiving account being opened leaves in another screen who went there', async () => {
  let account: object | null = null;
  Object.assign(fake.tables, {
    profiles: () => ok(profileRow(USER_ID, { role: 'provider', full_name: 'Ana Maria Souza', phone: '+5511987654321' })),
    bookings: () => ok([]),
    payments: () => ok([]),
    provider_payment_accounts: () => ok(account),
    subscriptions: () => ok(null),
    quotes: () => ok([]),
  });
  fake.functionsHandlers['asaas-onboard'] = () => later(() => {
    account = { status: 'active', created_at: new Date().toISOString() };
    return functionData({ status: 'active', own_charges_enabled: true });
  });
  visit('/pro/ganhos#recebimento');
  const next = () => userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  await userEvent.type(await screen.findByLabelText('CPF ou CNPJ'), '529.982.247-25');
  await userEvent.type(screen.getByLabelText('Data de nascimento'), '1980-05-10');
  await next();
  await userEvent.type(await screen.findByLabelText('CEP'), '05000-000');
  await userEvent.type(screen.getByLabelText('Rua ou avenida'), 'Rua A');
  await userEvent.type(screen.getByLabelText('Número'), '10');
  await userEvent.type(screen.getByLabelText('Bairro'), 'Lapa');
  await next();
  await userEvent.click(await screen.findByRole('radio', { name: /^De R\$\s1\.500,00/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Concluir' }));
  await staysElsewhere();
});

it('a certificate going up leaves in another screen who went there', async () => {
  const t = documentos;
  const stored = (step: string) => ({ id: `doc-${step}`, step, part: null, storage_path: 'p', status: 'submitted', rejection_reason: null, expires_at: null, created_at: '2026-10-22T12:00:00Z' });
  const verification = ['documento_selfie', 'antecedentes'];
  let sent = [stored('documento_selfie')];
  URL.createObjectURL = () => 'blob:previa';
  URL.revokeObjectURL = () => undefined;
  const consents = baseTables({ provider: null }).consents;
  Object.assign(fake.tables, {
    providers: () => ok(providerRow({ status: 'pending_review' })),
    provider_occupations: () => ok([occupationRow('diarista')]),
    occupation_policies: () => ok([policyRow('diarista', { verification })]),
    provider_neighborhoods: () => ok([{ neighborhood_id: 'nb-lapa' }]),
    provider_documents: () => ok(sent),
    consents: (call: TableCall) => (call.op === 'insert' ? ok({ id: 'c-new', at: '2026-10-22T12:00:00Z', ...(call.payload as object) }) : consents(call)),
  });
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(verification, sent, true));
  fake.functionsHandlers['provider-document-upload'] = () => later(() => {
    sent = [stored('antecedentes'), ...sent];
    return functionData(sent[0]);
  });
  visit('/pro/cadastro');
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${t.antecedentes.jaTenho}`) }));
  await userEvent.click(await screen.findByRole('checkbox', { name: t.antecedentes.autorizo }));
  await userEvent.click(screen.getByRole('button', { name: t.arquivo }));
  const input = document.querySelector<HTMLInputElement>('input[type="file"][hidden]')!;
  Object.defineProperty(input, 'files', { value: [new File(['%PDF'], 'certidao.pdf', { type: 'application/pdf' })] });
  fireEvent.change(input);
  await userEvent.click(await screen.findByRole('button', { name: t.usarArquivo }));
  await staysElsewhere();
});

describe('a place in the waiting list being saved', () => {
  const t = cadastroRapido;
  const tap = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
  const place = (occupation: string) => ({ occupation_slug: occupation, neighborhood_id: 'nb-lapa', coverage: 'zona' });
  beforeEach(() => {
    pilotNeighborhoods = ['santana'];
    fake.tables = {
      ...baseTables({ provider: null }),
      profiles: () => ok(profileRow(USER_ID, { role: 'client', full_name: 'Joana Lima', phone: '+5511912345678' })),
      neighborhoods: () => ok(NEIGHBORHOODS),
      occupation_policies: () => ok([policyRow('diarista'), policyRow('passadeira')]),
    };
    fake.rpcs.join_worker_waitlist = () => later(() => ok(null));
  });

  it('leaves in another screen who went there', async () => {
    const draft = 'workeasy:rascunho:cadastro-trabalho';
    const keep = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), value }));
    keep(draft, { ...EMPTY_WORKER, name: 'Joana Lima', phone: '11 91234-5678', occupationSlug: 'diarista', neighborhoodId: 'nb-lapa' });
    keep(`${draft}:passo`, 'celular');
    fake.rpcs.my_worker_waitlist = () => ok(null);
    visit('/pro/cadastro');
    await tap(t.entrarNaLista);
    await staysElsewhere();
  });

  it('ends on the list also for who only went back a question', async () => {
    fake.rpcs.my_worker_waitlist = () => ok(place('diarista'));
    visit('/pro/cadastro');
    await tap(t.mudar);
    await tap('Passadeira');
    await screen.findByLabelText(t.onde);
    await tap('Continuar');
    expect(await screen.findByLabelText(t.nome)).toHaveValue('Joana Lima');
    await tap('Continuar');
    await screen.findByLabelText(t.celular);
    await tap(t.entrarNaLista);
    await onItsWay();
    await phoneBack();
    expect(await screen.findByLabelText(t.nome)).toBeInTheDocument();
    await arrives();
    expect(await screen.findByText(t.naListaTexto('Passadeira', 'Lapa'))).toBeInTheDocument();
  });
});
