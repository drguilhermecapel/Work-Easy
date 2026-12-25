import { lazy, StrictMode, Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, HashRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { agendar } from '../../copy/cliente/agendar';
import { CLIENT_ID, newWorld, noAdmin, worldTables, type FakeSupabase, type TableCall } from '../cliente/fake';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: Agendar } = await import('../../pages/publico/Agendar');
const fake = supabase as unknown as FakeSupabase;

const SERVICE = { id: 'svc-1', occupation_slug: 'diarista', title: 'Faxina completa', description: null, price_min_cents: 18000, price_max_cents: 25000, unit: 'dia', duration_minutes: 90 };
const page = (services = [SERVICE]) => ({
  provider: { id: 'prov-1', display_name: 'Ana Diarista', slug: 'ana-diarista', bio: null, avatar_path: null, base_neighborhood: null },
  occupations: [{ slug: 'diarista', name: 'Diarista', is_primary: true, registry_name: null, registry_number: null, registry_uf: null, registry_status: 'not_required', rating_ranking: true }],
  neighborhoods: [{ id: 'nb-lapa', name: 'Lapa', slug: 'lapa', zone: 'Oeste' }],
  services,
  availability: [{ weekday: 2, start_time: '08:00:00', end_time: '18:00:00' }],
  reviews: [],
});
const LOST = { data: null, error: { message: 'TypeError: Failed to fetch' } };
const A = { text: '["2030-01-15 12:00:00+00","2030-01-15 13:30:00+00")', button: 'terça-feira, 15/01/2030 · 09:00 – 10:30' };
const B = { text: '["2030-01-15 15:00:00+00","2030-01-15 16:30:00+00")', button: 'terça-feira, 15/01/2030 · 12:00 – 13:30' };

/** The server: one booking for each hour, refused with slot_unavailable when it is taken. */
interface Booking { id: string; client_id: string; provider_id: string; service_id: string; period: string; status: string; notes: string | null }
let bookings: Booking[];
const book = (args: Record<string, unknown> | undefined) => {
  const period = args?.p_period as string;
  if (bookings.some(item => item.period === period && item.status !== 'canceled')) return { data: null, error: { code: 'P0001', message: 'slot_unavailable' } };
  const id = `book-${bookings.length + 1}`;
  bookings.push({ id, client_id: CLIENT_ID, provider_id: 'prov-1', service_id: args?.p_service as string, period, status: 'requested', notes: (args?.p_notes as string) ?? null });
  return { data: id, error: null };
};
const own = (call: TableCall) => {
  const match = (row: Booking) => call.filters.every(([op, column, value]) => (op === 'in' ? (value as string[]).includes(row[column as keyof Booking] as string) : row[column as keyof Booking] === value));
  const rows = bookings.filter(match);
  if (call.op === 'update') { rows.forEach(row => Object.assign(row, call.payload)); return { data: rows[0] ?? null, error: null }; }
  return { data: call.single ? rows[0] ?? null : rows, error: null };
};

const Where = () => { const { pathname, search } = useLocation(); return <p>{pathname + search}</p>; };
type User = ReturnType<typeof userEvent.setup>;
const open = ({ booking = <Where />, other = <Where />, hash = false, strict = false }: { booking?: React.JSX.Element; other?: React.JSX.Element; hash?: boolean; strict?: boolean } = {}) => {
  if (hash) vi.stubEnv('VITE_ROUTER', 'hash');
  window.history.replaceState(null, '', hash ? '/#/p/ana-diarista' : '/p/ana-diarista');
  const Router = hash ? HashRouter : BrowserRouter;
  const tree = (
    <AuthProvider>
      <Router>
        <Link to="/outra">Outra tela</Link>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/p/:slug" element={<Link to="/agendar/ana-diarista">Agendar um horário</Link>} />
            <Route path="/agendar/:slug" element={<Agendar />} />
            <Route path="/atendimentos/:id" element={booking} />
            <Route path="*" element={other} />
          </Routes>
        </Suspense>
      </Router>
    </AuthProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
};
const path = () => (window.location.hash.startsWith('#/') ? window.location.hash.slice(1) : window.location.pathname + window.location.search);
const begin = async (user: User) => user.click(await screen.findByRole('link', { name: 'Agendar um horário' }));
const tap = async (user: User, name: string | RegExp) => user.click(await screen.findByRole('button', { name }));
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
  bookings = [];
  fake.reset();
  fake.tables = { ...worldTables(newWorld()), bookings: own as never };
  fake.rpcs = {
    ...noAdmin,
    get_provider_page: () => ({ data: page(), error: null }),
    available_slots: args => ({ data: args?.p_day === '2030-01-15' ? [A, B].map(item => item.text) : [], error: null }),
    book_direct: book,
  };
  fake.session = { access_token: 't', user: { id: CLIENT_ID, email: 'maria@example.com' } };
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-01-14T12:00:00-03:00') });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('the answer of the first tap was lost', () => {
  const loseFirst = () => {
    let first = true;
    fake.rpcs.book_direct = args => {
      const result = book(args);
      if (!first) return result;
      first = false;
      return LOST;
    };
  };

  it('the same tap again opens the booking that exists', async () => {
    loseFirst();
    const user = userEvent.setup();
    open();
    await begin(user);
    await tap(user, A.button);
    await tap(user, agendar.pedir);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await tap(user, agendar.pedir);
    await waitFor(() => expect(path()).toBe('/atendimentos/book-1'));
    expect(bookings).toHaveLength(1);
  });

  it('a note written after the error is with the professional, or still on the phone', async () => {
    loseFirst();
    const user = userEvent.setup();
    open();
    await begin(user);
    await tap(user, A.button);
    await tap(user, agendar.pedir);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.type(screen.getByLabelText(agendar.recado), 'Portão azul, o interfone não funciona');
    await tap(user, agendar.pedir);
    await soon(200);
    const kept = JSON.stringify({ ...localStorage }).includes('Portão azul') || (screen.queryByLabelText(agendar.recado) as HTMLTextAreaElement | null)?.value.includes('Portão azul');
    const end = { note: bookings[0].notes, kept: !!kept, at: path(), said: screen.queryByRole('alert')?.textContent };
    expect(end.note !== null || end.kept, JSON.stringify(end)).toBe(true);
    console.info(JSON.stringify(end));
  });

  it('the second tap is refused and the read after it fails: what does the person read?', async () => {
    loseFirst();
    let reads = 0;
    fake.tables.bookings = ((call: TableCall) => { reads += 1; return reads === 1 ? LOST : own(call); }) as never;
    const user = userEvent.setup();
    open();
    await begin(user);
    await tap(user, A.button);
    await tap(user, agendar.pedir);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await tap(user, agendar.pedir);
    await soon(200);
    const said = screen.queryByRole('alert')?.textContent;
    const hours = !!screen.queryByRole('heading', { name: agendar.quando });
    if (hours) {
      await tap(user, B.button);
      await tap(user, agendar.pedir);
      await soon(200);
    }
    expect({ said, bookings: bookings.map(item => item.period) }).toEqual({ said: expect.anything(), bookings: [expect.anything()] });
  });
});

describe.each([['site', {}], ['app (hash)', { hash: true }], ['StrictMode', { strict: true }]] as const)('%s', (_name, mode) => {
  it('books once, and Back passes by the hours to the page of the professional', async () => {
    const user = userEvent.setup();
    open(mode);
    await begin(user);
    await tap(user, A.button);
    await tap(user, agendar.pedir);
    await waitFor(() => expect(screen.getByText('/atendimentos/book-1')).toBeInTheDocument());
    const seen: string[] = [];
    for (let i = 0; i < 6 && !path().startsWith('/p/'); i += 1) { await phoneBack(); seen.push(path()); }
    expect(path()).toBe('/p/ana-diarista');
    expect(seen).toEqual(['/agendar/ana-diarista', '/p/ana-diarista']);
    expect(bookings).toHaveLength(1);
  });

  it('while the page of the booking never arrives, Back leaves', async () => {
    const Slow = lazy(() => new Promise<never>(() => {}));
    const user = userEvent.setup();
    open({ ...mode, booking: <Slow /> });
    await begin(user);
    await tap(user, A.button);
    await tap(user, agendar.pedir);
    await waitFor(() => expect(path()).toBe('/atendimentos/book-1'));
    let taps = 0;
    while (!path().startsWith('/p/') && taps < 6) { await phoneBack(); taps += 1; }
    expect(path()).toBe('/p/ana-diarista');
    expect(taps).toBeLessThanOrEqual(2);
    expect(await screen.findByRole('link', { name: 'Agendar um horário' })).toBeInTheDocument();
  });

  it('a second hour right after the first one', async () => {
    const user = userEvent.setup();
    open(mode);
    await begin(user);
    await tap(user, A.button);
    await tap(user, agendar.pedir);
    await waitFor(() => expect(screen.getByText('/atendimentos/book-1')).toBeInTheDocument());
    await phoneBack();
    await tap(user, B.button);
    await tap(user, agendar.pedir);
    await waitFor(() => expect(path()).toBe('/atendimentos/book-2'));
    expect(bookings.map(item => item.period)).toHaveLength(2);
  });
});

describe('another copy of the screen', () => {
  it('Back to the hours before the booking opened: is another hour offered?', async () => {
    const Slow = lazy(() => new Promise<never>(() => {}));
    let answer: (() => void) | undefined;
    fake.rpcs.book_direct = ((args?: Record<string, unknown>) => (answer ? book(args) : new Promise(resolve => { answer = () => resolve(book(args)); }))) as never;
    const user = userEvent.setup();
    open({ booking: <Slow /> });
    await begin(user);
    await tap(user, A.button);
    await tap(user, agendar.pedir);
    await waitFor(() => expect(answer).toBeTypeOf('function'));
    await user.click(screen.getByRole('link', { name: 'Outra tela' }));
    await phoneBack();
    expect(await screen.findByRole('button', { name: agendar.pedir })).toBeEnabled();
    await act(async () => answer!());
    await waitFor(() => expect(path()).toBe('/atendimentos/book-1'));
    await phoneBack();
    await soon();
    // Before the change the confirmation was still there, with the hour just taken
    if (screen.queryByRole('button', { name: agendar.pedir })) {
      await tap(user, agendar.pedir);
      await soon(200);
    }
    if (screen.queryByRole('heading', { name: agendar.quando })) {
      await tap(user, B.button);
      await tap(user, agendar.pedir);
      await soon(200);
    }
    expect(bookings).toHaveLength(1);
  });

  it('(by design, the same before) another hour and a note being written when the first answer comes give place to it', async () => {
    let answer: (() => void) | undefined;
    fake.rpcs.book_direct = ((args?: Record<string, unknown>) => (answer ? book(args) : new Promise(resolve => { answer = () => resolve(book(args)); }))) as never;
    const user = userEvent.setup();
    open();
    await begin(user);
    await tap(user, A.button);
    await tap(user, agendar.pedir);
    await waitFor(() => expect(answer).toBeTypeOf('function'));
    await user.click(screen.getByRole('link', { name: 'Outra tela' }));
    await phoneBack();
    await phoneBack();
    await tap(user, B.button);
    await user.type(await screen.findByLabelText(agendar.recado), 'Este é para a casa da minha mãe');
    await act(async () => answer!());
    await soon(100);
    const kept = JSON.stringify({ ...localStorage, ...sessionStorage }).includes('casa da minha') || (screen.queryByLabelText(agendar.recado) as HTMLTextAreaElement | null)?.value.includes('casa da minha');
    expect({ kept: !!kept, at: path() }).toEqual({ kept: false, at: '/atendimentos/book-1' });
  });
});
