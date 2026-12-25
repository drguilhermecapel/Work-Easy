import { Suspense } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { configure, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QuotesServer } from './quotesServer';
import { NEW, PRICE, t, world, signIn } from './quotesVisit';

// Two tabs of the same phone: two copies of the app (each with its own memory), one localStorage, one server.
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS }) };
});
configure({ asyncUtilTimeout: 5000 });

const tab = async () => {
  vi.resetModules();
  world.fake = (await import('../../lib/supabase')).supabase as never;
  world.fake.reset();
  signIn('prov-1');
  const { MemoryRouter, Routes, Route } = await import('react-router-dom');
  const { AuthProvider } = await import('../../contexts/AuthContext');
  const { proRoutes } = await import('../../pages/pro/routes');
  const { container } = render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/pro/orcamentos']}>
        <Suspense fallback={null}><Routes>{proRoutes}<Route path="*" element={null} /></Routes></Suspense>
      </MemoryRouter>
    </AuthProvider>,
  );
  const here = within(container);
  const tap = async (name: string) => userEvent.click(await here.findByRole('button', { name }));
  const put = async (label: string, text: string) => {
    const input = (await here.findByLabelText(label)) as HTMLInputElement;
    await userEvent.clear(input);
    await userEvent.type(input, text);
  };
  // Only the tab in front of the person is in the document: both have the same ids
  const front = (yes: boolean) => (yes ? document.body.appendChild(container) : container.remove());
  return { here, tap, front, put, write: async (n: string, w: string, p: string) => { await put(t.cliente, n); await put(t.oQue, w); await put(PRICE, p); } };
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  world.server = new QuotesServer();
  vi.spyOn(window, 'open').mockReturnValue(null);
});

it('a quote typed in one tab, and another one written over the same draft in a second tab: both are made', async () => {
  const one = await tab();
  await one.tap(NEW);
  await one.write('Ana', 'Faxina', '180');

  one.front(false);
  const two = await tab();
  await two.tap(NEW);
  expect(await two.here.findByLabelText(t.oQue)).toHaveValue('Faxina');
  await two.write('Bruno Lima', 'Pintura', '900');
  await two.tap(t.enviar);
  await two.here.findByRole('link', { name: t.abrir });
  const bruno = world.server.quotes[0].public_token;

  two.front(false);
  one.front(true);
  await one.tap(t.enviar);
  await one.here.findByRole('link', { name: t.abrir });
  await waitFor(() => expect(world.server.quotes.length).toBe(2));
  expect(world.server.quotes.find(q => q.public_token === bruno)).toMatchObject({ client_name: 'Bruno Lima', title: 'Pintura', total_cents: 90000 });
});
