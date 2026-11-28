import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SharedPanel from '../../components/mobility/modes/SharedPanel';
import { rideShared, type PoolBoard, type PoolRequest } from '../../services/rideShared';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'passageira' }, loading: false, isAuthenticated: true }),
}));
vi.mock('../../services/rideShared', () => ({
  rideShared: { board: vi.fn(), estimate: vi.fn(), request: vi.fn(), answer: vi.fn(), withdraw: vi.fn(), receipt: vi.fn() },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const refusal = (code: string) => ({ code: 'P0001', message: code });
const request = (over: Partial<PoolRequest> = {}): PoolRequest => ({
  id: 'pedido-1',
  kind: 'shared',
  origin_area: 'Saúde',
  destination_area: 'Jabaquara',
  pickup_at: '2090-01-10T13:15:00Z',
  seats: 1,
  max_detour_minutes: 5,
  max_walk_minutes: 0,
  price_cap_cents: 1500,
  price_cents: 1310,
  solo_cents: 1872,
  charged_cents: 0,
  state: 'offered',
  reason: null,
  proposal: {
    stop_label: 'Saúde',
    stop_at: '2090-01-10T13:19:00Z',
    detour_minutes: 0,
    walk_minutes: 0,
    departs_at: '2090-01-10T13:00:00Z',
    arrives_at: '2090-01-10T13:37:00Z',
    answer_by: '2090-01-10T13:10:00Z',
    other_seats: 2,
    corridor: null,
  },
  receipt: false,
  created_at: '2090-01-08T10:00:00Z',
  closed_at: null,
  ...over,
});
const board = (mine: PoolRequest[] = []): PoolBoard => ({
  simulation: true,
  charged: false,
  shared_destinations: [{ destination_area: 'Jabaquara', seats_total: 3, window_minutes: 20 }],
  origins: ['Saúde', 'Vila Mariana', 'Jabaquara'],
  corridors: [
    {
      id: 'corredor-1',
      label: 'Corredor de ensaio Vila Mariana–Jabaquara',
      destination_area: 'Jabaquara',
      seat_cents: 900,
      minutes: 37,
      stops: [
        { area: 'Vila Mariana', label: 'Ponto de ensaio Vila Mariana', walk_minutes: 4, offset_minutes: 0 },
        { area: 'Saúde', label: 'Ponto de ensaio Saúde', walk_minutes: 6, offset_minutes: 19 },
      ],
      departures: [{ id: 'partida-1', departs_at: '2090-01-10T10:30:00Z', seats_left: 10 }],
    },
  ],
  my_requests: mine,
});
const open = () =>
  render(
    <MemoryRouter>
      <SharedPanel />
    </MemoryRouter>,
  );
const fill = (cap = '15,00') => {
  fireEvent.change(screen.getByLabelText('Destino'), { target: { value: 'Jabaquara' } });
  fireEvent.change(screen.getByLabelText('Sua área de embarque'), { target: { value: 'Saúde' } });
  fireEvent.change(screen.getByLabelText('Embarque desejado (horário de São Paulo)'), { target: { value: '2090-01-10T10:15' } });
  fireEvent.change(screen.getByLabelText('Desvio máximo aceito (minutos)'), { target: { value: '5' } });
  fireEvent.change(screen.getByLabelText('Limite de preço (R$)'), { target: { value: cap } });
};

beforeEach(() => vi.resetAllMocks());

describe('viagem compartilhada (ensaio)', () => {
  it('diz que é ensaio com dados fictícios e mostra preço e alternativa individual antes do pedido', async () => {
    vi.mocked(rideShared.board).mockResolvedValue(board());
    vi.mocked(rideShared.estimate).mockResolvedValue({
      kind: 'shared',
      origin_area: 'Saúde',
      destination_area: 'Jabaquara',
      seats: 1,
      price_cents: 1310,
      solo_cents: 1872,
      minutes: 18,
      seats_total: 3,
      window_minutes: 20,
      corridor: null,
      charged_cents: 0,
      simulation: true,
    });
    open();
    expect(await screen.findByText(/Ensaio com dados fictícios/)).toBeInTheDocument();
    expect(screen.getByText(/não há operação real nem cobrança/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Viagem compartilhada' })).toHaveAttribute('aria-pressed', 'true');
    fill('');
    fireEvent.click(screen.getByRole('button', { name: 'Consultar preço e alternativa' }));
    expect(await screen.findByText(/Alternativa individual: R\$\s?18,72/)).toBeInTheDocument();
    expect(rideShared.estimate).toHaveBeenCalledWith('shared', 'Saúde', 'Jabaquara', 1, '2090-01-10T13:15:00.000Z');
    expect(screen.getByLabelText('Limite de preço (R$)')).toHaveValue('13.10');
  });

  it('envia o pedido com assentos, desvio e limite, e repete a mesma chave ao tentar de novo', async () => {
    vi.mocked(rideShared.board).mockResolvedValue(board());
    vi.mocked(rideShared.request)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ...request(), grouped: true });
    open();
    await screen.findByLabelText('Destino');
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir viagem compartilhada' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir viagem compartilhada' }));
    expect(await screen.findByText(/Pedido agrupado/)).toBeInTheDocument();
    const calls = vi.mocked(rideShared.request).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toEqual({
      kind: 'shared',
      origin: 'Saúde',
      destination: 'Jabaquara',
      pickupAt: '2090-01-10T13:15:00.000Z',
      seats: 1,
      maxDetourMinutes: 5,
      maxWalkMinutes: null,
      priceCapCents: 1500,
    });
    expect(calls[0][1]).toMatch(UUID);
    expect(calls[1][1]).toBe(calls[0][1]);
  });

  it('mostra a recusa por preço acima do limite em frase simples', async () => {
    vi.mocked(rideShared.board).mockResolvedValue(board());
    vi.mocked(rideShared.request).mockRejectedValue(refusal('ride_pool_price_above_cap'));
    open();
    await screen.findByLabelText('Destino');
    fill('5,00');
    fireEvent.click(screen.getByRole('button', { name: 'Pedir viagem compartilhada' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O preço compartilhado passa do limite');
  });

  it('mostra só a própria proposta e aceita individualmente; a desistência repete a chave', async () => {
    vi.mocked(rideShared.board).mockResolvedValue(board([request()]));
    vi.mocked(rideShared.answer).mockResolvedValue(request({ state: 'accepted' }));
    vi.mocked(rideShared.withdraw)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ...request({ state: 'withdrawn' }), refund_due_cents: 0 });
    open();
    const mine = within((await screen.findByText('Meus pedidos compartilhados')).closest('section')!);
    expect(mine.getByText(/0 min \(seu limite: 5 min\)/)).toBeInTheDocument();
    expect(mine.getByText(/alternativa individual R\$\s?18,72/)).toBeInTheDocument();
    expect(mine.getByText('Outros assentos na viagem').nextSibling).toHaveTextContent('2');
    expect(mine.queryByText(/Vila Mariana/)).toBeNull();
    fireEvent.click(mine.getByRole('button', { name: 'Aceitar proposta' }));
    await waitFor(() => expect(rideShared.answer).toHaveBeenCalledWith('pedido-1', true, expect.stringMatching(UUID)));
    expect(await screen.findByText(/Proposta aceita/)).toBeInTheDocument();
    fireEvent.click(mine.getByRole('button', { name: 'Desistir' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(mine.getByRole('button', { name: 'Desistir' }));
    expect(await screen.findByText(/Você desistiu/)).toBeInTheDocument();
    const calls = vi.mocked(rideShared.withdraw).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][1]).toBe(calls[0][1]);
  });

  it('explica o pedido em espera por desvio acima do limite e por lotação', async () => {
    vi.mocked(rideShared.board).mockResolvedValue(
      board([
        request({ id: 'a', state: 'waiting', reason: 'detour_above_limit', proposal: null }),
        request({ id: 'b', state: 'waiting', reason: 'seats_full', proposal: null, kind: 'route_share' }),
      ]),
    );
    open();
    expect(await screen.findByText(/desvio acima do seu limite e foi recusado/)).toBeInTheDocument();
    expect(screen.getByText(/A viagem compatível está lotada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar proposta' })).toBeNull();
  });

  it('no corredor mostra pontos, caminhada e horário, e o recibo é só do passageiro', async () => {
    vi.mocked(rideShared.board).mockResolvedValue(
      board([
        request({
          kind: 'route_share',
          state: 'accepted',
          receipt: true,
          price_cents: 900,
          proposal: { ...request().proposal!, stop_label: 'Ponto de ensaio Saúde', walk_minutes: 6, corridor: 'Corredor' },
        }),
      ]),
    );
    vi.mocked(rideShared.receipt).mockResolvedValue({
      request_id: 'pedido-1',
      kind: 'route_share',
      simulation: true,
      origin_area: 'Saúde',
      destination_area: 'Jabaquara',
      stop_label: 'Ponto de ensaio Saúde',
      stop_at: '2090-01-10T13:19:00Z',
      arrives_at: '2090-01-10T13:37:00Z',
      seats: 1,
      detour_minutes: 0,
      walk_minutes: 6,
      price_cents: 900,
      solo_cents: 1872,
      charged_cents: 0,
      refund_due_cents: 0,
      state: 'accepted',
      accepted_at: '2090-01-08T10:05:00Z',
      closed_at: null,
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Corredor compartilhado' }));
    expect(screen.getByRole('button', { name: 'Corredor compartilhado' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Ponto de ensaio Saúde: 6 min de caminhada/)).toBeInTheDocument();
    expect(screen.getByLabelText('Caminhada máxima até o ponto (minutos)')).toBeInTheDocument();
    expect(screen.getByText('Caminhada até o ponto').nextSibling).toHaveTextContent('6 min');
    fireEvent.click(screen.getByRole('button', { name: 'Ver meu recibo' }));
    const receipt = await screen.findByLabelText('Recibo de ensaio');
    expect(receipt).toHaveTextContent('nenhum valor foi cobrado');
    expect(rideShared.receipt).toHaveBeenCalledWith('pedido-1');
  });
});
