import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DriverNavigation from '../../pages/mobilidade/DriverNavigation';
import DriverWorkspace from '../../pages/mobilidade/DriverWorkspace';
import * as svc from '../../services/driverJourney';
import type { RideDashboard } from '../../services/rides';

vi.mock('../../services/driverJourney', () => ({
  readNavigation: vi.fn(),
  recalculateRoad: vi.fn(),
  reachWaypoint: vi.fn(),
  devicePoint: vi.fn(),
  shareDriverEta: vi.fn(),
  driverWorkspace: vi.fn(),
  saveDriverPreferences: vi.fn(),
  joinAirport: vi.fn(),
  interestInRide: vi.fn(),
}));
vi.mock(
  '../../components/mobility/RideCityMap',
  () => ({ default: ({ points }: { points: { label?: string }[] }) =>
    <span aria-label={points.map((point) => point.label).join(' → ')}>Mapa local de teste</span> }),
);
const ctx: svc.NavigationContext = {
  phase: 'arriving',
  index: 0,
  target: { lat: -23.6, lng: -46.6, label: 'Porta A' },
  origin: null,
  destination: null,
  stops: [],
  geometry: null,
  external_allowed: false,
  instruction: 'Portão azul',
  simulation: true,
  pickup_deviation_seconds: null,
};
beforeEach(() => vi.resetAllMocks());
describe('jornada do motorista', () => {
  it('aguarda a autorização do servidor e libera o alvo sem mudar o estado do trecho', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const read = vi.mocked(svc.readNavigation)
        .mockResolvedValueOnce({ phase: 'scheduled' })
        .mockResolvedValueOnce({ phase: 'scheduled' })
        .mockResolvedValue({ ...ctx, phase: 'accepted', external_allowed: true });
      const { container } = render(<DriverNavigation leg='leg' phase='accepted' />);
      await screen.findByText(/30 minutos antes/);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(read).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(/Porta A|Portão azul|Mapa local de teste/)).not.toBeInTheDocument();
      expect(container.querySelector('a')).toBeNull();
      expect(svc.devicePoint).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(screen.getByRole('heading', { name: 'Embarque · Porta A' })).toBeVisible();
      await act(() => vi.advanceTimersByTimeAsync(120_000));
      expect(read).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
  it('retoma a consulta ao voltar à tela e remove a atualização ao sair', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      const read = vi.mocked(svc.readNavigation).mockResolvedValue({ phase: 'scheduled' });
      const { unmount } = render(<DriverNavigation leg='leg' phase='accepted' />);
      await screen.findByText(/30 minutos antes/);
      visibility.mockReturnValue('hidden');
      fireEvent(document, new Event('visibilitychange'));
      await act(() => vi.advanceTimersByTimeAsync(120_000));
      expect(read).toHaveBeenCalledTimes(1);
      visibility.mockReturnValue('visible');
      fireEvent(document, new Event('visibilitychange'));
      await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
      unmount();
      fireEvent(document, new Event('visibilitychange'));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(read).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it('no painel simples mostra apenas o ponto da etapa liberada', async () => {
    vi.mocked(svc.readNavigation).mockResolvedValue({
      ...ctx, external_allowed: true, destination: { label: 'Outro endereço', lat: -20, lng: -49 },
    });
    const { container } = render(<DriverNavigation leg='leg' phase='arriving' directions={false} />);
    expect(await screen.findByText(/Porta A \(-23\.6, -46\.6\)/)).toBeVisible();
    expect(screen.queryByText(/Outro endereço|Mapa local de teste/)).not.toBeInTheDocument();
    expect(container.querySelector('a')).toBeNull();
  });
  it.each([false, true])('confirma as paradas e avança ao destino com mapa=%s', async (directions) => {
    const first = { lat: -23.6, lng: -46.6, label: 'Parada um' };
    const second = { ...first, label: 'Parada dois' };
    const destination = { ...first, label: 'Destino final' };
    const boarded = { ...ctx, phase: 'boarded' as const, simulation: false, stops: [first, second], destination };
    vi.mocked(svc.readNavigation)
      .mockResolvedValueOnce({ ...boarded, index: 0, target: first })
      .mockResolvedValueOnce({ ...boarded, index: 1, target: second })
      .mockResolvedValue({ ...boarded, index: 2, target: destination });
    vi.mocked(svc.reachWaypoint).mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    render(<DriverNavigation leg='leg' phase='boarded' directions={directions} />);
    await screen.findByText(/Parada um/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar parada alcançada' }));
    await screen.findByText(/Parada dois/);
    expect(svc.reachWaypoint).toHaveBeenNthCalledWith(1, 'leg', 0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar parada alcançada' }));
    await screen.findByText(/Destino final/);
    expect(svc.reachWaypoint).toHaveBeenNthCalledWith(2, 'leg', 1);
    expect(svc.readNavigation).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('button', { name: 'Confirmar parada alcançada' })).not.toBeInTheDocument();
    if (!directions) {
      expect(screen.queryByText('Mapa local de teste')).not.toBeInTheDocument();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    }
  });
  it('recalcula o ensaio sem consultar o GPS do navegador e só compartilha ETA por ação do motorista', async () => {
    vi.mocked(svc.readNavigation).mockResolvedValue(ctx);
    vi.mocked(svc.recalculateRoad).mockResolvedValue({
      minutes: 3,
      meters: 750,
      geometry: { coordinates: [[-46.6, -23.6], [-46.61, -23.6]] },
    });
    render(<DriverNavigation leg='leg' phase='arriving' />);
    await screen.findByText('Portão azul');
    expect(screen.queryByText('Usar navegador externo')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /recalcular com posição de ensaio/i }));
    await screen.findByText('Trajeto atualizado.');
    expect(svc.devicePoint).not.toHaveBeenCalled();
    expect(svc.recalculateRoad).toHaveBeenCalledWith('leg', ctx, undefined);
    expect(svc.shareDriverEta).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar previsão' }));
    await waitFor(() => expect(svc.shareDriverEta).toHaveBeenCalledWith('leg', 3));
  });
  it('mostra a posição do aparelho apenas ao confirmar o recálculo do trecho real', async () => {
    const live = { ...ctx, simulation: false };
    vi.mocked(svc.readNavigation).mockResolvedValue(live);
    vi.mocked(svc.devicePoint).mockResolvedValue({ lat: -23.61, lng: -46.62, accuracy: 10 });
    vi.mocked(svc.recalculateRoad).mockResolvedValue({ minutes: 4, meters: 1300,
      geometry: { coordinates: [[-46.62, -23.61], [-46.6, -23.6]] } });
    const { unmount } = render(<DriverNavigation leg='leg' phase='arriving'/>);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver mapa' }));
    await screen.findByLabelText('Porta A');
    expect(svc.devicePoint).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Usar minha posição e recalcular o caminho' }));
    expect(await screen.findByLabelText('Sua posição ao recalcular → Porta A')).toBeVisible();
    expect(svc.recalculateRoad).toHaveBeenCalledWith('leg', live, { lat: -23.61, lng: -46.62 });
    unmount();
    render(<DriverNavigation leg='leg2' phase='arriving'/>);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver mapa' }));
    expect(await screen.findByLabelText('Porta A')).toBeVisible();
    expect(screen.queryByLabelText(/Sua posição ao recalcular/)).toBeNull();
  });

  it('navegação externa exige liberação e oferece apenas o ponto autorizado', async () => {
    vi.mocked(svc.readNavigation).mockResolvedValue({ ...ctx, external_allowed: true, simulation: false });
    render(<DriverNavigation leg='leg' phase='arriving' />);
    fireEvent.click(await screen.findByText('Usar navegador externo'));
    expect(screen.getByRole('link', { name: 'Google Maps' })).toHaveAttribute(
      'href',
      expect.stringContaining('destination=-23.6'),
    );
    expect(screen.getByRole('link', { name: 'Apple Mapas' })).toHaveAttribute(
      'href',
      expect.stringContaining('daddr=-23.6'),
    );
  });
  it('distingue manifestar interesse de aceitar a viagem e usa a posição sintética do terminal', async () => {
    vi.mocked(svc.driverWorkspace).mockResolvedValue({
      opportunities: [{
        id: 'r',
        origin: 'A',
        destination: 'B',
        driver_cents: 1000,
        pickup_at: '2030-05-04T15:00Z',
        scheduled: true,
        interested: false,
      }],
      preferences: {
        destination: null,
        arrive_by: null,
        cost_per_km: null,
        terminals: [{
          id: 't',
          name: 'Terminal de ensaio',
          instruction: 'Porta T',
          reference: 'teste',
          lat: -23,
          lng: -46,
          radius_m: 180,
          until: null,
          position: null,
        }],
      },
    });
    const dashboard = {
      simulation: true,
      driver: { online: true },
      areas: ['A', 'B'],
      offers: [],
    } as unknown as RideDashboard;
    render(
      <DriverWorkspace
        dashboard={dashboard}
        userId='driver'
        busy={false}
        reload={() => {}}
        run={async (_intent, act) => {
          await act('key');
        }}
      />,
    );
    fireEvent.click(await screen.findByText('Tenho interesse'));
    await waitFor(() => expect(svc.interestInRide).toHaveBeenCalledWith('r'));
    fireEvent.click(screen.getByRole('button', { name: 'Entrar na fila com posição fictícia' }));
    await waitFor(() =>
      expect(svc.joinAirport).toHaveBeenCalledWith('t', true, { lat: -23, lng: -46, accuracy: 1 })
    );
    expect(svc.devicePoint).not.toHaveBeenCalled();
  });
});
