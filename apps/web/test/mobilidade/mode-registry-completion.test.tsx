import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lastBookableDayInSaoPaulo, validityEnd } from '../../lib/timezone';
import RideModes from '../../pages/admin/RideModes';
import type { AdminPoolRegistry } from '../../services/rideShared';
import type { TransitRegistry } from '../../services/rideTransit';
import type { RentalBooking, RentalRegistry } from '../../services/rideRental';
import type { AvRegistry, AvTrip } from '../../services/rideAutonomous';
import { expectAccessibleScreen } from '../a11y/contract';

// Real service wrappers and error handling: only the RPC transport is replaced.
const world = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, calls: [] as [string, Record<string, unknown> | undefined][], denied: false, failNext: '' }));
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../services/client', async (original) => ({
  ...(await original<typeof import('../../services/client')>()),
  db: () => ({ rpc: async (name: string, args?: Record<string, unknown>) => {
    world.calls.push([name, args]);
    if (world.denied) return { data: null, error: { code: 'P0001', message: 'not_allowed' } };
    if (world.failNext === name) { world.failNext = ''; throw new TypeError('Failed to fetch'); }
    return { data: world.answers[name] ?? {}, error: null };
  } }),
}));
const DAY = lastBookableDayInSaoPaulo(new Date(), 60), END = validityEnd(DAY)!.toISOString();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const areas = ['Saúde', 'Jabaquara', 'Vila Mariana'];
const pool: AdminPoolRegistry = {
  simulation: true, areas, policies: [], open_trips: 0, waiting_requests: 0,
  corridors: [{ id: 'corridor', label: 'Corredor de ensaio', destination_area: 'Jabaquara', seat_cents: 900, seats_total: 10, minutes: 40, window_minutes: 30,
    evidence_ref: 'ficticio-corredor', valid_until: END, enabled: false, schedule: [], departures: [],
    stops: [{ area: 'Saúde', label: 'Ponto Saúde', walk_minutes: 4, offset_minutes: 0 }] }],
};
const transit: TransitRegistry = {
  simulation: true, areas,
  operators: [{ id: 'operator', name: 'Operador de ensaio', contract_ref: 'ficticio-contrato', kinds: ['transit_info', 'transit_ticket', 'bike'], valid_until: END, enabled: false }],
  lines: [
    { id: 'line-a', operator_id: 'operator', code: 'A1', name: 'Linha A', kind: 'bus', licence_ref: 'ficticio-dados', licence_until: END, enabled: false,
      stops: [{ seq: 1, area: 'Saúde', name: 'Parada Saúde', accessible: true, access_note: 'Elevador' }, { seq: 2, area: 'Jabaquara', name: 'Terminal', accessible: true, access_note: null }] },
    { id: 'line-b', operator_id: 'operator', code: 'B1', name: 'Linha B', kind: 'metro', licence_ref: 'ficticio-dados', licence_until: END, enabled: false,
      stops: [{ seq: 1, area: 'Jabaquara', name: 'Estação', accessible: false, access_note: null }, { seq: 2, area: 'Vila Mariana', name: 'Destino', accessible: true, access_note: null }] },
  ], connections: [], interruptions: [], inventory: [],
};
const rentals: RentalRegistry = {
  simulation: true, areas, partners: [{ id: 'rental-partner', name: 'Locadora de ensaio', contract_ref: 'ficticio-locadora', coverage_ref: 'ficticio-cobertura',
    damage_channel: 'Canal de avarias', commission_bps: 1000, valid_until: END, enabled: false }],
  offers: [{ id: 'rental-offer', partner_id: 'rental-partner', partner_name: 'Locadora de ensaio', coverage_ref: 'ficticio-cobertura', damage_channel: 'Canal de avarias',
    vehicle_class: 'sedan', pickup_area: 'Saúde', return_area: 'Jabaquara', starts_at: DAY + 'T12:00:30Z', ends_at: DAY + 'T16:00:30Z',
    min_licence_years: 2, price_cents: 20000, deposit_cents: 50000, fuel_rule: 'full_to_full', coverage: 'Cobertura ensaio', units: 3, units_left: 2, enabled: false, issue: null }], bookings: [],
};
const av: AvRegistry = { simulation: true, areas,
  partners: [{ id: 'av-partner', name: 'Parceiro de ensaio', technology_partner: 'Tecnologia de ensaio', contract_ref: 'ficticio-contrato', insurance_ref: 'ficticio-seguro',
    authorization_ref: 'ficticio-autorizacao', support_channel: 'Central remota', valid_until: END, enabled: false }],
  zones: [{ id: 'zone', partner_id: 'av-partner', partner_name: 'Parceiro de ensaio', name: 'Zona piloto', areas: ['Saúde'], open_from: '06:00', open_until: '22:00',
    conditions: 'Tempo seco', paused_reason: null, fare_cents: 2500, enabled: false, support_channel: 'Central remota' }], trips: [],
};
const rentalBooking = (id: string): RentalBooking => ({
  id, offer_id: 'rental-offer', partner_name: 'Locadora de ensaio', state: 'deposit_returned', vehicle_class: 'sedan', pickup_area: 'Saúde', return_area: 'Jabaquara',
  starts_at: DAY + 'T12:00:00Z', ends_at: DAY + 'T16:00:00Z', fuel_rule: 'full_to_full', coverage: 'Cobertura ensaio', licence_years: 5, price_cents: 20000, deposit_cents: 50000,
  damage_claim_cents: 0, damage_note: null, contest_reason: null, resolution_note: null, can_contest: false, created_at: END, updated_at: END,
  receipt: { booking_id: id, simulation: true, final: false, charged: false, partner: { name: 'Locadora de ensaio', contract_ref: 'ficticio-locadora', coverage_ref: 'ficticio-cobertura', damage_channel: 'Canal de avarias' },
    price_cents: 20000, commission_bps: 1000, commission_cents: 2000, partner_cents: 18000, deposit_cents: 50000, deposit_held: false, damage_claim_cents: 0, retained_cents: 0, returned_cents: 50000, reconciled: true },
});
const avTrip = (id: string): AvTrip => ({
  id, simulation: true, state: 'completed', expired: false, origin: 'Saúde', destination: 'Jabaquara', pickup_at: DAY + 'T12:00:00Z', fare_cents: 2500, charged: false,
  driver_on_board: false, confirm_by: END, confirmed_at: END, declined_at: null, declined_from: null, decline_reason: null, can_confirm: false, can_decline: false,
  partner: av.partners[0], zone: { name: 'Zona piloto', conditions: 'Tempo seco' }, alternative: null, support: null, events: [], created_at: END, updated_at: END,
});
const open = (panel: string) => render(<MemoryRouter initialEntries={['/admin/corridas/modalidades?cadastro=' + panel]}><RideModes /></MemoryRouter>);
const change = (scope: ReturnType<typeof within>, label: string, value: string) => fireEvent.change(scope.getByLabelText(label), { target: { value } });
const form = (label: string) => within(screen.getByRole('form', { name: label }));
const called = (name: string) => world.calls.filter(([n]) => n === name).map(([, args]) => args!);

beforeEach(() => {
  world.calls = []; world.denied = false; world.failNext = '';
  world.answers = { admin_shuttle_departures: { simulation: true, departures: [] }, admin_ride_pool_registry: pool, admin_ride_transit_registry: transit,
    admin_ride_rentals: rentals, admin_ride_av_registry: av };
});

describe('cadastros restantes de modalidades · transporte real das RPCs', () => {
  it('abre pelo link de operação e salva percentuais e validade da política compartilhada', async () => {
    open('compartilhadas');
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar política compartilhada' }));
    const f = form('Política de viagem compartilhada');
    change(f, 'Destino compartilhado', 'Jabaquara');
    change(f, 'Parcela da corrida individual (%)', '72,50');
    change(f, 'Parcela por lugar adicional (%)', '25');
    change(f, 'Referência da evidência conferida', 'ficticio-politica');
    change(f, 'Válido até (São Paulo)', DAY);
    expectAccessibleScreen();
    fireEvent.click(f.getByRole('button', { name: 'Salvar política compartilhada' }));
    expect(await screen.findByText('Política de compartilhamento salva.')).toBeVisible();
    expect(called('admin_save_ride_pool_policy')).toEqual([{ p_destination: 'Jabaquara', p_seats_total: 3, p_share_bps: 7250, p_extra_seat_bps: 2500,
      p_window_minutes: 15, p_evidence_ref: 'ficticio-politica', p_valid_until: END, p_enabled: false }]);
  });
  it('altera um corredor existente preservando sua identidade e enviando os pontos em ordem', async () => {
    open('compartilhadas');
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar Corredor de ensaio' }));
    const f = form('Cadastro de corredor compartilhado');
    change(f, 'Preço por assento (R$)', '11,50');
    fireEvent.click(f.getByRole('button', { name: 'Adicionar ponto de embarque' }));
    change(f, 'Área do ponto 2', 'Vila Mariana'); change(f, 'Nome do ponto 2', 'Ponto Vila Mariana');
    change(f, 'Passagem no ponto 2 (minutos após a saída)', '20');
    fireEvent.click(f.getByRole('button', { name: 'Salvar corredor compartilhado' }));
    expect(await screen.findByText('Corredor compartilhado salvo.')).toBeVisible();
    expect(called('admin_save_ride_pool_corridor')[0]).toMatchObject({ p_id: 'corridor', p_seat_cents: 1150, p_valid_until: END, p_enabled: false,
      p_stops: [{ area: 'Saúde', label: 'Ponto Saúde', walk_minutes: 4, offset_minutes: 0 }, { area: 'Vila Mariana', label: 'Ponto Vila Mariana', walk_minutes: 0, offset_minutes: 20 }] });
  });
  it('inclui partida pontual em São Paulo sem mudar a grade diária', async () => {
    open('compartilhadas');
    fireEvent.click(await screen.findByText('Partidas pontuais de Corredor de ensaio'));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar partida pontual' }));
    const f = form('Partida pontual de Corredor de ensaio');
    change(f, 'Partida pontual (São Paulo)', DAY + 'T08:30');
    fireEvent.click(f.getByRole('button', { name: 'Salvar partida pontual' }));
    expect(await screen.findByText('Partida pontual salva.')).toBeVisible();
    expect(called('admin_save_ride_pool_departure')[0]).toEqual({ p_id: expect.stringMatching(UUID), p_corridor: 'corridor', p_departs_at: DAY + 'T11:30:00.000Z' });
    expect(called('admin_save_ride_pool_schedule')).toHaveLength(0);
  });
  it('cadastra operador e preserva a chave da tentativa ao repetir falha de rede', async () => {
    open('transito');
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar operador' }));
    const f = form('Cadastro de operador de transporte');
    change(f, 'Nome do operador', 'Novo operador'); change(f, 'Referência do contrato do operador', 'ficticio-contrato-novo');
    fireEvent.click(f.getByLabelText('Informação de linhas')); fireEvent.click(f.getByLabelText('Bicicletas'));
    change(f, 'Válido até (São Paulo)', DAY);
    world.failNext = 'admin_save_ride_transit_operator';
    fireEvent.click(f.getByRole('button', { name: 'Salvar operador' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    fireEvent.click(f.getByRole('button', { name: 'Salvar operador' }));
    expect(await screen.findByText('Operador de transporte salvo.')).toBeVisible();
    const calls = called('admin_save_ride_transit_operator');
    expect(calls[0]).toEqual({ p_id: expect.stringMatching(UUID), p_name: 'Novo operador', p_contract_ref: 'ficticio-contrato-novo', p_kinds: ['transit_info', 'bike'], p_valid_until: END, p_enabled: false });
    expect(calls[1]).toEqual(calls[0]);
  });
  it('edita uma linha, reordena paradas e conserva acessibilidade na RPC', async () => {
    open('transito');
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar A1 · Linha A' }));
    const f = form('Cadastro de linha e paradas');
    expect(f.getByLabelText('Operador da linha')).toBeDisabled();
    fireEvent.click(f.getByRole('button', { name: 'Antecipar parada 2' }));
    expectAccessibleScreen();
    fireEvent.click(f.getByRole('button', { name: 'Salvar linha e paradas' }));
    expect(await screen.findByText('Linha e paradas salvas.')).toBeVisible();
    expect(called('admin_save_ride_transit_line')[0]).toMatchObject({ p_id: 'line-a', p_operator: 'operator', p_kind: 'bus', p_licence_until: END,
      p_stops: [{ area: 'Jabaquara', name: 'Terminal', accessible: true, access_note: null }, { area: 'Saúde', name: 'Parada Saúde', accessible: true, access_note: 'Elevador' }] });
  });
  it('salva conexão escolhendo linhas e paradas pelo nome', async () => {
    open('transito');
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar conexão' }));
    const f = form('Cadastro de conexão entre linhas');
    change(f, 'Primeira linha', 'line-a'); change(f, 'Parada da primeira linha', '2');
    change(f, 'Segunda linha', 'line-b'); change(f, 'Parada da segunda linha', '1');
    fireEvent.click(f.getByLabelText('Conexão acessível sem degraus'));
    fireEvent.click(f.getByRole('button', { name: 'Salvar conexão' }));
    expect(await screen.findByText('Conexão entre linhas salva.')).toBeVisible();
    expect(called('admin_save_ride_transit_connection')[0]).toEqual({ p_from_line: 'line-a', p_from_seq: 2, p_to_line: 'line-b', p_to_seq: 1, p_walk_minutes: 5, p_step_free: true, p_note: null });
  });
  it('registra interrupção com intervalo local convertido e aviso', async () => {
    open('transito');
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar interrupção' }));
    const f = form('Registro de interrupção de linha');
    change(f, 'Linha interrompida', 'line-a'); change(f, 'Motivo da interrupção', 'works');
    change(f, 'Início da interrupção (São Paulo)', DAY + 'T08:00'); change(f, 'Fim da interrupção (São Paulo)', DAY + 'T10:00');
    change(f, 'Aviso da interrupção, sem dados pessoais', 'Obra no terminal');
    fireEvent.click(f.getByRole('button', { name: 'Salvar interrupção' }));
    expect(await screen.findByText('Interrupção de linha salva.')).toBeVisible();
    expect(called('admin_record_ride_transit_interruption')[0]).toEqual({ p_id: expect.stringMatching(UUID), p_line: 'line-a', p_from: DAY + 'T11:00:00.000Z', p_until: DAY + 'T13:00:00.000Z', p_reason: 'works', p_note: 'Obra no terminal' });
  });
  it('limita o inventário às atividades do operador e envia zero para suspender novas solicitações', async () => {
    open('transito');
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar disponibilidade' }));
    const f = form('Disponibilidade por operador e área');
    change(f, 'Operador responsável', 'operator');
    expect(within(f.getByLabelText('Atividade disponível')).queryByRole('option', { name: 'Barcos' })).toBeNull();
    change(f, 'Atividade disponível', 'bike'); change(f, 'Área da disponibilidade', 'Saúde');
    change(f, 'Referência da disponibilidade conferida', 'ficticio-inventario'); change(f, 'Válido até (São Paulo)', DAY);
    fireEvent.click(f.getByRole('button', { name: 'Salvar disponibilidade' }));
    expect(await screen.findByText('Disponibilidade do operador salva.')).toBeVisible();
    expect(called('admin_save_ride_transit_inventory')[0]).toEqual({ p_operator: 'operator', p_area: 'Saúde', p_kind: 'bike', p_units: 0, p_evidence_ref: 'ficticio-inventario', p_valid_until: END });
  });
  it('mostra a recusa de permissão do servidor e não oferece cadastros sem leitura autorizada', async () => {
    world.denied = true;
    open('transito');
    await waitFor(() => expect(called('admin_ride_transit_registry')).toHaveLength(1));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Cadastrar operador' })).toBeNull();
    expect(world.calls.some(([name]) => name.startsWith('admin_save_'))).toBe(false);
  });

  it('cadastra locadora com referências e comissão em pontos-base sem ligar a oferta', async () => {
    open('locacao');
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar locadora' }));
    const f = form('Cadastro de locadora');
    change(f, 'Nome da locadora', 'Nova locadora'); change(f, 'Referência do contrato da locadora', 'ficticio-contrato');
    change(f, 'Referência da cobertura da locadora', 'ficticio-cobertura'); change(f, 'Canal de atendimento para avarias', 'Central da locadora');
    change(f, 'Comissão contratada (%)', '12,50'); change(f, 'Válido até (São Paulo)', DAY);
    expectAccessibleScreen();
    fireEvent.click(f.getByRole('button', { name: 'Salvar locadora' }));
    expect(await screen.findByText('Locadora salva.')).toBeVisible();
    expect(called('admin_save_ride_rental_partner')[0]).toEqual({ p_id: expect.stringMatching(UUID), p_name: 'Nova locadora', p_contract_ref: 'ficticio-contrato', p_coverage_ref: 'ficticio-cobertura',
      p_damage_channel: 'Central da locadora', p_commission_bps: 1250, p_valid_until: END, p_enabled: false });
  });
  it('edita oferta existente e conserva os segundos do período original quando o horário não muda', async () => {
    open('locacao');
    fireEvent.click(await screen.findByRole('button', { name: /Alterar Locadora de ensaio · Sedã/ }));
    const f = form('Cadastro de oferta de locação');
    change(f, 'Preço da oferta (R$)', '215,50');
    fireEvent.click(f.getByRole('button', { name: 'Salvar oferta de locação' }));
    expect(await screen.findByText('Oferta de locação salva.')).toBeVisible();
    expect(called('admin_save_ride_rental_offer')[0]).toEqual({ p_id: 'rental-offer', p_partner: 'rental-partner', p_vehicle_class: 'sedan', p_pickup: 'Saúde', p_return: 'Jabaquara',
      p_starts_at: DAY + 'T12:00:30Z', p_ends_at: DAY + 'T16:00:30Z', p_min_licence_years: 2, p_price_cents: 21550, p_deposit_cents: 50000,
      p_fuel_rule: 'full_to_full', p_coverage: 'Cobertura ensaio', p_units: 3, p_enabled: false });
  });
  it('encaminha à reserva indicada e usa a operação existente para encerrar o contrato', async () => {
    world.answers.admin_ride_rentals = { ...rentals, bookings: [rentalBooking('reserva-alvo'), rentalBooking('reserva-outra')] };
    open('locacao&registro=reserva-alvo');
    const booking = within(await screen.findByRole('listitem', { name: 'Reserva reserva-alvo' }));
    expect(screen.queryByRole('listitem', { name: 'Reserva reserva-outra' })).toBeNull();
    fireEvent.click(booking.getByRole('button', { name: 'Encerrar contrato' }));
    expect(await screen.findByText('Etapa registrada no ensaio.')).toBeVisible();
    expect(called('admin_advance_ride_rental')[0]).toMatchObject({ p_booking: 'reserva-alvo', p_action: 'close' });
  });
  it('cadastra parceiro autônomo com documentos e suporte remoto', async () => {
    open('autonomo');
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar parceiro autônomo' }));
    const f = form('Cadastro de parceiro de veículo autônomo');
    change(f, 'Nome do parceiro', 'Novo parceiro'); change(f, 'Parceiro de tecnologia', 'Tecnologia');
    change(f, 'Referência do contrato operacional', 'ficticio-contrato'); change(f, 'Referência do seguro', 'ficticio-seguro');
    change(f, 'Referência da autorização local', 'ficticio-autorizacao'); change(f, 'Canal de suporte remoto do parceiro', 'Central remota');
    change(f, 'Válido até (São Paulo)', DAY);
    fireEvent.click(f.getByRole('button', { name: 'Salvar parceiro autônomo' }));
    expect(await screen.findByText('Parceiro de veículo autônomo salvo.')).toBeVisible();
    expect(called('admin_save_ride_av_partner')[0]).toEqual({ p_id: expect.stringMatching(UUID), p_name: 'Novo parceiro', p_technology_partner: 'Tecnologia', p_contract_ref: 'ficticio-contrato',
      p_insurance_ref: 'ficticio-seguro', p_authorization_ref: 'ficticio-autorizacao', p_support_channel: 'Central remota', p_valid_until: END, p_enabled: false });
    fireEvent.click(f.getByRole('button', { name: 'Salvar parceiro autônomo' }));
    await waitFor(() => expect(called('admin_save_ride_av_partner')).toHaveLength(2));
    expect(called('admin_save_ride_av_partner')[1]).toEqual(called('admin_save_ride_av_partner')[0]);
  });
  it('edita zona, registra suspensão e retira ambos os limites diários juntos', async () => {
    open('autonomo');
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar Parceiro de ensaio · Zona piloto' }));
    const f = form('Cadastro de zona de veículo autônomo');
    fireEvent.click(f.getByLabelText('Jabaquara')); fireEvent.click(f.getByLabelText('Operação limitada a horários diários'));
    change(f, 'Motivo de suspensão da zona (opcional)', 'Chuva acima do limite');
    expectAccessibleScreen();
    fireEvent.click(f.getByRole('button', { name: 'Salvar zona autônoma' }));
    expect(await screen.findByText('Zona de veículo autônomo salva.')).toBeVisible();
    expect(called('admin_save_ride_av_zone')[0]).toEqual({ p_id: 'zone', p_partner: 'av-partner', p_name: 'Zona piloto', p_areas: ['Saúde', 'Jabaquara'], p_open_from: null, p_open_until: null,
      p_conditions: 'Tempo seco', p_paused_reason: 'Chuva acima do limite', p_fare_cents: 2500, p_enabled: false });
  });
  it('mostra o registro AV encaminhado mesmo após o término e não oferece eventos de ensaio fora da simulação', async () => {
    world.answers.admin_ride_av_registry = { ...av, simulation: false, trips: [avTrip('viagem-alvo'), { ...avTrip('viagem-outra'), simulation: false, state: 'in_trip' }] };
    open('autonomo&registro=viagem-alvo');
    expect(await screen.findByRole('listitem', { name: 'Viagem viagem-alvo' })).toBeVisible();
    expect(screen.queryByRole('listitem', { name: 'Viagem viagem-outra' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas as viagens' }));
    expect(await screen.findByRole('listitem', { name: 'Viagem viagem-outra' })).toBeVisible();
    expect(screen.queryByRole('group', { name: /Evento de ensaio do parceiro/ })).toBeNull();
  });
});
