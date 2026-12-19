import { useState } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorldPointInput, type WorldPoint } from '../../components/mobility/WorldPointInput';
import { reverseWorldPlace, searchWorldPlaces, type WorldPlace } from '../../services/rideLocalMap';

vi.mock('../../services/rideLocalMap', () => ({
  searchWorldPlaces: vi.fn(),
  reverseWorldPlace: vi.fn(),
}));
const place: WorldPlace = {
  label: 'Tour Eiffel', context: 'Paris, France', lat: 48.8584, lng: 2.2945,
  osm_type: 'relation', osm_id: 7, area: null,
};
const near = { lat: 48.860611, lng: 2.337644 };
const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>();
const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
const address = () => screen.getByLabelText('Endereço, lugar ou ponto de encontro');
const lookup = () => screen.getByRole('button', { name: 'Buscar endereço com Photon' });
function PointForm() {
  const [value, setValue] = useState<WorldPoint | null>(null);
  return <WorldPointInput name="Embarque" value={value} onChange={setValue} near={near} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(searchWorldPlaces).mockResolvedValue([place]);
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
});
afterEach(() => {
  if (originalGeolocation) Object.defineProperty(navigator, 'geolocation', originalGeolocation);
  else Reflect.deleteProperty(navigator, 'geolocation');
});

it('informa o envio antes da busca e só consulta o Photon após uma ação explícita', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  expect(address()).toHaveAccessibleDescription(/WorkEasy envia ao Photon o texto deste campo/);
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
