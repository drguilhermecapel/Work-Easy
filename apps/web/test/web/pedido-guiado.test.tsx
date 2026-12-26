import { lazy, Suspense, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { profileRow, type FakeSupabase, type Result, type TableCall } from './fakeSupabase';
import { busca } from '../../copy/cliente/busca';
import { cidade } from '../../copy/cliente/cidade';
import { pedido as t } from '../../copy/cliente/pedido';
import { bairro } from '../../copy/comum/bairro';
import { ERROR_ACTION_LABELS } from '../../copy/comum/erros';
import { aceite } from '../../copy/conta/aceite';

// The request in 3 decisions (plan SC-05), behind ui_journeys.cliente. The old screen stays when the switch is off.
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on', pilot: [] as string[], featured: [] as string[], measure: false, search: null as Promise<void> | null }));

vi.mock('../../catalog/lexicalLoader', async importOriginal => {
  const original = await importOriginal<typeof import('../../catalog/lexicalLoader')>();
  return {
    loadedLexicalEngine: () => (state.search ? undefined : original.loadedLexicalEngine()),
    loadLexicalEngine: () => (state.search ?? Promise.resolve()).then(original.loadLexicalEngine),
  };
});

// The rides are part of the site here (surface_rides); what the site is without them is in test/web/sem-mobilidade.test.tsx
vi.mock('../../lib/useRidesShown', () => ({ useRidesShown: () => ({ shown: true, loading: false }) }));
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({
        ...original.DEFAULT_SETTINGS,
        uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: state.journey },
        pilotNeighborhoods: state.pilot,
        featuredOccupations: state.featured,
        journeyTrackingEnabled: state.measure,
        searchMissLogEnabled: state.measure,
      }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { CONSENT_VERSIONS } = await import('../../config/legal');
const { AuthProvider, useAuth } = await import('../../contexts/AuthContext');
const { default: Pedido } = await import('../../pages/cliente/Pedido');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';
const DRAFT = 'workeasy:rascunho:pedido-guiado';
const ACCEPTED_TERMS = (['terms', 'privacy', 'age_declaration'] as const).map(purpose => ({
  id: `c-${purpose}`,
  user_id: USER_ID,
  purpose,
  version: CONSENT_VERSIONS[purpose],
  granted: true,
  at: '2026-12-01T10:00:00Z',
}));
const OFFLINE = { data: null, error: { message: 'Failed to fetch' } };

const inserts = () => fake.tableCalls.filter(call => call.table === 'requests' && call.op === 'insert');
const sent = () => inserts()[0].payload as Record<string, unknown>;

const tables = (): FakeSupabase['tables'] => ({
  profiles: () => ({ data: profileRow(USER_ID), error: null }),
  neighborhoods: () => ({
    data: [
      { id: 'nb-lapa', city: 'São Paulo', name: 'Lapa', slug: 'lapa', zone: 'Oeste' },
      { id: 'nb-pinheiros', city: 'São Paulo', name: 'Pinheiros', slug: 'pinheiros', zone: 'Oeste' },
      { id: 'nb-vila-mariana', city: 'São Paulo', name: 'Vila Mariana', slug: 'vila-mariana', zone: 'Sul' },
    ],
    error: null,
  }),
  requests: (call: TableCall) =>
    call.op === 'insert'
      ? { data: { id: 'req-1', status: 'open', created_at: '2026-12-24T18:00:00Z', ...(call.payload as object) }, error: null }
      : { data: [], error: null },
  consents: (call: TableCall) =>
    call.op === 'insert'
      ? { data: { id: 'c-new', at: '2026-12-24T18:00:00Z', ...(call.payload as object) }, error: null }
      : { data: ACCEPTED_TERMS, error: null },
});

/** The address and the Back of the phone, beside the screens. */
const Phone = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="Endereço">{pathname + search}</output>
      <button type="button" onClick={() => navigate(-1)}>Voltar do celular</button>
      <button type="button" onClick={() => navigate(1)}>Avançar do navegador</button>
      <Link to="/categorias">Outra tela</Link>
    </>
  );
};
/**
 * The sign-in, as pages/conta/EntrarSimples.tsx leaves the history: the code is an entry after the e-mail, it gives its
 * place to the screen that asked for it, and Back passes by the e-mail, which sends whoever is in to that screen again.
 */
const SignIn = () => {
  const { search, state: entry } = useLocation();
  const navigate = useNavigate();
  const [justIn, setJustIn] = useState(false);
  if (useAuth().isAuthenticated) return <Navigate to={new URLSearchParams(search).get('next') ?? '/'} replace state={{ entrou: justIn }} />;
  return entry ? (
    <button
      type="button"
      onClick={() => {
        setJustIn(true);
        fake.signIn({ id: USER_ID, email: 'maria@example.com' });
      }}
    >
      Código certo
    </button>
  ) : (
    <>
      <p>Tela de entrar</p>
      <button type="button" onClick={() => navigate(`/entrar${search}`, { state: { passo: 'codigo' } })}>Receber código</button>
    </>
  );
};
/** Where every service is listed, with the words that came along outside the address. */
const EveryService = () => (
  <>
    <p>Todos os serviços para: {(useLocation().state as { frase?: string } | null)?.frase}</p>
    <Link to="/pedido?servico=passadeira">Pedir passadeira</Link>
  </>
);
const screens = (request = <p>Tela do pedido</p>) => (
  <>
    <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Link to="/pedido?servico=diarista">Pedir diarista</Link>} />
        <Route path="/pedido" element={<Pedido />} />
        <Route path="/pedidos/:id" element={request} />
        <Route path="/entrar" element={<SignIn />} />
        <Route path="/categorias" element={<EveryService />} />
      </Routes>
    </Suspense>
    <Phone />
  </>
);

const renderAt = (path: string, state?: object) => {
  const [pathname, search] = path.split('?');
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[{ pathname, search: search ? `?${search}` : '', state }]}>{screens()}</MemoryRouter>
    </AuthProvider>,
  );
};
/** With the real history of the browser, from the Home. */
const renderFromHome = (request?: React.JSX.Element) => {
  window.history.replaceState(null, '', '/');
  return render(
    <AuthProvider>
      <BrowserRouter>{screens(request)}</BrowserRouter>
    </AuthProvider>,
  );
};

type User = ReturnType<typeof userEvent.setup>;
const next = (user: User) => user.click(screen.getByRole('button', { name: 'Continuar' }));
const tap = async (user: User, name: string | RegExp) => user.click(await screen.findByRole('button', { name }));
const title = (name: string) => screen.findByRole('heading', { name });
const whereField = () => screen.findByRole('textbox', { name: t.onde });

/** Where and when by touch only: Pinheiros, tomorrow afternoon. */
const answerWhereAndWhen = async (user: User) => {
  await user.type(await whereField(), 'pinheiros');
  await tap(user, 'Pinheiros');
  await tap(user, /^Amanhã/);
  await tap(user, t.periodos.tarde);
  await title(t.confirmar);
};

const signIn = () => {
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
};

/** Only the date is fixed: the waits of the screen keep running. */
const setDate = (iso: string) => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });
};

beforeEach(() => {
  // The entry that a test with the history of the browser left says nothing to the router in memory of the next one
  window.history.replaceState(null, '', '/');
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  state.pilot = [];
  state.featured = [];
  state.measure = false;
  state.search = null;
  fake.reset();
  fake.tables = tables();
  fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
  setDate('2026-12-24T15:00:00-03:00');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('guided request (plan SC-05)', () => {
  it('sends with one tap for each answer and no description typed', async () => {
    signIn();
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'diar');
    await tap(user, 'Diarista');
    // The tap answered and went on; the service known takes the place of the name of the screen
    expect(await screen.findByRole('heading', { level: 1, name: 'Diarista' })).toBeInTheDocument();
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(inserts()).toHaveLength(1);
    expect(sent()).toMatchObject({
      occupation_slug: 'diarista',
      neighborhood_id: 'nb-pinheiros',
      wanted_day: '2026-12-25',
      wanted_period: 'tarde',
      urgent: false,
      description: 'Diarista em Pinheiros.',
      preferred_dates: 'Sexta, 25/12, à tarde',
    });
  });

  it('when the account could not be read, asks the name and never erases the phone that is saved', async () => {
    signIn();
    fake.tables.profiles = call => (call.op === 'select' ? OFFLINE : { data: profileRow(USER_ID), error: null });
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await user.type(await screen.findByLabelText(t.nome), 'Maria Souza');
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    const saved = fake.tableCalls.filter(call => call.table === 'profiles' && call.op === 'update').map(call => call.payload);
    expect(saved).toEqual([{ full_name: 'Maria Souza' }]);
  });

  it('chooses a name typed whole without turning the page, and goes on with Enter or "Continuar"', async () => {
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'Diarista');
    expect(screen.getByRole('button', { name: 'Diarista' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: t.oQue })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    await user.type(await whereField(), 'vila mariana');
    expect(screen.getByRole('button', { name: 'Vila Mariana' })).toHaveAttribute('aria-pressed', 'true');
    await next(user);
    expect(await title(t.quando)).toBeInTheDocument();
  });

  it('never has a dead "Continuar": it says what to do by what is on the screen', async () => {
    const user = userEvent.setup();
    renderAt('/pedido');
    const what = await screen.findByRole('textbox', { name: t.oQue });
    await next(user);
    expect(what).toHaveAccessibleDescription(t.falta.escreverServico);
    await user.type(what, 'diar');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await next(user);
    expect(screen.getByRole('alert')).toHaveTextContent(t.falta.tocarServico);
    // The focus goes to the option, not to the field, which would open the keyboard of the phone over it
    expect(within(screen.getByRole('list', { name: t.opcoes })).getAllByRole('button')[0]).toHaveFocus();
    await user.clear(what);
    await user.type(what, 'zzkwq');
    await next(user);
    expect(screen.getByRole('alert')).toHaveTextContent(t.falta.outrasPalavras);
    await user.clear(what);
    await user.type(what, 'diar');
    await tap(user, 'Diarista');

    const where = await whereField();
    await next(user);
    expect(where).toHaveAccessibleDescription(t.falta.escreverBairro);
    await user.type(where, 'pinh');
    await next(user);
    expect(screen.getByRole('alert')).toHaveTextContent(t.falta.tocarBairro);
    await user.clear(where);
    await user.type(where, 'osasco');
    await next(user);
    expect(screen.getByRole('alert')).toHaveTextContent(t.falta.listaDeBairros);
    // The way out is that button: in the text field, the phone's keyboard would open over it
    expect(screen.getByRole('button', { name: bairro.lista })).toHaveFocus();
    await user.clear(where);
    await user.type(where, 'pinh');
    await tap(user, 'Pinheiros');

    await title(t.quando);
    await next(user);
    expect(screen.getByRole('alert')).toHaveTextContent(t.falta.tocarDia);
    await tap(user, t.outroDia);
    expect(screen.queryByRole('group', { name: t.periodoLegenda })).not.toBeInTheDocument();
    await next(user);
    expect(screen.getByRole('alert')).toHaveTextContent(t.falta.calendario);
    expect(screen.getByLabelText(t.diaEscolhido)).toHaveFocus();
  });

  it('says once that nothing was found, and shows the ways out', async () => {
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'zzkwq');
    expect(await screen.findByText(busca.empty.title('zzkwq'))).toBeInTheDocument();
    expect(screen.getAllByText(/^Não /)).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Ver todos os serviços' })).toHaveAttribute('href', '/categorias');
  });

  it('says that it did not load when the search does not arrive, and goes on once it does', async () => {
    state.search = Promise.reject(new Error('offline'));
    // Until the person types nobody listens to the refusal
    state.search.catch(() => undefined);
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'minha pia está vazando');
    expect(await screen.findByRole('alert')).toHaveTextContent(busca.offline);
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    await next(user);
    expect(screen.getByText(t.falta.semBusca)).toBeInTheDocument();
    state.search = null;
    await tap(user, busca.retry);
    await tap(user, 'Encanador');
    expect(await whereField()).toBeInTheDocument();
  });

  it('leads who finds no suggestion right to every service, with the words typed', async () => {
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'limpar tapete');
    await screen.findByRole('list', { name: t.opcoes });
    await user.click(screen.getByRole('link', { name: 'Nenhum destes? Ver todos os serviços' }));
    expect(screen.getByText('Todos os serviços para: limpar tapete')).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveTextContent(/^\/categorias$/);
  });

  it.each([
    ['preciso ir no hospital', 'Nenhum destes? Ver todos os serviços'],
    ['carona', 'Ver todos os serviços'],
    ['vaga de diarista', 'Ver todos os serviços'],
  ])('"%s", about a ride or about work, has the way to the services too', async (phrase, name) => {
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), phrase);
    expect(await screen.findByRole('link', { name })).toHaveAttribute('href', '/categorias');
  });

  it.each(['motorista-de-aplicativo', 'taxista', 'mototaxista'])('takes a request for %s to the rides', async slug => {
    renderAt(`/pedido?servico=${slug}`);
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveTextContent(/^\/corridas$/));
  });

  it('shows the way to the rides before the services that share the word', async () => {
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'corrida');
    const ride = await screen.findByRole('link', { name: /corrida/i });
    expect(ride.compareDocumentPosition(screen.getByRole('list', { name: t.opcoes }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it.each(['motorista de aplicativo', 'Taxista'])('does not take "%s" for a service: who drives comes in a ride', async words => {
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), words);
    expect(await screen.findByRole('link', { name: /corrida/i })).toHaveAttribute('href', expect.stringMatching(/^\/corridas/));
    await next(user);
    expect(screen.getByRole('textbox', { name: t.oQue })).toBeInTheDocument();
  });

  it('a link to another service drops what was said about the first one, and survives the sign-in', async () => {
    const user = userEvent.setup();
    const first = renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: t.oQue }), 'diar');
    await tap(user, 'Diarista');
    await answerWhereAndWhen(user);
    await user.type(screen.getByRole('textbox', { name: t.mais }), 'passar a roupa da diarista');
    first.unmount();

    const second = renderAt('/pedido?servico=encanador');
    // Where and when are still true for the plumber: nothing is asked again
    expect(await title(t.confirmar)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.resumo.servico.mudar('Encanador') })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: t.mais })).toHaveValue('');
    await tap(user, t.entrarEnviar);
    expect(await screen.findByText('Tela de entrar')).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveTextContent('/entrar?next=%2Fpedido');
    second.unmount();
    signIn();
    renderAt('/pedido', { entrou: true });
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(sent().occupation_slug).toBe('encanador');
    expect(sent().description).toBe('Encanador em Pinheiros.');
  });

  it('starts at the first question still without an answer when a new link names the service', async () => {
    const user = userEvent.setup();
    const first = renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'pinh');
    await tap(user, 'Pinheiros');
    await title(t.quando);
    first.unmount();
    renderAt('/pedido?servico=encanador');
    expect(await title(t.quando)).toBeInTheDocument();
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Encanador' })).toBeInTheDocument();
  });

  it('skips the first question when the link names the service, and lets the address go', async () => {
    renderAt('/pedido?servico=encanador');
    expect(await title(t.onde)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: t.oQue })).not.toBeInTheDocument();
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Endereço')).toHaveTextContent(/^\/pedido$/));
  });

  it('goes to sign in and comes back to the confirmation with everything filled', async () => {
    const user = userEvent.setup();
    const first = renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    expect(screen.getByText(t.entrarAviso)).toBeInTheDocument();
    await tap(user, t.entrarEnviar);
    expect(await screen.findByText('Tela de entrar')).toBeInTheDocument();
    expect(inserts()).toHaveLength(0);
    first.unmount();

    signIn();
    renderAt('/pedido', { entrou: true });
    expect(await title(t.confirmar)).toBeInTheDocument();
    expect(await screen.findByText(t.voltou)).toBeInTheDocument();
    expect(screen.getByText('Pinheiros')).toBeInTheDocument();
    expect(screen.getByText('Amanhã, 25/12, à tarde')).toBeInTheDocument();
    await tap(user, t.enviar);
    await waitFor(() => expect(inserts()).toHaveLength(1));
  });

  it('creates one request on a double tap', async () => {
    signIn();
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await user.dblClick(await screen.findByRole('button', { name: t.enviar }));
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(inserts()).toHaveLength(1);
  });

  it('says that the request is opening, and moves on again who goes back to a question before it opened', async () => {
    let arrive!: () => void;
    const Order = lazy(() => new Promise<{ default: React.FC }>(resolve => { arrive = () => resolve({ default: () => <p>Tela do pedido</p> }); }));
    signIn();
    const user = userEvent.setup();
    renderFromHome(<Order />);
    await user.click(await screen.findByRole('link', { name: 'Pedir diarista' }));
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    const order = await waitFor(() => {
      expect(window.location.pathname).toMatch(/^\/pedidos\//);
      return window.location.pathname;
    });
    const back = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
    await tap(user, 'Voltar do celular');
    await act(async () => { await back; });
    await waitFor(() => expect(window.location.pathname).toBe(order));
    // Nothing is left to answer
    expect(screen.getByText(t.enviado)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
    await act(async () => arrive());
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(inserts()).toHaveLength(1);
  });

  it('sent after the person went to another screen, does not take them out of there', async () => {
    signIn();
    let answer!: () => void;
    const { requests } = tables();
    fake.tables.requests = (call =>
      call.op === 'insert' ? new Promise(resolve => { answer = () => resolve(requests(call)); }) : requests(call)) as typeof requests;
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.enviar);
    await waitFor(() => expect(answer).toBeTypeOf('function'));
    await user.click(screen.getByRole('link', { name: 'Outra tela' }));
    await act(async () => answer());
    expect(screen.getByLabelText('Endereço')).toHaveTextContent('/categorias');
    // It was sent: the next request starts empty
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  describe('left while it is being sent, and opened again before the answer', () => {
    let answer: (() => void) | undefined;
    /** Written once for each id, as the primary key does; the first answer comes only when the test says so. */
    let written: Map<unknown, unknown>;
    const write = (call: TableCall): Result => {
      const row = call.payload as { id: string };
      if (written.has(row.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
      written.set(row.id, { status: 'open', created_at: '2026-12-24T18:00:00Z', ...row });
      return { data: written.get(row.id), error: null };
    };
    const soon = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    const leave = async (user: User, request?: React.JSX.Element) => {
      signIn();
      answer = undefined;
      written = new Map();
      fake.tables.requests = (call => {
        if (call.op !== 'insert') return { data: written.get(call.filters.find(([, column]) => column === 'id')?.[2]) ?? null, error: null };
        return answer ? write(call) : new Promise(resolve => { answer = () => resolve(write(call)); });
      }) as FakeSupabase['tables'][string];
      renderFromHome(request);
      await user.click(await screen.findByRole('link', { name: 'Pedir diarista' }));
      await answerWhereAndWhen(user);
      await tap(user, t.enviar);
      await waitFor(() => expect(answer).toBeTypeOf('function'));
      await user.click(screen.getByRole('link', { name: 'Outra tela' }));
    };

    it('ends in the request, instead of offering to send it a second time', async () => {
      const user = userEvent.setup();
      await leave(user);
      await tap(user, 'Voltar do celular');
      expect(await screen.findByRole('button', { name: t.enviar })).toBeEnabled();
      await act(async () => answer!());
      expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
      expect(screen.getByLabelText('Endereço')).toHaveTextContent(`/pedidos/${sent().id as string}`);
      expect(inserts()).toHaveLength(1);
      expect(localStorage.getItem(DRAFT)).toBeNull();
    });

    it('tells who came back that it was sent, while the page of the request is still loading', async () => {
      const Slow = lazy(() => new Promise<never>(() => {}));
      const user = userEvent.setup();
      await leave(user, <Slow />);
      await tap(user, 'Voltar do celular');
      expect(await screen.findByRole('button', { name: t.enviar })).toBeEnabled();
      await act(async () => answer!());
      await waitFor(() => expect(window.location.pathname).toBe(`/pedidos/${sent().id as string}`));
      expect(screen.getByText(t.enviado)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.enviar })).not.toBeInTheDocument();
      await soon();
      expect(inserts()).toHaveLength(1);
    });

    it('is the same request for who taps again, although the first answer comes before the second one is sent', async () => {
      const user = userEvent.setup();
      await leave(user);
      await tap(user, 'Voltar do celular');
      let checked: (() => void) | undefined;
      fake.tables.consents = (() => new Promise(resolve => { checked = () => resolve({ data: ACCEPTED_TERMS, error: null }); })) as never;
      await tap(user, t.enviar);
      await waitFor(() => expect(checked).toBeTypeOf('function'));
      await act(async () => answer!());
      expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
      await act(async () => checked!());
      await soon();
      expect(inserts()).toHaveLength(2);
      expect(written.size).toBe(1);
      expect(screen.getByLabelText('Endereço')).toHaveTextContent(`/pedidos/${sent().id as string}`);
    });

    it('leaves alone who already began to ask for another service', async () => {
      const user = userEvent.setup();
      await leave(user);
      await user.click(screen.getByRole('link', { name: 'Pedir passadeira' }));
      expect(await screen.findByRole('heading', { name: 'Passadeira' })).toBeInTheDocument();
      await act(async () => answer!());
      expect(screen.getByRole('heading', { name: 'Passadeira' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: t.enviar })).toBeEnabled();
      expect(JSON.parse(localStorage.getItem(DRAFT)!).value).toMatchObject({ occupationSlug: 'passadeira' });
    });
  });

  it('says why it was not sent, keeps everything and tries again with the same request', async () => {
    signIn();
    fake.tables.requests = () => OFFLINE;
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await user.type(screen.getByRole('textbox', { name: t.mais }), 'apartamento de dois quartos');
    await tap(user, t.enviar);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: t.mais })).toHaveValue('apartamento de dois quartos');
    fake.tables = tables();
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    const ids = inserts().map(call => (call.payload as { id: string }).id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(1);
  });

  it('asks who has not accepted the terms for them before sending, and only then', async () => {
    signIn();
    let accepted: unknown[] = [];
    fake.tables.consents = call => {
      if (call.op !== 'insert') return { data: accepted, error: null };
      accepted = ACCEPTED_TERMS;
      return { data: { id: 'c-new', at: '2026-12-24T18:00:00Z', ...(call.payload as object) }, error: null };
    };
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await tap(user, t.enviar);
    await user.click(await screen.findByRole('checkbox', { name: aceite.terms }));
    await user.click(screen.getByRole('checkbox', { name: aceite.age }));
    expect(inserts()).toHaveLength(0);
    await tap(user, aceite.accept);
    expect(await screen.findByText(t.aceitou)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.confirmar })).toBeInTheDocument();
    // What was touched left the screen, twice: who listens to it goes on from the top
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(inserts()).toHaveLength(1);
  });

  it('says that a district is outside the pilot and offers to write it down, instead of going on', async () => {
    state.pilot = ['pinheiros'];
    signIn();
    fake.tables.waitlist = () => ({ data: null, error: null });
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'lapa');
    await tap(user, 'Lapa');
    expect(await screen.findByText(t.foraDaLista('Lapa'))).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.onde })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
    await tap(user, t.anotarBairro);
    expect(await screen.findByText(t.anotado('Lapa'))).toBeInTheDocument();
    const joined = fake.tableCalls.find(call => call.op === 'insert' && JSON.stringify(call.payload).includes('nb-lapa'));
    expect(joined?.payload).toMatchObject({ neighborhood_id: 'nb-lapa', occupation_slug: 'diarista' });
    await user.clear(await whereField());
    await user.type(await whereField(), 'pinh');
    await tap(user, 'Pinheiros');
    expect(await title(t.quando)).toBeInTheDocument();
  });

  it('takes only the waiting list for a service the launch has not opened, in an open district too', async () => {
    state.pilot = ['pinheiros'];
    signIn();
    fake.tables.waitlist = () => ({ data: null, error: null });
    const user = userEvent.setup();
    const { unmount } = renderAt('/pedido?servico=encanador');
    expect(await screen.findByText(t.emBreveBairro)).toBeInTheDocument();
    await user.type(await whereField(), 'pinh');
    await tap(user, 'Pinheiros');
    expect(await screen.findByText(t.emBreve('Encanador'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
    await tap(user, t.anotarServico);
    expect(await screen.findByText(t.anotadoServico('Encanador', 'Pinheiros'))).toBeInTheDocument();
    const joined = fake.tableCalls.find(call => call.op === 'insert' && JSON.stringify(call.payload).includes('nb-pinheiros'));
    expect(joined?.payload).toMatchObject({ neighborhood_id: 'nb-pinheiros', occupation_slug: 'encanador' });
    unmount();
    sessionStorage.clear();
    localStorage.removeItem(DRAFT);

    // The owner's list of shortcuts opens it
    state.featured = ['diarista', 'encanador'];
    renderAt('/pedido?servico=encanador');
    await user.type(await whereField(), 'pinh');
    await tap(user, 'Pinheiros');
    expect(await title(t.quando)).toBeInTheDocument();
  });

  it('keeps the old screen when the switch is off', async () => {
    state.journey = 'off';
    localStorage.setItem('we-ui-journeys-2', JSON.stringify({ cliente: 'off' }));
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await user.click(await screen.findByRole('button', { name: 'Continuar' }));
    expect(await screen.findByLabelText(/Bairro onde/)).toBeInTheDocument();
    expect(screen.queryByText(t.onde)).not.toBeInTheDocument();
  });

  it('measures each question seen and answered, without what was answered (plan SC-14)', async () => {
    signIn();
    state.measure = true;
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    const steps = fake.rpcCalls.filter(call => call.name === 'track_journey_step').map(call => `${call.args?.p_step}:${call.args?.p_phase}`);
    expect(steps).toEqual(expect.arrayContaining(['jornada:start', 'onde:start', 'onde:done', 'quando:start', 'quando:done', 'confirmar:start']));
    expect(steps.filter(step => step === 'jornada:start')).toHaveLength(1);
    expect(JSON.stringify(fake.rpcCalls.filter(call => call.name === 'track_journey_step'))).not.toMatch(/pinheiros|diarista/i);
  });

  it('counts the words of a search with no result once the person stops typing (plan SC-14)', async () => {
    state.measure = true;
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByLabelText(t.oQue), 'zzkwq 123');
    await waitFor(() => expect(fake.rpcCalls.filter(call => call.name === 'log_search_miss')).toHaveLength(1), { timeout: 4000 });
    expect(fake.rpcCalls.find(call => call.name === 'log_search_miss')?.args).toEqual({ p_term: 'zzkwq' });
    expect(fake.rpcCalls.filter(call => call.name === 'track_journey_step').map(call => call.args?.p_step)).toEqual(expect.arrayContaining(['busca', 'sem_resultado']));
  });
});

describe('where', () => {
  it('takes the popular name of the district, shows it back and remembers it for the next request', async () => {
    signIn();
    const user = userEvent.setup();
    const first = renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'vila mad');
    await tap(user, 'Vila Madalena (Pinheiros)');
    await tap(user, t.quantoAntes);
    expect(await screen.findByText('Vila Madalena (Pinheiros)')).toBeInTheDocument();
    await tap(user, t.enviar);
    await screen.findByText('Tela do pedido');
    expect(sent()).toMatchObject({ neighborhood_id: 'nb-pinheiros', description: 'Diarista em Vila Madalena (Pinheiros).' });
    first.unmount();

    renderAt('/pedido?servico=encanador');
    await user.click(await screen.findByRole('button', { name: new RegExp(`^Vila Madalena \\(Pinheiros\\).*${bairro.usado}`) }));
    expect(await title(t.quando)).toBeInTheDocument();
  });

  it('says that the list did not open and tries again, without losing what was typed', async () => {
    fake.tables.neighborhoods = () => OFFLINE;
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'pinh');
    const retry = await screen.findByRole('button', { name: ERROR_ACTION_LABELS.retry });
    await next(user);
    expect(screen.getByText(t.falta.semBairros)).toBeInTheDocument();
    expect(retry).toHaveFocus();
    fake.tables = tables();
    await user.click(retry);
    await tap(user, 'Pinheiros');
    expect(await title(t.quando)).toBeInTheDocument();
  });

  it('keeps the answer of the draft when the list does not open', async () => {
    signIn();
    const user = userEvent.setup();
    const first = renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'vila mad');
    await tap(user, 'Vila Madalena (Pinheiros)');
    await tap(user, t.quantoAntes);
    await title(t.confirmar);
    first.unmount();
    fake.tables.neighborhoods = () => OFFLINE;
    renderAt('/pedido');
    expect(await screen.findByRole('button', { name: t.resumo.bairro.mudar('Vila Madalena (Pinheiros)') })).toBeInTheDocument();
    await tap(user, t.enviar);
    expect(await screen.findByText('Tela do pedido')).toBeInTheDocument();
    expect(sent().neighborhood_id).toBe('nb-pinheiros');
  });

  it('takes the city of who is from elsewhere without leaving the question', async () => {
    fake.rpcs.register_city_interest = () => ({ data: { uf: 'BA', city_slug: 'x', served: false }, error: null });
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'pinheiros');
    await tap(user, cidade.abrir);
    // One question, one button: "Continuar" would seem to be the one that sends the city
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
    await tap(user, new RegExp(cidade.estado));
    await tap(user, 'Bahia (BA)');
    await user.type(screen.getByLabelText(cidade.cidade), 'Salvador{Enter}');
    expect(await screen.findByText(cidade.honesto)).toBeInTheDocument();
    // Enter in the city is not the "Continuar" of the request, and a form never lives inside another
    expect(screen.getByRole('heading', { name: t.onde })).toBeInTheDocument();
    expect(document.querySelectorAll('form form')).toHaveLength(0);
    await tap(user, cidade.fechar);
    expect(screen.getByRole('button', { name: cidade.abrir })).toHaveFocus();
    await tap(user, 'Continuar');
    expect(screen.getByRole('heading', { name: t.quando })).toBeInTheDocument();
  });

  it('keeps what was typed through a reload', async () => {
    const user = userEvent.setup();
    const first = renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'vila mad');
    first.unmount();
    renderAt('/pedido', { passo: 'onde', comServico: true });
    expect(await whereField()).toHaveValue('vila mad');
    expect(await screen.findByRole('button', { name: 'Vila Madalena (Pinheiros)' })).toBeInTheDocument();
  });
});

describe('when', () => {
  const openWhen = async (user: User) => {
    signIn();
    renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'pinh');
    await tap(user, 'Pinheiros');
    await title(t.quando);
  };

  it('offers one week by name, and Saturday morning takes two taps', async () => {
    const user = userEvent.setup();
    await openWhen(user);
    expect(within(screen.getByRole('group', { name: t.quando })).getAllByRole('button').map(option => option.textContent)).toEqual([
      'O quanto antes', 'Hoje, quinta', 'Amanhã, sexta', 'Sábado, 26', 'Domingo, 27', 'Segunda, 28', 'Terça, 29', 'Quarta, 30', 'Outro dia',
    ]);
    await tap(user, 'Sábado, 26');
    expect(screen.getByRole('button', { name: 'Sábado, 26' })).toHaveAttribute('aria-pressed', 'true');
    await tap(user, t.periodos.manha);
    await title(t.confirmar);
    await tap(user, t.enviar);
    await screen.findByText('Tela do pedido');
    expect(sent()).toMatchObject({ wanted_day: '2026-12-26', wanted_period: 'manha', preferred_dates: 'Sábado, 26/12, de manhã' });
  });

  it('is any time of the day for who goes on without saying', async () => {
    const user = userEvent.setup();
    await openWhen(user);
    await tap(user, /^Hoje/);
    expect(screen.getByRole('button', { name: t.periodos.qualquer })).toHaveAttribute('aria-pressed', 'true');
    await next(user);
    expect(await screen.findByText('Hoje, 24/12, em qualquer horário')).toBeInTheDocument();
  });

  it('needs nothing else for "O quanto antes"', async () => {
    const user = userEvent.setup();
    await openWhen(user);
    await tap(user, t.quantoAntes);
    await title(t.confirmar);
    await tap(user, t.enviar);
    await screen.findByText('Tela do pedido');
    expect(sent()).toMatchObject({ urgent: true, wanted_day: '2026-12-24', preferred_dates: 'O quanto antes' });
    expect(sent()).not.toHaveProperty('wanted_period');
  });

  it('is right late at night and at the turn of the year', async () => {
    // 23:30 of the 31st in São Paulo, when it is already the 1st in UTC
    setDate('2026-12-31T23:30:00-03:00');
    const user = userEvent.setup();
    await openWhen(user);
    expect(screen.getByRole('button', { name: 'Hoje, quinta' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sábado, 2' })).toBeInTheDocument();
    await tap(user, 'Amanhã, sexta');
    await tap(user, t.periodos.manha);
    await title(t.confirmar);
    await tap(user, t.enviar);
    await screen.findByText('Tela do pedido');
    expect(sent()).toMatchObject({ wanted_day: '2027-01-01', preferred_dates: 'Sexta, 01/01, de manhã' });
  });

  it('takes any later day from the calendar', async () => {
    const user = userEvent.setup();
    await openWhen(user);
    await tap(user, t.outroDia);
    await user.type(screen.getByLabelText(t.diaEscolhido), '2027-02-10');
    await tap(user, t.periodos.noite);
    expect(await screen.findByText('Quarta, 10/02/2027, à noite')).toBeInTheDocument();
  });

  it('asks only for the day again when the draft comes from the former version', async () => {
    const saved = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), value }));
    saved(DRAFT, { occupationSlug: 'diarista', phrase: 'diarista', neighborhood: 'nb-lapa', when: 'tomorrow', day: '', period: 'tarde', details: '', name: '' });
    saved(`${DRAFT}:passo`, 3);
    saved('workeasy:rascunho:pedido-ultimo-bairro', 'nb-lapa');
    const user = userEvent.setup();
    renderAt('/pedido', { passo: 'confirmar' });
    expect(await title(t.quando)).toBeInTheDocument();
    await tap(user, /^Amanhã/);
    await tap(user, t.periodos.tarde);
    expect(await screen.findByRole('button', { name: t.resumo.bairro.mudar('Lapa') })).toBeInTheDocument();
  });
});

describe('the confirmation', () => {
  it('opens the question of the line touched and returns with the new answer', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.resumo.bairro.mudar('Pinheiros'));
    const where = await whereField();
    expect(where).toHaveValue('Pinheiros');
    await user.clear(where);
    await user.type(where, 'lap');
    await tap(user, 'Lapa');
    expect(await title(t.confirmar)).toHaveFocus();
    await tap(user, t.resumo.quando.mudar('Amanhã, 25/12, à tarde'));
    await tap(user, t.quantoAntes);
    expect(await screen.findByRole('button', { name: t.resumo.quando.mudar('O quanto antes') })).toBeInTheDocument();
    // The service came in the link, and can be changed too
    await tap(user, t.resumo.servico.mudar('Diarista'));
    const what = await screen.findByRole('textbox', { name: t.oQue });
    await user.type(what, 'encanad');
    await tap(user, 'Encanador');
    expect(await title(t.confirmar)).toBeInTheDocument();
    for (const line of [t.resumo.servico.mudar('Encanador'), t.resumo.bairro.mudar('Lapa'), t.resumo.quando.mudar('O quanto antes')]) {
      expect(screen.getByRole('button', { name: line })).toBeInTheDocument();
    }
  });

  it('gives the old answer back to who opens a question and returns without a new one', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.resumo.bairro.mudar('Pinheiros'));
    await user.type(await whereField(), 'x');
    await tap(user, 'Voltar');
    expect(await title(t.confirmar)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.resumo.bairro.mudar('Pinheiros') })).toBeInTheDocument();
    await tap(user, t.resumo.quando.mudar('Amanhã, 25/12, à tarde'));
    await tap(user, t.outroDia);
    await tap(user, 'Voltar do celular');
    expect(await title(t.confirmar)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.resumo.quando.mudar('Amanhã, 25/12, à tarde') })).toBeInTheDocument();
  });

  it('once the new answer is given, the old one never comes back by itself', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await tap(user, t.resumo.bairro.mudar('Pinheiros'));
    const where = await whereField();
    await user.clear(where);
    await user.type(where, 'lap');
    await tap(user, 'Lapa');
    expect(await screen.findByRole('button', { name: t.resumo.bairro.mudar('Lapa') })).toBeInTheDocument();
    // Back to the question before, left without an answer, and forward again
    await tap(user, 'Voltar do celular');
    await title(t.quando);
    await tap(user, t.outroDia);
    await tap(user, 'Avançar do navegador');
    await title(t.quando);
    await tap(user, t.quantoAntes);
    expect(await screen.findByRole('button', { name: t.resumo.bairro.mudar('Lapa') })).toBeInTheDocument();
  });

  it('says before the sign-in that nobody attends there yet, and still lets the request be sent', async () => {
    fake.rpcs.search_providers = () => ({ data: [], error: null });
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await user.type(await whereField(), 'vila mad');
    await tap(user, 'Vila Madalena (Pinheiros)');
    await tap(user, t.quantoAntes);
    expect(await screen.findByText(t.ninguem('Vila Madalena'))).toBeInTheDocument();
    expect(screen.getByText(t.ninguemAjuda)).toBeInTheDocument();
    expect(fake.rpcCalls.find(call => call.name === 'search_providers')?.args).toMatchObject({ p_occupation: 'diarista', p_neighborhood: 'nb-pinheiros', p_limit: 1 });
    expect(screen.getByRole('button', { name: t.entrarEnviar })).toBeEnabled();
  });

  it.each([
    ['there is someone', { data: [{ provider_id: 'p-1' }], error: null }],
    ['it could not be known', OFFLINE],
  ])('says nothing about it when %s', async (_when, answer) => {
    fake.rpcs.search_providers = () => answer;
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await answerWhereAndWhen(user);
    await waitFor(() => expect(fake.rpcCalls.some(call => call.name === 'search_providers')).toBe(true));
    // The answer has arrived too
    await act(async () => {});
    expect(screen.queryByText(t.ninguem('Pinheiros'))).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.entrarEnviar })).toBeEnabled();
  });

  it('brings what was written on another screen, and sends the box as it is', async () => {
    signIn();
    const user = userEvent.setup();
    renderAt('/pedido?servico=encanador', { frase: 'minha pia está vazando' });
    await answerWhereAndWhen(user);
    expect(screen.getByLabelText('Endereço')).toHaveTextContent(/^\/pedido$/);
    const box = screen.getByRole('textbox', { name: t.contou });
    expect(box).toHaveValue('minha pia está vazando');
    await user.type(box, ' desde ontem');
    await tap(user, t.enviar);
    await screen.findByText('Tela do pedido');
    expect(sent().description).toBe('minha pia está vazando desde ontem');
  });

  it('asks in words of its own when what was written is only the name of the service', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista', { frase: 'diarista' });
    await answerWhereAndWhen(user);
    const box = screen.getByRole('textbox', { name: t.mais });
    expect(box).toHaveValue('');
    // The name of the box does not change while it is being filled
    await user.type(box, 'com janelas');
    expect(screen.getByRole('textbox', { name: t.mais })).toHaveValue('com janelas');
  });
});

describe('the way back', () => {
  it('"Voltar" on the first question returns to where the person came from, and the phone Back returns one question', async () => {
    const user = userEvent.setup();
    renderFromHome();
    await user.click(await screen.findByRole('link', { name: 'Pedir diarista' }));
    await user.type(await whereField(), 'pinh');
    await tap(user, 'Pinheiros');
    await title(t.quando);
    await tap(user, 'Voltar do celular');
    expect(await title(t.onde)).toBeInTheDocument();
    expect(await whereField()).toHaveValue('Pinheiros');
    await tap(user, 'Voltar');
    expect(await screen.findByRole('link', { name: 'Pedir diarista' })).toBeInTheDocument();
  });

  it('"Voltar" goes to the Home when the request is the first screen opened', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await whereField();
    await tap(user, 'Voltar');
    expect(await screen.findByRole('link', { name: 'Pedir diarista' })).toBeInTheDocument();
  });

  it.each([['who had signed in', true], ['who signs in on the way', false]])('after sending, one Back leaves everything behind for %s', async (_who, before) => {
    if (before) signIn();
    const user = userEvent.setup();
    renderFromHome();
    await user.click(await screen.findByRole('link', { name: 'Pedir diarista' }));
    await answerWhereAndWhen(user);
    expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();
    if (!before) {
      await tap(user, t.entrarEnviar);
      await tap(user, 'Receber código');
      await tap(user, 'Código certo');
      expect(await screen.findByText(t.voltou)).toBeInTheDocument();
      expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();
      expect(screen.getByLabelText('Endereço')).toHaveTextContent(/^\/pedido$/);
    }
    await tap(user, t.enviar);
    await screen.findByText('Tela do pedido');
    await tap(user, 'Voltar do celular');
    expect(await screen.findByRole('link', { name: 'Pedir diarista' })).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveTextContent(/^\/$/);
    expect(inserts()).toHaveLength(1);
  });
});
