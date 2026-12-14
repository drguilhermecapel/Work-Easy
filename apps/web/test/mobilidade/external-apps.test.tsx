import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAccessibleScreen } from '../a11y/contract';

// "Outros aplicativos" on /corridas: other ride apps listed below the WorkEasy network once a route
// is chosen. The services are the real ones; only the transport is replaced by a fake that records
// each database function by name. Nothing is asked of another company: the only calls are the two
// functions of this app's own server, and the page then opens a link.

type Args = Record<string, unknown> | undefined;
const world = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  calls: [] as [name: string, args: Record<string, unknown> | undefined][],
}));
const answer = (name: string, args: Args) => {
  world.calls.push([name, args]);
  const value = world.answers[name];
  if (value instanceof Error) throw value;
  return typeof value === 'function' ? value(args) : (value ?? null);
};
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'pessoa' } }),
}));
vi.mock('../../services/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      try {
        return { data: await answer(name, args), error: null };
      } catch (err) {
        return { data: null, error: { code: 'P0001', message: (err as Error).message } };
      }
    },
  }),
  invokeFunction: async (name: string, body?: Record<string, unknown>) => answer('fn:' + name, body),
}));
vi.mock('../../components/mobility/LocalRideMap', () => {
  const Map = ({ label }: { label?: string }) => <figure aria-label={label ?? 'Mapa'} />;
  return { default: Map, LocalRideMap: Map };
});

const { default: Corridas } = await import('../../pages/mobilidade/Corridas');
const { default: ExternalRideApps } = await import('../../components/mobility/ExternalRideApps');

const ROUTE = 'rota-medida-0001';
const routeCase = {
  id: ROUTE, booking_id: null, status: 'verified', origin_area: 'Saúde', destination_area: 'Jabaquara', service_endpoint: null,
  origin: { label: 'Praça de Ensaio', lat: -23.618, lng: -46.639 }, destination: { label: 'Mercado de Ensaio', lat: -23.646, lng: -46.641 },
  can_complete: false, can_claim: false, can_verify: false, can_quote: true, meters: 6200, minutes: 21, valid_until: '2099-01-01T00:00:00Z',
};
const dashboard = {
  enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: false, areas: ['Saúde', 'Jabaquara'],
  extra_options: [], driver: null, rides: [], quotes: [], reviews: [], offers: [],
};
const classOption = {
  code: 'economica', label: 'Econômica', seats: 4, tools: false, accessible: false, fare_cents: 3200,
  approach_minutes: 4, duration_minutes: 21, available: true, observed_at: '2090-01-01T12:00:00Z',
};
const estimate = { low_cents: 1870, high_cents: 2530, observed_at: '2026-12-05', source_url: 'https://exemplo.invalid/tabela' };
// The server order is kept as it comes: here the app without an estimate is first.
const options = [
  { code: '99', has_prefill: true, estimate: null },
  { code: 'uber', has_prefill: true, estimate },
  { code: 'indrive', has_prefill: false, estimate: null },
];
const points = {
  origin: { latitude: -23.618, longitude: -46.639, label: 'Praça de Ensaio' },
  destination: { latitude: -23.646, longitude: -46.641, label: 'Mercado de Ensaio' },
};
const handoff = ({ p_app }: { p_app: string }) => ({
  id: 'h1', app: p_app, has_prefill: p_app !== 'indrive', replayed: false,
  origin: p_app === 'indrive' ? null : points.origin, destination: p_app === 'indrive' ? null : points.destination,
});
const UBER_LINK =
  'https://m.uber.com/looking' +
  '?pickup=%7B%22latitude%22%3A-23.618%2C%22longitude%22%3A-46.639%2C%22addressLine1%22%3A%22Pra%C3%A7a%20de%20Ensaio%22%7D' +
  '&drop[0]=%7B%22latitude%22%3A-23.646%2C%22longitude%22%3A-46.641%2C%22addressLine1%22%3A%22Mercado%20de%20Ensaio%22%7D';
const NINETY_NINE_LINK =
  'taxis99://call?pickup_latitude=-23.618&pickup_longitude=-46.639&pickup_title=Pra%C3%A7a+de+Ensaio' +
  '&dropoff_latitude=-23.646&dropoff_longitude=-46.641&dropoff_title=Mercado+de+Ensaio';
const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36';
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const called = (name: string) => world.calls.filter(([call]) => call === name);
const opened = vi.fn();
// The blank tab window.open('') answers inside the click, and where that tab was sent afterwards.
const went = vi.fn();
let tab: { document: Document; opener: unknown; closed: boolean; close: ReturnType<typeof vi.fn> };
function blankTab() {
  const page = document.implementation.createHTMLDocument('');
  page.addEventListener('click', (event) => {
    const link = event.target as HTMLAnchorElement;
    went(link.href, link.rel);
    event.preventDefault();
  });
  return { document: page, opener: window as unknown, closed: false, close: vi.fn() };
}
const realLocation = window.location;
/** jsdom does not navigate: the href setter is replaced to observe the custom-scheme link. */
function watchLocation() {
  const assigned = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { protocol: 'https:', hostname: 'workeasy.example', set href(value: string) { assigned(value); } },
  });
  return assigned;
}

/** /corridas with the route already measured: the planner is opened and the route picked from the list. */
async function chooseRoute(user: ReturnType<typeof userEvent.setup>) {
  render(
    <MemoryRouter initialEntries={['/corridas']}>
      <Routes>
        <Route path="/corridas" element={<Corridas />} />
      </Routes>
    </MemoryRouter>,
  );
  await user.click(await screen.findByRole('button', { name: 'Buscar destino' }));
  await user.click(await screen.findByRole('button', { name: 'Usar um trajeto já medido' }));
  await user.click(screen.getByRole('button', { name: 'Praça de Ensaio → Mercado de Ensaio · 6,2 km · 21 min' }));
  await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: '2. Quando e como' })).toHaveFocus());
}
const section = async () => (await screen.findByRole('heading', { level: 4, name: 'Outros aplicativos' })).closest('section') as HTMLElement;
/** The card of an app: the box that holds its action. */
const card = (root: HTMLElement, action: string) => within(root).getByRole('button', { name: action }).parentElement as HTMLElement;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  world.calls = [];
  opened.mockReset();
  went.mockReset();
  tab = blankTab();
  vi.spyOn(window, 'open').mockImplementation((...args) => {
    opened(...args);
    return tab as unknown as Window;
  });
  world.answers = {
    ride_dashboard: { ...dashboard, external_apps: true },
    ride_my_accounts: [],
    ride_my_companions: { companions: [], mandates: [], invites: [] },
    ride_my_rider_invites: [],
    ride_passenger_updates: { external_available: false, forward: false, items: [] },
    ride_search_places: [],
    ride_route_cases: [routeCase],
    ride_route_detail: { geometry: null, stops: [], instruction: null, meters: 6200, minutes: 21, source: null },
    ride_access_options: { options: [], channel: null },
    ride_class_options: [classOption],
    ride_external_options: options,
    ride_external_handoff: handoff,
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

describe('outros aplicativos ao lado da rede WorkEasy', () => {
  it.each([[{ ...dashboard }], [{ ...dashboard, external_apps: false }], [{ ...dashboard, external_apps: 'true' }]])(
    'desligado no servidor: nada novo aparece e nenhuma função nova é chamada',
    async (flags) => {
      world.answers.ride_dashboard = flags;
      const user = userEvent.setup();
      await chooseRoute(user);
      expect(await screen.findByRole('radio', { name: /Econômica/ })).toBeVisible();
      await user.click(screen.getByRole('radio', { name: /Econômica/ }));
      expect(screen.queryByRole('heading', { name: 'Rede WorkEasy' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Outros aplicativos' })).toBeNull();
      expect(document.body).not.toHaveTextContent(/Uber|inDrive|Outros aplicativos/);
      expect(world.calls.filter(([name]) => name.includes('external'))).toEqual([]);
      expect(opened).not.toHaveBeenCalled();
    },
  );

  it('ligado: “Rede WorkEasy” sobre as classes, depois “Outros aplicativos” com o aviso e um cartão por aplicativo, na ordem do servidor', async () => {
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    expect(called('ride_external_options')).toEqual([['ride_external_options', { p_route_case: ROUTE }]]);
    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(headings.slice(-2)).toEqual(['Rede WorkEasy', 'Outros aplicativos']);
    // The own network comes first on the page
    const own = screen.getByRole('radio', { name: /Econômica/ });
    expect(own.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(root).toHaveTextContent(
      'A WorkEasy não organiza, não cobra e não acompanha estas viagens. Preço, tempo de espera e motorista aparecem só no aplicativo escolhido. ' +
        'A WorkEasy registra qual opção você escolheu. Confira em cada opção quais dados são enviados.',
    );
    expect(within(root).getAllByRole('button').map((b) => b.textContent)).toEqual(['Abrir no 99', 'Abrir no Uber', 'Abrir o inDrive']);

    const uber = card(root, 'Abrir no Uber');
    expect(uber).toHaveTextContent('Ao abrir o Uber, os nomes e as coordenadas dos dois pontos são enviados pelo link.');
    expect(uber).toHaveTextContent(/Calculada por distância e tempo com valores de referência de 05\/12\/2026\. O preço é definido no aplicativo\. R\$\s18,70 a R\$\s25,30 estimativa WorkEasyAbrir no Uber$/);
    const ninetyNine = card(root, 'Abrir no 99');
    expect(ninetyNine).toHaveTextContent(/^99 .*Sem estimativa\. O preço aparece no aplicativo\.Abrir no 99$/);
    const inDrive = card(root, 'Abrir o inDrive');
    expect(inDrive).toHaveTextContent('Abre o site do inDrive sem enviar os pontos da viagem. Informe a viagem lá.');
    expect(inDrive).toHaveTextContent(/Preço combinado com o motorista no aplicativo\. Informe o destino lá\.Abrir o inDrive$/);
    // A figure appears only on the card whose data has an estimate
    for (const without of [ninetyNine, inDrive]) expect(without).not.toHaveTextContent(/R\$|estimativa WorkEasy|Calculada/);
    // No logo, no ranking and no sorting of these cards
    expect(root.querySelector('img')).toBeNull();
    expect(within(root).queryByRole('group', { name: /Ordenar/ })).toBeNull();
    expect(within(root).queryByRole('radio')).toBeNull();
    expectAccessibleScreen();
    // Listing asks nothing else: no handoff and no window until the person chooses
    expect(called('ride_external_handoff')).toEqual([]);
    expect(opened).not.toHaveBeenCalled();
  });

  it('nunca mostra estimativa que o servidor não mandou inteira, nem estimativa para o inDrive', async () => {
    world.answers.ride_external_options = [
      { code: 'uber', has_prefill: true, estimate: { ...estimate, low_cents: 0 } },
      { code: '99', has_prefill: true, estimate: { ...estimate, low_cents: 3000, high_cents: 2000 } },
      { code: 'indrive', has_prefill: false, estimate },
      { code: 'cabify', has_prefill: true, estimate },
    ];
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    expect(within(root).getAllByRole('button').map((b) => b.textContent)).toEqual(['Abrir no Uber', 'Abrir no 99', 'Abrir o inDrive']);
    expect(root).not.toHaveTextContent(/R\$|estimativa WorkEasy|Calculada|cabify/);
    expect(within(root).getAllByText('Sem estimativa. O preço aparece no aplicativo.')).toHaveLength(2);
  });

  it('a rede WorkEasy sem classe que possa ser escolhida: os outros aplicativos continuam na página', async () => {
    world.answers.ride_class_options = [{ ...classOption, available: false }];
    const user = userEvent.setup();
    await chooseRoute(user);
    expect(await screen.findByRole('radio', { name: /Econômica/ })).toBeDisabled();
    expect(within(await section()).getByRole('button', { name: 'Abrir no Uber' })).toBeEnabled();
    world.answers.ride_class_options = [];
  });

  it('Uber: pede a aba dentro do clique, registra a escolha no servidor e só então manda a aba ao link com os dois pontos', async () => {
    const order: string[] = [];
    world.answers.ride_external_handoff = (args: { p_app: string }) => {
      order.push('handoff');
      return handoff(args);
    };
    opened.mockImplementation(() => order.push('tab'));
    went.mockImplementation(() => order.push('link'));
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    await waitFor(() => expect(went).toHaveBeenCalledTimes(1));
    // The only window is the blank one of the click; nothing is opened after the answer
    expect(order).toEqual(['tab', 'handoff', 'link']);
    expect(opened.mock.calls).toEqual([['', '_blank']]);
    const [[, sent]] = called('ride_external_handoff');
    expect(sent).toEqual({ p_key: expect.stringMatching(KEY), p_app: 'uber', p_route_case: ROUTE });
    expect(went).toHaveBeenCalledWith(UBER_LINK, 'noopener noreferrer');
    expect(tab.opener).toBeNull();
    expect(tab.close).not.toHaveBeenCalled();
    const again = await within(root).findByRole('link', { name: 'Não abriu? Ir para o site do Uber' });
    expect(again).toHaveAttribute('href', UBER_LINK);
    expect(again).toHaveAttribute('rel', 'noopener noreferrer');
    expect(again.closest('p')).toHaveTextContent('Abrindo Uber com os pontos da viagem.');
    // Another click is another choice, with another key
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    await waitFor(() => expect(called('ride_external_handoff')).toHaveLength(2));
    expect(called('ride_external_handoff')[1][1]?.p_key).not.toBe(sent?.p_key);
    expectAccessibleScreen();
  });

  it('falha ao registrar: mostra o erro, não abre nada e repete a mesma chave na nova tentativa', async () => {
    world.answers.ride_external_handoff = new Error('ride_external_app_unavailable');
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    expect(await within(root).findByRole('alert')).toHaveTextContent('Este aplicativo não está mais na lista. Atualize a página e escolha outra opção.');
    // The blank tab of the click is closed again and was sent nowhere
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(went).not.toHaveBeenCalled();
    expect(within(root).queryByRole('link')).toBeNull();
    world.answers.ride_external_handoff = handoff;
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    await waitFor(() => expect(went).toHaveBeenCalledTimes(1));
    expect(within(root).queryByRole('alert')).toBeNull();
    const [[, first], [, second]] = called('ride_external_handoff');
    expect(second?.p_key).toBe(first?.p_key);
  });

  it('pontos inválidos na resposta: nenhum link é montado e a página diz o que fazer', async () => {
    world.answers.ride_external_handoff = (args: { p_app: string }) => ({ ...handoff(args), origin: { ...points.origin, latitude: 123 } });
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    expect(await within(root).findByRole('alert')).toHaveTextContent('Não foi possível montar o endereço desta viagem. Abra o aplicativo e informe os pontos lá.');
    expect(went).not.toHaveBeenCalled();
    expect(tab.close).toHaveBeenCalledTimes(1);
  });

  it('janela barrada pelo navegador: a escolha fica registrada, nada é dado como aberto e o link fica na página para a pessoa abrir', async () => {
    vi.mocked(window.open).mockImplementation((...args) => {
      opened(...args);
      return null;
    });
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    const manual = await within(root).findByRole('link', { name: 'Abrir o Uber com os pontos da viagem' });
    expect(manual).toHaveAttribute('href', UBER_LINK);
    expect(manual).toHaveAttribute('target', '_blank');
    expect(manual).toHaveAttribute('rel', 'noopener noreferrer');
    expect(manual.closest('p')).toHaveTextContent('A escolha foi registrada, mas a janela não abriu sozinha.');
    expect(root).not.toHaveTextContent(/Abrindo/);
    expect(called('ride_external_handoff')).toHaveLength(1);
    // The window is asked for once, in the click, and never again after the answer of the server
    expect(opened.mock.calls).toEqual([['', '_blank']]);
    await user.click(within(root).getByRole('button', { name: 'Abrir o inDrive' }));
    expect(await within(root).findByRole('link', { name: 'Abrir o site do inDrive. Informe a viagem lá' })).toHaveAttribute('href', 'https://indrive.com/');
    expect(root).not.toHaveTextContent(/Abrindo/);
    expectAccessibleScreen();
  });

  it('trajeto vencido ou sem os pontos guardados: a página manda medir de novo e não fala em cobertura', async () => {
    world.answers.ride_external_handoff = new Error('route_unavailable');
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    expect(await within(root).findByRole('alert')).toHaveTextContent('Este trajeto venceu ou os pontos dele não estão mais guardados. Meça o trajeto de novo.');
    expect(root).not.toHaveTextContent(/cobertura/i);
    expect(within(root).getAllByRole('alert')).toHaveLength(1);
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(went).not.toHaveBeenCalled();
  });

  it('99 no celular: abre o link do aplicativo e mostra o link do site para quando ele não abrir', async () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(PHONE);
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    expect(root).not.toHaveTextContent('Neste aparelho');
    expect(card(root, 'Abrir no 99')).toHaveTextContent('Tentará abrir o 99 com os nomes e as coordenadas dos dois pontos. O preenchimento pode não funcionar neste aparelho.');
    expect(within(root).queryByRole('link')).toBeNull();
    const assigned = watchLocation();
    await user.click(within(root).getByRole('button', { name: 'Abrir no 99' }));
    await waitFor(() => expect(assigned).toHaveBeenCalledWith(NINETY_NINE_LINK));
    expect(called('ride_external_handoff')[0][1]).toMatchObject({ p_app: '99', p_route_case: ROUTE });
    expect(opened).not.toHaveBeenCalled();
    const fallback = await within(root).findByRole('link', { name: 'Não abriu? Ir para o site do 99' });
    expect(fallback).toHaveAttribute('href', 'https://99app.com/');
    expect(fallback).toHaveAttribute('target', '_blank');
  });

  it('99 no computador: o cartão avisa que abre o site, e é o site que abre', async () => {
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    expect(card(root, 'Abrir no 99')).toHaveTextContent('Neste aparelho, abre o site do 99 sem enviar os pontos da viagem. Informe a viagem lá.');
    await user.click(within(root).getByRole('button', { name: 'Abrir no 99' }));
    await waitFor(() => expect(went).toHaveBeenCalledWith('https://99app.com/', 'noopener noreferrer'));
    expect((await within(root).findByRole('link', { name: 'Não abriu? Ir para o site do 99' })).closest('p')).toHaveTextContent('Abrindo 99. Informe a viagem lá.');
  });

  it('inDrive: registra a escolha e abre só o site, sem ponto nenhum no endereço', async () => {
    const user = userEvent.setup();
    await chooseRoute(user);
    const root = await section();
    await user.click(within(root).getByRole('button', { name: 'Abrir o inDrive' }));
    await waitFor(() => expect(went).toHaveBeenCalledWith('https://indrive.com/', 'noopener noreferrer'));
    expect(called('ride_external_handoff')[0][1]).toMatchObject({ p_app: 'indrive' });
    expect((await within(root).findByRole('link', { name: 'Não abriu? Ir para o site do inDrive' })).closest('p')).toHaveTextContent('Abrindo inDrive. Informe a viagem lá.');
  });

  it('lista que o servidor recusa ou devolve vazia: nada aparece, nem erro', async () => {
    world.answers.ride_external_options = new Error('ride_feature_disabled');
    const failed = render(<ExternalRideApps routeId={ROUTE} />);
    await waitFor(() => expect(called('ride_external_options')).toHaveLength(1));
    await waitFor(() => expect(failed.container).toBeEmptyDOMElement());
    failed.unmount();
    world.answers.ride_external_options = [];
    const empty = render(<ExternalRideApps routeId={ROUTE} />);
    await waitFor(() => expect(called('ride_external_options')).toHaveLength(2));
    expect(empty.container).toBeEmptyDOMElement();
  });

  it.each([['nenhum aplicativo ligado', []], ['lista recusada', new Error('ride_feature_disabled')]])(
    'chave ligada e %s: o pedido na rede WorkEasy segue igual, sem título solto e sem erro',
    async (_case, answer) => {
      world.answers.ride_external_options = answer;
      const user = userEvent.setup();
      await chooseRoute(user);
      expect(await screen.findByRole('radio', { name: /Econômica/ })).toBeEnabled();
      await waitFor(() => expect(called('ride_external_options')).toHaveLength(1));
      // Let the answer settle before looking for what must not be there
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole('heading', { name: 'Rede WorkEasy' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Outros aplicativos' })).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(document.body).not.toHaveTextContent(/desativado neste ambiente/);
    },
  );

  it('o texto da seção não compara, não promete e não sugere vínculo com as empresas', async () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(PHONE);
    const user = userEvent.setup();
    const forbidden = /mais barato|mais próximo|parceir|oficial|melhor preço|disponível agora|menor preço|recomendad|integrad/i;
    render(<ExternalRideApps routeId={ROUTE} level={3} />);
    const root = (await screen.findByRole('heading', { level: 3, name: 'Outros aplicativos' })).closest('section') as HTMLElement;
    expect(root.textContent).not.toMatch(forbidden);
    // Also after each choice, with its status line and link, and after a failure
    watchLocation();
    for (const action of ['Abrir no Uber', 'Abrir no 99', 'Abrir o inDrive']) {
      await user.click(within(root).getByRole('button', { name: action }));
      await within(root).findByRole('link');
      expect(root.textContent).not.toMatch(forbidden);
    }
    world.answers.ride_external_handoff = new Error('rate_limited');
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    await within(root).findByRole('alert');
    expect(root.textContent).not.toMatch(forbidden);
    expect(root.querySelector('img, svg:not([aria-hidden="true"])')).toBeNull();
  });

  it('trecho sem motorista: a lista e a escolha vão pelas funções do trecho, e a página diz que o pedido na WorkEasy não muda', async () => {
    world.answers.ride_external_leg_options = options;
    world.answers.ride_external_leg_handoff = handoff;
    const user = userEvent.setup();
    render(<ExternalRideApps leg routeId="trecho-0001" />);
    const root = await section();
    expect(called('ride_external_leg_options')).toEqual([['ride_external_leg_options', { p_leg: 'trecho-0001' }]]);
    expect(root).toHaveTextContent('O pedido deste trecho na WorkEasy continua como está: abrir outro aplicativo não o cancela nem o altera.');
    expect(within(root).getAllByRole('button').map((button) => button.textContent)).toEqual(['Abrir no 99', 'Abrir no Uber', 'Abrir o inDrive']);
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    await waitFor(() => expect(went).toHaveBeenCalledWith(UBER_LINK, 'noopener noreferrer'));
    expect(called('ride_external_leg_handoff')[0][1]).toEqual({ p_key: expect.stringMatching(KEY), p_app: 'uber', p_leg: 'trecho-0001' });
    // Nothing goes through the functions of a route case
    expect(called('ride_external_options')).toEqual([]);
    expect(called('ride_external_handoff')).toEqual([]);
    // The server no longer hands the leg over: the page does not tell the person to measure again
    world.answers.ride_external_leg_handoff = new Error('route_unavailable');
    await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
    expect(await within(root).findByRole('alert')).toHaveTextContent('Os pontos deste trecho não estão mais disponíveis para outro aplicativo. Abra o aplicativo e informe a viagem lá.');
    expect(root).not.toHaveTextContent(/cobertura|Meça o trajeto/);
    expectAccessibleScreen();
  });

  it('retorno ou continuação: o segundo trecho tem a própria lista, pelo trajeto medido dele', async () => {
    const BACK = 'rota-medida-0002';
    world.answers.ride_route_cases = [
      routeCase,
      { ...routeCase, id: BACK, origin_area: 'Jabaquara', destination_area: 'Saúde', origin: routeCase.destination, destination: routeCase.origin },
    ];
    const user = userEvent.setup();
    await chooseRoute(user);
    await section();
    await user.click(screen.getByRole('checkbox', { name: 'Incluir retorno ou continuação' }));
    await user.click(await screen.findByRole('button', { name: 'Usar um trajeto já medido no próximo trecho' }));
    await user.click(screen.getByRole('button', { name: 'Mercado de Ensaio → Praça de Ensaio · 6,2 km · 21 min' }));
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 4, name: 'Outros aplicativos' })).toHaveLength(2));
    expect(screen.getAllByRole('heading', { level: 4, name: 'Rede WorkEasy' })).toHaveLength(2);
    expect(called('ride_external_options').map(([, args]) => args?.p_route_case)).toEqual([ROUTE, BACK]);
    const second = screen.getAllByRole('heading', { level: 4, name: 'Outros aplicativos' })[1].closest('section') as HTMLElement;
    await user.click(within(second).getByRole('button', { name: 'Abrir o inDrive' }));
    await waitFor(() => expect(called('ride_external_handoff')).toHaveLength(1));
    expect(called('ride_external_handoff')[0][1]).toMatchObject({ p_app: 'indrive', p_route_case: BACK });
  });
});

it('99 bloqueado após a resposta oferece novo gesto, sem outro registro da escolha', async () => {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(PHONE);
  const user = userEvent.setup();
  render(<ExternalRideApps routeId={ROUTE} />);
  const root = await section();
  const assigned = watchLocation();
  assigned.mockImplementationOnce(() => { throw new DOMException('Blocked', 'SecurityError'); });
  await user.click(within(root).getByRole('button', { name: 'Abrir no 99' }));
  const retry = await within(root).findByRole('button', { name: 'Tentar abrir o app 99 com os pontos' });
  expect(within(root).queryByRole('alert')).not.toBeInTheDocument();
  expect(root.querySelector('a[href^="taxis99:"]')).toBeNull();
  expect(called('ride_external_handoff')).toHaveLength(1);
  await user.click(retry);
  expect(assigned.mock.calls).toEqual([[NINETY_NINE_LINK], [NINETY_NINE_LINK]]);
  expect(called('ride_external_handoff')).toHaveLength(1);
  expect(root).toHaveTextContent('Tentando abrir 99 com os pontos da viagem. Confira o preenchimento no aplicativo.');
  expect(within(root).getByRole('link', { name: 'Não abriu? Ir para o site do 99' })).toHaveAttribute('href', 'https://99app.com/');
});

it.each(['unmount', 'route'])('não abre uma viagem cuja resposta chega após %s', async (change) => {
  let finish!: (value: ReturnType<typeof handoff>) => void;
  world.answers.ride_external_handoff = () => new Promise((resolve) => { finish = resolve; });
  const user = userEvent.setup();
  const rendered = render(<ExternalRideApps routeId={ROUTE} />);
  const root = await section();
  await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
  expect(called('ride_external_handoff')).toHaveLength(1);
  if (change === 'unmount') rendered.unmount();
  else rendered.rerender(<ExternalRideApps routeId="outro-trajeto" />);
  expect(tab.close).toHaveBeenCalled();
  await act(async () => finish(handoff({ p_app: 'uber' })));
  expect(went).not.toHaveBeenCalled();
  expect(screen.queryByRole('link', { name: /Uber/ })).not.toBeInTheDocument();
});

it.each([{ app: '99' }, { has_prefill: false }])('recusa uma resposta que não autoriza os pontos para a opção escolhida', async (patch) => {
  world.answers.ride_external_handoff = (args: { p_app: string }) => ({ ...handoff(args), ...patch });
  const user = userEvent.setup();
  render(<ExternalRideApps routeId={ROUTE} />);
  const root = await section();
  await user.click(within(root).getByRole('button', { name: 'Abrir no Uber' }));
  expect(await within(root).findByRole('alert')).toHaveTextContent('Não foi possível montar o endereço desta viagem.');
  expect(went).not.toHaveBeenCalled();
  expect(tab.close).toHaveBeenCalledTimes(1);
});

it('preserva a chave da tentativa atual quando uma resposta antiga chega após sair e voltar ao trajeto', async () => {
  let finishFirst!: (value: ReturnType<typeof handoff>) => void;
  let failSecond!: (error: Error) => void;
  let attempt = 0;
  world.answers.ride_external_handoff = (args: { p_app: string }) => {
    attempt += 1;
    if (attempt === 1) return new Promise((resolve) => { finishFirst = resolve; });
    if (attempt === 2) return new Promise((_resolve, reject) => { failSecond = reject; });
    return handoff(args);
  };
  const user = userEvent.setup();
  const rendered = render(<ExternalRideApps routeId={ROUTE} />);
  await user.click(within(await section()).getByRole('button', { name: 'Abrir no Uber' }));
  rendered.rerender(<ExternalRideApps routeId="outro-trajeto" />);
  await section();
  rendered.rerender(<ExternalRideApps routeId={ROUTE} />);
  await user.click(within(await section()).getByRole('button', { name: 'Abrir no Uber' }));
  await waitFor(() => expect(called('ride_external_handoff')).toHaveLength(2));
  await act(async () => finishFirst(handoff({ p_app: 'uber' })));
  await act(async () => failSecond(new Error('upstream_error')));
  await screen.findByRole('alert');
  await user.click(within(await section()).getByRole('button', { name: 'Abrir no Uber' }));
  await waitFor(() => expect(called('ride_external_handoff')).toHaveLength(3));
  const keys = called('ride_external_handoff').map(([, args]) => args?.p_key);
  expect(new Set(keys).size).toBe(1);
});
