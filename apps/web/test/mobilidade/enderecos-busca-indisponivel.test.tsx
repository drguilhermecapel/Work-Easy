import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { RidePointInput } from '../../components/mobility/RidePointInput';
import { AppError, ERROR_MESSAGES } from '../../lib/errors';
import { searchRidePlaces, searchWorldPlaces } from '../../services/rideLocalMap';
import type { Draft } from '../../services/rideRoutes';

// What the field says when one of its two searches, or both, cannot answer. The catalog of the
// WorkEasy is read as the person types; Geoapify only after a button press or Enter.

vi.mock('../../services/rideLocalMap', () => ({
  searchRidePlaces: vi.fn(),
  searchWorldPlaces: vi.fn(),
  listMyRidePlaces: vi.fn(async () => []),
  forgetRidePlace: vi.fn(),
  storeRidePlace: vi.fn(),
}));
vi.mock('../../components/mobility/LocalRideMap', () => ({ LocalRideMap: () => null }));

function PointForm() {
  const [draft, setDraft] = useState<Draft>({ label: '', lat: '', lng: '' });
  return <RidePointInput name="Embarque" area="Saúde" value={draft} set={setDraft} />;
}

const served = { label: 'Mercado', context: 'São Paulo, Brasil', lat: -23.62, lng: -46.63, osm_type: 'way', osm_id: 7, area: 'Saúde' };
const field = () => screen.getByLabelText('Endereço ou ponto de encontro');
const geoapify = () => screen.getByRole('button', { name: 'Buscar endereço com Geoapify' });

beforeEach(() => {
  vi.clearAllMocks();
});

it.each(['provider_unavailable', 'provider_rate_limited', 'provider_timeout'] as const)(
  'explica %s sem perder os resultados locais nem repetir a busca',
  async (code) => {
    const user = userEvent.setup();
    vi.mocked(searchRidePlaces).mockResolvedValue([{ ...served, kind: 'place' }]);
    vi.mocked(searchWorldPlaces).mockRejectedValue(new AppError(code, { message: 'diagnóstico interno' }));
    render(<PointForm />);
    await user.type(field(), 'Mercado{Enter}');
    expect(await screen.findByRole('button', { name: 'Mercado · Saúde' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(ERROR_MESSAGES[code]);
    expect(screen.getByRole('status')).not.toHaveTextContent('diagnóstico interno');
    expect(searchWorldPlaces).toHaveBeenCalledExactlyOnceWith('Mercado');
    expect(geoapify()).toBeEnabled();
  },
);

it('com o catálogo fora do ar, a busca mundial sozinha ainda responde', async () => {
  const user = userEvent.setup();
  vi.mocked(searchRidePlaces).mockRejectedValue(new Error('down'));
  vi.mocked(searchWorldPlaces).mockResolvedValue([served]);
  render(<PointForm />);
  await user.type(field(), 'Mercado');
  await user.click(geoapify());
  expect(await screen.findByRole('button', { name: /^Mercado · Saúde/ })).toBeVisible();
  expect(screen.queryByText(/indisponível/)).toBeNull();
});

it('com as duas buscas fora do ar, o campo diz isso e aponta o mapa e as coordenadas', async () => {
  const user = userEvent.setup();
  vi.mocked(searchRidePlaces).mockRejectedValue(new Error('down'));
  vi.mocked(searchWorldPlaces).mockRejectedValue(new Error('down'));
  render(<PointForm />);
  await user.type(field(), 'Mercado');
  await user.click(geoapify());
  expect(await screen.findByText('Busca indisponível. Marque o ponto no mapa ou informe as coordenadas.')).toBeVisible();
});

it('só com a busca mundial fora do ar, o campo diz que o catálogo da WorkEasy continua', async () => {
  const user = userEvent.setup();
  vi.mocked(searchRidePlaces).mockResolvedValue([]);
  vi.mocked(searchWorldPlaces).mockRejectedValue(new Error('down'));
  render(<PointForm />);
  await user.type(field(), 'Mercado');
  await user.click(geoapify());
  expect(await screen.findByText('Busca externa indisponível. Use o catálogo da WorkEasy, o mapa ou coordenadas.')).toBeVisible();
});
