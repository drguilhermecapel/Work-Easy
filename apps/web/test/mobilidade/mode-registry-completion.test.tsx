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
const world = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, calls: [] as [string, Record<string, unknown> | undefined][], denied: false, failNext: '', errors: {} as Record<string, string> }));
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../services/client', async (original) => ({
  ...(await original<typeof import('../../services/client')>()),
  db: () => ({ rpc: async (name: string, args?: Record<string, unknown>) => {
    world.calls.push([name, args]);
    if (world.denied) return { data: null, error: { code: 'P0001', message: 'not_allowed' } };
    if (world.errors[name]) return { data: null, error: { code: 'P0001', message: world.errors[name] } };
    if (world.failNext === name) { world.failNext = ''; throw new TypeError('Failed to fetch'); }
    return { data: world.answers[name] ?? {}, error: null };
  } }),
}));
const DAY = lastBookableDayInSaoPaulo(new Date(), 60), END = validityEnd(DAY)!.toISOString();
const PRECISE_END = DAY + 'T12:34:56.789Z';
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
    conditions: 'Tempo seco', paused_reason: null, fare_cents: 2500, enabled: false, configured_enabled: false, support_channel: 'Central remota' }], trips: [],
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
  world.calls = []; world.denied = false; world.failNext = ''; world.errors = {};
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
  it('confirma as paradas antes de remover conexão pela RPC auditada', async () => {
    world.answers.admin_ride_transit_registry = { ...transit, connections: [{ from_line: 'line-a', from_seq: 2, to_line: 'line-b', to_seq: 1, walk_minutes: 4, step_free: true, note: null }] };
    world.answers.admin_remove_ride_transit_connection = true;
    open('transito');
    fireEvent.click(await screen.findByRole('button', { name: 'Remover conexão' }));
    const f = form('Remover conexão entre linhas');
    expect(f.getByText(/Terminal \(A1 · Linha A\) e Estação \(B1 · Linha B\)/)).toBeVisible();
    expect(called('admin_remove_ride_transit_connection')).toHaveLength(0);
    expectAccessibleScreen();
    fireEvent.click(f.getByRole('button', { name: 'Confirmar remoção da conexão' }));
    expect(await screen.findByText('Conexão removida.')).toBeVisible();
    expect(called('admin_remove_ride_transit_connection')[0]).toEqual({ p_from_line: 'line-a', p_from_seq: 2, p_to_line: 'line-b', p_to_seq: 1 });
  });
  it('explica a recusa do servidor ao mudar a identidade de uma parada conectada', async () => {
    world.errors.admin_save_ride_transit_line = 'ride_transit_connection_in_use';
    open('transito');
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar A1 · Linha A' }));
    const f = form('Cadastro de linha e paradas');
    change(f, 'Nome da parada 2', 'Outro terminal');
    fireEvent.click(f.getByRole('button', { name: 'Salvar linha e paradas' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Remova a conexão no cadastro antes de mudar a área, o nome ou a ordem da parada.');
    expect(screen.queryByText('Linha e paradas salvas.')).toBeNull();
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
    world.answers.admin_ride_rental_booking = rentalBooking('reserva-alvo');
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
    world.answers.admin_ride_av_trip = { ...avTrip('viagem-alvo'), simulation: false };
    open('autonomo&registro=viagem-alvo');
    expect(await screen.findByRole('listitem', { name: 'Viagem viagem-alvo' })).toBeVisible();
    expect(screen.queryByRole('listitem', { name: 'Viagem viagem-outra' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas as viagens' }));
    expect(await screen.findByRole('listitem', { name: 'Viagem viagem-outra' })).toBeVisible();
    expect(screen.queryByRole('group', { name: /Evento de ensaio do parceiro/ })).toBeNull();
  });

  it('preserva a configuração da zona quando o parceiro desligado torna a disponibilidade efetiva falsa', async () => {
    world.answers.admin_ride_av_registry = { ...av, zones: [{ ...av.zones[0], configured_enabled: true, enabled: false }] };
    open('autonomo');
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar Parceiro de ensaio · Zona piloto' }));
    const f = form('Cadastro de zona de veículo autônomo');
    expect(f.getByLabelText('Zona habilitada no catálogo')).toBeChecked();
    expect(screen.getByText(/Habilitada · parceiro desabilitado/)).toBeVisible();
    change(f, 'Preço da viagem na zona (R$)', '27,50');
    fireEvent.click(f.getByRole('button', { name: 'Salvar zona autônoma' }));
    expect(await screen.findByText('Zona de veículo autônomo salva.')).toBeVisible();
    expect(called('admin_save_ride_av_zone')[0]).toMatchObject({ p_id: 'zone', p_enabled: true, p_fare_cents: 2750 });
    fireEvent.click(f.getByLabelText('Zona habilitada no catálogo'));
    fireEvent.click(f.getByRole('button', { name: 'Salvar zona autônoma' }));
    await waitFor(() => expect(called('admin_save_ride_av_zone')).toHaveLength(2));
    expect(called('admin_save_ride_av_zone')[1]).toMatchObject({ p_id: 'zone', p_enabled: false });
  });

  it('busca contrato antigo pelo ID da revisão e recarrega seu estado após a conciliação', async () => {
    world.answers.admin_ride_rentals = { ...rentals, bookings: [rentalBooking('reserva-recente')] };
    world.answers.admin_ride_rental_booking = rentalBooking('reserva-antiga');
    open('locacao&registro=reserva-antiga');
    const b = within(await screen.findByRole('listitem', { name: 'Reserva reserva-antiga' }));
    expect(called('admin_ride_rental_booking')[0]).toEqual({ p_booking: 'reserva-antiga' });
    expect(screen.queryByRole('listitem', { name: 'Reserva reserva-recente' })).toBeNull();
    world.answers.admin_ride_rental_booking = { ...rentalBooking('reserva-antiga'), state: 'closed' };
    fireEvent.click(b.getByRole('button', { name: 'Encerrar contrato' }));
    await waitFor(() => expect(called('admin_ride_rental_booking').length).toBeGreaterThan(1));
    expect(await b.findByText(/Encerrada/)).toBeVisible();
    expect(called('admin_advance_ride_rental')[0]).toMatchObject({ p_booking: 'reserva-antiga', p_action: 'close' });
    expect(b.queryByRole('button', { name: 'Encerrar contrato' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todos os contratos' }));
    expect(await screen.findByRole('listitem', { name: 'Reserva reserva-recente' })).toBeVisible();
  });

  it('busca viagem antiga com suporte pelo ID e atualiza o caso sem eventos de ensaio no ambiente real', async () => {
    const stopped: AvTrip = { ...avTrip('viagem-antiga'), simulation: false, state: 'safe_stop',
      support: { opened_at: END, resolved_at: null, code: null, channel: 'Central remota' } };
    world.answers.admin_ride_av_registry = { ...av, simulation: false, trips: [avTrip('viagem-recente')] };
    world.answers.admin_ride_av_trip = stopped;
    open('autonomo&registro=viagem-antiga');
    const t = within(await screen.findByRole('listitem', { name: 'Viagem viagem-antiga' }));
    expect(called('admin_ride_av_trip')[0]).toEqual({ p_trip: 'viagem-antiga' });
    expect(screen.queryByRole('listitem', { name: 'Viagem viagem-recente' })).toBeNull();
    expect(t.queryByRole('group', { name: /Evento de ensaio do parceiro/ })).toBeNull();
    world.answers.admin_ride_av_trip = { ...stopped, state: 'completed', support: { ...stopped.support, resolved_at: END, code: 'assisted' } };
    fireEvent.click(t.getByRole('button', { name: 'Encerrar: atendido pela central remota' }));
    await waitFor(() => expect(called('admin_ride_av_trip').length).toBeGreaterThan(1));
    expect(await screen.findByRole('heading', { name: 'Registro encaminhado' })).toBeVisible();
    expect(called('admin_resolve_ride_av_support')[0]).toEqual({ p_trip: 'viagem-antiga', p_code: 'assisted' });
    expect(screen.queryByRole('group', { name: /Encerrar suporte remoto/ })).toBeNull();
  });

  it.each([
    ['locacao', 'admin_ride_rental_booking', 'admin_ride_rentals', { ...rentals, bookings: [rentalBooking('registro-negado')] }, 'Reserva registro-negado'],
    ['autonomo', 'admin_ride_av_trip', 'admin_ride_av_registry', { ...av, trips: [avTrip('registro-negado')] }, 'Viagem registro-negado'],
  ] as const)('respeita a recusa da consulta exata em %s sem usar o registro da lista como alternativa', async (panel, rpc, registry, data, label) => {
    world.answers[registry] = data;
    world.errors[rpc] = 'not_allowed';
    open(panel + '&registro=registro-negado');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(called(rpc)).toHaveLength(1);
    expect(screen.queryByRole('listitem', { name: label })).toBeNull();
  });

  it.each([
    { panel: 'compartilhadas', registry: 'admin_ride_pool_registry',
      data: { ...pool, policies: [{ destination_area: 'Jabaquara', seats_total: 3, share_bps: 7000, extra_seat_bps: 3000,
        window_minutes: 15, evidence_ref: 'EVIDENCIA-POLITICA', valid_until: PRECISE_END, enabled: false }] },
      edit: 'Alterar política de Jabaquara', form: 'Política de viagem compartilhada', field: 'Lugares por viagem', value: '4',
      save: 'Salvar política compartilhada', rpc: 'admin_save_ride_pool_policy', arg: 'p_valid_until' },
    { panel: 'compartilhadas', registry: 'admin_ride_pool_registry', data: { ...pool, corridors: [{ ...pool.corridors[0], valid_until: PRECISE_END }] },
      edit: 'Alterar Corredor de ensaio', form: 'Cadastro de corredor compartilhado', field: 'Preço por assento (R$)', value: '12,00',
      save: 'Salvar corredor compartilhado', rpc: 'admin_save_ride_pool_corridor', arg: 'p_valid_until' },
    { panel: 'transito', registry: 'admin_ride_transit_registry', data: { ...transit, operators: [{ ...transit.operators[0], valid_until: PRECISE_END }] },
      edit: 'Alterar Operador de ensaio', form: 'Cadastro de operador de transporte', field: 'Nome do operador', value: 'Operador revisado',
      save: 'Salvar operador', rpc: 'admin_save_ride_transit_operator', arg: 'p_valid_until' },
    { panel: 'transito', registry: 'admin_ride_transit_registry', data: { ...transit, lines: [{ ...transit.lines[0], licence_until: PRECISE_END }] },
      edit: 'Alterar A1 · Linha A', form: 'Cadastro de linha e paradas', field: 'Nome da linha', value: 'Linha revisada',
      save: 'Salvar linha e paradas', rpc: 'admin_save_ride_transit_line', arg: 'p_licence_until' },
    { panel: 'transito', registry: 'admin_ride_transit_registry', data: { ...transit, inventory: [{ operator_id: 'operator', area: 'Saúde', kind: 'bike', units: 3,
        taken: 1, evidence_ref: 'EVIDENCIA-INVENTARIO', valid_until: PRECISE_END }] },
      edit: 'Alterar Operador de ensaio · Bicicletas · Saúde', form: 'Disponibilidade por operador e área', field: 'Unidades simultâneas', value: '4',
      save: 'Salvar disponibilidade', rpc: 'admin_save_ride_transit_inventory', arg: 'p_valid_until' },
    { panel: 'locacao', registry: 'admin_ride_rentals', data: { ...rentals, partners: [{ ...rentals.partners[0], valid_until: PRECISE_END }] },
      edit: 'Alterar Locadora de ensaio', form: 'Cadastro de locadora', field: 'Comissão contratada (%)', value: '12,50',
      save: 'Salvar locadora', rpc: 'admin_save_ride_rental_partner', arg: 'p_valid_until' },
    { panel: 'autonomo', registry: 'admin_ride_av_registry', data: { ...av, partners: [{ ...av.partners[0], valid_until: PRECISE_END }] },
      edit: 'Alterar Parceiro de ensaio', form: 'Cadastro de parceiro de veículo autônomo', field: 'Canal de suporte remoto do parceiro', value: 'Central revisada',
      save: 'Salvar parceiro autônomo', rpc: 'admin_save_ride_av_partner', arg: 'p_valid_until' },
  ])('conserva a validade exata ao editar outro campo de $form', async (scenario) => {
    world.answers[scenario.registry] = scenario.data;
    open(scenario.panel);
    fireEvent.click(await screen.findByRole('button', { name: scenario.edit }));
    const f = form(scenario.form);
    expect(f.getByLabelText('Válido até (São Paulo)')).toHaveValue(DAY);
    change(f, scenario.field, scenario.value);
    fireEvent.click(f.getByRole('button', { name: scenario.save }));
    await waitFor(() => expect(called(scenario.rpc)).toHaveLength(1));
    expect(called(scenario.rpc)[0][scenario.arg]).toBe(PRECISE_END);
  });

  it('converte uma nova data escolhida para o fim desse dia em São Paulo', async () => {
    world.answers.admin_ride_rentals = { ...rentals, partners: [{ ...rentals.partners[0], valid_until: PRECISE_END }] };
    open('locacao');
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar Locadora de ensaio' }));
    const f = form('Cadastro de locadora');
    const nextDay = lastBookableDayInSaoPaulo(new Date(), 61);
    change(f, 'Válido até (São Paulo)', nextDay);
    fireEvent.click(f.getByRole('button', { name: 'Salvar locadora' }));
    await waitFor(() => expect(called('admin_save_ride_rental_partner')).toHaveLength(1));
    expect(called('admin_save_ride_rental_partner')[0].p_valid_until).toBe(validityEnd(nextDay)!.toISOString());
  });
});
