import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lastBookableDayInSaoPaulo, validityEnd } from '../../lib/timezone';
import RideModes from '../../pages/admin/RideModes';
import { rideShuttle } from '../../services/rideModes';
import { rideSharedAdmin, type AdminPoolCorridor, type PoolSchedule } from '../../services/rideShared';
import { rideTaxiMoto, type TaxiMotoRegistry } from '../../services/rideTaxiMoto';
import { expectAccessibleScreen } from '../a11y/contract';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'admin' }, loading: false, isAuthenticated: true }),
}));
vi.mock('../../services/rideModes', () => ({ rideShuttle: { adminDepartures: vi.fn(), cancelDeparture: vi.fn() }, rideRegistry: {} }));
vi.mock('../../services/rideTaxiMoto', () => ({
  rideTaxiMoto: { registry: vi.fn(), savePermit: vi.fn(), saveFareRule: vi.fn(), saveClearance: vi.fn() },
}));
vi.mock('../../services/rideShared', () => ({
  rideSharedAdmin: { registry: vi.fn(), schedule: vi.fn(), saveSchedule: vi.fn(), cancelDeparture: vi.fn() },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = lastBookableDayInSaoPaulo(new Date(), 60);
const END = validityEnd(DAY)!.toISOString();
const AREAS = ['Jabaquara', 'Saúde', 'Vila Mariana'];
const registry: TaxiMotoRegistry = {
  simulation: true,
  areas: AREAS,
  drivers: [
    { id: 'drv-1', label: 'Ana Ensaio', vehicle: 'sedan' },
    { id: 'drv-2', label: 'Bruno Ensaio', vehicle: 'compact' },
  ],
  permits: [{ driver_id: 'drv-1', driver_label: 'Ana Ensaio', permit_ref: 'ficticio-alvara-1', municipality: 'São Paulo', valid_until: null, reviewed_at: '2026-11-28T12:00:00Z' }],
  fare_rules: [
    { id: 'regra-1', area: 'Saúde', kind: 'meter', flag_cents: 550, km_cents: 300, minute_cents: 60, reference: 'ficticio-o17-e6c', reviewed_ref: 'ficticio-o17-e6c-revisao', valid_until: null, entries: [] },
  ],
  clearances: [],
};
const corridor: AdminPoolCorridor = {
  id: 'cor-1',
  label: 'Corredor de ensaio Vila Mariana–Jabaquara',
  destination_area: 'Jabaquara',
  seat_cents: 900,
  seats_total: 10,
  minutes: 37,
  window_minutes: 30,
  evidence_ref: 'ficticio-o17-e6c',
  valid_until: null,
  enabled: true,
  stops: [
    { area: 'Vila Mariana', label: 'Ponto de ensaio Vila Mariana', walk_minutes: 4, offset_minutes: 0 },
    { area: 'Saúde', label: 'Ponto de ensaio Saúde', walk_minutes: 6, offset_minutes: 19 },
  ],
  schedule: ['07:30', '18:30'],
  departures: [
    { id: 'dep-1', departs_at: '2090-01-10T10:30:00Z', seats_total: 10, seats_taken: 0, state: 'forming' },
    { id: 'dep-2', departs_at: '2090-01-10T21:30:00Z', seats_total: 10, seats_taken: 2, state: 'forming' },
  ],
};
const schedule: PoolSchedule = {
  corridor_id: 'cor-1',
  label: corridor.label,
  seats_total: 10,
  enabled: true,
  schedule: [
    { departs_local: '07:30', seats_total: null, evidence_ref: 'ficticio-o17-e6c', valid_until: null, enabled: true, updated_at: '2026-11-28T12:00:00Z' },
    { departs_local: '18:30', seats_total: 6, evidence_ref: 'ficticio-o17-e6c', valid_until: null, enabled: false, updated_at: '2026-11-28T12:00:00Z' },
  ],
  skipped: [{ departs_at: '2090-01-09T10:30:00Z', reason: 'moved' }],
};
const open = () =>
  render(
    <MemoryRouter>
      <RideModes />
    </MemoryRouter>,
  );
const panel = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const form = (name: string) => screen.getByRole('form', { name });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(rideShuttle.adminDepartures).mockResolvedValue({ simulation: true, departures: [] });
  vi.mocked(rideTaxiMoto.registry).mockResolvedValue(registry);
  vi.mocked(rideSharedAdmin.registry).mockResolvedValue({ simulation: true, areas: AREAS, policies: [], corridors: [corridor], open_trips: 0, waiting_requests: 0 });
  vi.mocked(rideSharedAdmin.schedule).mockResolvedValue(schedule);
});

describe('administração · táxi, moto e grade dos corredores compartilhados', () => {
  it('lê o cadastro de táxi e moto só quando o painel é aberto e lista alvarás e regras', async () => {
    open();
    const button = await screen.findByRole('button', { name: 'Táxi e moto' });
    expect(rideTaxiMoto.registry).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByRole('heading', { name: 'alvará de Ana Ensaio' })).toBeVisible();
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/São Paulo · referência ficticio-alvara-1 · sem prazo \(ensaio\)/)).toBeVisible();
    expect(screen.getByText(/Taxímetro · bandeirada R\$\s?5,50 · R\$\s?3,00 por km · R\$\s?0,60 por minuto/)).toBeVisible();
    expect(screen.getByText('Nenhuma liberação de moto cadastrada neste ambiente.')).toBeVisible();
    expect(rideSharedAdmin.registry).not.toHaveBeenCalled();
    expectAccessibleScreen();
  });

  it('cadastra um alvará escolhendo o motorista aprovado e repete a mesma tentativa depois de uma falha', async () => {
    vi.mocked(rideTaxiMoto.savePermit).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(registry.permits[0]);
    open();
    await panel('Táxi e moto');
    await panel('Cadastrar alvará');
    const f = within(form('Cadastrar alvará de táxi'));
    const drivers = within(f.getByLabelText('Motorista aprovado')).getAllByRole('option').map((o) => o.getAttribute('value'));
    expect(drivers).toEqual(['', 'drv-1', 'drv-2']);
    fireEvent.change(f.getByLabelText('Motorista aprovado'), { target: { value: 'drv-2' } });
    fireEvent.change(f.getByLabelText('Referência do alvará'), { target: { value: 'ficticio-alvara-2' } });
    fireEvent.change(f.getByLabelText('Município do alvará'), { target: { value: 'São Paulo' } });
    fireEvent.change(f.getByLabelText('Válido até (São Paulo)'), { target: { value: DAY } });
    fireEvent.click(f.getByRole('button', { name: 'Salvar alvará' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    fireEvent.click(f.getByRole('button', { name: 'Salvar alvará' }));
    expect(await screen.findByText('Alvará de táxi salvo para Bruno Ensaio.')).toBeVisible();
    expect(rideTaxiMoto.savePermit).toHaveBeenNthCalledWith(1, 'drv-2', 'ficticio-alvara-2', 'São Paulo', END);
    expect(rideTaxiMoto.savePermit).toHaveBeenCalledTimes(2);
  });

  it('cadastra uma tabela de preço fixo com a chave da tentativa como código', async () => {
    vi.mocked(rideTaxiMoto.saveFareRule).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(registry.fare_rules[0]);
    open();
    await panel('Táxi e moto');
    await panel('Cadastrar regra de tarifa');
    const f = within(form('Cadastrar regra de tarifa'));
    fireEvent.change(f.getByLabelText('Área de embarque'), { target: { value: 'Jabaquara' } });
    fireEvent.change(f.getByLabelText('Tipo de regra'), { target: { value: 'table' } });
    expect(f.queryByLabelText('Bandeirada (R$)')).toBeNull();
    fireEvent.change(f.getByLabelText('Referência da regra admitida'), { target: { value: 'ficticio-tabela' } });
    fireEvent.change(f.getByLabelText('Referência da revisão'), { target: { value: 'ficticio-revisao' } });
    fireEvent.change(f.getByLabelText('Válido até (São Paulo)'), { target: { value: DAY } });
    fireEvent.click(f.getByRole('button', { name: 'Salvar regra de tarifa' }));
    expect(await screen.findByText('Informe ao menos um destino da tabela, cada um com o preço final.')).toBeVisible();
    expect(rideTaxiMoto.saveFareRule).not.toHaveBeenCalled();
    fireEvent.click(f.getByRole('button', { name: 'Incluir destino' }));
    fireEvent.change(f.getByLabelText('Destino 1'), { target: { value: 'Saúde' } });
    fireEvent.change(f.getByLabelText('Preço até o destino 1 (R$)'), { target: { value: '32,00' } });
    fireEvent.click(f.getByRole('button', { name: 'Salvar regra de tarifa' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    fireEvent.click(f.getByRole('button', { name: 'Salvar regra de tarifa' }));
    expect(await screen.findByText('Regra de tarifa de Jabaquara salva (tabela de preço fixo).')).toBeVisible();
    const calls = vi.mocked(rideTaxiMoto.saveFareRule).mock.calls;
    expect(calls[0][0]).toEqual({
      id: expect.stringMatching(UUID),
      area: 'Jabaquara',
      kind: 'table',
      flag_cents: null,
      km_cents: null,
      minute_cents: null,
      entries: [{ destination: 'Saúde', cents: 3200 }],
      reference: 'ficticio-tabela',
      reviewed_ref: 'ficticio-revisao',
      valid_until: END,
    });
    expect(calls[1][0].id).toBe(calls[0][0].id);
  });

  it('cadastra a liberação de moto com áreas marcadas e vias separadas por vírgula', async () => {
    vi.mocked(rideTaxiMoto.saveClearance).mockResolvedValue({} as never);
    open();
    await panel('Táxi e moto');
    await panel('Cadastrar liberação de moto');
    const f = within(form('Cadastrar liberação de moto'));
    fireEvent.change(f.getByLabelText('Motorista aprovado'), { target: { value: 'drv-1' } });
    fireEvent.change(f.getByLabelText('Referência da habilitação (categoria A)'), { target: { value: 'ficticio-cnh' } });
    fireEvent.change(f.getByLabelText('Referência do registro do veículo'), { target: { value: 'ficticio-crlv' } });
    fireEvent.click(f.getByLabelText('Veículo regular, conferido pela operação'));
    fireEvent.change(f.getByLabelText('Referência do seguro'), { target: { value: 'ficticio-seguro' } });
    fireEvent.change(f.getByLabelText('Seguro válido até (São Paulo)'), { target: { value: DAY } });
    fireEvent.change(f.getByLabelText('Referência do curso'), { target: { value: 'ficticio-curso' } });
    fireEvent.change(f.getByLabelText('Válido até (São Paulo)'), { target: { value: DAY } });
    fireEvent.change(f.getByLabelText('Vias permitidas (opcional)'), { target: { value: 'Av. Jabaquara, Rua Vergueiro' } });
    fireEvent.click(f.getByRole('button', { name: 'Salvar liberação' }));
    expect(await screen.findByText('Marque ao menos uma área permitida.')).toBeVisible();
    fireEvent.click(f.getByLabelText('Vila Mariana'));
    fireEvent.click(f.getByLabelText('Saúde'));
    fireEvent.click(f.getByRole('button', { name: 'Salvar liberação' }));
    expect(await screen.findByText('Liberação de moto salva para Ana Ensaio.')).toBeVisible();
    expect(rideTaxiMoto.saveClearance).toHaveBeenCalledExactlyOnceWith({
      driver: 'drv-1',
      licence_ref: 'ficticio-cnh',
      vehicle_ref: 'ficticio-crlv',
      vehicle_regular: true,
      helmets: 2,
      insurance_ref: 'ficticio-seguro',
      insurance_until: END,
      training_ref: 'ficticio-curso',
      areas: ['Saúde', 'Vila Mariana'],
      roads: ['Av. Jabaquara', 'Rua Vergueiro'],
      valid_until: END,
    });
  });

  it('abre a grade de um corredor compartilhado, mostra os horários suprimidos e inclui um horário', async () => {
    vi.mocked(rideSharedAdmin.saveSchedule).mockResolvedValue(schedule);
    open();
    await panel('Grade dos corredores compartilhados');
    expect(await screen.findByRole('heading', { name: corridor.label })).toBeVisible();
    expect(rideSharedAdmin.schedule).not.toHaveBeenCalled();
    await panel(`Grade e partidas de ${corridor.label}`);
    const list = await screen.findByRole('list', { name: `Grade diária de ${corridor.label}` });
    expect(within(list).getByText(/ligado · 10 assentos · evidência ficticio-o17-e6c · sem prazo/)).toBeVisible();
    expect(within(list).getByText(/desligado · 6 assentos/)).toBeVisible();
    expect(screen.getByText(/Horários suprimidos: .*\(partida movida\)/)).toBeVisible();
    await panel(`Incluir horário em ${corridor.label}`);
    const f = within(form('Incluir horário na grade'));
    fireEvent.change(f.getByLabelText('Horário da partida (São Paulo)'), { target: { value: '12:00' } });
    fireEvent.change(f.getByLabelText('Assentos (opcional)'), { target: { value: '25' } });
    fireEvent.change(f.getByLabelText('Referência da evidência conferida'), { target: { value: 'ficticio-grade' } });
    fireEvent.change(f.getByLabelText('Válido até (São Paulo)'), { target: { value: DAY } });
    fireEvent.click(f.getByRole('button', { name: 'Salvar horário' }));
    expect(f.getByLabelText('Assentos (opcional)')).toHaveAttribute('max', '20');
    expect(rideSharedAdmin.saveSchedule).not.toHaveBeenCalled();
    fireEvent.change(f.getByLabelText('Assentos (opcional)'), { target: { value: '4' } });
    fireEvent.click(f.getByRole('button', { name: 'Salvar horário' }));
    expect(await screen.findByText('Horário das 12:00 salvo e ligado.')).toBeVisible();
    expect(rideSharedAdmin.saveSchedule).toHaveBeenCalledExactlyOnceWith({
      corridor: 'cor-1',
      departsLocal: '12:00',
      seatsTotal: 4,
      evidenceRef: 'ficticio-grade',
      validUntil: END,
      enabled: true,
    });
    expectAccessibleScreen();
  });

  it('cancela só a partida sem assento tomado, com motivo', async () => {
    vi.mocked(rideSharedAdmin.cancelDeparture).mockResolvedValue(corridor);
    open();
    await panel('Grade dos corredores compartilhados');
    await panel(`Grade e partidas de ${corridor.label}`);
    await screen.findByRole('list', { name: `Grade diária de ${corridor.label}` });
    const buttons = screen.getAllByRole('button', { name: /^Cancelar partida de / });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    const confirm = screen.getByRole('button', { name: 'Confirmar cancelamento' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Motivo do cancelamento'), { target: { value: 'Motorista indisponível' } });
    fireEvent.click(confirm);
    expect(await screen.findByText('Partida cancelada. O horário não volta a ser oferecido nesta data.')).toBeVisible();
    expect(rideSharedAdmin.cancelDeparture).toHaveBeenCalledExactlyOnceWith('dep-1', 'Motorista indisponível');
    await waitFor(() => expect(rideSharedAdmin.registry).toHaveBeenCalledTimes(2));
  });
});
