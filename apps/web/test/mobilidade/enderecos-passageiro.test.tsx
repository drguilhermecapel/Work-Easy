import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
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
// Typed coordinates are the fallback path: the fields stay closed until the person asks for them.
const manual = () => screen.getByRole('button', { name: 'Informar coordenadas' });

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

it('junta ao catálogo os endereços da busca mundial que caem na área atendida, e segue com um só dos dois no ar', async () => {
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
  // The address of the served area joins the catalog; the repeated name, the other area and the place
  // outside every area stay out, because this network cannot quote them.
  expect(await screen.findByRole('button', { name: /^Rua Loefgren, 100 · Saúde/ })).toBeVisible();
  const list = screen.getByRole('list', { name: 'Sugestões de Embarque' });
  expect(list.querySelectorAll('button')).toHaveLength(2);
  expect(list).not.toHaveTextContent('Rua Augusta');
  expect(list).not.toHaveTextContent('Rivoli');
  // With the catalog down the world search alone still answers.
  vi.mocked(searchRidePlaces).mockRejectedValue(new Error('down'));
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), ' L');
  expect(await screen.findByRole('button', { name: /^Mercado · Saúde/ })).toBeVisible();
  expect(screen.queryByText(/Busca indisponível/)).toBeNull();
  // With both down the field says so.
  vi.mocked(searchWorldPlaces).mockRejectedValue(new Error('down'));
  await user.type(screen.getByLabelText('Endereço ou ponto de encontro'), 'o');
  expect(await screen.findByText(/Busca indisponível/)).toBeVisible();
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
  await user.click(manual());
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
  await user.click(manual());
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
  expect(screen.getByText('Entrada norte', { selector: 'strong' })).toBeVisible();
  await user.click(manual());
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
  reportPosition(0, -23.5, -46.6);
  await user.click(gps());
  view.unmount();
  reportPosition(1, -23.5, -46.6);
  expect(set).not.toHaveBeenCalled();
});
