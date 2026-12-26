import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { simples } from '../../copy/trabalho/simples';
import { onOldScreens } from '../fixtures/telasAntigas';
import { baseTables, functionError, isEq, occupationRow, ok, policyRow, providerRow, ruleError, signInProvider, type ProFake, type TableCall } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;
const t = simples.agenda;

const inValues = (call: TableCall): string[] => (call.filters.find(([op]) => op === 'in')?.[2] as string[] | undefined) ?? [];

let availability: Array<Record<string, unknown>>;
let timeOff: Array<Record<string, unknown>>;
let bookings: Array<Record<string, unknown>>;
let laborLock: boolean;

const booking = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  client_id: null,
  provider_client_id: 'cli-1',
  occupation_slug: 'diarista',
  period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)',
  price_cents: 15000,
  status: 'accepted',
  origin: 'own',
  platform_fee_cents: 0,
  notes: null,
  canceled_reason: null,
  created_at: '2030-01-01T12:00:00Z',
  ...overrides,
});

const setup = () => {
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    provider_occupations: () => ok([occupationRow('diarista')]),
    occupation_policies: (call: TableCall) =>
      ok([policyRow('diarista', { labor_lock: laborLock, price_units: ['dia'] })].filter(row => inValues(call).includes(row.occupation_slug))),
    platform_settings: () =>
      ok([
        { key: 'labor_lock_days_per_week', value: 2 },
        { key: 'proposal_limit', value: 3 },
      ]),
    provider_clients: () => ok([{ id: 'cli-1', client_id: null, name: 'Carlos Dias', phone: '+5511987654321', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z' }]),
    availability: (call: TableCall) => {
      if (call.op === 'insert') {
        const row = { id: `a-${availability.length + 1}`, ...(call.payload as object) };
        availability = [...availability, row];
        return ok(row);
      }
      if (call.op === 'delete') {
        availability = availability.filter(item => !isEq(call, 'id', item.id));
        return ok(null);
      }
      return ok(availability);
    },
    time_off: (call: TableCall) => {
      if (call.op === 'insert') {
        const payload = call.payload as { period: string };
        // PostgREST prints the range as Postgres does
        const [start, end] = payload.period.slice(1, -1).split(',');
        timeOff = [...timeOff, { id: `t-${timeOff.length + 1}`, period: `["${start}","${end}")` }];
        return ok(null);
      }
      if (call.op === 'delete') {
        timeOff = timeOff.filter(item => !isEq(call, 'id', item.id));
        return ok(null);
      }
      return ok(timeOff);
    },
    bookings: () => ok(bookings),
    profiles: () => ok([]),
  };
};

beforeEach(() => {
  sessionStorage.clear();
  fake.reset();
  signInProvider(fake);
  availability = [];
  timeOff = [];
  bookings = [];
  laborLock = true;
  setup();
  fake.rpcs.team_shift_agenda = () => ok([]);
});

const fillBooking = async (user: ReturnType<typeof userEvent.setup>, overrides: { price?: string } = {}) => {
  await user.selectOptions(await screen.findByLabelText('Cliente'), 'cli-1');
  fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2030-01-15' } });
  fireEvent.change(screen.getByLabelText(t.das), { target: { value: '09:00' } });
  fireEvent.change(screen.getByLabelText(t.ate), { target: { value: '13:00' } });
  await user.type(screen.getByLabelText('Valor combinado (R$)'), overrides.price ?? '150,00');
};

describe('/pro/agenda: planning a trip', () => {
  onOldScreens();
  const future = '2030-01-15T11:00:00Z';
  const route = {
    id: 'route-1',
    booking_id: 'platform-1',
    status: 'verified',
    can_quote: true,
    origin_area: 'Centro',
    destination_area: 'Jardins',
    minutes: 18,
    meters: 3500,
    valid_until: future,
    origin: { label: 'Endereço reservado', lat: 0, lng: 0 },
  };
  const quote = {
    booking_id: 'platform-1',
    environment: 'simulation',
    expires_at: '2030-01-15T11:15:00Z',
    status: 'awaiting_consent',
    total_cents: 2780,
    legs: [{ seq: 1, route_id: 'route-1', origin: 'Centro', destination: 'Jardins', duration_minutes: 18, meters: 3500 }],
  };
  const dashboard = (quotes: Array<Record<string, unknown>>, overrides: Record<string, unknown> = {}) => ({
    enabled: true, quote_enabled: true, simulation: true, quotes, ...overrides,
  });
  const openEstimate = async () => {
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    const button = await screen.findByRole('button', { name: 'Conferir deslocamento' });
    expect(fake.rpcCalls.some(call => call.name.startsWith('ride_'))).toBe(false);
    await user.click(button);
    return user;
  };

  beforeEach(() => {
    bookings = [booking('platform-1', { origin: 'platform', client_id: 'client-1', provider_client_id: null })];
    fake.rpcs.ride_dashboard = () => ok(dashboard([quote]));
    fake.rpcs.ride_route_cases = () => ok([route]);
  });

  it('shows only the matching measured trip and respects a price reserved to the payer', async () => {
    const user = await openEstimate();
    expect(await screen.findByText('Centro → Jardins · 18 min')).toBeInTheDocument();
    expect(screen.getByText('Simulação de deslocamento')).toBeInTheDocument();
    expect(screen.getByText(/Total da cotação R\$\s*27,80/)).toBeInTheDocument();
    expect(screen.getByText(/Trajeto e duração da medição/)).toBeInTheDocument();
    expect(screen.getByText('Válida até', { exact: false }).querySelector('time')).toHaveAttribute('datetime', new Date(future).toISOString());
    expect(screen.queryByText('Endereço reservado')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir mobilidade do atendimento' })).toHaveAttribute('href', '/atendimentos/platform-1/mobilidade');

    fake.rpcs.ride_dashboard = () => ok(dashboard([{ ...quote, total_cents: null }]));
    await user.click(screen.getByRole('button', { name: 'Atualizar estimativa' }));
    expect(await screen.findByText('Valor reservado ao pagador.')).toBeInTheDocument();
    expect(screen.queryByText(/27,80/)).not.toBeInTheDocument();
    expect(fake.rpcCalls.filter(call => call.name.startsWith('ride_')).map(call => call.name)).toEqual([
      'ride_dashboard', 'ride_route_cases', 'ride_dashboard', 'ride_route_cases',
    ]);
  });

  it('withdraws a measurement that expires while the agenda is open', async () => {
    // Move the clock independently of userEvent and the real timers used by the test runner.
    let now = Date.parse(future) - 100;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      await openEstimate();
      expect(await screen.findByText('Centro → Jardins · 18 min')).toBeInTheDocument();
      now = Date.parse(future);
      expect(await screen.findByText(/Combine o deslocamento manualmente/)).toBeInTheDocument();
      expect(screen.queryByText(/27,80/)).not.toBeInTheDocument();
      expect(fake.rpcCalls.filter(call => call.name === 'ride_dashboard')).toHaveLength(1);
    } finally {
      clock.mockRestore();
    }
  });

  it('rechecks a withdrawn quote when returning to the tab before its original expiry', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      await openEstimate();
      expect(await screen.findByText('Centro → Jardins · 18 min')).toBeInTheDocument();
      fake.rpcs.ride_dashboard = () => ok(dashboard([{ ...quote, status: 'rejected' }]));

      fireEvent(document, new Event('visibilitychange'));
      expect(fake.rpcCalls.filter(call => call.name === 'ride_dashboard')).toHaveLength(1);

      visibility.mockReturnValue('visible');
      fireEvent(document, new Event('visibilitychange'));
      expect(await screen.findByText(/Combine o deslocamento manualmente/)).toBeInTheDocument();
      expect(screen.queryByText(/27,80|Centro → Jardins/)).not.toBeInTheDocument();
      expect(fake.rpcCalls.filter(call => call.name.startsWith('ride_')).map(call => call.name)).toEqual([
        'ride_dashboard', 'ride_route_cases', 'ride_dashboard',
      ]);
    } finally {
      visibility.mockRestore();
    }
  });

  it.each([
    ['módulo desativado', dashboard([quote], { enabled: false }), route],
    ['cotação vencida', dashboard([{ ...quote, expires_at: '2020-01-01T00:00:00Z' }]), route],
    ['cotação substituída', dashboard([{ ...quote, status: 'rejected' }, quote]), route],
    ['cotação de outro atendimento', dashboard([{ ...quote, booking_id: 'other' }]), route],
    ['cotação de outro ambiente', dashboard([{ ...quote, environment: 'live' }]), route],
    ['trecho sem medição individual', dashboard([{ ...quote, legs: [{ ...quote.legs[0], route_id: null }] }]), route],
    ['medição vencida', dashboard([quote]), { ...route, valid_until: '2020-01-01T00:00:00Z' }],
    ['medição de outro atendimento', dashboard([quote]), { ...route, booking_id: 'other' }],
    ['medição divergente', dashboard([quote]), { ...route, minutes: 27 }],
    ['falha de consulta', null, route],
  ])('preserves manual scheduling when the estimate cannot be shown (%s)', async (_scenario, response, routeResponse) => {
    fake.rpcs.ride_dashboard = () => response ? ok(response) : ruleError('not_allowed');
    fake.rpcs.ride_route_cases = () => ok([routeResponse]);
    await openEstimate();
    expect(await screen.findByText(/Combine o deslocamento manualmente/)).toBeInTheDocument();
    expect(screen.queryByText(/27,80|Centro → Jardins/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Cliente')).toBeEnabled();
    expect(fake.rpcCalls.some(call => ['ride_quote', 'ride_consent'].includes(call.name))).toBe(false);
  });
});

describe('/pro/agenda: labor rule notice', () => {
  it('warns about the weekly limit of domestic occupations, with the number from the settings', async () => {
    renderPro('/pro/agenda');
    const notice = await screen.findByRole('note', { name: /Limite de 2 dias por semana com o mesmo cliente/ });
    expect(notice).toHaveTextContent(t.limite('Diarista'));
  });

  it('shows no notice for an occupation without the labor lock', async () => {
    laborLock = false;
    renderPro('/pro/agenda');
    await screen.findByRole('heading', { name: 'Próximos atendimentos' });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});

describe('/pro/agenda: weekly hours and days off', () => {
  onOldScreens();

  it('adds and removes a weekly window', async () => {
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    expect(await screen.findByText('Você ainda não definiu horários.')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Dia da semana'), '3');
    await user.click(screen.getByRole('button', { name: 'Adicionar horário' }));
    expect(await screen.findByText('09:00 às 18:00')).toBeInTheDocument();
    const insert = fake.tableCalls.find(call => call.table === 'availability' && call.op === 'insert');
    expect(insert?.payload).toEqual({ provider_id: 'prov-1', weekday: 3, start_time: '09:00', end_time: '18:00' });
    expect(screen.getByText('Quarta-feira', { selector: 'span' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remover Quarta-feira, 09:00 às 18:00' }));
    await waitFor(() => expect(screen.queryByText('09:00 às 18:00')).not.toBeInTheDocument());
  });

  it('refuses a window that ends before it starts', async () => {
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await screen.findByText('Você ainda não definiu horários.');
    fireEvent.change(screen.getByLabelText('Das'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '09:00' } });
    await user.click(screen.getByRole('button', { name: 'Adicionar horário' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O horário de término precisa ser depois do início.');
    expect(availability).toEqual([]);
  });

  it('adds days off as whole São Paulo days and lists them', async () => {
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    expect(await screen.findByText('Nenhuma folga marcada.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Primeiro dia'), { target: { value: '2030-02-04' } });
    fireEvent.change(screen.getByLabelText('Último dia'), { target: { value: '2030-02-06' } });
    await user.click(screen.getByRole('button', { name: 'Adicionar folga' }));

    expect(await screen.findByText('04/02/2030 a 06/02/2030')).toBeInTheDocument();
    const insert = fake.tableCalls.find(call => call.table === 'time_off' && call.op === 'insert');
    expect(insert?.payload).toEqual({ provider_id: 'prov-1', period: '[2030-02-04T03:00:00.000Z,2030-02-07T03:00:00.000Z)' });

    await user.click(screen.getByRole('button', { name: 'Remover folga de 04/02/2030 a 06/02/2030' }));
    expect(await screen.findByText('Nenhuma folga marcada.')).toBeInTheDocument();
  });

  it('asks for the first day of a day off that has none, and saves nothing', async () => {
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await screen.findByText('Nenhuma folga marcada.');
    await user.click(screen.getByRole('button', { name: 'Adicionar folga' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha o primeiro dia da folga.');
    expect(fake.tableCalls.some(call => call.table === 'time_off' && call.op === 'insert')).toBe(false);
  });
});

describe('/pro/agenda: a day off on the simple screen', () => {
  it('says it was marked, with the focus there, and stops saying it once it is taken back', async () => {
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await screen.findByText('Nenhuma folga marcada.');
    fireEvent.change(screen.getByLabelText('Primeiro dia'), { target: { value: '2030-02-04' } });
    await user.click(screen.getByRole('button', { name: 'Adicionar folga' }));
    await waitFor(() => expect(screen.getByText(t.folgaMarcada)).toHaveFocus());

    await user.click(await screen.findByRole('button', { name: 'Remover folga de 04/02/2030' }));
    expect(await screen.findByText('Nenhuma folga marcada.')).toBeInTheDocument();
    // "Folga marcada." next to "Nenhuma folga marcada." would say both things
    expect(screen.queryByText(t.folgaMarcada)).not.toBeInTheDocument();
  });
});

describe('/pro/agenda: own booking', () => {
  it('creates the booking from a CRM client, in São Paulo time and cents', async () => {
    fake.rpcs.create_own_booking = () => {
      bookings = [booking('b-1')];
      return ok('b-1');
    };
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await fillBooking(user);
    await user.click(screen.getByRole('button', { name: t.marcar }));

    expect(await screen.findByText(t.marcado)).toBeInTheDocument();
    expect(fake.rpcCalls.find(call => call.name === 'create_own_booking')?.args).toEqual({
      p_provider_client: 'cli-1',
      p_occupation: 'diarista',
      p_period: '[2030-01-15T12:00:00.000Z,2030-01-15T16:00:00.000Z)',
      p_price_cents: 15000,
      p_notes: null,
    });
    // The new booking is in the list, with a link to charge it
    expect(await screen.findByText('15/01/2030, 09:00 às 13:00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cobrar' })).toHaveAttribute('href', '/pro/cobrancas?atendimento=b-1');
  });

  it('says why the third day of the week is refused (labor_lock)', async () => {
    fake.rpcs.create_own_booking = () => ruleError('labor_lock');
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await fillBooking(user);
    await user.click(screen.getByRole('button', { name: t.marcar }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('passaria do limite semanal de dias com o mesmo profissional para esta família');
    expect(alert).not.toHaveTextContent(/contrate diretamente|mesma casa/);
    expect(alert).toHaveTextContent('LC 150/2015');
    expect(screen.queryByText(t.marcado)).not.toBeInTheDocument();
  });

  it('says the time is taken (slot_unavailable), also when the exclusion constraint answers', async () => {
    fake.rpcs.create_own_booking = () => ruleError('slot_unavailable');
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await fillBooking(user);
    await user.click(screen.getByRole('button', { name: t.marcar }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este horário não está mais livre');

    fake.rpcs.create_own_booking = () => ({ data: null, error: { code: '23P01', message: 'conflicting key value violates exclusion constraint' } });
    await user.click(screen.getByRole('button', { name: t.marcar }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Este horário não está mais livre'));
  });

  it('asks for the day and the hours before the price, in the order of the form', async () => {
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await user.click(await screen.findByRole('button', { name: t.marcar }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.faltaHora);
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking')).toEqual([]);
  });

  it('checks the typed values before calling the database', async () => {
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await fillBooking(user, { price: 'barato' });
    await user.click(screen.getByRole('button', { name: t.marcar }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe o valor combinado em reais');
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking')).toEqual([]);
  });

  it('sends the provider to the CRM when there are no clients yet', async () => {
    fake.tables.provider_clients = () => ok([]);
    renderPro('/pro/agenda');
    const link = await screen.findByRole('link', { name: 'Clientes' });
    expect(link).toHaveAttribute('href', '/pro/clientes');
    expect(screen.queryByRole('button', { name: t.marcar })).not.toBeInTheDocument();
  });

  it('offers only clients of origin "own": create_own_booking refuses the ones that came by the platform', async () => {
    const client = (id: string, name: string, origin: string) => ({ id, client_id: null, name, phone: null, email: null, notes: null, origin, created_at: '2026-10-01T00:00:00Z' });
    fake.tables.provider_clients = () => ok([client('cli-1', 'Carlos Dias', 'own'), client('cli-2', 'Paula Plataforma', 'platform')]);
    renderPro('/pro/agenda?cliente=cli-2');
    const select = await screen.findByLabelText('Cliente');
    expect(within(select).getByRole('option', { name: 'Carlos Dias' })).toBeInTheDocument();
    expect(within(select).queryByRole('option', { name: 'Paula Plataforma' })).not.toBeInTheDocument();
    expect(select).toHaveValue(''); // the preset of a platform client is ignored
  });

  it('explains that platform clients are served by requests when no client is the provider\'s own', async () => {
    fake.tables.provider_clients = () =>
      ok([{ id: 'cli-2', client_id: null, name: 'Paula Plataforma', phone: null, email: null, notes: null, origin: 'platform', created_at: '2026-10-01T00:00:00Z' }]);
    renderPro('/pro/agenda');
    expect(await screen.findByText(/primeiro cadastre um cliente seu/)).toBeInTheDocument();
    expect(screen.getByText(/Quem chegou pelo WorkEasy é atendido pelos pedidos/)).toBeInTheDocument();
  });

  it.each([
    ['still being filled in', 'draft', 'Termine o seu cadastro para marcar com um cliente seu.'],
    ['being looked at', 'pending_review', 'Você pode marcar com um cliente seu depois da aprovação.'],
  ])('with the registration %s, says so instead of refusing the form at the end', async (_, status, words) => {
    fake.tables.providers = () => ok(providerRow({ status }));
    renderPro('/pro/agenda?cliente=cli-1');
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.marcar })).not.toBeInTheDocument();
    // The rest of the agenda is already of use
    expect(screen.getByRole('button', { name: 'Adicionar folga' })).toBeInTheDocument();
  });

  it('offers only the works already approved: the database refuses the others', async () => {
    fake.tables.provider_occupations = () => ok([
      { ...occupationRow('pintor', { approved: false }), is_primary: true },
      occupationRow('diarista', { is_primary: false }),
    ]);
    renderPro('/pro/agenda');
    const works = await screen.findByLabelText(t.oQue);
    expect(works).toHaveValue('diarista');
    expect(within(works).getAllByRole('option').map(option => (option as HTMLOptionElement).value)).toEqual(['diarista']);
  });

  it('preselects the client coming from the CRM', async () => {
    renderPro('/pro/agenda?cliente=cli-1');
    expect(await screen.findByLabelText('Cliente')).toHaveValue('cli-1');
  });
});

describe('/pro/agenda: preparing a repeat appointment', () => {
  const finishedOwn = (overrides: Record<string, unknown> = {}) => booking('b-finished', {
    status: 'completed',
    period: '[2026-10-15T12:00:00Z,2026-10-15T14:30:00Z)',
    notes: 'Um detalhe do atendimento anterior',
    ...overrides,
  });

  it('uses the client and duration as draft inputs, preserves the new terms on conflict and requires confirmation again', async () => {
    bookings = [finishedOwn()];
    fake.rpcs.create_own_booking = () => ruleError('slot_unavailable');
    const user = userEvent.setup();
    renderPro('/pro/agenda');

    await user.selectOptions(await screen.findByLabelText('Atendimento anterior (opcional)'), 'b-finished');
    expect(screen.getByLabelText('Cliente')).toHaveValue('cli-1');
    expect(screen.getByLabelText(t.oQue)).toHaveValue('diarista');
    expect(screen.getByLabelText('Dia')).toHaveValue('');
    expect(screen.getByLabelText('Valor combinado (R$)')).toHaveValue('');
    expect(screen.getByLabelText('Observações (opcional)')).toHaveValue('');
    const duration = screen.getByRole('button', { name: 'Usar duração anterior de 2 h 30 min' });
    expect(duration).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2030-02-04' } });
    fireEvent.change(screen.getByLabelText(t.das), { target: { value: '10:15' } });
    await user.click(duration);
    expect(screen.getByLabelText(t.ate)).toHaveValue('12:45');
    await user.type(screen.getByLabelText('Valor combinado (R$)'), '175,00');
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking')).toEqual([]);

    await user.click(screen.getByRole('button', { name: t.marcar }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este horário não está mais livre');
    expect(screen.getByLabelText('Atendimento anterior (opcional)')).toHaveValue('b-finished');
    expect(screen.getByLabelText(t.ate)).toHaveValue('12:45');
    expect(screen.getByLabelText('Valor combinado (R$)')).toHaveValue('175,00');

    fake.rpcs.create_own_booking = () => ok('b-new');
    fireEvent.change(screen.getByLabelText(t.das), { target: { value: '13:00' } });
    await user.click(duration);
    await user.click(screen.getByRole('button', { name: t.marcar }));
    expect(await screen.findByText(t.marcado)).toBeInTheDocument();
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking').map(call => call.args)).toEqual([
      expect.objectContaining({ p_period: '[2030-02-04T13:15:00.000Z,2030-02-04T15:45:00.000Z)', p_price_cents: 17500, p_notes: null }),
      expect.objectContaining({
        p_provider_client: 'cli-1', p_occupation: 'diarista',
        p_period: '[2030-02-04T16:00:00.000Z,2030-02-04T18:30:00.000Z)', p_price_cents: 17500, p_notes: null,
      }),
    ]);
    expect(fake.functionCalls).toEqual([]);
  });

  it('limits references to finished own bookings and leaves a manual end when the slot conflicts or crosses midnight', async () => {
    bookings = [
      finishedOwn(),
      booking('b-platform', { status: 'completed', origin: 'platform' }),
      booking('b-canceled', { status: 'canceled' }),
      booking('b-missing-client', { status: 'released', provider_client_id: 'not-in-crm' }),
      booking('b-no-approval', { status: 'completed', occupation_slug: 'pintor' }),
      booking('b-rejected', { status: 'completed', occupation_slug: 'eletricista' }),
      booking('b-occupied', { period: '[2030-02-04T14:00:00Z,2030-02-04T16:00:00Z)' }),
    ];
    fake.tables.provider_occupations = () => ok([
      occupationRow('diarista'),
      occupationRow('pintor', { approved: false }),
      occupationRow('eletricista', { registry_status: 'rejected' }),
    ]);
    const user = userEvent.setup();
    renderPro('/pro/agenda');

    const reference = await screen.findByLabelText('Atendimento anterior (opcional)');
    expect(within(reference).getAllByRole('option').map(option => (option as HTMLOptionElement).value)).toEqual(['', 'b-finished']);
    await user.selectOptions(reference, 'b-finished');
    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2030-02-04' } });
    fireEvent.change(screen.getByLabelText(t.das), { target: { value: '10:15' } });
    const duration = screen.getByRole('button', { name: 'Usar duração anterior de 2 h 30 min' });
    expect(duration).toBeDisabled();
    expect(screen.getByText(/horário sugerido conflita/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(t.das), { target: { value: '22:30' } });
    expect(duration).toBeDisabled();
    expect(screen.getByText(/término precisa cair no mesmo dia/)).toBeInTheDocument();
    await user.selectOptions(reference, '');
    expect(screen.queryByRole('button', { name: 'Usar duração anterior de 2 h 30 min' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(t.ate), { target: { value: '23:00' } });
    expect(screen.getByLabelText(t.ate)).toHaveValue('23:00');
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking')).toEqual([]);
  });
});

describe('/pro/agenda: recurring appointment suggestions', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-01-08T14:00:00Z'));
    bookings = [booking('b-reference', { status: 'completed', period: '[2030-01-07T12:00:00Z,2030-01-07T14:30:00Z)' })];
  });

  afterEach(() => vi.useRealTimers());

  it('suggests upcoming weekly dates and requires a new agreement and submission for each visit', async () => {
    availability = [{ id: 'a-1', weekday: 1, start_time: '09:00', end_time: '13:00' }];
    timeOff = [{ id: 't-off', period: '[2030-01-14T03:00:00Z,2030-01-15T03:00:00Z)' }];
    fake.rpcs.create_own_booking = args => {
      const id = `b-new-${bookings.length}`;
      bookings = [...bookings, booking(id, { period: args?.p_period, price_cents: args?.p_price_cents })];
      return ok(id);
    };
    const user = userEvent.setup();
    renderPro('/pro/agenda');

    await user.selectOptions(await screen.findByLabelText('Atendimento anterior (opcional)'), 'b-reference');
    await user.selectOptions(screen.getByLabelText('Intervalo entre visitas (opcional)'), '7');
    const suggestions = screen.getByRole('list', { name: 'Próximos horários sugeridos' });
    expect(within(suggestions).getByRole('button', { name: '14/01/2030, 09:00 às 11:30' })).toBeDisabled();
    expect(within(suggestions).getByText('Conflito com atendimento ou folga')).toBeInTheDocument();

    await user.click(within(suggestions).getByRole('button', { name: '21/01/2030, 09:00 às 11:30' }));
    expect(screen.getByLabelText('Dia')).toHaveValue('2030-01-21');
    expect(screen.getByLabelText(t.das)).toHaveValue('09:00');
    expect(screen.getByLabelText(t.ate)).toHaveValue('11:30');
    await user.type(screen.getByLabelText('Valor combinado (R$)'), '180,00');
    const create = screen.getByRole('button', { name: t.marcar });
    const agreed = screen.getByRole('checkbox', { name: 'O cliente confirmou esta visita.' });
    expect(create).toBeDisabled();
    await user.click(agreed);
    fireEvent.change(screen.getByLabelText('Valor combinado (R$)'), { target: { value: '185,00' } });
    expect(agreed).not.toBeChecked();
    expect(create).toBeDisabled();
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking')).toHaveLength(0);

    await user.click(agreed);
    await user.click(create);
    expect(await screen.findByText(t.marcado)).toBeInTheDocument();
    await waitFor(() => expect(within(suggestions).getByRole('button', { name: '21/01/2030, 09:00 às 11:30' })).toBeDisabled());
    expect(screen.getByLabelText('Intervalo entre visitas (opcional)')).toHaveValue('7');

    await user.click(within(suggestions).getByRole('button', { name: '28/01/2030, 09:00 às 11:30' }));
    expect(agreed).not.toBeChecked();
    expect(screen.getByLabelText('Valor combinado (R$)')).toHaveValue('');
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking')).toHaveLength(1);
    await user.type(screen.getByLabelText('Valor combinado (R$)'), '185,00');
    await user.click(agreed);
    await user.click(create);
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking').map(call => call.args)).toEqual([
      expect.objectContaining({ p_period: '[2030-01-21T12:00:00.000Z,2030-01-21T14:30:00.000Z)', p_price_cents: 18500 }),
      expect.objectContaining({ p_period: '[2030-01-28T12:00:00.000Z,2030-01-28T14:30:00.000Z)', p_price_cents: 18500 }),
    ]);
    expect(fake.functionCalls).toEqual([]);
  });

  it('skips elapsed slots, shows declared availability and keeps manual scheduling accessible', async () => {
    vi.setSystemTime(new Date('2030-01-21T14:00:00Z'));
    availability = [{ id: 'a-2', weekday: 2, start_time: '09:00', end_time: '13:00' }];
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await user.selectOptions(await screen.findByLabelText('Atendimento anterior (opcional)'), 'b-reference');
    const interval = screen.getByLabelText('Intervalo entre visitas (opcional)');
    await user.selectOptions(interval, '14');

    const suggestions = screen.getByRole('list', { name: 'Próximos horários sugeridos' });
    expect(within(suggestions).queryByRole('button', { name: /21\/01\/2030/ })).not.toBeInTheDocument();
    expect(within(suggestions).getByRole('button', { name: '04/02/2030, 09:00 às 11:30' })).toBeDisabled();
    expect(within(suggestions).getAllByText('Fora da disponibilidade cadastrada')).toHaveLength(3);
    await user.selectOptions(interval, '');
    expect(screen.queryByRole('list', { name: 'Próximos horários sugeridos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'O cliente confirmou esta visita.' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.marcar })).toBeEnabled();
    expect(fake.rpcCalls.filter(call => call.name === 'create_own_booking')).toHaveLength(0);
  });
});

// The same moves on the simple agenda are in agenda-simples.test.tsx
describe('/pro/agenda: bookings', () => {
  onOldScreens();

  it('keeps refusal available but requires a verified commission before acceptance', async () => {
    bookings = [booking('b-2', { status: 'requested', origin: 'platform' })];
    fake.rpcs.compute_platform_fee = () => ruleError('not_allowed');
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    expect(await screen.findByText(/Não foi possível verificar a comissão/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recusar' })).toBeEnabled();
    fake.rpcs.compute_platform_fee = () => ok(1500);
    await user.click(screen.getByRole('button', { name: 'Consultar novamente' }));
    expect(await screen.findByText(/Comissão de R\$\s15,00/)).toHaveTextContent(/Repasse de R\$\s135,00/);
    expect(screen.getByRole('button', { name: 'Aceitar' })).toBeEnabled();
    expect(fake.rpcCalls.filter(c => c.name === 'transition_booking')).toHaveLength(0);
  });

  it('moves a booking along with transition_booking and translates a refusal', async () => {
    bookings = [booking('b-1', { status: 'accepted' }), booking('b-2', { status: 'requested', origin: 'platform', period: '[2030-01-16T12:00:00Z,2030-01-16T14:00:00Z)' })];
    fake.rpcs.transition_booking = () => ruleError('invalid_transition');
    const user = userEvent.setup();
    renderPro('/pro/agenda');

    const first = (await screen.findByText('15/01/2030, 09:00 às 13:00')).closest('li') as HTMLElement;
    expect(within(first).getByText('Confirmado')).toBeInTheDocument();
    expect(within(first).getByText('Cliente seu')).toBeInTheDocument();
    expect(within(first).getByRole('button', { name: 'Preparar reagendamento' })).toBeInTheDocument();
    await user.click(within(first).getByRole('button', { name: 'Iniciar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta mudança de situação não é permitida agora');
    expect(fake.rpcCalls.find(call => call.name === 'transition_booking')?.args).toEqual({ p_booking: 'b-1', p_to: 'in_progress', p_reason: null });

    // A request from the platform: accept it, or refuse after confirming
    fake.rpcs.transition_booking = () => ok('accepted');
    const second = screen.getByText('16/01/2030, 09:00 às 11:00').closest('li') as HTMLElement;
    expect(within(second).getByText('Pelo WorkEasy')).toBeInTheDocument();
    expect(within(second).queryByRole('link', { name: 'Cobrar' })).not.toBeInTheDocument();
    await user.click(within(second).getByRole('button', { name: 'Aceitar' }));
    await waitFor(() => expect(fake.rpcCalls.filter(call => call.name === 'transition_booking').at(-1)?.args).toEqual({ p_booking: 'b-2', p_to: 'accepted', p_reason: null }));
    await user.click(within(second).getByRole('button', { name: 'Recusar' }));
    await user.click(within(second).getByRole('button', { name: 'Sim' }));
    await waitFor(() => expect(fake.rpcCalls.filter(call => call.name === 'transition_booking').at(-1)?.args).toEqual({ p_booking: 'b-2', p_to: 'canceled', p_reason: null }));
  });

  it('cancels the open charge after canceling an accepted booking (payments-void)', async () => {
    bookings = [booking('b-1', { status: 'accepted' })];
    fake.rpcs.transition_booking = () => ok('canceled');
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    const item = (await screen.findByText('15/01/2030, 09:00 às 13:00')).closest('li') as HTMLElement;
    await user.click(within(item).getByRole('button', { name: 'Cancelar atendimento' }));
    await user.click(within(item).getByRole('button', { name: 'Sim' }));
    await waitFor(() => expect(fake.functionCalls).toEqual([{ name: 'payments-void', body: { booking_id: 'b-1' } }]));
    expect(screen.queryByText(/será cancelada em breve/)).not.toBeInTheDocument();
  });

  it('keeps the cancellation and warns when the charge could not be canceled right away', async () => {
    bookings = [booking('b-1', { status: 'accepted' })];
    fake.rpcs.transition_booking = () => ok('canceled');
    fake.functionsHandlers['payments-void'] = () => functionError(502, 'upstream_error');
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    const item = (await screen.findByText('15/01/2030, 09:00 às 13:00')).closest('li') as HTMLElement;
    await user.click(within(item).getByRole('button', { name: 'Cancelar atendimento' }));
    await user.click(within(item).getByRole('button', { name: 'Sim' }));
    expect(await screen.findByText(/Atendimento cancelado\. A cobrança em aberto será cancelada em breve\./)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not look for a charge when only a request is refused', async () => {
    bookings = [booking('b-2', { status: 'requested', origin: 'platform' })];
    fake.rpcs.transition_booking = () => ok('canceled');
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    const item = (await screen.findByText('15/01/2030, 09:00 às 13:00')).closest('li') as HTMLElement;
    await user.click(within(item).getByRole('button', { name: 'Recusar' }));
    await user.click(within(item).getByRole('button', { name: 'Sim' }));
    await waitFor(() => expect(fake.rpcCalls.filter(call => call.name === 'transition_booking').at(-1)?.args).toEqual({ p_booking: 'b-2', p_to: 'canceled', p_reason: null }));
    expect(fake.functionCalls).toEqual([]);
  });

  it('keeps finished and canceled bookings under "Anteriores"', async () => {
    bookings = [booking('b-1', { status: 'canceled' }), booking('b-2', { status: 'completed', period: '[2030-01-16T12:00:00Z,2030-01-16T14:00:00Z)' })];
    renderPro('/pro/agenda');
    expect(await screen.findByText(/Nenhum atendimento marcado/)).toBeInTheDocument();
    const past = screen.getByRole('heading', { name: 'Anteriores' }).closest('section') as HTMLElement;
    expect(within(past).getByText('Cancelado')).toBeInTheDocument();
    expect(within(past).getByText('Concluído')).toBeInTheDocument();
    // Completed own bookings can still be charged
    expect(within(past).getAllByRole('link', { name: 'Cobrar' })).toHaveLength(1);
  });
});

const words = simples.remarcar;

describe('/pro/agenda: proposing a new time', () => {
  it('lets the provider edit and copy the proposal while keeping the original booking', async () => {
    bookings = [booking('b-1')];
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    const item = (await screen.findByText('15/01/2030, 09:00 às 13:00')).closest('li') as HTMLElement;
    await user.click(within(item).getByRole('button', { name: words.abrir }));
    fireEvent.change(within(item).getByLabelText('Novo dia'), { target: { value: '2030-01-15' } });
    fireEvent.change(within(item).getByLabelText('Novo início'), { target: { value: '09:00' } });
    fireEvent.change(within(item).getByLabelText('Novo término'), { target: { value: '13:00' } });
    await user.click(within(item).getByRole('button', { name: 'Preparar mensagem' }));
    expect(await within(item).findByRole('alert')).toHaveTextContent('Escolha um horário diferente do horário atual.');

    fireEvent.change(within(item).getByLabelText('Novo início'), { target: { value: '10:00' } });
    fireEvent.change(within(item).getByLabelText('Novo término'), { target: { value: '14:00' } });
    await user.click(within(item).getByRole('button', { name: 'Preparar mensagem' }));

    const message = within(item).getByLabelText(words.mensagem) as HTMLTextAreaElement;
    expect(message.value).toContain('15/01/2030, 09:00 às 13:00');
    expect(message.value).toContain('15/01/2030, 10:00 às 14:00');
    expect(message.value).toContain('Você confirma o novo horário?');
    const edited = 'Carlos, você pode confirmar o novo horário das 10h às 14h?';
    fireEvent.change(message, { target: { value: edited } });
    await user.click(within(item).getByRole('button', { name: words.copiar }));
    expect(await navigator.clipboard.readText()).toBe(edited);
    expect(within(item).getByText('15/01/2030, 09:00 às 13:00')).toBeInTheDocument();
    expect(fake.rpcCalls.some(call => ['create_own_booking', 'transition_booking'].includes(call.name))).toBe(false);
    expect(fake.tableCalls.filter(call => call.op !== 'select')).toEqual([]);
    expect(fake.functionCalls).toEqual([]);

    fireEvent.change(within(item).getByLabelText('Novo início'), { target: { value: '11:00' } });
    expect(within(item).queryByRole('button', { name: words.copiar })).not.toBeInTheDocument();
  });

  it('checks other appointments and time off and offers proposals only for a future own booking', async () => {
    bookings = [
      booking('b-1'),
      booking('b-platform', { origin: 'platform', period: '[2030-01-16T14:00:00Z,2030-01-16T17:00:00Z)' }),
      booking('b-started', { status: 'in_progress', period: '[2030-01-17T14:00:00Z,2030-01-17T17:00:00Z)' }),
      booking('b-missing-client', { provider_client_id: 'missing', period: '[2030-01-18T14:00:00Z,2030-01-18T17:00:00Z)' }),
    ];
    timeOff = [{ id: 't-off', period: '[2030-01-19T03:00:00Z,2030-01-20T03:00:00Z)' }];
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    const action = await screen.findByRole('button', { name: words.abrir });
    expect(screen.getAllByRole('button', { name: words.abrir })).toHaveLength(1);
    await user.click(action);
    const form = screen.getByRole('form', { name: 'Proposta de reagendamento' });
    fireEvent.change(within(form).getByLabelText('Novo dia'), { target: { value: '2030-01-16' } });
    fireEvent.change(within(form).getByLabelText('Novo início'), { target: { value: '10:00' } });
    fireEvent.change(within(form).getByLabelText('Novo término'), { target: { value: '12:00' } });
    await user.click(within(form).getByRole('button', { name: 'Preparar mensagem' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Este horário não está mais livre');
    expect(within(form).queryByRole('button', { name: words.copiar })).not.toBeInTheDocument();

    fireEvent.change(within(form).getByLabelText('Novo dia'), { target: { value: '2030-01-19' } });
    await user.click(within(form).getByRole('button', { name: 'Preparar mensagem' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Este horário não está mais livre');
    expect(within(form).queryByLabelText(words.mensagem)).not.toBeInTheDocument();
  });
});

describe('/pro/agenda: confirming a reschedule', () => {
  it('moves the same booking only after the provider confirms the agreement and the server accepts', async () => {
    bookings = [booking('b-1')];
    fake.rpcs.reschedule_own_booking = () => ruleError('slot_unavailable');
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    await user.click(await screen.findByRole('button', { name: words.abrir }));
    const form = screen.getByRole('form', { name: 'Proposta de reagendamento' });
    fireEvent.change(within(form).getByLabelText('Novo dia'), { target: { value: '2030-01-16' } });
    fireEvent.change(within(form).getByLabelText('Novo início'), { target: { value: '10:00' } });
    fireEvent.change(within(form).getByLabelText('Novo término'), { target: { value: '12:00' } });
    await user.click(within(form).getByRole('button', { name: 'Preparar mensagem' }));

    const confirm = within(form).getByRole('button', { name: 'Confirmar novo horário' });
    expect(confirm).toBeDisabled();
    expect(fake.rpcCalls.some(call => call.name === 'reschedule_own_booking')).toBe(false);
    await user.click(within(form).getByRole('checkbox', { name: 'O cliente confirmou esse novo horário.' }));
    await user.click(confirm);
    expect(await within(form).findByRole('alert')).toHaveTextContent('Este horário não está mais livre');
    expect(screen.getByText('15/01/2030, 09:00 às 13:00')).toBeInTheDocument();

    fake.rpcs.reschedule_own_booking = () => {
      bookings = [booking('b-1', { period: '[2030-01-16T13:00:00Z,2030-01-16T15:00:00Z)' })];
      return ok('b-1');
    };
    await user.click(confirm);
    // The form that was tapped left the screen: the answer takes the focus
    await waitFor(() => expect(screen.getByText('Atendimento reagendado.')).toHaveFocus());
    expect(await screen.findByText('16/01/2030, 10:00 às 12:00')).toBeInTheDocument();
    expect(fake.rpcCalls.filter(call => call.name === 'reschedule_own_booking').at(-1)?.args).toEqual({
      p_booking: 'b-1',
      p_expected_period: '[2030-01-15T12:00:00.000Z,2030-01-15T16:00:00.000Z)',
      p_period: '[2030-01-16T13:00:00.000Z,2030-01-16T15:00:00.000Z)',
      p_client_confirmed: true,
    });
    expect(fake.functionCalls).toEqual([]);
  });

  it('answers each change once, always with the focus, and one answer at a time', async () => {
    bookings = [booking('b-1')];
    let day = 15;
    fake.rpcs.reschedule_own_booking = () => {
      day += 1;
      bookings = [booking('b-1', { period: `[2030-01-${day}T13:00:00Z,2030-01-${day}T15:00:00Z)` })];
      return ok('b-1');
    };
    fake.rpcs.transition_booking = () => {
      bookings = [booking('b-1', { status: 'canceled', period: `[2030-01-${day}T13:00:00Z,2030-01-${day}T15:00:00Z)` })];
      return ok('canceled');
    };
    const user = userEvent.setup();
    renderPro('/pro/agenda');
    const reschedule = async (to: number) => {
      await user.click(await screen.findByRole('button', { name: words.abrir }));
      const form = screen.getByRole('form', { name: 'Proposta de reagendamento' });
      fireEvent.change(within(form).getByLabelText('Novo dia'), { target: { value: `2030-01-${to}` } });
      fireEvent.change(within(form).getByLabelText('Novo início'), { target: { value: '10:00' } });
      fireEvent.change(within(form).getByLabelText('Novo término'), { target: { value: '12:00' } });
      await user.click(within(form).getByRole('button', { name: 'Preparar mensagem' }));
      await user.click(within(form).getByRole('checkbox', { name: 'O cliente confirmou esse novo horário.' }));
      await user.click(within(form).getByRole('button', { name: 'Confirmar novo horário' }));
      expect(await screen.findByText(`${to}/01/2030, 10:00 às 12:00`)).toBeInTheDocument();
      await waitFor(() => expect(screen.getByText('Atendimento reagendado.')).toHaveFocus());
    };
    await reschedule(16);
    await reschedule(17);

    await user.click(screen.getByRole('button', { name: simples.trabalho.cancelar }));
    await user.click(screen.getByRole('button', { name: simples.trabalho.cancelarSim }));
    await waitFor(() => expect(screen.getByText(simples.trabalho.cancelado)).toHaveFocus());
    expect(screen.queryByText('Atendimento reagendado.')).not.toBeInTheDocument();
  });
});

describe('/pro/agenda: review link', () => {
  const finished = (id: string, overrides: Record<string, unknown> = {}) =>
    booking(id, {
      origin: 'platform',
      client_id: 'cl-1',
      provider_client_id: null,
      status: 'completed',
      period: '[2026-10-10T12:00:00Z,2026-10-10T14:00:00Z)',
      ...overrides,
    });
  const payment = (bookingId: string, status = 'received') => ({
    id: `pay-${bookingId}`,
    booking_id: bookingId,
    quote_id: null,
    method: 'pix',
    amount_cents: 15000,
    platform_fee_cents: 0,
    status,
    invoice_url: null,
    pix_qr_code: null,
    pix_payload: null,
    due_date: null,
    created_at: '2026-10-10T15:00:00Z',
  });
  const policy = (ranking: boolean) => (call: TableCall) =>
    ok([policyRow('diarista', { labor_lock: false, price_units: ['dia'], rating_ranking: ranking })].filter(row => inValues(call).includes(row.occupation_slug)));
  const GROUP = { name: 'Pedir avaliação do atendimento' };

  it('offers the link to the booking page for a finished job paid in the app', async () => {
    const user = userEvent.setup();
    bookings = [finished('b-done')];
    fake.tables.payments = () => ok([payment('b-done')]);
    fake.tables.occupation_policies = policy(true);
    renderPro('/pro/agenda');

    const group = await screen.findByRole('group', GROUP);
    const href = within(group).getByRole('link', { name: 'Enviar por WhatsApp' }).getAttribute('href') as string;
    expect(href).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(href.split('?text=')[1])).toMatch(/\/atendimentos\/b-done$/);
    await user.click(within(group).getByRole('button', { name: 'Copiar link da avaliação' }));
    expect(await navigator.clipboard.readText()).toMatch(/\/atendimentos\/b-done$/);
  });

  it('offers it only for a finished platform job that was paid, in an occupation that allows public ratings', async () => {
    bookings = [
      finished('b-done'),
      finished('b-unpaid'),
      finished('b-pending'),
      finished('b-own', { origin: 'own', client_id: null, provider_client_id: 'cli-1' }),
      finished('b-active', { status: 'accepted', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)' }),
    ];
    fake.tables.payments = () => ok([payment('b-done'), payment('b-pending', 'pending'), payment('b-own'), payment('b-active')]);
    fake.tables.occupation_policies = policy(true);
    renderPro('/pro/agenda');
    await screen.findByRole('heading', { name: 'Anteriores' });
    expect(screen.getAllByRole('group', GROUP)).toHaveLength(1);
  });

  it('offers it for a job paid directly only when the client confirmed it (DD245)', async () => {
    bookings = [
      finished('b-client', { status: 'released' }),
      finished('b-team', { status: 'released' }),
      finished('b-refunded', { status: 'released' }),
    ];
    const clientId = bookings[0].client_id;
    fake.tables.payments = () => ok([payment('b-refunded', 'refunded')]);
    fake.tables.booking_events = call =>
      ok([{ booking_id: 'b-client', actor_id: clientId }, { booking_id: 'b-team', actor_id: 'admin-1' }, { booking_id: 'b-refunded', actor_id: clientId }]
        .filter(row => inValues(call).includes(row.booking_id)));
    fake.tables.occupation_policies = policy(true);
    renderPro('/pro/agenda');
    const group = await screen.findByRole('group', GROUP);
    expect(decodeURIComponent(within(group).getByRole('link', { name: 'Enviar por WhatsApp' }).getAttribute('href') as string)).toMatch(/b-client$/);
  });

  it('offers nothing when the occupation does not allow public ratings', async () => {
    bookings = [finished('b-done')];
    fake.tables.payments = () => ok([payment('b-done')]);
    fake.tables.occupation_policies = policy(false);
    renderPro('/pro/agenda');
    await screen.findByRole('heading', { name: 'Anteriores' });
    expect(screen.queryByRole('group', GROUP)).not.toBeInTheDocument();
  });

  it('offers nothing, and keeps the agenda, when the payments cannot be read', async () => {
    bookings = [finished('b-done')];
    fake.tables.payments = () => ({ data: null, error: { code: '42501', message: 'rls' } });
    fake.tables.occupation_policies = policy(true);
    renderPro('/pro/agenda');
    await screen.findByRole('heading', { name: 'Anteriores' });
    expect(screen.queryByRole('group', GROUP)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

it('shows the professional’s own team shifts with a link to confirm the assignment', async () => {
  fake.rpcs.team_shift_agenda = () => ok([{
    id: 'shift-a', status: 'assigned', team: 'Equipe Centro', unit: 'Unidade A', sector: 'Recepção',
    occupation_slug: 'folguista', starts_at: '2030-01-15T12:00:00Z', ends_at: '2030-01-15T20:00:00Z',
  }]);
  renderPro('/pro/agenda');
  expect(await screen.findByText('Equipe Centro · Unidade A · Recepção')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Confirmar na escala' })).toHaveAttribute('href', '/plantoes?dia=2030-01-15');
});
