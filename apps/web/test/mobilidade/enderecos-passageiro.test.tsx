import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RidePointInput } from '../../components/mobility/RidePointInput';
import { forgetRidePlace, listMyRidePlaces, searchRidePlaces } from '../../services/rideLocalMap';
import type { Draft } from '../../services/rideRoutes';

vi.mock('../../services/rideLocalMap', () => ({
  searchRidePlaces: vi.fn(),
  listMyRidePlaces: vi.fn(),
  forgetRidePlace: vi.fn(),
  storeRidePlace: vi.fn(),
}));
vi.mock('../../components/mobility/LocalRideMap', () => ({
  LocalRideMap: ({ onPick }: { onPick: (p: { lat: number; lng: number }) => void }) => (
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

function reportPosition(request: number, latitude: number, longitude: number) {
  const [success] = getCurrentPosition.mock.calls[request];
  act(() => success({ coords: { latitude, longitude } } as GeolocationPosition));
}

function denyPosition(request: number) {
  const [, failure] = getCurrentPosition.mock.calls[request];
  act(() => failure?.({ code: 1, message: 'denied' } as GeolocationPositionError));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(searchRidePlaces).mockResolvedValue([]);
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
  await user.click(await screen.findByRole('button', { name: /Mercado · Saúde \(-23.6100/ }));
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.61);
  await user.type(address, ' entrada norte');
  expect(screen.getByLabelText('Latitude')).toHaveValue(null);
});
it('permite marcar o ponto por teclado e completar a entrada quando o GPS é recusado', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(gps());
  denyPosition(0);
  expect(screen.getByText(/posição indisponível/i)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ajustar pino no mapa' }));
  screen.getByRole('button', { name: 'Confirmar ponto central' }).focus();
  await user.keyboard('{Enter}');
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), ' lateral');
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.619);
  expect(screen.getByLabelText('Longitude')).toHaveValue(-46.636);
});

it('preserva o pino e o endereço digitado se o GPS responder depois da confirmação', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(gps());
  await user.click(screen.getByRole('button', { name: 'Ajustar pino no mapa' }));
  await user.click(screen.getByRole('button', { name: 'Confirmar ponto central' }));
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), ' lateral');
  reportPosition(0, -23.68, -46.64);
  expect(screen.getByLabelText('Endereço ou ponto de encontro')).toHaveValue('Embarque lateral');
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.619);
  expect(screen.getByLabelText('Longitude')).toHaveValue(-46.636);
  expect(screen.queryByText(/posição preenchida/i)).not.toBeInTheDocument();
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
  reportPosition(0, -23.68, -46.64);
  expect(screen.getByLabelText('Endereço ou ponto de encontro')).toHaveValue('Entrada norte');
  expect(screen.getByLabelText('Latitude')).toHaveValue(-23.5);
  await user.click(gps());
  await user.click(screen.getByRole('button', { name: 'Excluir' }));
  denyPosition(1);
  expect(screen.queryByText(/posição indisponível/i)).not.toBeInTheDocument();
  await user.click(gps());
  await user.clear(screen.getByLabelText('Latitude'));
  reportPosition(2, -23.68, -46.64);
  expect(screen.getByLabelText('Latitude')).toHaveValue(null);
});

it('aplica apenas a consulta de GPS mais recente e ignora um erro antigo', async () => {
  const user = userEvent.setup();
  render(<PointForm />);
  await user.click(gps());
  await user.click(gps());
  await user.click(gps());
  reportPosition(2, -23.7, -46.8);
  reportPosition(0, -23.5, -46.6);
  denyPosition(1);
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
  reportPosition(0, -23.5, -46.6);
  await user.click(gps());
  view.unmount();
  reportPosition(1, -23.5, -46.6);
  expect(set).not.toHaveBeenCalled();
});
