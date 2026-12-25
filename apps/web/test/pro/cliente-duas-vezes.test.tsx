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
const DRAFT = 'workeasy:rascunho:cliente';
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

describe('a client being saved on a slow network', () => {
  it('is not saved twice by who goes back to the list and opens "Novo cliente" again before the answer', async () => {
    visit('/pro/clientes');
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await write('Carlos Dias');
    await save();
    await waitFor(() => expect(inserts).toHaveLength(1));
    await phoneBack();
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await inserts[0].arrives();
    if (screen.queryByLabelText(clientes.nome)) await save();
    await pause(100);
    expect(inserts).toHaveLength(1);
  });

  it('is not saved twice by who comes back to the form from another screen before the answer', async () => {
    visit('/pro/clientes');
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await write('Carlos Dias');
    await save();
    await waitFor(() => expect(inserts).toHaveLength(1));
    await userEvent.click(screen.getByRole('link', { name: 'outra tela' }));
    await screen.findByLabelText('Escreva aqui');
    await phoneBack();
    await screen.findByLabelText(clientes.nome);
    await inserts[0].arrives();
    await pause(300);
    if (screen.queryByLabelText(clientes.nome)) await save();
    await pause(100);
    expect(inserts).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Carlos Dias' })).toBeInTheDocument();
    expect(where()).toBe('/pro/clientes');
  });

  it('is the one in the form until the answer, and the next one comes after it', async () => {
    await first();
    await phoneBack();
    expect(screen.getByText('Salvando: Carlos Dias…')).toBeInTheDocument();
    await again();
    expect(await screen.findByLabelText(clientes.nome)).toHaveValue('Carlos Dias');
    expect(screen.getByLabelText(clientes.nome)).toBeDisabled();
    expect(screen.queryByRole('button', { name: simples.orcamento.doZero })).not.toBeInTheDocument();
    await inserts[0].arrives();
    expect(await screen.findByText(clientes.salvo('Carlos Dias'))).toBeInTheDocument();
    await again();
    expect(await screen.findByLabelText(clientes.nome)).toHaveValue('');
    await write('Beatriz Reis');
    await save();
    await waitFor(() => expect(inserts).toHaveLength(2));
    await inserts[1].arrives();
    expect(screen.getByRole('heading', { name: 'Carlos Dias' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Beatriz Reis' })).toBeInTheDocument();
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  it('is told in the list when it did not get there, and is tried again with what was typed', async () => {
    await first();
    await phoneBack();
    await inserts[0].fails();
    expect(screen.getByText('Não deu certo salvar: Carlos Dias.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: simples.orcamento.tentar }));
    expect(await screen.findByLabelText(clientes.celular)).toHaveValue('11987654321');
    expect(screen.getByLabelText(clientes.nome)).toBeEnabled();
    await save();
    await waitFor(() => expect(inserts).toHaveLength(2));
    await inserts[1].arrives();
    expect(screen.getAllByRole('heading', { name: 'Carlos Dias' })).toHaveLength(1);
    expect(screen.queryByText('Não deu certo salvar: Carlos Dias.')).not.toBeInTheDocument();
  });

  it('is told where it is, when it fails with the form open again', async () => {
    await first();
    await phoneBack();
    await again();
    await screen.findByLabelText(clientes.nome);
    await inserts[0].fails();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(clientes.nome)).toBeEnabled();
    await userEvent.type(screen.getByLabelText(clientes.nome), ' Neto');
    await phoneBack();
    expect(screen.getByText('Não deu certo salvar: Carlos Dias Neto.')).toBeInTheDocument();
    await again();
    await userEvent.click(await screen.findByRole('button', { name: simples.orcamento.doZero }));
    expect(screen.getByLabelText(clientes.nome)).toHaveValue('');
    await phoneBack();
    expect(screen.queryByText(/Não deu certo salvar/)).not.toBeInTheDocument();
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  it('stays on the phone until the answer, for who closes the page', async () => {
    await first();
    expect(localStorage.getItem(DRAFT)).toContain('Carlos Dias');
    await inserts[0].arrives();
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  describe('and another account on the same phone', () => {
    const next = async () => {
      await userEvent.click(screen.getByRole('link', { name: 'outra tela' }));
      await userEvent.click(screen.getByRole('button', { name: 'sair' }));
      await waitFor(() => expect(fake.session).toBeNull());
      fake.tables.providers = () => ok(providerRow({ id: 'prov-2', display_name: 'Outra Pessoa' }));
      await act(async () => { fake.signIn({ id: 'prov-2', email: 'outra@example.com' }); });
      await pause();
      await userEvent.click(screen.getByRole('link', { name: 'clientes' }));
      await screen.findByRole('button', { name: clientes.novo });
    };
    it.each(['arrives', 'fails'] as const)('never sees it when the answer %s', async how => {
      await first();
      await next();
      const theirs = clients;
      await inserts[0][how]();
      clients = theirs;
      expect(document.body).not.toHaveTextContent('Carlos');
      expect(localStorage.getItem(DRAFT)).toBeNull();
      await again();
      expect(await screen.findByLabelText(clientes.nome)).toHaveValue('');
      await write('Beatriz Reis');
      await userEvent.click(screen.getByRole('button', { name: clientes.cancelar }));
      await pause(200);
      expect(document.body).not.toHaveTextContent('Carlos');
    });
    it('keeps what they are typing when the answer comes', async () => {
      await first();
      await next();
      await again();
      await write('Beatriz Reis');
      await inserts[0].arrives();
      expect(localStorage.getItem(DRAFT)).toContain('Beatriz Reis');
      expect(screen.getByLabelText(clientes.nome)).toHaveValue('Beatriz Reis');
    });
  });

  it('Forward after it was saved goes back to the list, and "Novo cliente" opens an empty form', async () => {
    visit('/pro/clientes');
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await write('Carlos Dias');
    await save();
    await waitFor(() => expect(inserts).toHaveLength(1));
    await phoneBack();
    await inserts[0].arrives();
    await forward();
    await pause(200);
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    expect(await screen.findByLabelText(clientes.nome)).toHaveValue('');
    expect(where()).toBe('/pro/clientes#novo');
    await write('Beatriz Reis');
    await save();
    await waitFor(() => expect(inserts).toHaveLength(2));
    await inserts[1].arrives();
    await waitFor(() => expect(where()).toBe('/pro/clientes'));
    expect(screen.getByRole('heading', { name: 'Carlos Dias' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Beatriz Reis' })).toBeInTheDocument();
  });
});
