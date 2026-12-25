import { lazy, Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, configure, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { clientes } from '../../copy/trabalho/clientes';
import { simples } from '../../copy/trabalho/simples';
import { baseTables, ok, providerRow, signInProvider, type ProFake, type TableCall } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, featuredOccupations: [] }) };
});
const { supabase } = await import('../../lib/supabase');
const { AuthProvider, useAuth } = await import('../../contexts/AuthContext');
const { proRoutes } = await import('../../pages/pro/routes');
const fake = supabase as unknown as ProFake;
configure({ asyncUtilTimeout: 5000 });

const { dropSaved, forgetClient } = await import('../../components/pro/newClient');
const Out = () => {
  const { signOut } = useAuth();
  return <button onClick={() => void signOut?.()}>sair</button>;
};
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
        <Link to="/pro/clientes">clientes</Link>
        <Out />
      </BrowserRouter>
    </AuthProvider>,
  );
};
const where = () => window.location.pathname + window.location.hash;
const travel = async (go: () => void) => {
  const gone = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
  await act(async () => {
    go();
    await gone;
  });
  await act(() => new Promise<void>(resolve => { setTimeout(resolve, 50); }));
};
const phoneBack = () => travel(() => window.history.back());
const forward = () => travel(() => window.history.forward());

let clients: Array<Record<string, unknown>>;
let inserts: Array<{ name: string; arrives: () => Promise<void>; fails: () => Promise<void> }>;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fake.reset();
  signInProvider(fake);
  clients = [];
  inserts = [];
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    bookings: () => ok([]),
    quotes: () => ok([]),
    provider_clients: (call: TableCall) => {
      if (call.op !== 'insert') return ok(clients);
      const row = { id: `cli-${inserts.length + 1}`, client_id: null, origin: 'own', created_at: '2026-10-01T12:00:00Z', cpf_cnpj: null, ...(call.payload as object) } as Record<string, unknown>;
      return new Promise(resolve => {
        inserts.push({
          name: String(row.name),
          fails: () => act(async () => {
            resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } } as never);
            await new Promise(done => setTimeout(done, 100));
          }),
          arrives: () => act(async () => {
            clients = [...clients, row];
            resolve(ok(row));
            await new Promise(done => setTimeout(done, 100));
          }),
        });
      }) as never;
    },
  };
});
// The one on its way outlives the page
afterEach(() => {
  forgetClient('prov-1');
  dropSaved('prov-1');
});
const write = async (name: string) => {
  await userEvent.type(await screen.findByLabelText(clientes.nome), name);
};
const save = () => userEvent.click(screen.getByRole('button', { name: clientes.salvar }));
const pause = (ms = 100) => act(() => new Promise<void>(resolve => { setTimeout(resolve, ms); }));
const again = () => userEvent.click(screen.getByRole('button', { name: clientes.novo }));
/** Carlos is on his way to the server. */
const first = async () => {
  visit('/pro/clientes');
  await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
  await write('Carlos Dias');
  await userEvent.type(screen.getByLabelText(clientes.celular), '11987654321');
  await save();
  await waitFor(() => expect(inserts).toHaveLength(1));
};

const CPF = '52998224725';
const payloads = () => fake.tableCalls.filter(c => c.table === 'provider_clients' && c.op === 'insert').map(c => c.payload);
const withCpf = async () => {
  visit('/pro/clientes');
  await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
  await write('Carlos Dias');
  await userEvent.click(screen.getByText(simples.maisOpcoes));
  await userEvent.type(screen.getByLabelText(clientes.cpf), CPF);
  await save();
  await waitFor(() => expect(inserts).toHaveLength(1));
};
const beatriz = async () => {
  const name = await screen.findByLabelText(clientes.nome);

  await userEvent.clear(name);
  await userEvent.type(name, 'Beatriz Reis');
  await save();
  await waitFor(() => expect(inserts).toHaveLength(2));

  expect(payloads()[1]).not.toHaveProperty('cpf_cnpj', CPF);
};
describe('a new client whose form is left and found again', () => {
  it('cpf of Carlos: failed after leaving, new client over it', async () => {
    await withCpf(); await phoneBack(); await inserts[0].fails(); await again(); await beatriz();
  });
  it('cpf of Carlos: failed with form open, back, new', async () => {
    await withCpf(); await inserts[0].fails(); await screen.findByRole('alert'); await phoneBack(); await again(); await beatriz();
  });
  it('back, forward, back, answer, forward: one step back, and not two', async () => {
    await first(); await phoneBack(); await forward(); await screen.findByLabelText(clientes.nome); await phoneBack();
    await inserts[0].arrives();
    const go = vi.spyOn(window.history, 'go');
    await forward(); await pause(300);
    expect(go.mock.calls).toEqual([[-1]]);
    go.mockRestore();
    expect(where()).toBe('/pro/clientes');
  });
  it('back, answer, forward (control)', async () => {
    await first(); await phoneBack(); await inserts[0].arrives(); await forward(); await pause(300);
    expect(where()).toBe('/pro/clientes');
  });
  it('back, again, answer', async () => {
    await first(); await phoneBack(); await again(); await screen.findByLabelText(clientes.nome); await inserts[0].arrives(); await pause(300);
    expect(where()).toBe('/pro/clientes');
    await forward(); await pause(300);

  });
  it('cancel while sent, answer, then delete', async () => {
    await first(); await userEvent.click(screen.getByRole('button', { name: clientes.cancelar })); await pause();
    expect(screen.getByText('Salvando: Carlos Dias…')).toBeInTheDocument();
    await inserts[0].arrives(); expect(where()).toBe('/pro/clientes');
    const table = fake.tables.provider_clients;
    fake.tables.provider_clients = (call: TableCall) => { if (call.op === 'delete') { clients = []; return ok(null); } return table(call); };
    await userEvent.click(screen.getByRole('button', { name: clientes.mudarDe('Carlos Dias') }));
    await userEvent.click(await screen.findByText(simples.maisOpcoes));
    await userEvent.click(screen.getByRole('button', { name: clientes.apagar }));
    await userEvent.click(screen.getByRole('button', { name: clientes.apagarSim }));
    await screen.findByText(clientes.apagado); await pause();
    expect(screen.queryByRole('heading', { name: 'Carlos Dias' })).toBeNull();
    expect(where()).toBe('/pro/clientes');
  });
  it('storage blocked: left while sent, failed, tried again', async () => {
    const spies = (['getItem', 'setItem', 'removeItem'] as const).map(k => { const real = Storage.prototype[k] as (...a: string[]) => unknown; return vi.spyOn(Storage.prototype, k).mockImplementation(function (this: Storage, ...a: string[]) { if (a[0]?.startsWith('workeasy:rascunho')) throw new Error('blocked'); return real.apply(this, a) as never; } as never); });
    try {
      await first(); await phoneBack(); await inserts[0].fails(); await again();
      expect(await screen.findByLabelText(clientes.nome)).toHaveValue('Carlos Dias');
      await save(); await waitFor(() => expect(inserts).toHaveLength(2)); await inserts[1].arrives();
      expect(where()).toBe('/pro/clientes');
      expect(screen.getAllByRole('heading', { name: 'Carlos Dias' })).toHaveLength(1);
    } finally { spies.forEach(s => s.mockRestore()); }
  });
  it('invalid e-mail then back and again', async () => {
    visit('/pro/clientes'); await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await write('Carlos Dias'); await userEvent.click(screen.getByText(simples.maisOpcoes));
    await userEvent.type(screen.getByLabelText(clientes.email), 'carlos@'); await save();
    await waitFor(() => expect(screen.getByLabelText(clientes.email)).toHaveFocus());
    await phoneBack(); expect(screen.getByText('Não deu certo salvar: Carlos Dias.')).toBeInTheDocument();
    await again(); expect(await screen.findByLabelText(clientes.email)).toHaveValue('carlos@');
    await userEvent.type(screen.getByLabelText(clientes.email), 'x.com'); await save();
    await waitFor(() => expect(inserts).toHaveLength(1)); await inserts[0].arrives();
    expect(screen.queryByText(/Não deu certo/)).toBeNull(); expect(where()).toBe('/pro/clientes');
  });
});

const row1 = { id: 'x-1', client_id: null, origin: 'own', created_at: '2026-10-01T12:00:00Z', cpf_cnpj: null, name: 'Ana Souza', phone: '+5511900000001', email: null, notes: null };
describe('the list, the account and the client that changes', () => {
  it('returns to #novo while the list is still loading and the answer comes', async () => {
    await first();
    await userEvent.click(screen.getByRole('link', { name: 'outra tela' })); await screen.findByLabelText('Escreva aqui');
    const table = fake.tables.provider_clients; let open: () => void = () => {}; const gate = new Promise<void>(r => { open = r; });
    fake.tables.provider_clients = (call: TableCall) => call.op === 'insert' ? table(call) : gate.then(() => ok(clients)) as never;
    await phoneBack(); await inserts[0].arrives(); await act(async () => open()); await pause(300);

    if (screen.queryByLabelText(clientes.nome)) { await write('Carlos Dias'); await save(); await pause(); }

    expect(inserts).toHaveLength(1); expect(where()).toBe('/pro/clientes');
  });
  it('existing client: disabled while sent, enabled when it fails, never twice', async () => {
    clients = [row1]; let settle: (v: unknown) => void = () => {}; const table = fake.tables.provider_clients;
    fake.tables.provider_clients = (call: TableCall) => call.op === 'update' ? new Promise(r => { settle = r; }) as never : table(call);
    visit('/pro/clientes'); await userEvent.click(await screen.findByRole('button', { name: clientes.mudarDe('Ana Souza') }));
    await userEvent.clear(await screen.findByLabelText(clientes.nome)); await userEvent.type(screen.getByLabelText(clientes.nome), 'Ana Lima'); await userEvent.dblClick(screen.getByRole('button', { name: clientes.salvar }));
    expect(screen.getByLabelText(clientes.nome)).toBeDisabled();
    await act(async () => { settle({ data: null, error: { message: 'TypeError: Failed to fetch' } }); }); await screen.findByRole('alert');
    expect(screen.getByLabelText(clientes.nome)).toBeEnabled(); expect(screen.getByLabelText(clientes.nome)).toHaveValue('Ana Lima');
    await save(); await pause(); 
    await phoneBack(); await again(); await write('Beatriz Reis');
    await act(async () => { settle(ok({ ...row1, name: 'Ana Lima' })); }); await pause(200);
    expect(where()).toBe('/pro/clientes#novo'); expect(screen.getByLabelText(clientes.nome)).toHaveValue('Beatriz Reis');
    await phoneBack(); expect(screen.getByRole('heading', { name: 'Ana Lima' })).toBeInTheDocument(); expect(screen.queryByRole('heading', { name: 'Ana Souza' })).toBeNull();
    expect(fake.tableCalls.filter(c => c.op === 'update')).toHaveLength(2);
  });
  it('the same account out and in again while it is sent', async () => {
    await first(); await userEvent.click(screen.getByRole('link', { name: 'outra tela' })); await userEvent.click(screen.getByRole('button', { name: 'sair' }));
    await waitFor(() => expect(fake.session).toBeNull());
    await act(async () => { fake.signIn({ id: 'prov-1', email: 'a@example.com' }); }); await pause();
    await userEvent.click(screen.getByRole('link', { name: 'clientes' })); await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    expect(await screen.findByLabelText(clientes.nome)).toBeDisabled(); expect(screen.getByLabelText(clientes.nome)).toHaveValue('Carlos Dias');
    await inserts[0].arrives(); await pause(200);
    expect(inserts).toHaveLength(1); expect(where()).toBe('/pro/clientes'); expect(screen.getAllByRole('heading', { name: 'Carlos Dias' })).toHaveLength(1);
  });
  it('late client changed and then deleted does not come back', async () => {
    clients = [row1]; await first(); await phoneBack(); await inserts[0].arrives();
    const table = fake.tables.provider_clients;
    fake.tables.provider_clients = (call: TableCall) => call.op === 'update' ? ok({ ...clients[1], ...(call.payload as object) }) : call.op === 'delete' ? ok(null) : table(call);
    await userEvent.click(screen.getByRole('button', { name: clientes.mudarDe('Carlos Dias') }));
    await userEvent.clear(await screen.findByLabelText(clientes.nome)); await userEvent.type(screen.getByLabelText(clientes.nome), 'Carlos Neto'); await save(); await screen.findByRole('heading', { name: 'Carlos Neto' });
    expect(screen.queryByRole('heading', { name: 'Carlos Dias' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: clientes.mudarDe('Carlos Neto') }));
    await userEvent.click(await screen.findByText(simples.maisOpcoes)); await userEvent.click(screen.getByRole('button', { name: clientes.apagar })); await userEvent.click(screen.getByRole('button', { name: clientes.apagarSim }));
    await screen.findByText(clientes.apagado); await pause();
    expect(screen.queryByRole('heading', { name: /Carlos/ })).toBeNull(); expect(screen.getByRole('heading', { name: 'Ana Souza' })).toBeInTheDocument();
  });
});

const demora = () => userEvent.click(screen.getByRole('link', { name: 'tela que demora' }));

const goes = async (what: () => Promise<void>) => { const go = vi.spyOn(window.history, 'go'); await what(); await pause(300); const calls = JSON.stringify(go.mock.calls); go.mockRestore(); return calls; };
describe('one step back for each client saved, with a screen that takes long to open', () => {
  it('two steps: novo', async () => {
    await first(); await demora(); await pause(); await inserts[0].arrives(); await again(); await pause(); await phoneBack();
    const g = await goes(phoneBack); expect(g).toBe('[[-1]]');
  });
  it('two steps: menu clientes', async () => {
    await first(); await demora(); await pause(); await inserts[0].arrives(); await userEvent.click(screen.getByRole('link', { name: 'clientes' })); await pause(); await phoneBack();
    const g = await goes(phoneBack); expect(g).toBe('[[-1]]');
  });
  it('two steps: mudar + cancelar', async () => {
    await first(); await demora(); await pause(); await inserts[0].arrives(); await userEvent.click(screen.getByRole('button', { name: clientes.mudarDe('Carlos Dias') })); await pause(); await userEvent.click(screen.getByRole('button', { name: clientes.cancelar })); await pause(300);
    const g = await goes(phoneBack); expect(g).toBe('[[-1]]');
  });
  it('notice for who came back from another screen', async () => {
    await first(); await userEvent.click(screen.getByRole('link', { name: 'outra tela' })); await screen.findByLabelText('Escreva aqui'); await phoneBack(); await screen.findByLabelText(clientes.nome);
    await inserts[0].arrives(); await pause(300); expect(screen.getByText(clientes.salvo('Carlos Dias'))).toHaveFocus();
  });
  it('direct address, left and back before the answer / after', async () => {
    visit('/pro/clientes#novo'); await write('Carlos Dias'); await save(); await waitFor(() => expect(inserts).toHaveLength(1));
    await userEvent.click(screen.getByRole('link', { name: 'outra tela' })); await screen.findByLabelText('Escreva aqui'); await inserts[0].arrives();
    const g = await goes(phoneBack); expect(where()).toBe('/pro/clientes'); expect(g).toBe('[]');
    await again(); await pause(); expect(await screen.findByLabelText(clientes.nome)).toHaveValue('');
  });
  it('answer while editing another client', async () => {
    clients = [{ id: 'x-1', client_id: null, origin: 'own', created_at: '2026-10-01T12:00:00Z', cpf_cnpj: null, name: 'Ana Souza', phone: null, email: null, notes: null }];
    await first(); await phoneBack(); await userEvent.click(screen.getByRole('button', { name: clientes.mudarDe('Ana Souza') })); await userEvent.type(await screen.findByLabelText(clientes.nome), ' Lima');
    await inserts[0].arrives(); expect(where()).toBe('/pro/clientes#x-1'); expect(screen.getByLabelText(clientes.nome)).toHaveValue('Ana Souza Lima'); expect(screen.getByLabelText(clientes.nome)).toHaveFocus();
  });
  it('three saved one after another with back/forward', async () => {
    await first(); await inserts[0].arrives(); await pause(200);
    for (const n of [1, 2]) { await again(); await write('Pessoa ' + n); await save(); await waitFor(() => expect(inserts).toHaveLength(n + 1)); await inserts[n].arrives(); await pause(200); expect(where()).toBe('/pro/clientes'); }
    const g = await goes(forward); expect(where()).toBe('/pro/clientes'); expect(g).toBe('[[-1]]');
    await goes(forward); expect(where()).toBe('/pro/clientes');
  });
});
