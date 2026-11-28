import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TransitPanel from '../../components/mobility/modes/TransitPanel';
import {
  rideTransit,
  type TransitInfo,
  type TransitLeg,
  type TransitOptions,
  type TransitRequest,
} from '../../services/rideTransit';
import { getRideDashboard, type RideDashboard } from '../../services/rides';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'passageira' }, loading: false, isAuthenticated: true }),
}));
vi.mock('../../services/rides', () => ({ getRideDashboard: vi.fn() }));
vi.mock('../../services/rideTransit', () => ({
  rideTransit: { info: vi.fn(), options: vi.fn(), request: vi.fn(), mine: vi.fn(), cancel: vi.fn(), endUse: vi.fn() },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const refusal = (code: string) => ({ code: 'P0001', message: code });
const dashboard: RideDashboard = {
  enabled: true,
  simulation: true,
  quote_enabled: true,
  dispatch_enabled: true,
  areas: ['Saúde', 'Terminal de ensaio'],
  driver: null,
  rides: [],
  offers: [],
  reviews: [],
  quotes: [],
};
const stop = (seq: number, area: string, name: string, accessible = true, note: string | null = 'Elevador') => ({
  seq,
  area,
  name,
  accessible,
  access_note: note,
});
const leg = (over: Partial<TransitLeg>): TransitLeg => ({
  line_id: 'linha-e1',
  code: 'E1',
  name: 'Linha fictícia Saúde–Jabaquara',
  kind: 'bus',
  operator: 'Operadora fictícia de ensaio',
  licence_ref: 'ficticio-o17-e6c-licenca',
  licence_until: null,
  from: stop(1, 'Saúde', 'Ponto Saúde'),
  to: stop(2, 'Vila Mariana', 'Ponto Vila Mariana'),
  stops: 1,
  accessible: true,
  interruptions: [],
  ...over,
});
const info = (interrupted = false): TransitInfo => ({
  simulation: true,
  origin: 'Saúde',
  destination: 'Terminal de ensaio',
  at: '2090-01-10T12:00:00Z',
  accessible_only: true,
  ticket_sale: true,
  options: [
    {
      legs: [
        leg({}),
        leg({
          line_id: 'linha-e2',
          code: 'E2',
          name: 'Linha fictícia Vila Mariana–Terminal',
          kind: 'metro',
          from: stop(1, 'Vila Mariana', 'Estação Vila Mariana'),
          to: stop(2, 'Terminal de ensaio', 'Estação Terminal'),
          interruptions: interrupted
            ? [{ reason: 'works', note: 'Obra fictícia na estação', from: '2090-01-10T11:00:00Z', until: '2090-01-10T14:00:00Z' }]
            : [],
        }),
      ],
      walk: { minutes: 4, step_free: true, note: 'Passagem coberta sem degraus', from: 'Ponto Vila Mariana', to: 'Estação Vila Mariana' },
      accessible: true,
      interrupted,
    },
  ],
});
const options: TransitOptions = {
  simulation: true,
  area: 'Saúde',
  kinds: { bike: null, scooter: null, transit_ticket: null, boat: null },
  units: [
    { operator_id: 'op-1', operator: 'Operadora fictícia de ensaio', kind: 'bike', units: 5, free: 4 },
    { operator_id: 'op-1', operator: 'Operadora fictícia de ensaio', kind: 'boat', units: 20, free: 20 },
  ],
  lines: [
    { id: 'linha-e1', code: 'E1', name: 'Linha fictícia', kind: 'bus', operator_id: 'op-1' },
    { id: 'travessia-b1', code: 'B1', name: 'Travessia fictícia', kind: 'boat', operator_id: 'op-1' },
  ],
};
const request = (over: Partial<TransitRequest> = {}): TransitRequest => ({
  id: 'pedido-1',
  kind: 'bike',
  status: 'pending',
  area: 'Saúde',
  operator_id: 'op-1',
  operator: 'Operadora fictícia de ensaio',
  line: null,
  created_at: '2090-01-10T12:00:00Z',
  expires_at: '2090-01-10T12:15:00Z',
  confirmation_ref: null,
  confirmed_at: null,
  stated_cents: null,
  charged_cents: 0,
  started_at: null,
  ended_at: null,
  ended_by: null,
  decline_reason: null,
  simulation: true,
  ...over,
});
const open = () => render(<MemoryRouter><TransitPanel /></MemoryRouter>);

async function chooseOperator() {
  fireEvent.change(await screen.findByLabelText('Área de retirada ou embarque'), { target: { value: 'Saúde' } });
  fireEvent.change(await screen.findByLabelText('Operador responsável'), { target: { value: 'op-1' } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getRideDashboard).mockResolvedValue(dashboard);
  vi.mocked(rideTransit.options).mockResolvedValue(options);
  vi.mocked(rideTransit.mine).mockResolvedValue([]);
});

describe('transporte público e micromobilidade (ensaio)', () => {
  it('consulta linhas por área, só de leitura, e mostra a conexão acessível a pé', async () => {
    vi.mocked(rideTransit.info).mockResolvedValue(info());
    open();
    expect(await screen.findByText(/Ensaio com dados fictícios/)).toBeVisible();
    expect(screen.getByText(/não gera cobrança e não usa a sua localização/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Área de partida'), { target: { value: 'Saúde' } });
    fireEvent.change(screen.getByLabelText('Área de chegada'), { target: { value: 'Terminal de ensaio' } });
    const toggle = screen.getByRole('button', { name: 'Somente opções acessíveis' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Consultar linhas' }));
    await waitFor(() => expect(rideTransit.info).toHaveBeenCalledWith('Saúde', 'Terminal de ensaio', null, true));
    expect(await screen.findByText('1 opção entre Saúde e Terminal de ensaio.')).toBeVisible();
    expect(screen.getByText(/Com uma conexão a pé/)).toBeVisible();
    expect(screen.getByText('Acessível')).toBeVisible();
    expect(screen.getByText(/Caminhada de 4 min de Ponto Vila Mariana até Estação Vila Mariana, sem degraus/)).toBeVisible();
    expect(screen.getAllByText(/dados de linha sob licença ficticio-o17-e6c-licenca/)).toHaveLength(2);
    expect(screen.getByText(/A informação de linhas não vende bilhete/)).toBeVisible();
    expect(rideTransit.request).not.toHaveBeenCalled();
  });

  it('avisa a interrupção de linha com a nota da operação', async () => {
    vi.mocked(rideTransit.info).mockResolvedValue(info(true));
    open();
    fireEvent.change(await screen.findByLabelText('Área de partida'), { target: { value: 'Saúde' } });
    fireEvent.change(screen.getByLabelText('Área de chegada'), { target: { value: 'Terminal de ensaio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar linhas' }));
    expect(await screen.findByText('Com interrupção')).toBeVisible();
    expect(screen.getByText(/Linha interrompida por obra até .*: Obra fictícia na estação/)).toBeVisible();
  });

  it('recusa partida e chegada iguais sem consultar', async () => {
    open();
    fireEvent.change(await screen.findByLabelText('Área de partida'), { target: { value: 'Saúde' } });
    fireEvent.change(screen.getByLabelText('Área de chegada'), { target: { value: 'Saúde' } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar linhas' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha duas áreas diferentes.');
    expect(rideTransit.info).not.toHaveBeenCalled();
  });

  it('pede o desbloqueio da bicicleta, que fica pendente até o operador confirmar', async () => {
    vi.mocked(rideTransit.request).mockResolvedValue(request());
    vi.mocked(rideTransit.mine).mockResolvedValueOnce([]).mockResolvedValue([request()]);
    open();
    expect(await screen.findByRole('button', { name: 'Bicicleta' })).toHaveAttribute('aria-pressed', 'true');
    await chooseOperator();
    expect(screen.getByRole('option', { name: 'Operadora fictícia de ensaio · 4 unidades livres' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir ao operador' }));
    await waitFor(() =>
      expect(rideTransit.request).toHaveBeenCalledWith(expect.stringMatching(UUID), 'bike', 'op-1', 'Saúde', null),
    );
    expect(await screen.findByText(/Pedido enviado ao operador/)).toBeVisible();
    expect(await screen.findByText('Aguardando confirmação do operador')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Encerrar uso' })).toBeNull();
  });

  it('repete a mesma chave ao tentar de novo e não envia duas vezes durante a espera', async () => {
    let finish: (r: TransitRequest) => void = () => undefined;
    vi.mocked(rideTransit.request)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementationOnce(() => new Promise<TransitRequest>((resolve) => (finish = resolve)));
    open();
    await chooseOperator();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir ao operador' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    const button = screen.getByRole('button', { name: 'Pedir ao operador' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Enviando…' })).toBeVisible();
    finish(request());
    expect(await screen.findByText(/Pedido enviado ao operador/)).toBeVisible();
    const calls = vi.mocked(rideTransit.request).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
  });

  it('explica a recusa por falta de unidade do operador', async () => {
    vi.mocked(rideTransit.request).mockRejectedValue(refusal('ride_transit_unit_unavailable'));
    open();
    await chooseOperator();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir ao operador' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O operador não tem unidade livre nesta área agora.');
  });

  it('registra o fim do uso e mostra o valor do operador sem cobrança aqui', async () => {
    const inUse = request({
      status: 'in_use',
      confirmation_ref: 'op-ensaio-001',
      confirmed_at: '2090-01-10T12:01:00Z',
      started_at: '2090-01-10T12:01:00Z',
      stated_cents: 750,
    });
    vi.mocked(rideTransit.mine).mockResolvedValueOnce([inUse]).mockResolvedValue([
      { ...inUse, status: 'ended', ended_at: '2090-01-10T12:30:00Z', ended_by: 'passenger' },
    ]);
    vi.mocked(rideTransit.endUse).mockResolvedValue({ ...inUse, status: 'ended' });
    open();
    expect(await screen.findByText('Desbloqueio confirmado pelo operador · em uso')).toBeVisible();
    expect(screen.getByText('Confirmação do operador: op-ensaio-001')).toBeVisible();
    expect(screen.getByText(/Valor informado pelo operador: R\$\s7,50\. Nenhuma cobrança é feita por esta plataforma/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar uso' }));
    await waitFor(() => expect(rideTransit.endUse).toHaveBeenCalledWith('pedido-1'));
    expect(await screen.findByText('Fim do uso registrado.')).toBeVisible();
    expect(await screen.findByText(/Uso encerrado em .* por você/)).toBeVisible();
  });

  it('o bilhete de barco exige a travessia e a envia ao operador', async () => {
    vi.mocked(rideTransit.request).mockResolvedValue(request({ kind: 'boat', line: { id: 'travessia-b1', code: 'B1', name: 'Travessia fictícia', kind: 'boat' } }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Bilhete de barco' }));
    await chooseOperator();
    expect(screen.getByLabelText('Linha')).toBeRequired();
    expect(screen.queryByRole('option', { name: 'E1 · Linha fictícia' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Linha'), { target: { value: 'travessia-b1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir ao operador' }));
    await waitFor(() =>
      expect(rideTransit.request).toHaveBeenCalledWith(expect.stringMatching(UUID), 'boat', 'op-1', 'Saúde', 'travessia-b1'),
    );
  });
});
