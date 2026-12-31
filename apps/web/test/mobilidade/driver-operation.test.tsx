import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Motorista from '../../pages/mobilidade/Motorista';
import Operacao from '../../pages/mobilidade/Operacao';
import { getDossierQueue } from '../../services/driverDossier';
import * as rides from '../../services/rides';
import * as driverJourney from '../../services/driverJourney';
import { safety } from '../../services/rideSafety';
import type { RideDashboard, RideLeg } from '../../services/rides';

// Rendering WebGL is covered by the map acceptance check; exercise the surrounding form here.
vi.mock('../../components/mobility/RideCityMap', () => ({
  default: ({label}: {label?:string}) => <div aria-label={label} />,
}));
const auth = vi.hoisted(() => ({ authUser: { id: 'driver-a' } as { id: string } | null, isAuthenticated: true, loading: false, mode: 'backend' }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../components/mobility/DriverSignals', () => ({
  default: () => <span>Localização do trecho</span>,
  DriverAlerts: () => <span>Ativar alertas do motorista</span>,
}));
// The stage 6 inbox has its own tests (reserva-shuttle); here it would add a second alert.
vi.mock('../../components/mobility/modes/DriverModeTasks', () => ({ default: () => null }));
vi.mock('../../services/driverDossier', async original => ({ ...(await original<typeof import('../../services/driverDossier')>()), getDossierQueue: vi.fn() }));
vi.mock('../../services/rides', () => ({
  getRideDashboard: vi.fn(),
  applyDriver: vi.fn(),
  reviewDriver: vi.fn(),
  setDriverOnline: vi.fn(),
  configureDriverShift: vi.fn(),
  removeDriverShift: vi.fn(),
  acceptRideOffer: vi.fn(),
  declineRideOffer: vi.fn(),
  resolveRide: vi.fn(),
  resolveCompletedRide: vi.fn(),
  transitionRide: vi.fn(),
}));

function makeDashboard(): RideDashboard {
  return {
    enabled: true,
    quote_enabled: true,
    dispatch_enabled: true,
    simulation: true,
    areas: [],
    driver: null,
    reviews: [],
    rides: [],
    quotes: [],
    offers: [],
  };
}

function leg(status: string): RideLeg {
  return {
    id: 'leg-1',
    seq: 1,
    origin: 'Estação A',
    destination: 'Estação B',
    payer: 'passenger',
    pickup_at: '2030-05-01T09:30:00-03:00',
    fare_cents: 2000,
    fee_cents: 200,
    driver_cents: 1800,
    extras_cents: 0,
    limit_cents: 2000,
    status,
    driver_id: 'driver-a',
    can_cancel: true,
  };
}

let dashboard: RideDashboard;
beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(auth, { authUser: { id: 'driver-a' }, isAuthenticated: true, mode: 'backend' });
  dashboard = makeDashboard();
  vi.mocked(rides.getRideDashboard).mockImplementation(async () => dashboard);
});

const renderDriver = () =>
  render(
    <MemoryRouter>
      <Motorista />
    </MemoryRouter>,
  );

describe('rede de motoristas', () => {
  it('preserva o destino do motorista sem sessão real', () => {
    auth.isAuthenticated = false;
    auth.authUser = null;
    function Destination() {
      return <p>{useLocation().search}</p>;
    }
    render(<MemoryRouter initialEntries={['/corridas/motorista']}>
      <Routes>
        <Route path="/corridas/motorista" element={<Motorista/>}/>
        <Route path="/entrar" element={<Destination/>}/>
      </Routes>
    </MemoryRouter>);
    expect(screen.getByText('?next=%2Fcorridas%2Fmotorista')).toBeVisible();
    expect(rides.getRideDashboard).not.toHaveBeenCalled();
  });

  it('a persona de demonstração não acessa o painel ou a carteira do motorista', () => {
    auth.mode = 'demo';
    auth.authUser = null;
    renderDriver();
    expect(screen.getByText(/requer uma conta no ambiente conectado/)).toBeVisible();
    expect(screen.queryByText('Recebimentos e carteira')).not.toBeInTheDocument();
    expect(rides.getRideDashboard).not.toHaveBeenCalled();
  });

  it.each([true, false])('aguarda os pontos de uma reserva no painel real com ondas=%s', async dispatchWaves => {
    const read = vi.spyOn(driverJourney, 'readNavigation').mockResolvedValue({ phase: 'scheduled' });
    dashboard.simulation = false;
    dashboard.dispatch_waves = dispatchWaves;
    dashboard.rides = [{
      id: 'ride-1', kind: 'public', status: 'active', booking_id: null,
      scheduled_at: '2030-05-01T09:30:00-03:00', legs: [leg('accepted')],
    }];
    const { container } = renderDriver();
    expect(await screen.findByText(/30 minutos antes do embarque/)).toBeVisible();
    expect(read).toHaveBeenCalledExactlyOnceWith('leg-1');
    expect(container.querySelector('a[href*="maps"]')).toBeNull();
    expect(screen.queryByLabelText('Percurso do motorista')).not.toBeInTheDocument();
  });
  it('mostra o estado desativado e mantém ações de cadastro ocultas', async () => {
    dashboard.enabled = false;
    renderDriver();
    expect(await screen.findByText('As corridas não estão abertas agora.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar para revisão' })).not.toBeInTheDocument();
    expect(rides.applyDriver).not.toHaveBeenCalled();
  });

  it('identifica o ensaio e envia à revisão só a categoria escolhida', async () => {
    renderDriver();
    expect(await screen.findByText(/Ensaio com dados fictícios/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Categoria do veículo'), 'van');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar para revisão' }));
    expect(rides.applyDriver).toHaveBeenCalledWith('van');
    expect(screen.queryByText('Ofertas disponíveis')).not.toBeInTheDocument();
  });

  it('um cadastro vencido não recebe ofertas mesmo com disponibilidade antiga', async () => {
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2000-01-01', online: true };
    renderDriver();
    expect(await screen.findByText(/Cadastro vencido/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar trecho' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Parar de receber ofertas' }));
    expect(rides.setDriverOnline).toHaveBeenCalledWith(false);
  });

  it('uma restrição aparece sem viagem nenhuma, com o motivo e o recurso', async () => {
    const appeal = vi.spyOn(safety, 'appeal').mockResolvedValue(true);
    const restriction = { id: 'restricao-1', reason: 'conduct', until: '2030-01-20T12:00:00Z', appeal_until: '2030-02-01T12:00:00Z', state: 'available' };
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true, restrictions: [restriction] };
    renderDriver();
    const area = await screen.findByRole('region', { name: 'Restrição da operação' });
    expect(area).toHaveTextContent('você não recebe novas corridas');
    expect(area).toHaveTextContent('Restrição: Conduta · Recurso disponível');
    expect(area).toHaveTextContent('Prazo de recurso: 01/02/2030');
    await userEvent.selectOptions(screen.getByLabelText('Motivo do recurso'), 'new_evidence');
    dashboard.driver = { ...dashboard.driver, restrictions: [{ ...restriction, state: 'pending' }] };
    await userEvent.click(screen.getByRole('button', { name: 'Recorrer da restrição' }));
    expect(appeal).toHaveBeenCalledExactlyOnceWith('restricao-1', 'new_evidence');
    await waitFor(() => expect(area).toHaveTextContent('Restrição: Conduta · Em revisão'));
    expect(area).toHaveTextContent('Recurso encaminhado a outro revisor.');
    expect(area).not.toHaveTextContent('Prazo de recurso');
    expect(screen.queryByRole('button', { name: 'Recorrer da restrição' })).toBeNull();
  });

  it('uma restrição que a revisão retirou diz só isso, sem falar de corridas nem de prazo', async () => {
    const restriction = { id: 'restricao-1', reason: 'conduct', until: '2030-01-20T12:00:00Z', appeal_until: '2030-02-01T12:00:00Z', state: 'lifted' };
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true, restrictions: [restriction] };
    renderDriver();
    const area = await screen.findByRole('region', { name: 'Restrição da operação' });
    expect(area).toHaveTextContent('Restrição: Conduta · Restrição retirada.');
    expect(area).not.toHaveTextContent('você não recebe novas corridas');
    expect(area).not.toHaveTextContent(/até|Prazo/);
    expect(screen.queryByRole('button', { name: 'Recorrer da restrição' })).toBeNull();
  });

  it('uma restrição mantida que já terminou não diz que faltam corridas nem dá prazo de recurso', async () => {
    const restriction = { id: 'restricao-1', reason: 'conduct', until: '2020-01-20T12:00:00Z', appeal_until: '2030-02-01T12:00:00Z', state: 'maintained' };
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true, restrictions: [restriction] };
    renderDriver();
    const area = await screen.findByRole('region', { name: 'Restrição da operação' });
    expect(area).toHaveTextContent('Restrição: Conduta · Restrição mantida · até 20/01/2020');
    expect(area).not.toHaveTextContent('você não recebe novas corridas');
    expect(area).not.toHaveTextContent('Prazo de recurso');
  });

  it('sem restrição, a página do motorista não fala dela', async () => {
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true, restrictions: [] };
    renderDriver();
    expect(await screen.findByRole('heading', { name: 'Disponível para corridas' })).toBeVisible();
    expect(screen.queryByText('Restrição da operação')).toBeNull();
  });

  it('retoma a mesma ação após reabrir o painel e perder a resposta do aceite', async () => {
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true };
    dashboard.offers = [{ leg_id: 'retomada', origin: 'A', destination: 'B', pickup_at: null, driver_cents: 1800 }];
    vi.mocked(rides.acceptRideOffer).mockRejectedValueOnce(new Error('offline'));
    const original = renderDriver();
    await userEvent.click(await screen.findByRole('button', {name:'Aceitar trecho'}));
    await screen.findByRole('alert');
    const first = vi.mocked(rides.acceptRideOffer).mock.calls[0][1];
    original.unmount();
    renderDriver();
    await userEvent.click(await screen.findByRole('button', {name:'Aceitar trecho'}));
    expect(rides.acceptRideOffer).toHaveBeenLastCalledWith('retomada',first);
  });

  it('uma oferta expirada conserva o valor informado e bloqueia a decisão', async () => {
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true };
    dashboard.offers = [{ leg_id: 'encerrada', origin: 'A', destination: 'B', driver_cents: 2500,
      pickup_at: null, expires_at: '2000-12-01T12:00:00Z' }];
    renderDriver();
    expect(await screen.findByText('Oferta expirada')).toBeVisible();
    expect(screen.getByText(/25,00/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Aceitar trecho' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Recusar oferta' })).toBeDisabled();
  });

  it('repete a mesma chave ao recusar uma oferta após perder a resposta', async () => {
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true };
    dashboard.offers = [{ leg_id: 'leg-1', origin: 'A', destination: 'B', pickup_at: null, driver_cents: 1800 }];
    vi.mocked(rides.declineRideOffer).mockRejectedValueOnce(new Error('offline'));
    renderDriver();
    const decline = await screen.findByRole('button', { name: 'Recusar oferta' });
    await userEvent.click(decline);
    await screen.findByRole('alert');
    await waitFor(() => expect(decline).toBeEnabled());
    await userEvent.click(decline);
    expect(rides.declineRideOffer).toHaveBeenCalledTimes(2);
    expect(vi.mocked(rides.declineRideOffer).mock.calls[0]).toEqual(vi.mocked(rides.declineRideOffer).mock.calls[1]);
    expect(rides.acceptRideOffer).not.toHaveBeenCalled();
    expect(screen.queryByText('Ativar alertas do motorista')).not.toBeInTheDocument();
  });

  it('mantém ações de ofertas suspensas até uma releitura bem-sucedida após reconectar', async () => {
    const connection = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true };
    const original = { leg_id: 'oferta-anterior', origin: 'Área antiga', destination: 'B', pickup_at: null, driver_cents: 1800 };
    dashboard.offers = [original];
    try {
      renderDriver();
      const accept = await screen.findByRole('button', { name: 'Aceitar trecho' });
      expect(accept).toBeEnabled();

      connection.mockReturnValue(false);
      fireEvent(window, new Event('offline'));
      expect(accept).toBeDisabled();

      vi.mocked(rides.getRideDashboard).mockRejectedValueOnce(new Error('Failed to fetch'));
      connection.mockReturnValue(true);
      fireEvent(window, new Event('online'));
      expect(accept).toBeDisabled();
      await screen.findByRole('alert');
      expect(accept).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Recusar oferta' })).toBeDisabled();
      expect(rides.acceptRideOffer).not.toHaveBeenCalled();

      const refresh = screen.getByRole('button', { name: 'Atualizar' });
      expect(refresh).toBeEnabled();
      dashboard = { ...dashboard, offers: [{ ...original, leg_id: 'oferta-confirmada', origin: 'Área atualizada' }] };
      await userEvent.click(refresh);
      expect(await screen.findByText('Área atualizada → B')).toBeVisible();
      expect(screen.queryByText('Área antiga → B')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'Aceitar trecho' }));
      expect(rides.acceptRideOffer).toHaveBeenCalledExactlyOnceWith('oferta-confirmada', expect.any(String));
    } finally {
      connection.mockRestore();
    }
  });

  it('envia o turno em UTC a partir do horário de São Paulo e distingue ETA aproximada', async () => {
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true, shifts: [] };
    dashboard.areas = ['Saúde', 'Vila Mariana'];
    dashboard.offers = [
      { leg_id: 'leg-1', origin: 'Saúde', destination: 'Vila Mariana', pickup_at: null, driver_cents: 1800, approach_minutes: 12 },
    ];
    renderDriver();
    expect(await screen.findByText(/Aproximação estimada pela área: 12 min/)).toBeInTheDocument();
    await userEvent.click(screen.getByText('Turnos e oportunidades'));
    await userEvent.selectOptions(screen.getByLabelText('Bairro onde você começa'), 'Saúde');
    fireEvent.change(screen.getByLabelText('Começo'), { target: { value: '2030-05-02T09:00' } });
    fireEvent.change(screen.getByLabelText('Fim'), { target: { value: '2030-05-02T23:00' } });
    expect(screen.getByRole('button', { name: 'Salvar horário' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Fim'), { target: { value: '2030-05-02T15:00' } });
    await userEvent.click(screen.getByRole('button', { name: 'Salvar horário' }));
    expect(rides.configureDriverShift).toHaveBeenCalledWith('Saúde', '2030-05-02T12:00:00.000Z', '2030-05-02T18:00:00.000Z');
  });

  it('mantém aceite e alertas inativos enquanto o despacho estiver pausado', async () => {
    dashboard.dispatch_enabled = false;
    dashboard.simulation = false;
    dashboard.driver = { status: 'approved', vehicle: 'compact', valid_until: '2099-12-31', online: true };
    dashboard.offers = [{ leg_id: 'leg-1', origin: 'A', destination: 'B', pickup_at: null, driver_cents: 1800 }];
    renderDriver();
    expect(await screen.findByText(/recebimento de novas ofertas está pausado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar trecho' })).not.toBeInTheDocument();
    expect(screen.queryByText('Ativar alertas do motorista')).not.toBeInTheDocument();
  });

  it('mantém interrupção após embarque em apuração sem cancelar ou concluir o serviço', async () => {
    dashboard.rides = [
      { id: 'ride-1', kind: 'linked', status: 'active', booking_id: 'booking', scheduled_at: null, legs: [leg('boarded')] },
    ];
    renderDriver();
    await userEvent.click(await screen.findByRole('button', { name: /Informar interrupção/ }));
    expect(rides.transitionRide).toHaveBeenCalledWith('leg-1', 'unknown', expect.any(String));
    expect(screen.queryByRole('button', { name: 'Cancelar trecho' })).not.toBeInTheDocument();
    expect(screen.queryByText('Localização do trecho')).not.toBeInTheDocument();
  });

  it('exige validade para aprovar e uma decisão explícita para resolver estado desconhecido', async () => {
    dashboard.reviews = [{ driver_id: 'driver-b', status: 'pending', vehicle: 'sedan', valid_until: null }];
    dashboard.rides = [{ id: 'ride-1', kind: 'public', status: 'unknown', booking_id: null, scheduled_at: null, legs: [leg('unknown')] }];
    render(
      <MemoryRouter>
        <Operacao />
      </MemoryRouter>,
    );
    const approve = await screen.findByRole('button', { name: 'Aprovar cadastro' });
    expect(approve).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Validade da aprovação'), '2099-12-31');
    await userEvent.click(approve);
    expect(rides.reviewDriver).toHaveBeenCalledWith('driver-b', true, '2099-12-31');
    const resolve = screen.getByRole('button', { name: 'Registrar resolução' });
    expect(resolve).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('Resultado conferido'), 'cancelled');
    await userEvent.click(resolve);
    expect(rides.resolveRide).toHaveBeenCalledWith('leg-1', 'cancelled', expect.any(String));
  });

  it('põe na frente a ficha que venceu, em destaque, e diz a data das outras', async () => {
    Object.assign(dashboard, { simulation: false, reviews: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'].map(id => ({ driver_id: id, vehicle: 'sedan', status: 'pending', valid_until: null })) });
    vi.mocked(getDossierQueue).mockResolvedValue([{ driver_id: 'cccccccc', due_on: '2030-01-09', late: true }, { driver_id: 'bbbbbbbb', due_on: '2030-01-10', late: false }]);
    render(
      <MemoryRouter>
        <Operacao />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Atrasado. A resposta era até quarta, 09/01')).toBeInTheDocument();
    expect(screen.getByText('Responder até quinta, 10/01')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: /^Motorista / }).map(item => item.textContent)).toEqual(['Motorista cccccccc', 'Motorista bbbbbbbb', 'Motorista aaaaaaaa']);
  });

  it('exige referência em custódia e horários do trecho para concluir uma interrupção', async () => {
    dashboard.rides = [{ id: 'ride-1', kind: 'public', status: 'unknown', booking_id: null, scheduled_at: null, legs: [leg('unknown')] }];
    render(
      <MemoryRouter>
        <Operacao />
      </MemoryRouter>,
    );
    await userEvent.selectOptions(await screen.findByLabelText('Resultado conferido'), 'completed');
    const resolve = screen.getByRole('button', { name: 'Registrar resolução' });
    const reference = screen.getByLabelText('Referência do comprovante em custódia');
    await userEvent.type(reference, 'https://test.invalid');
    const stamp = { target: { value: '2026-01-10T07:55' } };
    fireEvent.change(screen.getByLabelText('Embarque confirmado (São Paulo)'), stamp);
    fireEvent.change(screen.getByLabelText('Desembarque confirmado (São Paulo)'), stamp);
    expect(resolve).toBeDisabled();
    await userEvent.clear(reference);
    await userEvent.type(reference, 'caso-153');
    await userEvent.click(resolve);
    expect(rides.resolveCompletedRide).toHaveBeenCalledWith(
      'leg-1',
      expect.any(String),
      'caso-153',
      '2026-01-10T10:55:00.000Z',
      '2026-01-10T10:55:00.000Z',
    );
    expect(rides.resolveRide).not.toHaveBeenCalled();
  });
});
