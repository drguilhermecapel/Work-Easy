import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DirectRideRequest from '../../components/mobility/DirectRideRequest';
import { holdRideDraft, readRideDraft } from '../../lib/rideDraft';
import { searchWorldPlaces } from '../../services/rideLocalMap';
import { expectAccessibleScreen } from '../a11y/contract';

vi.mock('../../services/rideLocalMap', () => ({
  searchWorldPlaces: vi.fn(),
  listMyRidePlaces: async () => [{ kind: 'favorite', id: '1', point: { label: 'MASP', lat: -23.561, lng: -46.655 } }],
}));
vi.mock('../../components/mobility/RideCityMap', () => ({
  default: ({ onPick, picking }: { picking: boolean; onPick: (p: { lat: number; lng: number }) => void }) =>
    <div>{picking && <button onClick={() => onPick({ lat: -23.5601, lng: -46.657 })}>Mover o mapa</button>}</div>,
}));
vi.mock('../../components/mobility/ExternalRideApps', () => ({
  default: () => <h3>Opções externas</h3>,
}));

const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>();
const origin = () => within(screen.getByRole('group', { name: 'Embarque' }));
const destination = () => within(screen.getByRole('group', { name: 'Destino' }));
const pendingTrip = { origin: null, destination: null, text: { origin: '', destination: 'MASP' }, active: 'destination' as const, instruction: '' };
function Login() {
  const { search } = useLocation();
  return <output>{new URLSearchParams(search).get('next')}</output>;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition } }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('planejamento do passageiro', () => {
  it('funciona sem geocodificador, troca os dois pontos e entrega a referência só à rede escolhida', async () => {
    const onPlan = vi.fn();
    const user = userEvent.setup();
    render(<MemoryRouter><h1>Corridas</h1><DirectRideRequest direct onPlan={onPlan} /></MemoryRouter>);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await user.click(origin().getByText('Favoritos e recentes'));
    await user.click(await origin().findByText('MASP'));
    await user.click(destination().getByText('Marcar no mapa'));
    expect(screen.getByRole('button', { name: 'Usar este ponto' })).toBeDisabled();
    await user.click(await screen.findByText('Mover o mapa'));
    await user.click(screen.getByText('Usar este ponto'));
    expect(screen.getByText('Opções externas')).toBeVisible();
    expectAccessibleScreen();
    await user.type(screen.getByLabelText(/Referência de embarque/), 'Entrada do museu');
    await user.click(screen.getByRole('button', { name: 'Inverter embarque e destino' }));
    expect(destination().getByText('MASP')).toBeVisible();
    expect(origin().getByText('Ponto no mapa')).toBeVisible();
    expect(screen.getByLabelText(/Referência de embarque/)).toHaveValue('');
    await user.type(screen.getByLabelText(/Referência de embarque/), 'Esquina');
    await user.click(screen.getByText('Verificar trajeto na WorkEasy'));
    expect(onPlan).toHaveBeenCalledWith({
      origin: expect.objectContaining({ lat: -23.5601, lng: -46.657 }),
      destination: expect.objectContaining({ label: 'MASP' }), instruction: 'Esquina',
    });
    expect(searchWorldPlaces).not.toHaveBeenCalled();
  });

  it('mantém o endereço ao cancelar o pino, mesmo com permissão de GPS negada', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><DirectRideRequest guest /></MemoryRouter>);
    await user.type(origin().getByRole('textbox'), 'Museu');
    await user.click(origin().getByRole('button', { name: 'Usar minha posição' }));
    await act(async () => getCurrentPosition.mock.calls[0][1]?.({ code: 1 } as GeolocationPositionError));
    expect(screen.getByText(/Localização bloqueada/)).toBeVisible();
    await user.click(screen.getByText('Marcar no mapa'));
    await user.click(await screen.findByText('Mover o mapa'));
    await user.click(screen.getByText('Voltar sem alterar'));
    expect(origin().getByRole('textbox')).toHaveValue('Museu');
    expect(searchWorldPlaces).not.toHaveBeenCalled();
  });

  it('guarda GPS e texto durante o login sem colocá-los na URL, e expira o rascunho', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/corridas']}><Routes>
      <Route path="/corridas" element={<DirectRideRequest guest />} />
      <Route path="/entrar" element={<Login />} />
    </Routes></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Usar minha posição' }));
    await act(async () => getCurrentPosition.mock.calls[0][0]({ coords: { latitude: -23.561, longitude: -46.655 } } as GeolocationPosition));
    await user.type(destination().getByRole('textbox'), 'Estação Sé{Enter}');
    const path = (await screen.findByRole('status')).textContent!;
    expect(path).toMatch(/^\/corridas\?retomar=[0-9a-f-]{36}$/);
    const handle = new URL(path, 'https://example.org').searchParams.get('retomar');
    expect(readRideDraft(handle)).toMatchObject({ origin: { lat: -23.561, lng: -46.655 }, text: { destination: 'Estação Sé' } });
    expect(searchWorldPlaces).not.toHaveBeenCalled();
    vi.useFakeTimers();
    const replacement = holdRideDraft(pendingTrip).split('=')[1];
    expect(readRideDraft(handle)).toBeUndefined();
    vi.advanceTimersByTime(15 * 60_000);
    expect(readRideDraft(replacement)).toBeUndefined();
  });

  it('descarta o rascunho vencido ao voltar de uma aba suspensa antes de disparar o temporizador', () => {
    vi.useFakeTimers();
    const start = Date.now();
    const handle = holdRideDraft(pendingTrip).split('=')[1];
    vi.setSystemTime(start + 15 * 60_000);
    expect(readRideDraft(handle)).toBeUndefined();
    vi.setSystemTime(start);
    expect(readRideDraft(handle)).toBeUndefined();
  });

  it('ignora o GPS anterior após inverter o trajeto e busca com Enter depois do login', async () => {
    const user = userEvent.setup();
    vi.mocked(searchWorldPlaces).mockResolvedValue([]);
    render(<MemoryRouter><DirectRideRequest initial={pendingTrip} direct /></MemoryRouter>);
    await user.click(destination().getByRole('button', { name: 'Usar minha posição' }));
    await user.click(screen.getByRole('button', { name: 'Inverter embarque e destino' }));
    await act(async () => getCurrentPosition.mock.calls[0][0]({ coords: { latitude: 0, longitude: 0 } } as GeolocationPosition));
    expect(origin().getByRole('textbox')).toHaveValue('MASP');
    expect(screen.queryByText('Minha posição')).toBeNull();
    fireEvent.keyDown(origin().getByRole('textbox'), { key: 'Enter' });
    expect(await screen.findByText(/Nenhum endereço encontrado/)).toBeVisible();
    expect(searchWorldPlaces).toHaveBeenCalledExactlyOnceWith('MASP', null);
  });
});
