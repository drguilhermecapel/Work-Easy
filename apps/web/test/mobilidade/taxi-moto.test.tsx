import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TaxiMotoPanel from '../../components/mobility/modes/TaxiMotoPanel';
import { TaxiRouteRefusal } from '../../components/mobility/modes/par603/TaxiRouteRefusal';
import { rideTaxiMoto, type MotoQuote, type TaxiMotoOptions, type TaxiQuote } from '../../services/rideTaxiMoto';
import { consentToRide, getRideDashboard, type RideDashboard } from '../../services/rides';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'passageira' }, loading: false, isAuthenticated: true }),
}));
vi.mock('../../services/rides', () => ({ getRideDashboard: vi.fn(), consentToRide: vi.fn() }));
vi.mock('../../services/rideTaxiMoto', () => ({
  rideTaxiMoto: { options: vi.fn(), quoteTaxi: vi.fn(), quoteMoto: vi.fn(), state: vi.fn(), refuseRoute: vi.fn() },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const refusal = (code: string) => ({ code: 'P0001', message: code });
const dashboard = (over: Partial<RideDashboard> = {}): RideDashboard => ({
  enabled: true,
  simulation: true,
  quote_enabled: true,
  dispatch_enabled: true,
  areas: ['Saúde', 'Jabaquara'],
  driver: null,
  rides: [],
  offers: [],
  reviews: [],
  quotes: [],
  ...over,
});
const leg = (fare: number) => ({
  seq: 1,
  origin: 'Saúde',
  destination: 'Jabaquara',
  payer: 'passenger' as const,
  fare_cents: fare,
  fee_cents: null,
  driver_cents: null,
  extras_cents: 0,
  limit_cents: fare,
});
const taxiQuote: TaxiQuote = {
  id: 'cotacao-taxi',
  expires_at: '2090-01-09T12:00:00Z',
  total_cents: 2950,
  legs: [leg(2950)],
  taxi: { final_cents: 2950, kind: 'meter', reference: 'ficticio-o17-e6c' },
};
const motoQuote: MotoQuote = {
  id: 'cotacao-moto',
  expires_at: '2090-01-09T12:00:00Z',
  total_cents: 1800,
  legs: [leg(1800)],
  moto: { roads: ['Av. Jabaquara'] },
};
const options: TaxiMotoOptions = {
  simulation: true,
  taxi: { reason: null, rule: { kind: 'meter', reference: 'ficticio-o17-e6c', table_cents: null } },
  moto: { reason: null },
};
const open = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

async function chooseTrip() {
  fireEvent.change(await screen.findByLabelText('Área de embarque'), { target: { value: 'Saúde' } });
  fireEvent.change(screen.getByLabelText('Área de destino'), { target: { value: 'Jabaquara' } });
  fireEvent.change(screen.getByLabelText('Horário do embarque (São Paulo)'), { target: { value: '2090-01-10T09:00' } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getRideDashboard).mockResolvedValue(dashboard());
  vi.mocked(rideTaxiMoto.options).mockResolvedValue(options);
});

describe('táxi e moto por regime local (ensaio)', () => {
  it('mostra o preço final do táxi antes do aceite e usa o aceite comum de cotações', async () => {
    vi.mocked(rideTaxiMoto.quoteTaxi).mockResolvedValue(taxiQuote);
    vi.mocked(consentToRide).mockResolvedValue({ ride_id: 'corrida-1', status: 'accepted' });
    open(<TaxiMotoPanel />);
    expect(await screen.findByText(/Ensaio com dados fictícios/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Táxi' })).toHaveAttribute('aria-pressed', 'true');
    await chooseTrip();
    expect(await screen.findByText(/Regra da área: taxímetro admitido \(referência ficticio-o17-e6c\)/)).toBeVisible();
    expect(rideTaxiMoto.options).toHaveBeenLastCalledWith('Saúde', 'Jabaquara', '2090-01-10T12:00:00.000Z');
    fireEvent.click(screen.getByRole('button', { name: 'Consultar preço final do táxi' }));
    await waitFor(() =>
      expect(rideTaxiMoto.quoteTaxi).toHaveBeenCalledWith(expect.stringMatching(UUID), '2090-01-10T12:00:00.000Z', 'Saúde', 'Jabaquara'),
    );
    expect(await screen.findByText(/Preço final do táxi: R\$\s29,50, pelo taxímetro admitido/)).toBeVisible();
    expect(screen.getByText(/ele não muda durante a viagem/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar e solicitar' }));
    await waitFor(() => expect(consentToRide).toHaveBeenCalledWith('cotacao-taxi', true));
    expect(await screen.findByText(/Solicitação registrada/)).toBeVisible();
  });

  it('repete a mesma chave ao tentar de novo e não envia duas vezes durante a espera', async () => {
    let finish: (q: TaxiQuote) => void = () => undefined;
    vi.mocked(rideTaxiMoto.quoteTaxi)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementationOnce(() => new Promise<TaxiQuote>((resolve) => (finish = resolve)));
    open(<TaxiMotoPanel />);
    await chooseTrip();
    fireEvent.click(screen.getByRole('button', { name: 'Consultar preço final do táxi' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    const button = screen.getByRole('button', { name: 'Consultar preço final do táxi' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Cotando…' })).toBeVisible();
    finish(taxiQuote);
    expect(await screen.findByText(/Preço final do táxi/)).toBeVisible();
    const calls = vi.mocked(rideTaxiMoto.quoteTaxi).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
  });

  it('cota a moto com as vias informadas, sem repetição', async () => {
    vi.mocked(rideTaxiMoto.quoteMoto).mockResolvedValue(motoQuote);
    open(<TaxiMotoPanel />);
    await screen.findByLabelText('Área de embarque');
    fireEvent.click(screen.getByRole('button', { name: 'Moto' }));
    expect(screen.getByRole('button', { name: 'Moto' })).toHaveAttribute('aria-pressed', 'true');
    await chooseTrip();
    fireEvent.change(screen.getByLabelText(/Vias do trajeto/), { target: { value: 'Av. Jabaquara\n Av. Jabaquara \n' } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar viagem de moto' }));
    await waitFor(() =>
      expect(rideTaxiMoto.quoteMoto).toHaveBeenCalledWith(expect.stringMatching(UUID), '2090-01-10T12:00:00.000Z', 'Saúde', 'Jabaquara', [
        'Av. Jabaquara',
      ]),
    );
    expect(await screen.findByText('Vias informadas: Av. Jabaquara')).toBeVisible();
  });

  it('não cota a moto sem ao menos uma via informada', async () => {
    open(<TaxiMotoPanel />);
    await screen.findByLabelText('Área de embarque');
    fireEvent.click(screen.getByRole('button', { name: 'Moto' }));
    await chooseTrip();
    expect(screen.getByLabelText(/Vias do trajeto/)).toBeRequired();
    fireEvent.change(screen.getByLabelText(/Vias do trajeto/), { target: { value: ' \n ' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Consultar viagem de moto' }).closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe ao menos uma via do trajeto da moto.');
    expect(rideTaxiMoto.quoteMoto).not.toHaveBeenCalled();
    expect(screen.getByText(/confere apenas as vias que você informa/)).toBeVisible();
  });

  it.each([
    ['ride_moto_helmet_missing', /Não há capacete disponível para o passageiro/],
    ['ride_moto_vehicle_irregular', /veículo irregular/],
    ['ride_moto_road_not_permitted', /vias informadas não é permitida/],
    ['ride_moto_roads_required', /Informe ao menos uma via do trajeto/],
  ])('explica a recusa %s da moto em português', async (code, text) => {
    vi.mocked(rideTaxiMoto.quoteMoto).mockRejectedValue(refusal(code));
    open(<TaxiMotoPanel />);
    await screen.findByLabelText('Área de embarque');
    fireEvent.click(screen.getByRole('button', { name: 'Moto' }));
    await chooseTrip();
    fireEvent.change(screen.getByLabelText(/Vias do trajeto/), { target: { value: 'Av. Jabaquara' } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar viagem de moto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText(/Viagem de moto/)).toBeNull();
  });

  it('pede horário futuro antes de cotar', async () => {
    open(<TaxiMotoPanel />);
    fireEvent.change(await screen.findByLabelText('Área de embarque'), { target: { value: 'Saúde' } });
    fireEvent.change(screen.getByLabelText('Área de destino'), { target: { value: 'Jabaquara' } });
    fireEvent.change(screen.getByLabelText('Horário do embarque (São Paulo)'), { target: { value: '2000-01-10T09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar preço final do táxi' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/horário futuro/);
    expect(rideTaxiMoto.quoteTaxi).not.toHaveBeenCalled();
  });

  it('mostra o modo simplificado quando o painel está sozinho na página', async () => {
    open(<TaxiMotoPanel standalone />);
    expect(await screen.findByRole('button', { name: /Modo simplificado/ })).toHaveAttribute('aria-pressed');
  });
});

describe('recusa de trajeto pelo taxista (ensaio)', () => {
  it('registra o motivo, devolve o pedido e reaproveita a chave numa nova tentativa', async () => {
    vi.mocked(rideTaxiMoto.refuseRoute)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ leg_id: 'trecho-1', reason: 'road_blocked', at: '2090-01-10T12:00:00Z', status: 'requested', replayed: false });
    open(<TaxiRouteRefusal legId="trecho-1" />);
    const region = screen.getByRole('region', { name: 'Recusar o trajeto do táxi' });
    fireEvent.change(within(region).getByLabelText('Motivo da recusa'), { target: { value: 'road_blocked' } });
    fireEvent.change(within(region).getByLabelText(/Descrição/), { target: { value: 'Via interditada' } });
    fireEvent.click(within(region).getByRole('button', { name: 'Recusar trajeto' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    fireEvent.click(within(region).getByRole('button', { name: 'Recusar trajeto' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/O pedido voltou para outros taxistas com permissão/);
    const calls = vi.mocked(rideTaxiMoto.refuseRoute).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(['trecho-1', 'road_blocked', 'Via interditada', expect.stringMatching(UUID)]);
    expect(calls[1]).toEqual(calls[0]);
  });

  it('exige descrição para "outro motivo" e explica a recusa depois da saída', async () => {
    vi.mocked(rideTaxiMoto.refuseRoute).mockRejectedValue(refusal('invalid_transition'));
    open(<TaxiRouteRefusal legId="trecho-2" />);
    fireEvent.change(screen.getByLabelText('Motivo da recusa'), { target: { value: 'other' } });
    expect(screen.getByRole('button', { name: 'Recusar trajeto' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Descrição \(obrigatória\)/), { target: { value: 'Passageiro pediu outro destino' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recusar trajeto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/antes da saída para o embarque/);
    expect(rideTaxiMoto.refuseRoute).toHaveBeenCalledWith('trecho-2', 'other', 'Passageiro pediu outro destino', expect.stringMatching(UUID));
  });
});
