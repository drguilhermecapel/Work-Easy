import { lazy, Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
const { AuthProvider } = await import('../../contexts/AuthContext');
const { proRoutes } = await import('../../pages/pro/routes');
const fake = supabase as unknown as ProFake;
configure({ asyncUtilTimeout: 5000 });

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
let inserts: Array<{ name: string; arrives: () => Promise<void> }>;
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
const write = async (name: string) => {
  await userEvent.type(await screen.findByLabelText(clientes.nome), name);
};
const save = () => userEvent.click(screen.getByRole('button', { name: clientes.salvar }));
/** The form may come with what was typed before, or already empty. */
const emptyForm = async () => {
  await screen.findByLabelText(clientes.nome);
  const clean = screen.queryByRole('button', { name: simples.orcamento.doZero });
  if (clean) await userEvent.click(clean);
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
    await act(() => new Promise<void>(resolve => { setTimeout(resolve, 100); }));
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
    await act(() => new Promise<void>(resolve => { setTimeout(resolve, 300); }));
    if (screen.queryByLabelText(clientes.nome)) await save();
    await act(() => new Promise<void>(resolve => { setTimeout(resolve, 100); }));
    expect(inserts).toHaveLength(1);
    expect(document.body).toHaveTextContent('Carlos Dias');
  });

  it('two in a row, the first one still going up: the list has both, and the draft of the second is kept', async () => {
    visit('/pro/clientes');
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await write('Carlos Dias');
    await save();
    await waitFor(() => expect(inserts).toHaveLength(1));
    await phoneBack();
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await emptyForm();
    await write('Beatriz Reis');
    await save();
    await waitFor(() => expect(inserts).toHaveLength(2));
    await inserts[1].arrives();
    await inserts[0].arrives();
    expect(screen.queryByRole('heading', { name: 'Carlos Dias' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Beatriz Reis' })).toBeInTheDocument();
  });

  it('the answer to the first does not take away what is typed for the second', async () => {
    visit('/pro/clientes');
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await write('Carlos Dias');
    await save();
    await waitFor(() => expect(inserts).toHaveLength(1));
    await phoneBack();
    await userEvent.click(await screen.findByRole('button', { name: clientes.novo }));
    await emptyForm();
    await write('Beatriz Reis');
    await inserts[0].arrives();
    expect(screen.getByLabelText(clientes.nome)).toHaveValue('Beatriz Reis');
    // A reload now
    expect(localStorage.getItem('workeasy:rascunho:cliente')).toContain('Beatriz');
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
    await act(() => new Promise<void>(resolve => { setTimeout(resolve, 200); }));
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
