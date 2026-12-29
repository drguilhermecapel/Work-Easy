import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import { createLexicalEngine } from '../../catalog/lexicalSearch';
import { LAUNCH_CELL } from '../../config/launchCell';
import { busca } from '../../copy/cliente/busca';
import { home as t } from '../../copy/cliente/home';
import { corridaAgora } from '../../copy/corrida/agora';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import { expectAccessibleScreen } from '../a11y/contract';
import { onOldScreens } from '../fixtures/telasAntigas';

// The simple Home (plan SC-03): ui_journeys.cliente in opt_in and this device asked for the new screens.
const state = vi.hoisted(() => ({
  journey: 'opt_in' as 'off' | 'opt_in' | 'on',
  featured: [] as string[],
  auth: { mode: 'backend', session: null, authUser: null } as { mode: string; session: object | null; authUser: { id: string } | null; provider?: { id: string } },
  requests: [] as Array<{ id: string; occupation_slug: string; status: string; created_at: string }>,
  answers: (() => Promise.resolve([])) as () => Promise<Array<{ request_id: string; valid_until: string | null }>>,
  rides: (() => Promise.resolve(false)) as () => Promise<boolean>,
  dashboard: null as object | null,
  /** Holds the catalogue and the search back, as a weak network does; null lets them come. */
  network: null as Promise<void> | null,
}));

// The rides are part of the site here (surface_rides); what the site is without them is in test/web/sem-mobilidade.test.tsx
vi.mock('../../lib/useRidesShown', () => ({ useRidesShown: () => ({ shown: true, loading: false }) }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => state.auth }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({
        ...original.DEFAULT_SETTINGS,
        uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: state.journey },
        featuredOccupations: state.featured,
      }),
  };
});
vi.mock('../../catalog/lexicalLoader', async importOriginal => {
  const original = await importOriginal<typeof import('../../catalog/lexicalLoader')>();
  return {
    loadedLexicalEngine: () => (state.network ? undefined : original.loadedLexicalEngine()),
    loadLexicalEngine: () => (state.network ?? Promise.resolve()).then(original.loadLexicalEngine),
  };
});
vi.mock('../../services/requests', () => ({ listMyRequestSummaries: () => Promise.resolve(state.requests), listAnswers: () => state.answers() }));
vi.mock('../../services/bookings', () => ({ listMyBookings: () => Promise.resolve([]) }));
vi.mock('../../services/rides', async importOriginal => ({ ...(await importOriginal<typeof import('../../services/rides')>()), getRideDashboard: () => Promise.resolve(state.dashboard) }));
vi.mock('../../services/rideInterest', () => ({ rideNetworkOpen: () => state.rides() }));

const { default: Home } = await import('../../pages/Home');
const { serviceName, shortcutsOf } = await import('../../pages/homeSimplesModel');

/** The screens the Home leads to: they say where the person arrived and with which words. */
const Arrived = () => {
  const { pathname, search, state: brought } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="arrived">{`${pathname}${search} ${JSON.stringify(brought)}`}</p>
      <button onClick={() => navigate(-1)}>Voltar</button>
    </>
  );
};

const renderHome = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="*" element={<Arrived />} />
      </Routes>
    </MemoryRouter>,
  );

const question = () => screen.findByRole('combobox', { name: t.question });
const type = async (text: string) => {
  const user = userEvent.setup();
  const field = await question();
  await user.click(field);
  await user.type(field, text);
  return user;
};
const options = () => screen.findAllByRole('option');

const geolocation = { getCurrentPosition: vi.fn(), watchPosition: vi.fn(), clearWatch: vi.fn() };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  state.featured = [];
  state.auth = { mode: 'backend', session: null, authUser: null };
  state.requests = [];
  state.answers = () => Promise.resolve([]);
  state.rides = () => Promise.resolve(false);
  state.network = null;
  state.dashboard = null;
  forgetRideNetwork();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation });
});

describe('simple Home (plan SC-03)', () => {
  it('asks one question, with at most 12 things to touch and the launch cell as shortcuts', async () => {
    const { container } = renderHome();
    expect(await screen.findByRole('heading', { level: 1, name: t.question })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.question })).toBeInTheDocument();
    const touchable = container.querySelectorAll('a, button, input, select, textarea');
    expect(touchable.length).toBeLessThanOrEqual(12);
    const shortcuts = within(screen.getByRole('region', { name: t.shortcutsTitle })).getAllByRole('link');
    expect(shortcuts.map(link => link.getAttribute('href'))).toEqual(['/pedido?servico=diarista', '/pedido?servico=passadeira']);
    expect(screen.getByRole('link', { name: new RegExp(t.work) })).toHaveAttribute('href', '/para-profissionais');
    expect(screen.getByRole('link', { name: t.all })).toHaveAttribute('href', '/categorias');
    expect(screen.queryByRole('region', { name: t.ongoingTitle })).not.toBeInTheDocument();
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    expectAccessibleScreen();
  });

  it('says where it starts and that the rest is still to come, once the owner names the open services', async () => {
    state.featured = [...LAUNCH_CELL.occupations];
    const { container } = renderHome();
    const cell = await screen.findByRole('region', { name: t.cellTitle });
    expect(within(cell).getByText(t.cellPlace)).toBeInTheDocument();
    expect(within(cell).getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/pedido?servico=diarista', '/pedido?servico=passadeira']);
    expect(screen.getByRole('link', { name: t.soon })).toHaveAttribute('href', '/categorias');
    expect(screen.queryByRole('link', { name: t.all })).not.toBeInTheDocument();
    expect(container.querySelectorAll('a, button, input, select, textarea').length).toBeLessThanOrEqual(12);
    expectAccessibleScreen();
  });

  it('shows the ride that is going on, the Pix that is open, and the way to the wheel for an approved driver (O35)', async () => {
    state.auth = { mode: 'backend', session: {}, authUser: { id: 'user-1' } };
    const dashboard = { enabled: true, quote_enabled: true, quotes: [], rides: [] as object[], unpaid_leg: null as string | null, driver: null as object | null };
    const ride = (status: string) => ({ passenger_id: 'user-1', booking_id: null, scheduled_at: null, legs: [{ id: 'l', status, payer: 'passenger' }] });
    const quote = (accepted: boolean) => ({ booking_id: null, status: 'awaiting_consent', expires_at: '2100-01-01T00:00:00Z', required_from_me: true, accepted_by_me: accepted, legs: [] });
    for (const [extra, words] of [
      [{ rides: [ride('requested')] }, corridaAgora.buscando], [{ rides: [ride('arriving')] }, corridaAgora.aCaminho], [{ rides: [ride('boarded')] }, corridaAgora.viagem],
      [{ rides: [ride('scheduled')] }, corridaAgora.outra], [{ unpaid_leg: 'l' }, corridaAgora.pagar],
      [{ quotes: [quote(false)] }, corridaAgora.preco], [{ quotes: [quote(true)] }, corridaAgora.outraPessoa],
    ] as const) {
      state.dashboard = { ...dashboard, ...extra };
      const view = renderHome();
      const card = await screen.findByRole('region', { name: corridaAgora.titulo });
      expect(within(card).getByText(words)).toBeInTheDocument();
      expect(within(card).getByRole('link')).toHaveAttribute('href', '/corridas');
      expect(screen.queryByRole('link', { name: corridaAgora.dirigir })).not.toBeInTheDocument();
      view.unmount();
    }
    state.dashboard = { ...dashboard, driver: { status: 'approved' } };
    renderHome();
    expect(await screen.findByRole('link', { name: corridaAgora.dirigir })).toHaveAttribute('href', '/motorista');
    expect(screen.queryByRole('region', { name: corridaAgora.titulo })).not.toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('puts what is going on first for a signed-in client, with one action', async () => {
    state.auth = { mode: 'backend', session: {}, authUser: { id: 'user-1' } };
    state.requests = [
      { id: 'r-old', occupation_slug: 'diarista', status: 'closed', created_at: '2030-01-01T10:00:00Z' },
      { id: 'r-1', occupation_slug: 'encanador', status: 'open', created_at: '2030-01-02T10:00:00Z' },
    ];
    renderHome();
    const card = await screen.findByRole('region', { name: t.ongoingTitle });
    expect(within(card).getByRole('link', { name: 'Ver meu pedido' })).toHaveAttribute('href', '/pedidos/r-1');
    const order = [card, screen.getByRole('combobox', { name: t.question })];
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The catalogue brings the name of the service, after the card is there
    expect(await within(card).findByText('Pedido: Encanador')).toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('says that somebody replied, and keeps the card when the answers cannot be read', async () => {
    state.auth = { mode: 'backend', session: {}, authUser: { id: 'user-1' } };
    state.requests = [{ id: 'r-1', occupation_slug: 'encanador', status: 'open', created_at: '2030-01-02T10:00:00Z' }];
    state.answers = () => Promise.resolve([{ request_id: 'r-1', valid_until: null }]);
    const { unmount } = renderHome();
    expect(await screen.findByRole('link', { name: 'Ver quem respondeu' })).toHaveAttribute('href', '/pedidos/r-1');
    unmount();

    state.answers = () => Promise.reject(new Error('offline'));
    renderHome();
    expect(await screen.findByRole('link', { name: 'Ver meu pedido' })).toHaveAttribute('href', '/pedidos/r-1');
  });

  it('shows no card when nothing is open', async () => {
    state.auth = { mode: 'backend', session: {}, authUser: { id: 'user-1' } };
    state.requests = [{ id: 'r-old', occupation_slug: 'diarista', status: 'closed', created_at: '2030-01-01T10:00:00Z' }];
    renderHome();
    await screen.findByRole('heading', { level: 1, name: t.question });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByRole('region', { name: t.ongoingTitle })).not.toBeInTheDocument();
  });
});

describe('what is typed on the simple Home', () => {
  it.each(['faxina', 'faxinera', 'fachina'])('suggests services, never groups, with "Diarista" first for "%s"', async text => {
    renderHome();
    await type(text);
    await waitFor(async () => expect((await options())[0]).toHaveAccessibleName('Diarista'));
    const links = (await options()).map(option => option.getAttribute('href'));
    expect(links.length).toBeLessThanOrEqual(4);
    for (const href of links) expect(href).toMatch(/^\/pedido\?servico=[a-z0-9-]+$/);
    expectAccessibleScreen();
  });

  it('takes the words to the request outside the address, and finds them again on the way back', async () => {
    renderHome();
    const user = await type('minha pia está vazando');
    await waitFor(async () => expect((await options())[0]).toHaveAttribute('href', '/pedido?servico=encanador'));
    await user.click((await options())[0]);
    expect(screen.getByTestId('arrived')).toHaveTextContent('/pedido?servico=encanador {"frase":"minha pia está vazando"}');
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await question()).toHaveValue('minha pia está vazando');
    expect((await options())[0]).toHaveAccessibleName('Encanador');
  });

  it('works from the keyboard: the arrows choose and only Enter opens', async () => {
    renderHome();
    const user = await type('faxina');
    await options();
    await user.keyboard('{ArrowDown}');
    expect((await options())[0]).toHaveAttribute('aria-selected', 'true');
    expect(await question()).toHaveAttribute('aria-activedescendant', (await options())[0].id);
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('arrived')).toHaveTextContent('/pedido?servico=diarista {"frase":"faxina"}');
  });

  it('keeps the suggestions on the screen when the field loses the focus, and Escape closes them', async () => {
    renderHome();
    const user = await type('faxina');
    await options();
    await user.click(screen.getByRole('heading', { name: t.shortcutsTitle }));
    expect(await options()).not.toHaveLength(0);
    await user.click(await question());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('"Buscar" opens the results; with nothing to look for it stays and says what to write', async () => {
    renderHome();
    const user = userEvent.setup();
    const field = await question();
    for (const text of ['', 'a']) {
      await user.clear(field);
      if (text) await user.type(field, text);
      await user.click(screen.getByRole('button', { name: t.search }));
      expect(field).toHaveFocus();
      expect(screen.getByRole('alert')).toHaveTextContent('Escreva o que você precisa. Ex.: preciso de uma faxina');
      expect(field).toHaveAccessibleDescription(t.missing);
      expectAccessibleScreen();
    }
    await user.type(field, ' cama quebrada');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.search }));
    // The words go with her, never in the address
    expect(screen.getByTestId('arrived')).toHaveTextContent('/search {"frase":"a cama quebrada"}');
  });

  it('puts the way to the rides before the services, and leaves the drivers to it', async () => {
    renderHome();
    const user = await type('motorista');
    const [first] = await options();
    // One card, not two
    const ride = () => screen.getByRole('link', { name: /Ainda não temos motoristas/ });
    await waitFor(() => expect(screen.getAllByRole('status').some(status => status.contains(ride()))).toBe(true));
    expect(ride()).toHaveAttribute('href', '/corridas');
    expect(ride().compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Motorista de aplicativo' })).not.toBeInTheDocument();
    expectAccessibleScreen();
    // It was the answer to the words, and it goes with them: without drivers the Home does not offer rides
    await user.clear(await question());
    await waitFor(() => expect(screen.queryByRole('link', { name: /Ainda não temos motoristas/ })).not.toBeInTheDocument());
  });

  it('answers who looks for work with the work door, not with services to hire', async () => {
    renderHome();
    const user = await type('procuro emprego');
    const work = () => screen.getByRole('link', { name: t.work });
    // One card, not two: it goes up to the place of the answer
    await waitFor(() => expect(screen.getAllByRole('status').some(status => status.contains(work()))).toBe(true));
    expect(work()).toHaveAttribute('href', '/para-profissionais');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    expectAccessibleScreen();
    await user.clear(await question());
    await waitFor(() => expect(screen.queryAllByRole('status').some(status => status.contains(work()))).toBe(false));
  });

  it('takes who already signed up to work to the work area, from the Home and from the answer to the words', async () => {
    state.auth = { mode: 'backend', session: {}, authUser: { id: 'user-1' }, provider: { id: 'user-1' } };
    renderHome();
    const work = () => screen.getByRole('link', { name: t.work });
    await question();
    expect(work()).toHaveAttribute('href', '/pro');
    await type('procuro emprego');
    await waitFor(() => expect(screen.getAllByRole('status').some(status => status.contains(work()))).toBe(true));
    expect(work()).toHaveAttribute('href', '/pro');
  });

  it('says that nothing was found only for a whole phrase, with a person first and the list second', async () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '+55 11 90000-0000');
    renderHome();
    const user = await type('preciso de uma');
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    await user.type(await question(), ' xyzzy');
    const answer = (await screen.findByText(busca.empty.title('preciso de uma xyzzy'))).parentElement!;
    const [person, all] = within(answer).getAllByRole('link');
    expect(person).toHaveAccessibleName(/Falar com uma pessoa/);
    expect(person.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511900000000\?text=/);
    expect(all).toHaveAccessibleName('Ver todos os serviços');
    expectAccessibleScreen();
    await user.click(all);
    expect(screen.getByTestId('arrived')).toHaveTextContent('/categorias {"frase":"preciso de uma xyzzy"}');
  });
});

describe('the card of the rides', () => {
  const card = () => document.querySelector('a[href="/corridas"]');
  /** Drawn, and with the answer about the rides already read. */
  const settled = async () => {
    await question();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  };

  it.each([
    ['while the network is closed', () => Promise.resolve(false)],
    ['before anyone has answered', () => new Promise<boolean>(() => undefined)],
    ['when the server does not answer', () => Promise.reject(new Error('offline'))],
  ])('is not on the screen %s: it would only say no', async (_when, answer) => {
    state.rides = answer;
    renderHome();
    await settled();
    expect(card()).toBeNull();
    expect(screen.getByRole('link', { name: new RegExp(t.work) })).toBeInTheDocument();
  });

  it('offers the ride once the server says that the network is open', async () => {
    state.rides = () => Promise.resolve(true);
    renderHome();
    expect(await screen.findByRole('link', { name: /^Pedir uma corrida/ })).toBe(card());
    expect(screen.queryByText('Ainda não temos motoristas')).not.toBeInTheDocument();
  });
});

describe('the question does not wait for the catalogue', () => {
  it('is on the screen before it, keeps what is typed meanwhile and answers when it arrives', async () => {
    let arrive: () => void = () => undefined;
    state.network = new Promise(resolve => { arrive = resolve; });
    renderHome();
    expect(await screen.findByRole('link', { name: 'Diarista' })).toHaveAttribute('href', '/pedido?servico=diarista');
    expect(screen.getByRole('link', { name: 'Passadeira' })).toBeInTheDocument();
    await type('minha pia está vazando');
    expect(screen.getByRole('status')).toHaveTextContent('Procurando…');
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    await act(async () => arrive());
    await waitFor(async () => expect((await options())[0]).toHaveAttribute('href', '/pedido?servico=encanador'));
    expect(await question()).toHaveValue('minha pia está vazando');
    expect(screen.queryByText('Procurando…')).not.toBeInTheDocument();
  });

  it('lets "Buscar" work meanwhile', async () => {
    state.network = new Promise(() => undefined);
    renderHome();
    await type('faxina{Enter}');
    expect(screen.getByTestId('arrived')).toHaveTextContent('/search {"frase":"faxina"}');
  });

  it('says that it did not load when the catalogue does not come, and answers once it does', async () => {
    state.network = Promise.reject(new Error('offline'));
    // The screen asks for it only at the first letter: until then nobody listens to the refusal
    state.network.catch(() => undefined);
    renderHome();
    await type('minha pia está vazando');
    expect(await screen.findByRole('alert')).toHaveTextContent(busca.offline);
    expect(screen.queryByText('Procurando…')).not.toBeInTheDocument();
    expect(screen.queryByText(/Não achamos/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.search })).toBeEnabled();
    expectAccessibleScreen();
    state.network = null;
    await userEvent.click(screen.getByRole('button', { name: busca.retry }));
    await waitFor(async () => expect((await options())[0]).toHaveAttribute('href', '/pedido?servico=encanador'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('knows the launch services by the names of the catalogue', () => {
    for (const slug of LAUNCH_CELL.occupations) expect(serviceName(slug, { engine: undefined }), slug).toBe(findOccupation(slug)!.name);
  });

  it("shows the owner's shortcuts, at most 6, without slugs the catalogue lacks, and keeps their place until it arrives", () => {
    const featured = ['eletricista-residencial-e-comercial', 'nao-existe', 'encanador', 'diarista', 'passadeira', 'pintor', 'jardineiro', 'chaveiro'];
    const find = (slug: string) => findOccupation(slug);
    const engine = { ...createLexicalEngine([], { problems: {}, spellings: {}, transport: [], rideWords: [], featured: [] }), find };
    expect(shortcutsOf(featured, { engine, waiting: false }).map(({ slug, name }) => [slug, name])).toEqual(
      ['eletricista-residencial-e-comercial', 'encanador', 'diarista', 'passadeira', 'pintor', 'jardineiro'].map(slug => [slug, find(slug)!.name]),
    );
    expect(shortcutsOf(featured, { engine: undefined, waiting: true }).map(({ name }) => name))
      .toEqual([undefined, undefined, undefined, 'Diarista', 'Passadeira', undefined]);
    // It never came: only what has a name can be offered
    expect(shortcutsOf(featured, { engine: undefined, waiting: false }).map(({ slug }) => slug)).toEqual(['diarista', 'passadeira']);
    expect(shortcutsOf([], { engine: undefined, waiting: true }).map(({ slug }) => slug)).toEqual(['diarista', 'passadeira']);
  });

  it('draws the shortcuts of the owner when the catalogue brings their names', async () => {
    state.featured = ['encanador', 'nao-existe'];
    renderHome();
    expect(await screen.findByRole('link', { name: 'Encanador' })).toHaveAttribute('href', '/pedido?servico=encanador');
    expect(screen.queryByRole('link', { name: 'Diarista' })).not.toBeInTheDocument();
  });
});

describe('the old Home', () => {
  onOldScreens();

  it('stays on the device that asked for it', async () => {
    renderHome();
    expect(await screen.findByRole('combobox', { name: 'O que você precisa?' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: t.question })).not.toBeInTheDocument();
  });
});
