/* eslint-disable react-refresh/only-export-components -- helpers of tests, nothing is refreshed here */
import { Suspense } from 'react';
import { vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { simples } from '../../copy/trabalho/simples';
import { baseTables, ok, providerRow, type ProFake } from './fake';
import { QuotesServer, type How, type Row } from './quotesServer';

// Visits to /pro/orcamentos with the router of the browser and a server that keeps the rules of the database.

export const t = simples.orcamento;
export const FALHOU = (o: string, c: string) => `Não deu certo salvar: ${o}${c && `, para ${c}`}.`;
export const TENTAR = 'Abrir e tentar de novo';
export const NEW = 'Novo orçamento';
export const PRICE = 'Quanto custa (R$)';
export const PHONE = 'Celular do cliente (opcional)';
export const CLIENTS = [
  { id: 'cli-1', client_id: null, name: 'Carlos Dias', phone: '+5511987654321', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z' },
  { id: 'cli-2', client_id: null, name: 'Daniel', phone: '+5511977770000', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z' },
];
export const world: { server: QuotesServer; fake: ProFake; clients: Row[] } = { server: new QuotesServer(), fake: null as never, clients: CLIENTS };

export const signIn = (id: string) => {
  world.server.me = id;
  world.fake.session = { access_token: 'test-token', user: { id, email: `${id}@example.com` } };
  world.fake.tables = {
    ...baseTables({ provider: providerRow({ id, display_name: id }) }),
    provider_clients: () => ok(id === 'prov-1' ? world.clients : []),
    quotes: world.server.handler,
  };
  world.fake.rpcs.resend_quote = world.server.resend;
};
/** A new page: nothing of the memory of the last one stays. */
export const boot = async (id = 'prov-1') => {
  vi.resetModules();
  world.fake = (await import('../../lib/supabase')).supabase as unknown as ProFake;
  world.fake.reset();
  signIn(id);
};
export const open = async () => {
  const { AuthProvider } = await import('../../contexts/AuthContext');
  const { proRoutes } = await import('../../pages/pro/routes');
  return render(
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            {proRoutes}
            <Route path="*" element={<p>outra coisa</p>} />
          </Routes>
        </Suspense>
        <Link to="/outra">outra tela</Link>
        <Link to="/pro/orcamentos">menu</Link>
        <Link to="/pro/orcamentos?cliente=cli-1">cartão do Carlos</Link>
        <Link to="/pro/orcamentos?cliente=cli-2">cartão do Daniel</Link>
      </BrowserRouter>
    </AuthProvider>,
  );
};
export const visit = async (path = '/pro/orcamentos') => {
  window.history.replaceState(null, '', '/antes');
  window.history.pushState(null, '', path);
  return open();
};
export const reload = async () => {
  cleanup();
  await boot(world.server.me);
  await open();
};
export const settle = (ms = 60) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
export const answer = async (which: number, how?: How) => {
  await waitFor(() => { if (world.server.waiting.length <= which) throw new Error('nothing waits'); });
  world.server.waiting[which](how);
  await settle();
};
export const tap = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
export const link = async (name: string) => userEvent.click(await screen.findByRole('link', { name }));
export const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
export const retype = async (label: string, text: string) => {
  await userEvent.clear(await screen.findByLabelText(label));
  if (text) await userEvent.type(field(label), text);
};
export const write = async (name: string, what: string, price: string) => {
  await retype(t.cliente, name);
  await retype(t.oQue, what);
  await retype(PRICE, price);
};
export const more = async () => userEvent.click(await screen.findByText('Mais opções'));
export const phone = async (way: 'back' | 'forward') => {
  const gone = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
  await act(async () => {
    window.history[way]();
    await gone;
  });
  await settle();
};
export const where = () => window.location.pathname + window.location.search + window.location.hash;
export const start = async () => {
  localStorage.clear();
  sessionStorage.clear();
  world.server = new QuotesServer();
  world.clients = CLIENTS;
  await boot();
  vi.spyOn(window, 'open').mockReturnValue(null);
};
