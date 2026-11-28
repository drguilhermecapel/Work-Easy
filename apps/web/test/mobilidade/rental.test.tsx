import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RentalPanel from '../../components/mobility/modes/RentalPanel';
import RentalOperator from '../../components/mobility/modes/par608/RentalOperator';
import { toCents } from '../../components/mobility/modes/par608/labels';
import { rideRental, type RentalBooking, type RentalOffer, type RentalRegistry } from '../../services/rideRental';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'locataria' }, loading: false, isAuthenticated: true }),
}));
vi.mock('../../services/rideRental', () => ({
  rideRental: {
    offers: vi.fn(),
    book: vi.fn(),
    mine: vi.fn(),
    contestDamage: vi.fn(),
    receipt: vi.fn(),
    registry: vi.fn(),
    savePartner: vi.fn(),
    saveOffer: vi.fn(),
    advance: vi.fn(),
  },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const refusal = (code: string) => ({ code: 'P0001', message: code });
const offer: RentalOffer = {
  id: 'oferta-1',
  partner_id: 'locadora-1',
  partner_name: 'Locadora de ensaio',
  coverage_ref: 'ficticio-o17-e6c-cobertura',
  damage_channel: 'Canal de avaria de ensaio (dados fictícios)',
  vehicle_class: 'sedan',
  pickup_area: 'Saúde',
  return_area: 'Jabaquara',
  starts_at: '2090-01-10T12:00:00Z',
  ends_at: '2090-01-12T12:00:00Z',
  min_licence_years: 3,
  price_cents: 25050,
  deposit_cents: 150000,
  fuel_rule: 'full_to_full',
  coverage: 'Cobertura básica de ensaio',
  units: 5,
  units_left: 4,
  enabled: true,
  issue: null,
};
const booking = (over: Partial<RentalBooking> = {}): RentalBooking => ({
  id: 'reserva-1',
  offer_id: 'oferta-1',
  partner_name: 'Locadora de ensaio',
  state: 'returned',
  vehicle_class: 'sedan',
  pickup_area: 'Saúde',
  return_area: 'Jabaquara',
  starts_at: '2090-01-10T12:00:00Z',
  ends_at: '2090-01-12T12:00:00Z',
  fuel_rule: 'full_to_full',
  coverage: 'Cobertura básica de ensaio',
  licence_years: 5,
  price_cents: 25050,
  deposit_cents: 150000,
  damage_claim_cents: 30000,
  damage_note: 'Risco na porta traseira',
  contest_reason: null,
  resolution_note: null,
  can_contest: true,
  created_at: '2090-01-01T12:00:00Z',
  updated_at: '2090-01-01T12:00:00Z',
  receipt: {
    booking_id: 'reserva-1',
    simulation: true,
    final: false,
    charged: false,
    partner: { name: 'Locadora de ensaio', contract_ref: 'ficticio-o17-e6c-contrato', coverage_ref: 'c', damage_channel: 'd' },
    price_cents: 25050,
    commission_bps: 1200,
    commission_cents: 3006,
    partner_cents: 22044,
    deposit_cents: 150000,
    deposit_held: true,
    damage_claim_cents: 30000,
    retained_cents: null,
    returned_cents: null,
    reconciled: true,
  },
  ...over,
});
const open = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(rideRental.offers).mockResolvedValue({ simulation: true, available: true, offers: [offer] });
  vi.mocked(rideRental.mine).mockResolvedValue([]);
});

describe('locação sem motorista (ensaio)', () => {
  it('mostra a oferta com exigência, caução, combustível e cobertura, e diz que é ensaio', async () => {
    open(<RentalPanel standalone />);
    expect(await screen.findByText(/Ensaio com dados fictícios/)).toBeVisible();
    expect(screen.getByRole('heading', { name: /Sedã · Locadora de ensaio/ })).toBeVisible();
    expect(screen.getByText(/Exige 3 anos de habilitação/)).toBeVisible();
    expect(screen.getByText(/caução: R\$\s?1\.500,00/)).toBeVisible();
    expect(screen.getByText(/Retira e devolve com tanque cheio/)).toBeVisible();
    expect(screen.getByText(/Suporte em avaria: Canal de avaria de ensaio/)).toBeVisible();
    expect(screen.getByText(/separado de qualquer corrida: não há motorista/)).toBeVisible();
  });

  it('pede a reserva com a chave de idempotência e reaproveita a chave ao tentar de novo', async () => {
    vi.mocked(rideRental.book).mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(booking({ state: 'requested' }));
    open(<RentalPanel />);
    fireEvent.change(await screen.findByLabelText('Anos de habilitação'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir reserva à locadora' }));
    await waitFor(() => expect(rideRental.book).toHaveBeenCalledTimes(1));
    const [offerId, years, key] = vi.mocked(rideRental.book).mock.calls[0];
    expect([offerId, years]).toEqual(['oferta-1', 5]);
    expect(key).toMatch(UUID);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pedir reserva à locadora' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Pedir reserva à locadora' }));
    await waitFor(() => expect(rideRental.book).toHaveBeenCalledTimes(2));
    expect(vi.mocked(rideRental.book).mock.calls[1][2]).toBe(key);
    expect(await screen.findByText(/Reserva pedida à locadora \(ensaio\)/)).toBeVisible();
  });

  it('não envia dois pedidos com clique duplo', async () => {
    let finish: (b: RentalBooking) => void = () => undefined;
    vi.mocked(rideRental.book).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    open(<RentalPanel />);
    fireEvent.change(await screen.findByLabelText('Anos de habilitação'), { target: { value: '5' } });
    const button = screen.getByRole('button', { name: 'Pedir reserva à locadora' });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(rideRental.book).toHaveBeenCalledTimes(1));
    finish(booking({ state: 'requested' }));
    await screen.findByText(/Reserva pedida/);
    expect(rideRental.book).toHaveBeenCalledTimes(1);
  });

  it('explica a recusa por exigência de habilitação', async () => {
    vi.mocked(rideRental.book).mockRejectedValue(refusal('ride_rental_requirement_unmet'));
    open(<RentalPanel />);
    fireEvent.change(await screen.findByLabelText('Anos de habilitação'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir reserva à locadora' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A exigência de habilitação desta oferta não foi atendida.');
  });

  it('valida os anos de habilitação antes de enviar', async () => {
    open(<RentalPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pedir reserva à locadora' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe os anos completos de habilitação');
    expect(rideRental.book).not.toHaveBeenCalled();
  });

  it('ao vivo a locação aparece indisponível e sem faixa de ensaio', async () => {
    vi.mocked(rideRental.offers).mockResolvedValue({ simulation: false, available: false, offers: [] });
    open(<RentalPanel />);
    expect(await screen.findByText('A locação não está disponível neste ambiente.')).toBeVisible();
    expect(screen.queryByText(/Ensaio com dados fictícios/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pedir reserva à locadora' })).not.toBeInTheDocument();
  });

  it('contesta a avaria e mostra o recibo que identifica a locadora e concilia a remuneração', async () => {
    vi.mocked(rideRental.mine).mockResolvedValue([booking()]);
    vi.mocked(rideRental.contestDamage).mockResolvedValue(booking({ state: 'damage_contested', can_contest: false }));
    open(<RentalPanel />);
    const item = within((await screen.findByRole('heading', { name: 'Minhas locações' })).parentElement!);
    expect(item.getByText('Situação: Veículo devolvido')).toBeVisible();
    expect(item.getByText(/Avaria registrada pela locadora: R\$\s?300,00 · Risco na porta traseira/)).toBeVisible();
    expect(item.getByText(/Contrato da locadora: ficticio-o17-e6c-contrato/)).toBeVisible();
    expect(item.getByText(/locadora R\$\s?220,44 \+ WorkEasy R\$\s?30,06/)).toBeVisible();
    expect(item.getByText(/Nada foi cobrado/)).toBeVisible();
    fireEvent.change(item.getByLabelText('Motivo da contestação'), { target: { value: ' O risco já existia ' } });
    fireEvent.click(item.getByRole('button', { name: 'Contestar avaria' }));
    await waitFor(() => expect(rideRental.contestDamage).toHaveBeenCalledWith('reserva-1', 'O risco já existia', expect.stringMatching(UUID)));
    expect(await screen.findByText(/Contestação registrada/)).toBeVisible();
  });

  it('mostra a indisponibilidade na retirada sem remuneração nem caução retida', async () => {
    const b = booking({ state: 'closed', can_contest: false, damage_claim_cents: null, damage_note: null });
    b.receipt = { ...b.receipt, final: true, price_cents: 0, commission_cents: 0, partner_cents: 0, deposit_held: false, damage_claim_cents: null };
    vi.mocked(rideRental.mine).mockResolvedValue([b]);
    open(<RentalPanel />);
    expect(await screen.findByText('Situação: Encerrada')).toBeVisible();
    expect(screen.getByText(/Recibo final · Locadora de ensaio/)).toBeVisible();
    expect(screen.getByText(/\(não retida\)/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Contestar avaria' })).not.toBeInTheDocument();
  });
});

describe('locação sem motorista · operação do ensaio', () => {
  const registry = (bookings: RentalBooking[]): RentalRegistry => ({
    simulation: true,
    areas: ['Saúde', 'Jabaquara'],
    partners: [
      {
        id: 'locadora-1',
        name: 'Locadora de ensaio',
        contract_ref: 'ficticio-o17-e6c-contrato',
        coverage_ref: 'ficticio-o17-e6c-cobertura',
        damage_channel: 'Canal',
        commission_bps: 1200,
        valid_until: null,
        enabled: true,
      },
    ],
    offers: [offer],
    bookings,
  });

  it('registra a indisponibilidade na retirada', async () => {
    vi.mocked(rideRental.registry).mockResolvedValue(registry([booking({ state: 'confirmed' })]));
    vi.mocked(rideRental.advance).mockResolvedValue(booking({ state: 'unavailable_at_pickup' }));
    open(<RentalOperator />);
    fireEvent.click(await screen.findByRole('button', { name: 'Veículo indisponível na retirada' }));
    await waitFor(() => expect(rideRental.advance).toHaveBeenCalledWith('reserva-1', 'unavailable', expect.stringMatching(UUID), undefined));
    expect(await screen.findByText('Etapa registrada no ensaio.')).toBeVisible();
  });

  it('a retirada exige habilitação conferida pela operação', async () => {
    vi.mocked(rideRental.registry).mockResolvedValue(registry([booking({ state: 'confirmed' })]));
    vi.mocked(rideRental.advance).mockResolvedValue(booking({ state: 'picked_up' }));
    open(<RentalOperator />);
    const button = await screen.findByRole('button', { name: 'Registrar retirada' });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Habilitação conferida pela operação'));
    fireEvent.click(button);
    await waitFor(() =>
      expect(rideRental.advance).toHaveBeenCalledWith('reserva-1', 'pickup', expect.stringMatching(UUID), { licence_checked: true }),
    );
  });

  it('devolve a caução com retenção parcial após a contestação', async () => {
    vi.mocked(rideRental.registry).mockResolvedValue(
      registry([booking({ state: 'damage_contested', contest_reason: 'O risco já existia', can_contest: false })]),
    );
    vi.mocked(rideRental.advance).mockRejectedValueOnce(refusal('ride_rental_deposit_invalid'));
    open(<RentalOperator />);
    fireEvent.change(await screen.findByLabelText('Valor retido da caução (R$)'), { target: { value: '100,00' } });
    fireEvent.change(screen.getByLabelText('Nota da decisão'), { target: { value: 'Parte do risco era anterior' } });
    fireEvent.click(screen.getByRole('button', { name: 'Devolver caução' }));
    await waitFor(() =>
      expect(rideRental.advance).toHaveBeenCalledWith('reserva-1', 'return_deposit', expect.stringMatching(UUID), {
        cents: 10000,
        note: 'Parte do risco era anterior',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('O valor retido não pode passar da avaria registrada nem da caução.');
    const key = vi.mocked(rideRental.advance).mock.calls[0][2];
    fireEvent.click(screen.getByRole('button', { name: 'Devolver caução' }));
    await waitFor(() => expect(rideRental.advance).toHaveBeenCalledTimes(2));
    expect(vi.mocked(rideRental.advance).mock.calls[1][2]).toBe(key);
  });

  it('lê valores em reais como centavos inteiros', () => {
    expect(toCents('250,50')).toBe(25050);
    expect(toCents('1.500')).toBe(150000);
    expect(toCents('-1')).toBeNull();
    expect(toCents('abc')).toBeNull();
  });
});
