import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdRideDraft, readRideDraft } from '../../lib/rideDraft';
import { expectAccessibleScreen } from '../a11y/contract';

// The passenger's ride request as one guided card on /corridas: 1. Trajeto, 2. Quando e como, 3. Preço.
// The services are the real ones; only the transport is replaced by a fake that records each database
// function and Edge Function by name. What the server receives is what the two separate forms
// ("Pontos e medição do trajeto", then "Cotar corrida") sent: the same calls, arguments and order.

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
        return { data: answer(name, args), error: null };
      } catch (err) {
        return { data: null, error: { code: 'P0001', message: (err as Error).message } };
      }
    },
  }),
  invokeFunction: async (name: string, body?: Record<string, unknown>) => answer('fn:' + name, body),
}));
vi.mock('../../components/mobility/RideCityMap', () => {
  const Map = ({ label }: { label?: string }) => <figure aria-label={label ?? 'Mapa'} />;
  return { default: Map };
});

const { default: PassengerArea } = await import('../../pages/mobilidade/PassengerArea');
const { default: RideRequestFlow } = await import('../../pages/mobilidade/RideRequestFlow');
const { MeasuredRoutePicker } = await import('../../components/mobility/MeasuredRoutePicker');

const places = [
  { osm_type: 'node', osm_id: 1, label: 'Praça de Ensaio', area: 'Saúde', kind: 'place', lat: -23.618, lng: -46.639 },
  { osm_type: 'node', osm_id: 2, label: 'Mercado de Ensaio', area: 'Jabaquara', kind: 'shop', lat: -23.646, lng: -46.641 },
];
const origin = { label: 'Praça de Ensaio', lat: -23.618, lng: -46.639 };
const destination = { label: 'Mercado de Ensaio', lat: -23.646, lng: -46.641 };
const routeCase = (over: Record<string, unknown> = {}) => ({
  id: 'rota-nova-0001', booking_id: null, status: 'verified', origin_area: 'Saúde', destination_area: 'Jabaquara',
  service_endpoint: null, origin, destination, can_complete: false, can_claim: false, can_verify: false, can_quote: true,
  meters: 6200, minutes: 21, valid_until: '2099-01-01T00:00:00Z', ...over,
});
const earlier = routeCase({
  id: 'rota-antiga-9f3c2a17', origin: { label: 'Rua de Ensaio, 10', lat: -23.61, lng: -46.63 },
  destination: { label: 'Terminal de Ensaio', lat: -23.65, lng: -46.64 }, meters: 4000, minutes: 12,
});
const quote = {
  id: 'cot-1', booking_id: null, expires_at: '2099-01-01T00:00:00Z', total_cents: 3200, status: 'awaiting_consent',
  accepted_by_me: false, required_from_me: true,
  legs: [{ seq: 1, origin: 'Saúde', destination: 'Jabaquara', payer: 'passenger', route_id: 'rota-nova-0001', fare_cents: 3200, fee_cents: null, driver_cents: null, extras_cents: 0, limit_cents: 3200 }],
};
// A live environment: a quote needs a measured route, so steps 2 and 3 wait for step 1.
const dashboard = {
  enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: false, areas: ['Saúde', 'Jabaquara'],
  extra_options: [], driver: null, rides: [], quotes: [] as unknown[], reviews: [], offers: [],
};
const classOption = {
  code: 'economica', label: 'Econômica', seats: 4, tools: false, accessible: false, fare_cents: 3200,
  approach_minutes: 4, duration_minutes: 21, available: true, observed_at: '2090-01-01T12:00:00Z',
};

const called = (name: string) => world.calls.filter(([call]) => call === name);
/** The page with every option, as the ride screen opens it: with the points brought back from the sign-in. */
const Area = () => {
  const [query] = useSearchParams();
  const [resumed] = useState(() => readRideDraft(query.get('retomar')));
  return <PassengerArea id={null} userId="pessoa" resumed={resumed} />;
};
const open = (path = '/corridas') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/corridas" element={<Area />} />
      </Routes>
    </MemoryRouter>,
  );
const point = async (name: string) => within(await screen.findByRole('group', { name }));
const scrolled = vi.fn();
const originalScroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolled(this.id);
  };
  world.calls = [];
  let measured = false;
  let quoted = false;
  world.answers = {
    ride_dashboard: () => ({ ...dashboard, quotes: quoted ? [quote] : [] }),
    ride_my_accounts: [],
    ride_my_companions: { companions: [], mandates: [], invites: [] },
    ride_my_rider_invites: [],
    ride_passenger_updates: { external_available: false, forward: false, items: [] },
    ride_search_places: ({ p_search }: { p_search: string }) => places.filter((place) => place.label.toLowerCase().includes(p_search.toLowerCase())),
    ride_route_cases: () => (measured ? [routeCase()] : []),
    ride_prepare_route: { id: 'rota-nova-0001' },
    ride_route_waypoints: null,
    'fn:ride-route-measure': () => {
      measured = true;
      return { verified: true };
    },
    ride_route_detail: { geometry: null, stops: [], instruction: 'Portão azul', meters: 6200, minutes: 21, source: null },
    ride_access_options: { options: [], channel: null },
    ride_class_options: [classOption],
    ride_choose_class: null,
    ride_quote: () => {
      quoted = true;
      return { id: 'cot-1', expires_at: quote.expires_at, total_cents: 3200, legs: quote.legs };
    },
  };
});
afterEach(() => {
  if (originalScroll) Object.defineProperty(Element.prototype, 'scrollIntoView', originalScroll);
  else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

/** Step 1 by the search: "Para onde?" seeds the destination, the origin is searched in its own point. */
async function chooseBothPoints(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByRole('textbox', { name: 'Para onde?' }), '  Mercado  ');
  await user.click(screen.getByRole('button', { name: 'Buscar destino' }));
  const to = await point('Para onde');
  await user.click(await to.findByRole('button', { name: 'Mercado de Ensaio · Jabaquara' }));
  const from = await point('De onde');
  await user.type(from.getByLabelText('Endereço ou ponto de encontro'), 'Praça');
  await user.click(await from.findByRole('button', { name: 'Praça de Ensaio · Saúde' }));
  return { from, to };
}


describe('pedido de corrida em um fluxo só', () => {
  it('só envia a busca à Geoapify após Enter e aproveita a área devolvida para o pedido', async () => {
    const user = userEvent.setup();
    world.answers['fn:ride-geocode'] = { places: [{
      ...destination, label: 'Terminal de ensaio', context: 'São Paulo', area: 'Jabaquara',
      source: 'geoapify', osm_type: 'node', osm_id: 0,
    }] };
    open();
    await user.type(await screen.findByRole('textbox', { name: 'Para onde?' }), 'Terminal{Enter}');
    const to = await point('Para onde');
    const field = to.getByLabelText('Endereço ou ponto de encontro');
    expect(field).toHaveAccessibleDescription(/envia o texto deste campo à Geoapify/);
    await waitFor(() => expect(called('ride_search_places')).toHaveLength(1));
    expect(called('fn:ride-geocode')).toEqual([]);
    await user.click(field);
    await user.keyboard('{Enter}');
    await user.click(await to.findByRole('button', { name: 'Terminal de ensaio · Jabaquara' }));
    expect(called('fn:ride-geocode')).toEqual([['fn:ride-geocode', { q: 'Terminal', provider: 'geoapify' }]]);
    expect(screen.getByText('Jabaquara', { selector: 'strong' }).closest('p')).toHaveTextContent('Região de destino');
    expect(called('ride_prepare_route')).toEqual([]);
  });

  it('retoma os pontos no painel compartilhado e só mede a rota WorkEasy após confirmar a referência e as áreas', async () => {
    const user = userEvent.setup();
    world.answers['fn:ride-geocode'] = { areas: ['Saúde', 'Jabaquara'] };
    open(holdRideDraft({
      origin: { ...origin, context: '' },
      destination: { ...destination, context: '' },
      text: { origin: '', destination: '' }, active: 'destination', instruction: '',
    }));
    const panel = within(await screen.findByRole('region', { name: 'Planejamento de corrida' }));
    await user.type(panel.getByLabelText(/Referência de embarque para a WorkEasy/), 'Portão azul');
    expect(called('fn:ride-geocode')).toEqual([]);
    expect(called('ride_prepare_route')).toEqual([]);
    await user.click(panel.getByRole('button', { name: 'Verificar trajeto na WorkEasy' }));

    const planner = within(await screen.findByRole('region', { name: 'Pedir corrida' }));
    expect(planner.getByText(origin.label, { selector: 'strong' })).toBeVisible();
    expect(planner.getByText(destination.label, { selector: 'strong' })).toBeVisible();
    expect(planner.getByLabelText('Instrução de embarque (opcional)')).toHaveValue('Portão azul');
    expect((await planner.findByText('Saúde', { selector: 'strong' })).closest('p')).toHaveTextContent('Região de embarque');
    expect(planner.getByText('Jabaquara', { selector: 'strong' }).closest('p')).toHaveTextContent('Região de destino');
    expect(called('fn:ride-geocode')).toEqual([['fn:ride-geocode', {
      area_points: [origin, destination].map(({ lat, lng }) => ({ lat, lng })),
    }]]);
    expect(called('ride_search_places')).toEqual([]);
    expect(called('ride_prepare_route')).toEqual([]);
    expect(called('ride_route_waypoints')).toEqual([]);
    expect(called('fn:ride-route-measure')).toEqual([]);

    await user.click(planner.getByRole('button', { name: 'Medir trajeto' }));
    await waitFor(() => expect(called('fn:ride-route-measure')).toEqual([['fn:ride-route-measure', { route_id: 'rota-nova-0001' }]]));
    expect(called('ride_prepare_route')).toEqual([['ride_prepare_route', expect.objectContaining({
      p_origin: origin, p_origin_area: 'Saúde', p_destination: destination, p_destination_area: 'Jabaquara',
    })]]);
    expect(called('ride_route_waypoints')).toEqual([['ride_route_waypoints', {
      p_route: 'rota-nova-0001', p_stops: [], p_instruction: 'Portão azul',
    }]]);
    expect(called('ride_quote')).toEqual([]);
  });

  it('“Para onde?” é um campo de texto: enviar põe o texto na busca do destino da etapa 1 e leva o foco até ela', async () => {
    const user = userEvent.setup();
    open();
    const where = await screen.findByRole('textbox', { name: 'Para onde?' });
    expect(document.getElementById('planejar-corrida')).toHaveAttribute('hidden');
    await user.type(where, '  Mercado  {Enter}');
    expect(document.getElementById('planejar-corrida')).not.toHaveAttribute('hidden');
    expect(await screen.findByRole('heading', { level: 2, name: 'Pedir corrida' })).toBeVisible();
    for (const step of ['1. Trajeto', '2. Quando e como', '3. Preço']) expect(screen.getByRole('heading', { level: 3, name: step })).toBeVisible();
    const search = (await point('Para onde')).getByLabelText('Endereço ou ponto de encontro');
    expect(search).toHaveValue('Mercado');
    await waitFor(() => expect(search).toHaveFocus());
    expect(where).toHaveValue('Mercado');
    // The text is only a search: it is looked up as if typed in the point, and it is not a chosen place
    await waitFor(() => expect(called('ride_search_places')).toEqual([['ride_search_places', { p_search: 'Mercado', p_area: undefined }]]));
    expect((await point('Para onde')).queryByText(/Ponto escolhido/)).toBeNull();
    // A live quote needs the measured route: steps 2 and 3 are named, and wait for step 1
    expect(screen.getByText('Disponível depois de medir ou escolher o trajeto.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Consultar preço' })).toBeNull();
    // Closing the request hides it and keeps what was typed in it
    await user.type((await point('De onde')).getByLabelText('Endereço ou ponto de encontro'), 'Portaria');
    await user.click(screen.getByRole('button', { name: 'Fechar pedido' }));
    expect(document.getElementById('planejar-corrida')).toHaveAttribute('hidden');
    expect(where).toHaveFocus();
    // Sending another text starts the destination search again, with the focus back on it
    await user.clear(where);
    await user.type(where, 'Praça{Enter}');
    const again = (await point('Para onde')).getByLabelText('Endereço ou ponto de encontro');
    expect(again).toHaveValue('Praça');
    await waitFor(() => expect(again).toHaveFocus());
    expect(document.getElementById('planejar-corrida')).not.toHaveAttribute('hidden');
    expect((await point('De onde')).getByLabelText('Endereço ou ponto de encontro')).toHaveValue('Portaria');
  });

  it('mede o trajeto, segue sozinho para a etapa 2 com ele escolhido e cota com as mesmas chamadas, na mesma ordem, dos dois formulários', async () => {
    const user = userEvent.setup();
    open();
    const { from, to } = await chooseBothPoints(user);
    // The chosen places read as their labels; coordinates stay out of sight and the regions came with the places
    for (const group of [from, to]) {
      expect(group.queryByLabelText('Latitude')).toBeNull();
      expect(group.queryByLabelText('Endereço ou ponto de encontro')).toBeNull();
    }
    expect(to.getByText('Mercado de Ensaio', { selector: 'strong' })).toBeVisible();
    expect(screen.getByText('Saúde', { selector: 'strong' }).closest('p')).toHaveTextContent('Região de embarque: Saúde');
    expect(screen.getByText('Jabaquara', { selector: 'strong' }).closest('p')).toHaveTextContent('Região de destino: Jabaquara');
    expect(screen.queryByRole('combobox', { name: /Região/ })).toBeNull();
    expectAccessibleScreen();
    await user.type(screen.getByLabelText('Instrução de embarque (opcional)'), 'Portão azul');
    await user.click(screen.getByRole('button', { name: 'Medir trajeto' }));

    // Step 2 opens by itself with the measured route: nothing to pick from a list of measurements
    expect(await screen.findByText('Praça de Ensaio → Mercado de Ensaio · 6,2 km · 21 min', { selector: 'strong' })).toBeVisible();
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: '2. Quando e como' })).toHaveFocus());
    expect(screen.queryByRole('group', { name: 'De onde' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Alterar trajeto' })).toBeVisible();
    expect(screen.queryByLabelText(/Medição para/)).toBeNull();
    expect(document.body).not.toHaveTextContent('rota-nova');
    await user.click(await screen.findByRole('radio', { name: /Econômica/ }));
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: 'Consultar preço' }));

    // The new quote takes the focus and the view, and it is announced
    const card = await screen.findByRole('article');
    await waitFor(() => expect(card).toHaveFocus());
    expect(card).toHaveAttribute('id', 'cotacao-cot-1');
    expect(card).toHaveTextContent(/Proposta de transporte · R\$\s32,00/);
    expect(scrolled).toHaveBeenCalledWith('cotacao-cot-1');
    expect(screen.getByText('Cotação registrada. Confira os trechos e os pagadores abaixo.')).toHaveAttribute('role', 'status');
    expect(document.getElementById('planejar-corrida')).toHaveAttribute('hidden');
    expect(screen.getByRole('textbox', { name: 'Para onde?' })).toHaveValue('');
    expectAccessibleScreen();

    // What reached the server: route, waypoints, measurement, class, quote. Nothing else writes.
    const writes = ['ride_prepare_route', 'ride_route_waypoints', 'fn:ride-route-measure', 'ride_choose_class', 'ride_quote'];
    expect(world.calls.filter(([name]) => writes.includes(name))).toEqual([
      ['ride_prepare_route', {
        p_key: expect.any(String), p_booking: null, p_origin_area: 'Saúde', p_destination_area: 'Jabaquara',
        p_origin: origin, p_destination: destination, p_service_endpoint: null,
      }],
      ['ride_route_waypoints', { p_route: 'rota-nova-0001', p_stops: [], p_instruction: 'Portão azul' }],
      ['fn:ride-route-measure', { route_id: 'rota-nova-0001' }],
      ['ride_choose_class', { p_route: 'rota-nova-0001', p_code: 'economica', p_departure: null }],
      ['ride_quote', {
        p_key: expect.any(String), p_booking: null, p_scheduled_at: null,
        p_legs: [{ origin: 'Saúde', destination: 'Jabaquara', payer: 'passenger', route_id: 'rota-nova-0001' }],
      }],
    ]);
    // The reads that follow a chosen route are the ones the old select started. The assistance options
    // come from a lazy panel, so on a busy machine their read can land after the quote: wait for it.
    await waitFor(() => expect(called('ride_access_options')).not.toHaveLength(0));
    expect(called('ride_access_options')[0][1]).toEqual({ p_route: 'rota-nova-0001', p_departure: null });
    expect(called('ride_class_options')[0][1]).toEqual({ p_route: 'rota-nova-0001', p_departure: null });
    const order = world.calls.map(([name]) => name);
    expect(order.indexOf('fn:ride-route-measure')).toBeLessThan(order.indexOf('ride_class_options'));
    expect(order.indexOf('ride_choose_class')).toBeLessThan(order.indexOf('ride_quote'));
  });

  it('sem região vinda do lugar, pede a região depois do ponto; as coordenadas ficam atrás de “Informar coordenadas”', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Buscar destino' }));
    const to = await point('Para onde');
    const from = await point('De onde');
    for (const [group, label, lat, lng] of [[from, 'Portaria de ensaio', '-23.61', '-46.63'], [to, 'Galpão de ensaio', '-23.65', '-46.64']] as const) {
      await user.type(group.getByLabelText('Endereço ou ponto de encontro'), label);
      expect(group.queryByLabelText('Latitude')).toBeNull();
      await user.click(group.getByRole('button', { name: 'Informar coordenadas' }));
      await user.type(group.getByLabelText('Latitude'), lat);
      await user.type(group.getByLabelText('Longitude'), lng);
    }
    expect(screen.getAllByText('A região não veio com o ponto escolhido. Selecione a região deste ponto.')).toHaveLength(2);
    expectAccessibleScreen();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Região de embarque' }), 'Saúde');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Região de destino' }), 'Jabaquara');
    await user.click(screen.getByRole('button', { name: 'Medir trajeto' }));
    await waitFor(() => expect(called('ride_prepare_route')).toHaveLength(1));
    expect(called('ride_prepare_route')[0][1]).toMatchObject({
      p_origin_area: 'Saúde', p_destination_area: 'Jabaquara',
      p_origin: { label: 'Portaria de ensaio', lat: -23.61, lng: -46.63 },
      p_destination: { label: 'Galpão de ensaio', lat: -23.65, lng: -46.64 },
    });
    // No stop and no instruction: the waypoints call is not made, as before
    expect(called('ride_route_waypoints')).toEqual([]);
  });

  it('a região que veio do lugar pode ser alterada, e some quando o ponto muda de outro jeito', async () => {
    const user = userEvent.setup();
    open();
    const { from } = await chooseBothPoints(user);
    await user.click(screen.getByRole('button', { name: 'Alterar região de destino' }));
    expect(screen.getByRole('combobox', { name: 'Região de destino' })).toHaveValue('Jabaquara');
    // The button gave way to the select: the focus follows to it
    expect(screen.getByRole('combobox', { name: 'Região de destino' })).toHaveFocus();
    await user.click(from.getByRole('button', { name: 'Trocar o ponto De onde' }));
    expect(screen.getByRole('combobox', { name: 'Região de embarque' })).toHaveValue('');
  });

  it('medição que fica para depois: diz isso, mantém o trajeto na etapa 1 e não abre a cotação', async () => {
    const user = userEvent.setup();
    world.answers['fn:ride-route-measure'] = new Error('router_unavailable');
    world.answers.ride_route_cases = () => (called('ride_prepare_route').length ? [routeCase({ status: 'awaiting_review', can_quote: false, meters: null, minutes: null, valid_until: null })] : []);
    open();
    await chooseBothPoints(user);
    await user.click(screen.getByRole('button', { name: 'Medir trajeto' }));
    expect(await screen.findByText('Pontos registrados. A operação pode medir este percurso enquanto o roteador está indisponível.')).toHaveAttribute('role', 'status');
    expect(await screen.findByRole('heading', { level: 4, name: 'Saúde → Jabaquara · Aguardando medição' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Calcular rota por vias' })).toBeVisible();
    expect(screen.getByText('Disponível depois de medir ou escolher o trajeto.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Consultar preço' })).toBeNull();
    expect(called('ride_quote')).toEqual([]);
    // Measured later from the pending case, the request goes on with it
    world.answers['fn:ride-route-measure'] = { verified: true };
    world.answers.ride_route_cases = [routeCase()];
    await user.click(screen.getByRole('button', { name: 'Calcular rota por vias' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: '2. Quando e como' })).toHaveFocus());
    expect(screen.getByRole('button', { name: 'Consultar preço' })).toBeVisible();
  });

  it('reusa um trajeto já medido por uma lista com os pontos, a distância e os minutos, sem o identificador', async () => {
    const user = userEvent.setup();
    world.answers.ride_route_cases = [earlier];
    open();
    await user.click(await screen.findByRole('button', { name: 'Buscar destino' }));
    const reuse = await screen.findByRole('button', { name: 'Usar um trajeto já medido' });
    expect(reuse).toHaveAttribute('aria-expanded', 'false');
    await user.click(reuse);
    const list = screen.getByRole('list', { name: 'Trajetos já medidos' });
    expect(list).not.toHaveTextContent(/9f3c2a17|rota-antiga/);
    await user.click(within(list).getByRole('button', { name: 'Rua de Ensaio, 10 → Terminal de Ensaio · 4 km · 12 min' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: '2. Quando e como' })).toHaveFocus());
    await user.click(await screen.findByRole('radio', { name: /Econômica/ }));
    await user.click(screen.getByRole('button', { name: 'Consultar preço' }));
    await waitFor(() => expect(called('ride_quote')).toHaveLength(1));
    expect(called('ride_quote')[0][1]).toMatchObject({ p_legs: [{ origin: 'Saúde', destination: 'Jabaquara', payer: 'passenger', route_id: earlier.id }] });
    expect(called('ride_prepare_route')).toEqual([]);
  });

  it('trajeto medido com outro já escolhido: não troca a ida sozinho, mantém a etapa 2 e serve ao retorno', async () => {
    const user = userEvent.setup();
    const back = routeCase({ id: 'rota-volta-0002', origin_area: 'Jabaquara', destination_area: 'Saúde', origin: destination, destination: origin, meters: 6300, minutes: 22 });
    const done = new Set<string>();
    world.answers.ride_prepare_route = () => ({ id: called('ride_prepare_route').length === 1 ? 'rota-nova-0001' : 'rota-volta-0002' });
    world.answers['fn:ride-route-measure'] = ({ route_id }: { route_id: string }) => {
      done.add(route_id);
      return { verified: true };
    };
    world.answers.ride_route_cases = () => [routeCase(), back].filter((route) => done.has(route.id));
    open();
    await chooseBothPoints(user);
    await user.click(screen.getByRole('button', { name: 'Medir trajeto' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: '2. Quando e como' })).toHaveFocus());
    await user.selectOptions(screen.getByRole('combobox', { name: 'Saída' }), 'scheduled');
    await user.click(screen.getByRole('checkbox', { name: 'Incluir retorno ou continuação' }));
    expect(screen.getByText(/use “Alterar trajeto” na etapa 1 e mantenha o trajeto escolhido/)).toBeVisible();

    // The return is measured in step 1; "Alterar trajeto" takes the focus to the step it opens
    await user.click(screen.getByRole('button', { name: 'Alterar trajeto' }));
    expect(screen.getByRole('heading', { level: 3, name: '1. Trajeto' })).toHaveFocus();
    const from = await point('De onde');
    await user.type(from.getByLabelText('Endereço ou ponto de encontro'), 'Mercado');
    await user.click(await from.findByRole('button', { name: 'Mercado de Ensaio · Jabaquara' }));
    const to = await point('Para onde');
    await user.type(to.getByLabelText('Endereço ou ponto de encontro'), 'Praça');
    await user.click(await to.findByRole('button', { name: 'Praça de Ensaio · Saúde' }));
    await user.click(screen.getByRole('button', { name: 'Medir trajeto' }));

    // The new measurement is offered, never taken: the first leg and what was filled in step 2 stay
    const offer = await screen.findByText(/Novo trajeto medido:/);
    expect(offer).toHaveAttribute('role', 'status');
    expect(offer).toHaveTextContent('Mercado de Ensaio → Praça de Ensaio · 6,3 km · 22 min');
    expect(screen.getByText(/Trajeto escolhido:/)).toHaveTextContent('Praça de Ensaio → Mercado de Ensaio · 6,2 km · 21 min');
    expect(screen.getByRole('combobox', { name: 'Saída' })).toHaveValue('scheduled');
    expect(screen.getByRole('checkbox', { name: 'Incluir retorno ou continuação' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Manter o trajeto escolhido' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: '2. Quando e como' })).toHaveFocus());
    expect(screen.queryByText(/Novo trajeto medido:/)).toBeNull();

    // It is there for the return; picking it gives the focus back to the button that opened the list
    const reuse = screen.getByRole('button', { name: 'Usar um trajeto já medido no próximo trecho' });
    await user.click(reuse);
    await user.click(within(screen.getByRole('list', { name: 'Trajeto do próximo trecho' })).getByRole('button', { name: 'Mercado de Ensaio → Praça de Ensaio · 6,3 km · 22 min' }));
    expect(reuse).toHaveFocus();
    await waitFor(() => expect(screen.getAllByRole('radio', { name: /Econômica/ })).toHaveLength(2));
    for (const choice of screen.getAllByRole('radio', { name: /Econômica/ })) await user.click(choice);
    const local = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 16);
    fireEvent.change(screen.getByLabelText('Data e hora da ida (São Paulo)'), { target: { value: local(2) } });
    fireEvent.change(screen.getByLabelText('Data e hora do próximo trecho (São Paulo)'), { target: { value: local(3) } });
    await user.click(screen.getByRole('button', { name: 'Consultar preço' }));
    await waitFor(() => expect(called('ride_quote')).toHaveLength(1));
    expect(called('ride_quote')[0][1]).toMatchObject({
      p_legs: [
        { origin: 'Saúde', destination: 'Jabaquara', route_id: 'rota-nova-0001' },
        { origin: 'Jabaquara', destination: 'Saúde', route_id: 'rota-volta-0002' },
      ],
    });
  });

  it('trajeto medido com outro já escolhido: “Usar o novo trajeto neste pedido” troca a ida e mantém a etapa 2', async () => {
    const user = userEvent.setup();
    const other = routeCase({ id: 'rota-outra-0003', meters: 7000, minutes: 25 });
    world.answers.ride_route_cases = () => (called('fn:ride-route-measure').length ? [earlier, other] : [earlier]);
    world.answers.ride_prepare_route = { id: 'rota-outra-0003' };
    open();
    await user.click(await screen.findByRole('button', { name: 'Buscar destino' }));
    await user.click(await screen.findByRole('button', { name: 'Usar um trajeto já medido' }));
    await user.click(screen.getByRole('button', { name: 'Rua de Ensaio, 10 → Terminal de Ensaio · 4 km · 12 min' }));
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Saída' }), 'scheduled');
    await user.click(screen.getByRole('button', { name: 'Alterar trajeto' }));
    const to = await point('Para onde');
    await user.type(to.getByLabelText('Endereço ou ponto de encontro'), 'Mercado');
    await user.click(await to.findByRole('button', { name: 'Mercado de Ensaio · Jabaquara' }));
    const from = await point('De onde');
    await user.type(from.getByLabelText('Endereço ou ponto de encontro'), 'Praça');
    await user.click(await from.findByRole('button', { name: 'Praça de Ensaio · Saúde' }));
    await user.click(screen.getByRole('button', { name: 'Medir trajeto' }));
    await user.click(await screen.findByRole('button', { name: 'Usar o novo trajeto neste pedido' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: '2. Quando e como' })).toHaveFocus());
    expect(screen.getByText(/Trajeto escolhido:/)).toHaveTextContent('Praça de Ensaio → Mercado de Ensaio · 7 km · 25 min');
    expect(screen.getByRole('combobox', { name: 'Saída' })).toHaveValue('scheduled');
  });

  it('o formulário da etapa 2 fica montado enquanto o trajeto escolhido sai da lista e volta', async () => {
    const user = userEvent.setup();
    world.answers.ride_route_cases = [earlier];
    const props = { requiresRoute: true, areas: dashboard.areas, bookingId: null, routesLoading: false, onRoutesChange: () => {}, onQuoted: () => {} };
    const view = render(<RideRequestFlow {...props} routes={[earlier]} />);
    await user.click(await screen.findByRole('button', { name: 'Usar um trajeto já medido' }));
    await user.click(screen.getByRole('button', { name: 'Rua de Ensaio, 10 → Terminal de Ensaio · 4 km · 12 min' }));
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Saída' }), 'scheduled');
    view.rerender(<RideRequestFlow {...props} routes={[]} />);
    expect(screen.getByText('Disponível depois de medir ou escolher o trajeto.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Consultar preço' })).toBeNull();
    view.rerender(<RideRequestFlow {...props} routes={[earlier]} />);
    expect(screen.getByRole('button', { name: 'Consultar preço' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Saída' })).toHaveValue('scheduled');
  });

  it('pedido fechado e reaberto com o mesmo texto ou sem texto: o destino escolhido e a região continuam', async () => {
    const user = userEvent.setup();
    open();
    const where = await screen.findByRole('textbox', { name: 'Para onde?' });
    await user.type(where, 'Mercado{Enter}');
    await user.click(await (await point('Para onde')).findByRole('button', { name: 'Mercado de Ensaio · Jabaquara' }));
    for (const clear of [false, true]) {
      await user.click(screen.getByRole('button', { name: 'Fechar pedido' }));
      expect(document.getElementById('planejar-corrida')).toHaveAttribute('hidden');
      if (clear) await user.clear(where);
      await user.click(screen.getByRole('button', { name: 'Buscar destino' }));
      expect(document.getElementById('planejar-corrida')).not.toHaveAttribute('hidden');
      expect((await point('Para onde')).getByText('Mercado de Ensaio', { selector: 'strong' })).toBeVisible();
      expect(screen.getByText('Jabaquara', { selector: 'strong' }).closest('p')).toHaveTextContent('Região de destino: Jabaquara');
    }
  });

  it('ponto vindo da posição do aparelho, sem texto: o rótulo enviado é “Embarque”, não a legenda do campo', async () => {
    const user = userEvent.setup();
    const geolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: -23.61, longitude: -46.63 } }) },
    });
    try {
      open();
      await user.type(await screen.findByRole('textbox', { name: 'Para onde?' }), 'Mercado{Enter}');
      await user.click(await (await point('Para onde')).findByRole('button', { name: 'Mercado de Ensaio · Jabaquara' }));
      await user.click((await point('De onde')).getByRole('button', { name: 'Usar minha posição neste ponto' }));
      await user.selectOptions(screen.getByRole('combobox', { name: 'Região de embarque' }), 'Saúde');
      await user.click(screen.getByRole('button', { name: 'Medir trajeto' }));
      await waitFor(() => expect(called('ride_prepare_route')).toHaveLength(1));
      expect(called('ride_prepare_route')[0][1]).toMatchObject({ p_origin: { label: 'Embarque', lat: -23.61, lng: -46.63 }, p_destination: destination });
    } finally {
      if (geolocation) Object.defineProperty(navigator, 'geolocation', geolocation);
      else Reflect.deleteProperty(navigator, 'geolocation');
    }
  });

  it('trajeto medido que já não pode ser cotado continua legível na etapa 1; os da lista não se repetem', async () => {
    const user = userEvent.setup();
    world.answers.ride_route_cases = [earlier, routeCase({ id: 'rota-usada-0004', can_quote: false })];
    open();
    await user.click(await screen.findByRole('button', { name: 'Buscar destino' }));
    const used = (await screen.findByRole('heading', { level: 4, name: 'Saúde → Jabaquara · Medido' })).closest('article')!;
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(1);
    expect(within(used).getByText(/Praça de Ensaio/)).toBeVisible();
    expect(await within(used).findByText('Instrução de embarque: Portão azul')).toBeVisible();
    expect(within(used).getByText('6200 m · 21 min')).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Usar um trajeto já medido' }));
    expect(within(screen.getByRole('list', { name: 'Trajetos já medidos' })).getAllByRole('button')).toHaveLength(1);
  });

  it('escolher na lista de trajetos medidos devolve o foco ao botão que abriu a lista', async () => {
    const user = userEvent.setup();
    const picked = vi.fn();
    render(<MeasuredRoutePicker routes={[earlier]} value={earlier.id} onChange={picked} label="Trajeto da ida" />);
    const toggle = screen.getByRole('button', { name: 'Usar um trajeto já medido' });
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Cotar sem trajeto medido' }));
    expect(picked).toHaveBeenCalledWith('');
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('leitura que falha depois da cotação: uma atualização posterior não tira o foco de onde a pessoa está', async () => {
    const user = userEvent.setup();
    let fail = false;
    let quoted = false;
    world.answers.ride_dashboard = () => {
      if (fail) throw new Error('offline');
      return { ...dashboard, quotes: quoted ? [quote] : [] };
    };
    world.answers.ride_route_cases = [earlier];
    world.answers.ride_quote = () => {
      quoted = fail = true;
      return { id: 'cot-1', expires_at: quote.expires_at, total_cents: 3200, legs: quote.legs };
    };
    open();
    await user.click(await screen.findByRole('button', { name: 'Buscar destino' }));
    await user.click(await screen.findByRole('button', { name: 'Usar um trajeto já medido' }));
    await user.click(screen.getByRole('button', { name: 'Rua de Ensaio, 10 → Terminal de Ensaio · 4 km · 12 min' }));
    await user.click(await screen.findByRole('radio', { name: /Econômica/ }));
    await user.click(screen.getByRole('button', { name: 'Consultar preço' }));
    await screen.findByRole('alert');
    const where = screen.getByRole('textbox', { name: 'Para onde?' });
    await user.type(where, 'Pra');
    fail = false;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const card = await screen.findByRole('article');
    expect(card).toHaveAttribute('id', 'cotacao-cot-1');
    expect(where).toHaveFocus();
    expect(scrolled).not.toHaveBeenCalled();
  });
});
