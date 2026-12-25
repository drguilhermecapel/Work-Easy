import { lazy, StrictMode, Suspense, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, HashRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { profileRow, type FakeSupabase, type Result, type TableCall } from '../web/fakeSupabase';
import { pedido as t } from '../../copy/cliente/pedido';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: 'opt_in' } }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { CONSENT_VERSIONS } = await import('../../config/legal');
const { AuthProvider, useAuth } = await import('../../contexts/AuthContext');
const { default: Pedido } = await import('../../pages/cliente/Pedido');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';
const ACCEPTED_TERMS = (['terms', 'privacy', 'age_declaration'] as const).map(purpose => ({
  id: `c-${purpose}`, user_id: USER_ID, purpose, version: CONSENT_VERSIONS[purpose], granted: true, at: '2026-12-01T10:00:00Z',
}));
const LOST = { data: null, error: { message: 'TypeError: Failed to fetch' } };

const inserts = () => fake.tableCalls.filter(call => call.table === 'requests' && call.op === 'insert');
const ids = () => inserts().map(call => (call.payload as { id?: string }).id);

/** The rows of `requests`, written once for each id, as the primary key does. */
let written: Map<string, Record<string, unknown>>;
let made = 0;
const write = (call: TableCall): Result => {
  const row = call.payload as { id?: string };
  const id = row.id ?? `srv-${(made += 1)}`;
  if (written.has(id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
  written.set(id, { status: 'open', created_at: '2026-12-24T18:00:00Z', ...row, id });
  return { data: written.get(id), error: null };
};
const read = (call: TableCall): Result => ({ data: written.get(call.filters.find(([, column]) => column === 'id')?.[2] as string) ?? null, error: null });

const Phone = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="Endereço">{pathname + search}</output>
      <button type="button" onClick={() => navigate(-1)}>Voltar do celular</button>
      <Link to="/categorias">Outra tela</Link>
      <Link to="/">Início</Link>
      <Link to="/pedido">Pedir</Link>
    </>
  );
};
const SignIn = () => {
  const { search, state: entry } = useLocation();
  const navigate = useNavigate();
  const [justIn, setJustIn] = useState(false);
  if (useAuth().isAuthenticated) return <Navigate to={new URLSearchParams(search).get('next') ?? '/'} replace state={{ entrou: justIn }} />;
  return entry ? (
    <button type="button" onClick={() => { setJustIn(true); fake.signIn({ id: USER_ID, email: 'maria@example.com' }); }}>Código certo</button>
  ) : (
    <button type="button" onClick={() => navigate(`/entrar${search}`, { state: { passo: 'codigo' } })}>Receber código</button>
  );
};
const screens = (request: React.JSX.Element, other: React.JSX.Element) => (
  <>
    <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Link to="/pedido?servico=diarista">Pedir diarista</Link>} />
        <Route path="/pedido" element={<Pedido />} />
        <Route path="/pedidos/:id" element={request} />
        <Route path="/entrar" element={<SignIn />} />
        <Route path="/categorias" element={other} />
      </Routes>
    </Suspense>
    <Phone />
  </>
);

type Mode = { hash?: boolean; strict?: boolean };
const open = ({ request = <p>Tela do pedido</p>, other = <Link to="/pedido?servico=passadeira">Pedir passadeira</Link>, hash = false, strict = false }: { request?: React.JSX.Element; other?: React.JSX.Element } & Mode = {}) => {
  if (hash) vi.stubEnv('VITE_ROUTER', 'hash');
  window.history.replaceState(null, '', hash ? '/#/' : '/');
  const Router = hash ? HashRouter : BrowserRouter;
  const tree = <AuthProvider><Router>{screens(request, other)}</Router></AuthProvider>;
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
};
const path = () => (window.location.hash.startsWith('#/') ? window.location.hash.slice(1) : window.location.pathname + window.location.search);

type User = ReturnType<typeof userEvent.setup>;
const tap = async (user: User, name: string | RegExp) => user.click(await screen.findByRole('button', { name }));
const link = async (user: User, name: string) => user.click(await screen.findByRole('link', { name }));
const title = (name: string) => screen.findByRole('heading', { name });
const answerWhereAndWhen = async (user: User) => {
  await user.type(await screen.findByRole('textbox', { name: t.onde }), 'pinheiros');
  await tap(user, 'Pinheiros');
  await tap(user, /^Amanhã/);
  await tap(user, t.periodos.tarde);
  await title(t.confirmar);
};
const phoneBack = async () => {
  const back = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
  await act(async () => { window.history.back(); await back; });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
};
const soon = (ms = 50) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ cliente: 'opt_in' }));
  written = new Map();
  made = 0;
  fake.reset();
  fake.tables = {
    profiles: () => ({ data: profileRow(USER_ID), error: null }),
    neighborhoods: () => ({
      data: [
        { id: 'nb-lapa', city: 'São Paulo', name: 'Lapa', slug: 'lapa', zone: 'Oeste' },
        { id: 'nb-pinheiros', city: 'São Paulo', name: 'Pinheiros', slug: 'pinheiros', zone: 'Oeste' },
      ],
      error: null,
    }),
    requests: call => (call.op === 'insert' ? write(call) : read(call)),
    consents: call => (call.op === 'insert' ? { data: { id: 'c-new', at: '2026-12-24T18:00:00Z', ...(call.payload as object) }, error: null } : { data: ACCEPTED_TERMS, error: null }),
  };
  fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T15:00:00-03:00') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** The first insert waits for the test; the next ones answer at once. A lost one takes the read that follows it along. */
const slowInsert = () => {
  let answer: ((lost?: boolean) => void) | undefined;
  let deaf = false;
  fake.tables.requests = (call => {
    if (call.op !== 'insert') {
      if (!deaf) return read(call);
      deaf = false;
      return LOST;
    }
    if (answer) return write(call);
    return new Promise(resolve => { answer = lost => { const result = write(call); deaf = !!lost; resolve(lost ? LOST : result); }; });
  }) as FakeSupabase['tables'][string];
  return { ready: () => waitFor(() => expect(answer).toBeTypeOf('function')), answer: (lost?: boolean) => act(async () => answer!(lost)) };
};

const MODES: Array<[string, Mode]> = [['site', {}], ['app (hash)', { hash: true }], ['StrictMode', { strict: true }], ['app em StrictMode', { hash: true, strict: true }]];

describe.each(MODES)('%s', (_name, mode) => {
  it('sends once, opens the request, and one Back leaves everything behind', async () => {
    const user = userEvent.setup();
    open(mode);
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    await phoneBack();
    expect(await screen.findByRole('link', { name: 'Pedir diarista' })).toBeInTheDocument();
    expect(path()).toBe('/');
    expect(inserts()).toHaveLength(1);
  });

  it('Back while the page of the request never arrives: how many taps to leave', async () => {
    const Slow = lazy(() => new Promise<never>(() => {}));
    const user = userEvent.setup();
    open({ ...mode, request: <Slow /> });
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    await waitFor(() => expect(path()).toMatch(/^\/pedidos\//));
    const seen: string[] = [];
    for (let i = 0; i < 8 && path() !== '/'; i += 1) {
      await phoneBack();
      seen.push(path());
    }
    expect(path()).toBe('/');
    expect(await screen.findByRole('link', { name: 'Pedir diarista' })).toBeInTheDocument();
    expect(seen.length).toBeLessThanOrEqual(4);
    expect(inserts()).toHaveLength(1);
  });

  it('a second, different request right after the first one', async () => {
    const user = userEvent.setup();
    open(mode);
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    await link(user, 'Pedir');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'encanad');
    await tap(user, 'Encanador');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(inserts()).toHaveLength(2);
    expect(inserts().map(call => (call.payload as { occupation_slug: string }).occupation_slug)).toEqual(['diarista', 'encanador']);
    expect(path()).toBe(`/pedidos/${ids()[1]}`);
  });

  it('"Pedir" tapped while the page of the request is still loading goes on to that page', async () => {
    let arrive!: () => void;
    const Order = lazy(() => new Promise<{ default: React.FC }>(resolve => { arrive = () => resolve({ default: () => <p>Tela do pedido</p> }); }));
    const user = userEvent.setup();
    open({ ...mode, request: <Order /> });
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    await waitFor(() => expect(path()).toMatch(/^\/pedidos\//));
    await link(user, 'Pedir');
    await soon();
    expect(path()).toMatch(/^\/pedidos\//);
    await act(async () => arrive());
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    await link(user, 'Pedir');
    expect(await screen.findByRole('textbox', { name: t.oQue })).toBeInTheDocument();
    expect(inserts()).toHaveLength(1);
  });

  it('signs in on the way: Back from the sign-in and the same tap work again', async () => {
    fake.session = null;
    const user = userEvent.setup();
    open(mode);
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.entrarEnviar);
    await screen.findByRole('button', { name: 'Receber código' });
    await phoneBack();
    await title(t.confirmar);
    await tap(user, t.entrarEnviar);
    await tap(user, 'Receber código');
    await tap(user, 'Código certo');
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(inserts()).toHaveLength(1);
    await phoneBack();
    await waitFor(() => expect(path()).toBe('/'));
  });

  it('answer lost, then the same tap: one request', async () => {
    const user = userEvent.setup();
    const slow = slowInsert();
    open(mode);
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    await slow.ready();
    await slow.answer(true);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(written.size).toBe(1);
  });

  it('answer that comes while another screen never opens, then Back', async () => {
    const Slow = lazy(() => new Promise<never>(() => {}));
    const user = userEvent.setup();
    const slow = slowInsert();
    open({ ...mode, other: <Slow /> });
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    await slow.ready();
    await link(user, 'Outra tela');
    await slow.answer();
    await soon();
    expect(path()).toBe('/categorias');
    await phoneBack();
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(written.size).toBe(1);
  });
});

describe('another copy of the screen (left while it was being sent, and opened again)', () => {
  it('Back to a question before the page of the request opened: is it offered to be sent again?', async () => {
    const Slow = lazy(() => new Promise<never>(() => {}));
    const user = userEvent.setup();
    const slow = slowInsert();
    open({ request: <Slow /> });
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    await slow.ready();
    await link(user, 'Início');
    await screen.findByRole('link', { name: 'Pedir diarista' });
    await phoneBack();
    expect(await screen.findByRole('button', { name: t.enviar })).toBeEnabled();
    await slow.answer();
    await waitFor(() => expect(path()).toMatch(/^\/pedidos\//));
    // The page of the request is still loading: one Back
    await phoneBack();
    await soon();
    const again = screen.queryByRole('group', { name: t.quando });
    if (again) {
      await tap(user, t.periodos.tarde);
      await title(t.confirmar);
      await tap(user, t.enviar);
      await soon();
    }
    expect(written.size).toBe(1);
  });

  it('(by design, the same before) words being written for the same service when the first answer comes give place to it', async () => {
    const user = userEvent.setup();
    const slow = slowInsert();
    open();
    await link(user, 'Pedir diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    await slow.ready();
    await link(user, 'Início');
    await screen.findByRole('link', { name: 'Pedir diarista' });
    await phoneBack();
    await user.type(await screen.findByRole('textbox', { name: t.mais }), 'Agora a casa da minha mãe');
    await slow.answer();
    await soon(100);
    const kept = JSON.stringify({ ...localStorage, ...sessionStorage }).includes('casa da minha');
    expect({ kept, at: path() }).toEqual({ kept: false, at: `/pedidos/${ids()[0]}` });
  });
});

describe('the request screen is the first one of the visit (a link in WhatsApp, a shortcut)', () => {
  const arriveAt = (address: string) => {
    window.history.replaceState(null, '', '/fora-do-site');
    window.history.pushState(null, '', address);
    return render(<AuthProvider><BrowserRouter>{screens(<p>Tela do pedido</p>, <p>Outra</p>)}</BrowserRouter></AuthProvider>);
  };

  it.each(['/pedido?servico=diarista', '/pedido'])('%s: Back leaves the site after sending', async address => {
    const user = userEvent.setup();
    arriveAt(address);
    if (address === '/pedido') {
      await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'diarist');
      await tap(user, 'Diarista');
    }
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    const seen: string[] = [];
    for (let i = 0; i < 8 && path() !== '/fora-do-site'; i += 1) {
      await phoneBack();
      await soon();
      seen.push(path());
    }
    expect(seen.at(-1), seen.join(' > ')).toBe('/fora-do-site');
  });

  it('signs in on the way: Back leaves the site after sending', async () => {
    fake.session = null;
    const user = userEvent.setup();
    arriveAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.entrarEnviar);
    await tap(user, 'Receber código');
    await tap(user, 'Código certo');
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    const seen: string[] = [];
    for (let i = 0; i < 10 && path() !== '/fora-do-site'; i += 1) {
      await phoneBack();
      await soon();
      seen.push(path());
    }
    expect(seen.at(-1), seen.join(' > ')).toBe('/fora-do-site');
  });
});
