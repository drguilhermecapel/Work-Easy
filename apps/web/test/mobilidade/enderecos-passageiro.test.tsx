import { useState } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RidePointInput } from '../../components/mobility/RidePointInput';
import { forgetRidePlace, listMyRidePlaces, searchRidePlaces, searchWorldPlaces } from '../../services/rideLocalMap';
import type { Draft } from '../../services/rideRoutes';

vi.mock('../../services/rideLocalMap', () => ({
  searchRidePlaces: vi.fn(),
  searchWorldPlaces: vi.fn(async () => []),
  listMyRidePlaces: vi.fn(),
  forgetRidePlace: vi.fn(),
  storeRidePlace: vi.fn(),
}));
vi.mock('../../components/mobility/RideCityMap', () => ({
  default: ({ onPick }: { onPick: (p: { lat: number; lng: number }) => void }) => (
    <button type="button" onClick={() => onPick({ lat: -23.619, lng: -46.636 })}>
      Confirmar ponto central
    </button>
  ),
}));

function PointForm() {
  const [draft, setDraft] = useState<Draft>({ label: '', lat: '', lng: '' });
  return <RidePointInput name="Embarque" area="Saúde" value={draft} set={setDraft} />;
}

const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>();
const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
const gps = () => screen.getByRole('button', { name: 'Usar minha posição neste ponto' });
// Typed coordinates are the fallback path: the fields stay closed until the person asks for them.
const manual = () => screen.getByRole('button', { name: 'Informar coordenadas' });

async function reportPosition(request: number, latitude: number, longitude: number) {
  const [success] = getCurrentPosition.mock.calls[request];
  await act(async () => success({ coords: { latitude, longitude } } as GeolocationPosition));
}

async function failPosition(request: number, code = 1) {
  const [, failure] = getCurrentPosition.mock.calls[request];
  await act(async () => failure?.({ code } as GeolocationPositionError));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(searchRidePlaces).mockResolvedValue([]);
  vi.mocked(searchWorldPlaces).mockResolvedValue([]);
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
});
afterEach(() => {
  if (originalGeolocation) Object.defineProperty(navigator, 'geolocation', originalGeolocation);
  else Reflect.deleteProperty(navigator, 'geolocation');
});

it('distingue estabelecimentos homônimos e exige nova confirmação do pino após editar o endereço selecionado', async () => {
  const user = userEvent.setup();
  vi.mocked(searchRidePlaces).mockResolvedValue([
    { label: 'Mercado', area: 'Saúde', kind: 'place', osm_type: 'node', osm_id: 1, lat: -23.62, lng: -46.63 },
    { label: 'Mercado', area: 'Saúde', kind: 'place', osm_type: 'node', osm_id: 2, lat: -23.61, lng: -46.63 },
  ]);
  render(<PointForm />);
  const address = screen.getByLabelText('Endereço ou ponto de encontro');
  await user.type(address, 'Mercado');
  // Suggestions read as place and region; homonyms are told apart by their order, never by coordinates.
  const second = await screen.findByRole('button', { name: 'Mercado · Saúde · opção 2 de 2' });
  expect(screen.getByRole('button', { name: 'Mercado · Saúde · opção 1 de 2' })).toBeVisible();
  expect(screen.getByRole('list', { name: 'Sugestões de Embarque' })).not.toHaveTextContent(/-?\d+\.\d{3}/);
  expect(screen.getByRole('list', { name: 'Sugestões de Embarque' })).toHaveTextContent('confira o pino em “Ajustar pino no mapa”');
  await user.click(second);
  // The chosen place reads as its label, with no search field and no coordinates in sight.
  expect(screen.getByText('Mercado', { selector: 'strong' })).toBeVisible();
  expect(screen.queryByLabelText('Endereço ou ponto de encontro')).toBeNull();
  expect(screen.queryByLabelText('Latitude')).toBeNull();
  expect(manual()).toHaveAttribute('aria-expanded', 'false');
  await user.click(manual());
  expect(manual()).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.61);
  // Changing the place starts a new search: the coordinates of the old one do not stay behind.
  await user.click(screen.getByRole('button', { name: 'Trocar o ponto Embarque' }));
  const again = screen.getByLabelText('Endereço ou ponto de encontro');
  expect(again).toHaveFocus();
  expect(again).toHaveValue('');
  expect(screen.getByLabelText('Latitude')).toHaveValue(null);
  await user.type(again, 'Mercado entrada norte');
  expect(screen.getByLabelText('Latitude')).toHaveValue(null);
});

it('junta ao catálogo, depois do clique, só os endereços da Geoapify que caem na área atendida e sem nome repetido', async () => {
  const user = userEvent.setup();
  const world = (label: string, area: string | null, osm_id: number) => ({ label, context: 'São Paulo, Brasil', lat: -23.62, lng: -46.63, osm_type: 'way', osm_id, area });
  vi.mocked(searchRidePlaces).mockResolvedValue([
    { label: 'Mercado', area: 'Saúde', kind: 'place', osm_type: 'node', osm_id: 1, lat: -23.62, lng: -46.63 },
  ]);
  vi.mocked(searchWorldPlaces).mockResolvedValue([
    world('Mercado', 'Saúde', 9),
    world('Rua Loefgren, 100', 'Saúde', 10),
    world('Rua Augusta, 200', 'Consolação', 11),
    world('Rue de Rivoli', null, 12),
  ]);
  render(<PointForm />);
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), 'Rua');
  await user.click(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' }));
  // The address of the served area joins the catalog; the repeated name, the other area and the place
  // outside every area stay out, because this network cannot quote them.
  expect(await screen.findByRole('button', { name: /^Rua Loefgren, 100 · Saúde/ })).toBeVisible();
  const list = screen.getByRole('list', { name: 'Sugestões de Embarque' });
  expect(list.querySelectorAll('button')).toHaveLength(2);
  expect(list).not.toHaveTextContent('Rua Augusta');
  expect(list).not.toHaveTextContent('Rivoli');
});

it('identifica estimativas da Geoapify e distingue locais sem identificador OSM', async () => {
  const user = userEvent.setup();
  const place = {
    source: 'geoapify' as const, context: 'São Paulo', area: 'Saúde', osm_id: 0,
    osm_type: 'node', lat: -23.61, lng: -46.63,
  };
  vi.mocked(searchWorldPlaces).mockResolvedValue([
    { ...place, label: 'Mercado Norte', approximate: true },
    { ...place, label: 'Mercado Sul', lat: -23.618, approximate: false },
  ]);
  render(<PointForm />);
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), 'Mercado{Enter}');
  const approx = await screen.findByRole('button', { name: 'Mercado Norte · Saúde · Localização aproximada' });
  expect(screen.getByRole('button', { name: 'Mercado Sul · Saúde' })).toBeVisible();
  await user.click(approx);
  expect(screen.getByRole('status')).toHaveTextContent('Localização aproximada. Confira o ponto no mapa');
  expect(screen.getByRole('link', { name: 'Powered by Geoapify' })).toHaveAttribute('href', 'https://www.geoapify.com/');
  expect(screen.getByRole('link', { name: /Colaboradores do OpenStreetMap/ })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
});

it('sem ponto escolhido, o campo pede uma sugestão ou o mapa e o formulário não é enviado', async () => {
  const user = userEvent.setup();
  const sent = vi.fn();
  render(<form onSubmit={(event) => { event.preventDefault(); sent(); }}><PointForm /><button>Enviar</button></form>);
  const address = screen.getByLabelText<HTMLInputElement>('Endereço ou ponto de encontro');
  await user.type(address, 'Rua sem ponto');
  expect(address.validationMessage).toBe('Escolha uma sugestão ou marque o ponto no mapa.');
  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(sent).not.toHaveBeenCalled();
  expect(screen.getByRole('status')).toHaveTextContent('Escolha uma sugestão ou marque o ponto no mapa.');
  // The manual path: typed coordinates make the point valid without a suggestion or the map.
  await user.click(manual());
  await user.type(screen.getByLabelText('Latitude'), '-23.6');
  await user.type(screen.getByLabelText('Longitude'), '-46.6');
  expect(address.validationMessage).toBe('');
  expect(screen.getByText('Rua sem ponto', { selector: 'strong' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(sent).toHaveBeenCalledTimes(1);
});
it('permite marcar o ponto por teclado após recusa do GPS e limpa o pino ao alterar o endereço', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(gps());
  await failPosition(0);
  expect(screen.getByText(/Libere a localização nas configurações/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ajustar pino no mapa' }));
  (await screen.findByRole('button', { name: 'Confirmar ponto central' })).focus();
  await user.keyboard('{Enter}');
  await user.click(manual());
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.619);
  expect(screen.getByLabelText('Longitude')).toHaveValue(-46.636);
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), ' lateral');
  expect(screen.getByLabelText('Latitude')).toHaveValue(null);
  expect(screen.getByLabelText('Longitude')).toHaveValue(null);
  expect(screen.queryByText(/Ponto escolhido/)).toBeNull();
});

it('preserva o pino e o endereço digitado se o GPS responder depois da confirmação', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), 'Embarque lateral');
  await user.click(gps());
  await user.click(screen.getByRole('button', { name: 'Ajustar pino no mapa' }));
  await user.click(await screen.findByRole('button', { name: 'Confirmar ponto central' }));
  await reportPosition(0, -23.68, -46.64);
  expect(screen.getByLabelText('Endereço ou ponto de encontro')).toHaveValue('Embarque lateral');
  await user.click(manual());
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.619);
  expect(screen.getByLabelText('Longitude')).toHaveValue(-46.636);
  expect(screen.queryByText(/posição preenchida/i)).not.toBeInTheDocument();
});

it.each([
  [2, 'Não foi possível descobrir a localização'],
  [3, 'A localização demorou para responder'],
] as const)('distingue a falha de GPS %i e oferece alternativa', async (code, message) => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(gps());
  await failPosition(0, code);
  expect(screen.getByRole('status')).toHaveTextContent(message);
  expect(screen.getByRole('status')).toHaveTextContent('digitar o endereço ou usar o mapa');
  expect(searchWorldPlaces).not.toHaveBeenCalled();
});

it('Enter busca o endereço sem enviar o formulário e só depois de três caracteres', async () => {
  const user = userEvent.setup();
  const sent = vi.fn();
  render(<form onSubmit={(event) => { event.preventDefault(); sent(); }}><PointForm /><button>Enviar</button></form>);
  const field = screen.getByLabelText('Endereço ou ponto de encontro');
  await user.type(field, 'Ru{Enter}');
  expect(searchWorldPlaces).not.toHaveBeenCalled();
  expect(screen.getByRole('status')).toHaveTextContent('Digite pelo menos 3 caracteres');
  await user.type(field, 'a A{Enter}');
  expect(searchWorldPlaces).toHaveBeenCalledExactlyOnceWith('Rua A');
  expect(sent).not.toHaveBeenCalled();
  expect(field).toHaveAttribute('maxlength', '120');
});

it('a edição depois do GPS exige um novo ponto e as coordenadas manuais dispensam endereço', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(gps());
  await reportPosition(0, -23.68, -46.64);
  const field = screen.getByLabelText<HTMLInputElement>('Endereço ou ponto de encontro');
  expect(field.checkValidity()).toBe(true);
  await user.clear(field);
  expect(field.validationMessage).toContain('Escolha uma sugestão');
  await user.click(manual());
  expect(screen.getByLabelText('Latitude')).toHaveValue(null);
  expect(screen.getByLabelText('Longitude')).toHaveValue(null);
  await user.type(screen.getByLabelText('Latitude'), '-23.619');
  await user.type(screen.getByLabelText('Longitude'), '-46.636');
  expect(field).toHaveValue('Embarque');
  expect(field.checkValidity()).toBe(true);
  expect(searchWorldPlaces).not.toHaveBeenCalled();
});

it('preserva o favorito escolhido e permite excluir o favorito e limpar as coordenadas durante a espera', async () => {
  const user = userEvent.setup();
  vi.mocked(listMyRidePlaces).mockResolvedValueOnce([
    { id: 'local', kind: 'favorite', point: { label: 'Entrada norte', lat: -23.5, lng: -46.6 } },
  ]).mockResolvedValue([]);
  vi.mocked(forgetRidePlace).mockResolvedValue(undefined);
  render(<PointForm />);
  await user.click(gps());
  await user.click(screen.getByRole('button', { name: 'Favoritos e recentes' }));
  await user.click(await screen.findByRole('button', { name: 'Entrada norte' }));
  await reportPosition(0, -23.68, -46.64);
  expect(screen.getByText('Entrada norte', { selector: 'strong' })).toBeVisible();
  await user.click(manual());
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.5);
  await user.click(gps());
  await user.click(screen.getByRole('button', { name: 'Excluir' }));
  await failPosition(1);
  expect(screen.queryByText(/posição indisponível/i)).not.toBeInTheDocument();
  await user.click(gps());
  await user.clear(screen.getByLabelText('Latitude'));
  await reportPosition(2, -23.68, -46.64);
  expect(screen.getByLabelText('Latitude')).toHaveValue(null);
});

it('aplica apenas a consulta de GPS mais recente e ignora um erro antigo', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(gps());
  await user.click(gps());
  await user.click(gps());
  await reportPosition(2, -23.7, -46.8);
  await reportPosition(0, -23.5, -46.6);
  await failPosition(1);
  await user.click(manual());
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.7);
  expect(screen.getByLabelText('Longitude')).toHaveValue(-46.8);
  expect(screen.getByRole('status')).toHaveTextContent(/posição preenchida/i);
});

it('descarta uma consulta de outra área e uma resposta depois de sair da tela', async () => {
  const user = userEvent.setup();
  const set = vi.fn();
  const draft = { label: '', lat: '', lng: '' };
  const view = render(<RidePointInput name="Embarque" area="Saúde" value={draft} set={set} />);
  await user.click(gps());
  view.rerender(<RidePointInput name="Embarque" area="Sé" value={draft} set={set} />);
  await reportPosition(0, -23.5, -46.6);
  await user.click(gps());
  view.unmount();
  await reportPosition(1, -23.5, -46.6);
  expect(set).not.toHaveBeenCalled();
});

it('consulta o catálogo ao digitar e só consulta a Geoapify depois do aviso e do clique', async () => {
  const user = userEvent.setup();
  vi.mocked(searchWorldPlaces).mockResolvedValue([
    { label: 'Mercado externo', context: 'São Paulo', lat: -23.6, lng: -46.6, osm_type: 'node', osm_id: 10, area: 'Saúde' },
    { label: 'Fora da região', context: 'Paris', lat: 48.85, lng: 2.29, osm_type: 'node', osm_id: 11, area: null },
  ]);
  render(<PointForm />);
  const address = screen.getByLabelText('Endereço ou ponto de encontro');
  expect(address).toHaveAccessibleDescription(/Usar o botão de busca ou pressionar Enter envia o texto deste campo à Geoapify/);
  await user.type(address, 'Mercado');
  await waitFor(() => expect(searchRidePlaces).toHaveBeenCalledWith('Mercado', 'Saúde'));
  expect(searchWorldPlaces).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' }));
  expect(await screen.findByRole('button', { name: 'Mercado externo · Saúde' })).toBeVisible();
  expect(searchWorldPlaces).toHaveBeenCalledExactlyOnceWith('Mercado');
  expect(screen.queryByText('Fora da região')).not.toBeInTheDocument();
  await user.type(address, ' novo');
  await waitFor(() => expect(searchRidePlaces).toHaveBeenCalledWith('Mercado novo', 'Saúde'));
  expect(searchWorldPlaces).toHaveBeenCalledTimes(1);
});

it('não envia o rótulo inicial à Geoapify e mantém o GPS sem consulta externa', async () => {
  const user = userEvent.setup();
  const set = vi.fn();
  render(<RidePointInput name="Embarque" value={{ label: 'Local inicial', lat: '', lng: '' }} set={set} searchInitialLabel />);
  await waitFor(() => expect(searchRidePlaces).toHaveBeenCalledWith('Local inicial', undefined));
  expect(searchWorldPlaces).not.toHaveBeenCalled();
  await user.click(gps());
  await reportPosition(0, -23.68, -46.64);
  expect(set).toHaveBeenCalledWith({ label: 'Local inicial', lat: '-23.68', lng: '-46.64' });
  expect(searchWorldPlaces).not.toHaveBeenCalled();
});

it('mostra o catálogo enquanto aguarda a Geoapify e impede consultas repetidas durante a espera', async () => {
  let finishLocal!: (rows: Awaited<ReturnType<typeof searchRidePlaces>>) => void;
  let finishWorld!: (rows: Awaited<ReturnType<typeof searchWorldPlaces>>) => void;
  vi.mocked(searchRidePlaces).mockReturnValue(new Promise((resolve) => { finishLocal = resolve; }));
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise((resolve) => { finishWorld = resolve; }));
  const user = userEvent.setup();
  render(<PointForm />);
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), 'Mercado');
  await waitFor(() => expect(searchRidePlaces).toHaveBeenCalled());
  const lookup = screen.getByRole('button', { name: 'Buscar endereço com Geoapify' });
  await user.click(lookup);
  expect(lookup).toBeDisabled();
  expect(lookup).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('Buscando endereços…');
  await act(async () => finishLocal([{ label: 'Mercado local', area: 'Saúde', kind: 'place', osm_type: 'node', osm_id: 15, lat: -23.62, lng: -46.63 }]));
  expect(screen.getByRole('button', { name: 'Mercado local · Saúde' })).toBeVisible();
  await user.click(lookup);
  expect(searchWorldPlaces).toHaveBeenCalledTimes(1);
  await act(async () => finishWorld([{ label: 'Mercado externo', context: '', area: 'Saúde', osm_type: 'node', osm_id: 16, lat: -23.61, lng: -46.63 }]));
  expect(lookup).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Mercado local · Saúde' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Mercado externo · Saúde' })).toBeVisible();
  expect(screen.queryByText('Buscando endereços…')).not.toBeInTheDocument();
});

it('uma busca explícita invalida o GPS anterior e descarta resultados após editar o campo', async () => {
  let finish!: (rows: Awaited<ReturnType<typeof searchWorldPlaces>>) => void;
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const user = userEvent.setup();
  render(<PointForm />);
  const address = screen.getByLabelText('Endereço ou ponto de encontro');
  await user.type(address, 'Mercado');
  await user.click(gps());
  await user.click(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' }));
  await reportPosition(0, -23.68, -46.64);
  expect(screen.queryByText('Mercado', { selector: 'strong' })).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Buscando endereços…');
  await user.type(address, ' novo');
  expect(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' })).toBeEnabled();
  await act(async () => finish([{ label: 'Antigo', context: '', area: 'Saúde', osm_type: 'node', osm_id: 16, lat: -23.61, lng: -46.63 }]));
  expect(screen.queryByRole('button', { name: 'Antigo · Saúde' })).not.toBeInTheDocument();
  expect(address).toHaveValue('Mercado novo');
});

it('preserva a escolha do catálogo se a Geoapify responder depois dela', async () => {
  let finish!: (rows: Awaited<ReturnType<typeof searchWorldPlaces>>) => void;
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  vi.mocked(searchRidePlaces).mockResolvedValue([{ label: 'Mercado local', area: 'Saúde', kind: 'place', osm_type: 'node', osm_id: 15, lat: -23.62, lng: -46.63 }]);
  const user = userEvent.setup();
  render(<PointForm />);
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), 'Mercado');
  await user.click(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' }));
  await user.click(await screen.findByRole('button', { name: 'Mercado local · Saúde' }));
  await act(async () => finish([{ label: 'Antigo', context: '', area: 'Saúde', osm_type: 'node', osm_id: 16, lat: -23.61, lng: -46.63 }]));
  expect(screen.getByText('Mercado local', { selector: 'strong' })).toBeVisible();
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
});

it('não restaura uma busca pendente quando o pai troca o ponto e volta ao anterior', async () => {
  let finish!: (rows: Awaited<ReturnType<typeof searchWorldPlaces>>) => void;
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const user = userEvent.setup();
  const original = { label: 'Mercado', lat: '', lng: '' };
  const set = vi.fn();
  const rendered = render(<RidePointInput name="Embarque" area="Saúde" value={original} set={set} />);
  await user.click(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' }));
  expect(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' })).toBeDisabled();
  rendered.rerender(<RidePointInput name="Embarque" area="Saúde" value={{ ...original, label: 'Praça' }} set={set} />);
  rendered.rerender(<RidePointInput name="Embarque" area="Saúde" value={original} set={set} />);
  await act(async () => finish([{ label: 'Antigo', context: '', area: 'Saúde', osm_type: 'node', osm_id: 16, lat: -23.61, lng: -46.63 }]));
  expect(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' })).toBeEnabled();
  expect(screen.queryByText('Buscando endereços…')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Antigo · Saúde' })).not.toBeInTheDocument();
});

it.each([
  { result: 'com resultado', rows: [{ label: 'Mercado local', area: 'Saúde', kind: 'place', osm_type: 'node', osm_id: 15, lat: -23.62, lng: -46.63 }] },
  { result: 'sem resultado', rows: [] },
])('aguarda o catálogo $result antes de anunciar ausência quando a Geoapify termina primeiro', async ({ rows }) => {
  let finishCatalog!: (rows: Awaited<ReturnType<typeof searchRidePlaces>>) => void;
  let finishGeoapify!: (rows: Awaited<ReturnType<typeof searchWorldPlaces>>) => void;
  vi.mocked(searchRidePlaces).mockReturnValue(new Promise((resolve) => { finishCatalog = resolve; }));
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise((resolve) => { finishGeoapify = resolve; }));
  const user = userEvent.setup();
  // Start with the whole query so slow typing cannot introduce partial catalog requests.
  render(<RidePointInput name="Embarque" area="Saúde" value={{ label: 'Mercado', lat: '', lng: '' }} set={vi.fn()} searchInitialLabel />);
  await waitFor(() => expect(searchRidePlaces).toHaveBeenCalledExactlyOnceWith('Mercado', 'Saúde'));
  await user.click(screen.getByRole('button', { name: 'Buscar endereço com Geoapify' }));
  expect(searchWorldPlaces).toHaveBeenCalledExactlyOnceWith('Mercado');
  expect(screen.getByRole('status')).toHaveTextContent('Buscando endereços…');
  // Settle Geoapify explicitly while the catalog promise is still unresolved.
  await act(async () => finishGeoapify([]));
  expect(screen.queryByText(/Nenhum endereço encontrado/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mercado local · Saúde' })).not.toBeInTheDocument();
  await act(async () => finishCatalog(rows));
  if (rows.length) {
    expect(screen.getByRole('button', { name: 'Mercado local · Saúde' })).toBeVisible();
    expect(screen.queryByText(/Nenhum endereço encontrado/)).not.toBeInTheDocument();
  } else {
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum endereço encontrado nas regiões atendidas.');
  }
});
