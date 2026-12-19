import { useState } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorldPointInput, type WorldPoint } from '../../components/mobility/WorldPointInput';
import { reverseWorldPlace, searchWorldPlaces, type WorldPlace } from '../../services/rideLocalMap';
import { searchLocalStreets } from '../../lib/rideStreetIndex';
import { AppError } from '../../lib/errors';

vi.mock('../../services/rideLocalMap', () => ({
  searchWorldPlaces: vi.fn(),
  reverseWorldPlace: vi.fn(),
}));
vi.mock('../../lib/rideStreetIndex', () => ({ searchLocalStreets: vi.fn() }));
const street = { label: 'Avenida Paulista', context: 'Bela Vista, São Paulo', lat: -23.5614, lng: -46.6566, approximate: true } as const;
const place: WorldPlace = {
  label: 'Tour Eiffel', context: 'Paris, France', lat: 48.8584, lng: 2.2945,
  osm_type: 'relation', osm_id: 7, area: null,
};
const near = { lat: 48.860611, lng: 2.337644 };
const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>();
const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
const address = () => screen.getByLabelText('Endereço, lugar ou ponto de encontro');
const lookup = () => screen.getByRole('button', { name: 'Buscar endereço com Geoapify' });
function PointForm() {
  const [value, setValue] = useState<WorldPoint | null>(null);
  return <WorldPointInput name="Embarque" value={value} onChange={setValue} near={near} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(searchLocalStreets).mockResolvedValue([]);
  vi.mocked(searchWorldPlaces).mockResolvedValue([place]);
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
});
afterEach(() => {
  if (originalGeolocation) Object.defineProperty(navigator, 'geolocation', originalGeolocation);
  else Reflect.deleteProperty(navigator, 'geolocation');
});

it('informa o envio antes da busca e só consulta a Geoapify após uma ação explícita', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  expect(address()).toHaveAccessibleDescription(/WorkEasy envia à Geoapify o texto deste campo/);
  expect(lookup()).toBeDisabled();
  await user.type(address(), 'Tour Eiffel');
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); });
  expect(searchWorldPlaces).not.toHaveBeenCalled();
  await user.click(lookup());
  expect(searchWorldPlaces).toHaveBeenCalledExactlyOnceWith('Tour Eiffel', { lat: 48.86, lng: 2.34 });
  expect(await screen.findByRole('button', { name: /^Tour Eiffel/ })).toBeVisible();
  await user.type(address(), ' Paris');
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); });
  expect(searchWorldPlaces).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
});

it('oferece ruas e lugares locais sem mapa, localização, login ou busca externa', async () => {
  const user = userEvent.setup();
  const login = vi.fn();
  const changed = vi.fn();
  vi.mocked(searchLocalStreets).mockResolvedValue([street, { ...street, label: 'MASP' }]);
  render(<WorldPointInput name="Embarque" value={null} onChange={changed} onLogin={login} />);
  await user.type(address(), 'Pa');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 250)); });
  expect(searchLocalStreets).not.toHaveBeenCalled();
  await user.type(address(), 'ulista');
  await user.click(await screen.findByRole('button', { name: /Avenida Paulista.*Ponto aproximado/ }));
  expect(changed).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Voltar às sugestões' }));
  await user.click(screen.getByRole('button', { name: /MASP.*Ponto aproximado/ }));
  const confirm = screen.getByRole('button', { name: 'Usar ponto aproximado' });
  expect(confirm).toHaveFocus();
  await user.click(confirm);
  expect(changed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ ...street, label: 'MASP' }));
  expect(login).not.toHaveBeenCalled();
  expect(getCurrentPosition).not.toHaveBeenCalled();
  expect(searchWorldPlaces).not.toHaveBeenCalled();
  expect(reverseWorldPlace).not.toHaveBeenCalled();
});

it('exibe sugestões da rua e do mapa juntas e permite abrir o ajuste no mapa', async () => {
  const user = userEvent.setup();
  const map = vi.fn();
  vi.mocked(searchLocalStreets).mockResolvedValue([street]);
  render(<WorldPointInput name="Destino" near={near} value={null} onChange={vi.fn()} onMap={map}
    mapOpen local={[{ ...street, label: 'Galeria Paulista' }]} />);
  await user.type(address(), 'Paulista');
  const entry = await screen.findByRole('button', { name: /^Avenida Paulista/ });
  expect(screen.getByRole('button', { name: /^Galeria Paulista/ })).toBeVisible();
  expect(searchLocalStreets).toHaveBeenCalledWith('Paulista', near);
  await user.click(entry);
  expect(map).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Ajustar no mapa' }));
  expect(map).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(street));
});

it.each([
  ['provider_unavailable', /Mostrando apenas resultados locais/],
  ['provider_timeout', /busca online demorou/],
  ['provider_rate_limited', /busca online está sobrecarregada/],
  ['rate_limited', /Muitas buscas/],
  ['network', /Confira sua conexão/],
] as const)('mantém o resultado local após falha %s da busca explícita', async (code, message) => {
  const user = userEvent.setup();
  vi.mocked(searchWorldPlaces).mockRejectedValue(new AppError(code, { message: 'Erro interno do serviço' }));
  vi.mocked(searchLocalStreets).mockResolvedValue([street]);
  render(<PointForm />);
  await user.type(address(), 'Avenida Paulista, 1000{Enter}');
  expect(await screen.findByText(message)).toBeVisible();
  expect(screen.queryByText('Erro interno do serviço')).toBeNull();
  await user.click(await screen.findByRole('button', { name: /^Avenida Paulista/ }));
  await user.click(screen.getByRole('button', { name: 'Usar ponto aproximado' }));
  expect(screen.getByText('Ponto aproximado')).toBeVisible();
  expect(screen.getByText(street.label)).toBeVisible();
  expect(screen.queryByText(/1000/)).toBeNull();
  expect(searchWorldPlaces).toHaveBeenCalledTimes(1);
});

it('descarta buscas locais antigas e preserva a revisão iniciada enquanto aguarda a Geoapify', async () => {
  const user = userEvent.setup();
  let complete!: (rows: typeof street[]) => void;
  let respond!: (rows: WorldPlace[]) => void;
  vi.mocked(searchLocalStreets).mockResolvedValue([street]).mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise(resolve => { respond = resolve; }));
  render(<PointForm />);
  await user.type(address(), 'Paul');
  await waitFor(() => expect(searchLocalStreets).toHaveBeenCalled());
  await user.type(address(), 'ista{Enter}');
  expect(await screen.findByRole('button', { name: /^Avenida Paulista/ })).toBeVisible();
  await act(async () => complete([]));
  await user.click(screen.getByRole('button', { name: /^Avenida Paulista/ }));
  await act(async () => respond([place]));
  expect(screen.queryByText(place.label)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Usar ponto aproximado' })).toBeEnabled();
});

it('não reaproveita o botão pressionado quando a resposta online substitui um resultado local', async () => {
  const user = userEvent.setup();
  let respond!: (rows: WorldPlace[]) => void;
  vi.mocked(searchLocalStreets).mockResolvedValue([street]);
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise(resolve => { respond = resolve; }));
  render(<PointForm />);
  await user.type(address(), 'Avenida Paulista{Enter}');
  const local = await screen.findByRole('button', { name: /^Avenida Paulista/ });
  await user.pointer({ keys: '[MouseLeft>]', target: local });
  await act(async () => respond([{ ...place, ...street, approximate: false, source: 'geoapify' }]));
  const online = screen.getByRole('button', { name: /^Avenida Paulista/ });
  expect(local).not.toBeInTheDocument();
  await user.pointer({ keys: '[/MouseLeft]', target: online });
  expect(address()).toHaveValue('Avenida Paulista');
  await user.click(online);
  expect(screen.getByText(street.label)).toBeVisible();
});

it('não consulta o índice na demonstração e trata sua indisponibilidade no fluxo real', async () => {
  const user = userEvent.setup();
  vi.mocked(searchLocalStreets).mockRejectedValue(new Error('offline'));
  const { rerender } = render(<WorldPointInput name="Destino" value={null} onChange={vi.fn()} offlineDemo />);
  await user.type(address(), 'Paulista');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 250)); });
  expect(searchLocalStreets).not.toHaveBeenCalled();
  rerender(<WorldPointInput name="Destino" value={null} onChange={vi.fn()} />);
  await waitFor(() => expect(searchLocalStreets).toHaveBeenCalled());
  await user.click(lookup());
  expect(await screen.findByRole('button', { name: /^Tour Eiffel/ })).toBeVisible();
});

it('ignora o resultado externo que chega depois de editar o campo', async () => {
  let finish!: (rows: WorldPlace[]) => void;
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const user = userEvent.setup();
  render(<PointForm />);
  await user.type(address(), 'Tour Eiffel');
  await user.click(lookup());
  expect(lookup()).toBeDisabled();
  await user.clear(address());
  await user.type(address(), 'Outro lugar');
  await act(async () => finish([place]));
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
  expect(address()).toHaveValue('Outro lugar');
  expect(lookup()).toBeEnabled();
});

it('usa o GPS sem mandar as coordenadas à geocodificação reversa', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(screen.getByRole('button', { name: 'Usar minha posição' }));
  act(() => getCurrentPosition.mock.calls[0][0]({ coords: { latitude: 48.8584, longitude: 2.2945 } } as GeolocationPosition));
  expect(await screen.findByText('Minha posição', { selector: 'strong' })).toBeVisible();
  expect(screen.getByText('Latitude 48.858400, longitude 2.294500')).toBeVisible();
  expect(searchWorldPlaces).not.toHaveBeenCalled();
  expect(reverseWorldPlace).not.toHaveBeenCalled();
});

it('usa coordenadas sem buscar e sem reaproveitar texto que a pessoa não escolheu', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  render(<WorldPointInput name="Embarque" value={null} onChange={changed} />);
  await user.type(address(), 'Endereço privado que não foi confirmado');
  await user.click(screen.getByRole('button', { name: 'Informar coordenadas' }));
  await user.type(screen.getByLabelText('Latitude'), '48,8584');
  await user.type(screen.getByLabelText('Longitude'), '2,2945');
  await user.click(screen.getByRole('button', { name: 'Usar estas coordenadas' }));
  expect(changed).toHaveBeenCalledExactlyOnceWith({ label: 'Coordenadas', context: '', lat: 48.8584, lng: 2.2945 });
  expect(searchWorldPlaces).not.toHaveBeenCalled();
  expect(reverseWorldPlace).not.toHaveBeenCalled();
});

it('descarta uma busca em andamento quando a pessoa passa a informar coordenadas', async () => {
  let finish!: (rows: WorldPlace[]) => void;
  vi.mocked(searchWorldPlaces).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const user = userEvent.setup();
  render(<PointForm />);
  await user.type(address(), 'Tour Eiffel');
  await user.click(lookup());
  await user.click(screen.getByRole('button', { name: 'Informar coordenadas' }));
  await act(async () => finish([place]));
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Latitude')).toBeVisible();
  expect(screen.queryByText('Buscando endereços…')).not.toBeInTheDocument();
});

it('descarta a posição que chega depois que o campo saiu da tela', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  const rendered = render(<WorldPointInput name="Embarque" value={null} onChange={changed} />);
  await user.click(screen.getByRole('button', { name: 'Usar minha posição' }));
  rendered.unmount();
  act(() => getCurrentPosition.mock.calls[0][0]({ coords: { latitude: 48.8584, longitude: 2.2945 } } as GeolocationPosition));
  await waitFor(() => expect(changed).not.toHaveBeenCalled());
  expect(reverseWorldPlace).not.toHaveBeenCalled();
});

it('preserva as coordenadas em edição se uma posição anterior chegar depois', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  render(<WorldPointInput name="Embarque" value={null} onChange={changed} />);
  await user.click(screen.getByRole('button', { name: 'Informar coordenadas' }));
  await user.click(screen.getByRole('button', { name: 'Usar minha posição' }));
  await user.type(screen.getByLabelText('Latitude'), '48,8584');
  act(() => getCurrentPosition.mock.calls[0][0]({ coords: { latitude: -23.6, longitude: -46.6 } } as GeolocationPosition));
  expect(changed).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Latitude')).toHaveValue('48,8584');
  expect(screen.getByRole('button', { name: 'Usar minha posição' })).toBeEnabled();
});


it('mostra as coordenadas manuais escolhidas para conferência sem consulta externa', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(screen.getByRole('button', { name: 'Informar coordenadas' }));
  await user.type(screen.getByLabelText('Latitude'), '-23,619');
  await user.type(screen.getByLabelText('Longitude'), '-46,636');
  await user.click(screen.getByRole('button', { name: 'Usar estas coordenadas' }));
  expect(screen.getByText('Latitude -23.619000, longitude -46.636000')).toBeVisible();
  expect(searchWorldPlaces).not.toHaveBeenCalled();
  expect(reverseWorldPlace).not.toHaveBeenCalled();
});
