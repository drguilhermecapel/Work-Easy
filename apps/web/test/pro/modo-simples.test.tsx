import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { todayInSaoPaulo } from '../../lib/timezone';
import { weekSummary } from '../../components/pro/weekSummary';
import { addDays } from '../../services/proFormat';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, isEq, ok, providerRow, ruleError, signInProvider, type ProFake, type TableCall } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  const uiJourneys = { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: 'opt_in' as const };
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys }) };
});
const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// Plan QT-10: proposal, quote and agenda with one question and one action; nothing of the old screens is lost.

type Row = Record<string, unknown>;
const TOKEN = '3f1c2b64-7a8e-4d2b-9a43-0c6f1d5e8a10';
const request = (overrides: Row = {}) => ({
  id: 'r1', occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', neighborhood_name: 'Lapa', description: 'Faxina r1',
  preferred_dates: null, urgent: false, expires_at: '2030-02-08T12:00:00Z', created_at: '2030-02-01T12:00:00Z',
  proposal_count: 1, my_proposal_id: null, my_proposal_status: null, ...overrides,
});
const booking = (id: string, overrides: Row = {}) => ({
  id, client_id: null, provider_client_id: null, occupation_slug: 'diarista', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)',
  price_cents: 15000, status: 'paid', origin: 'platform', platform_fee_cents: 0, notes: null, canceled_reason: null,
  created_at: '2030-01-01T12:00:00Z', ...overrides,
});

let requests: Row[];
let proposals: Row[];
let availability: Row[];
let bookings: Row[];
let quotes: Row[];
let refuseInsert: number;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'opt_in' }));
  fake.reset();
  signInProvider(fake);
  requests = [request()];
  proposals = [];
  availability = [];
  bookings = [];
  quotes = [];
  refuseInsert = 0;
  fake.rpcs.open_requests_for_me = () => ok(requests);
  fake.rpcs.team_shift_agenda = () => ok([]);
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    provider_clients: () => ok([{ id: 'cli-1', client_id: null, name: 'Carlos Dias', phone: '+5511987654321', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z' }]),
    proposals: (call: TableCall) => {
      if (call.op !== 'insert') return ok(proposals);
      const row = { id: `p-${proposals.length + 1}`, status: 'sent', created_at: '2030-02-01T12:00:00Z', ...(call.payload as Row) };
      proposals = [...proposals, row];
      return ok(row);
    },
    availability: (call: TableCall) => {
      if (call.op === 'insert') {
        if (refuseInsert-- > 0) return ruleError('availability_overlap');
        availability = [...availability, ...(call.payload as Row[]).map((row, index) => ({ id: `a-${Math.random()}-${index}`, ...row }))];
        return ok(null);
      }
      if (call.op === 'delete') {
        const ids = (call.filters.find(([op]) => op === 'in')?.[2] ?? []) as string[];
        availability = availability.filter(item => !ids.includes(item.id as string));
        return ok(null);
      }
      return ok(availability);
    },
    time_off: () => ok([]),
    bookings: () => ok(bookings),
    profiles: () => ok([]),
    quotes: (call: TableCall) => {
      if (call.op === 'insert') {
        const payload = call.payload as Row & { items: { quantity: number; unit_price_cents: number }[] };
        const row = { id: `q-${quotes.length + 1}`, public_token: TOKEN, created_at: '2030-02-01T12:00:00Z', updated_at: '2030-02-01T12:00:00Z', completed_at: null, ...payload, total_cents: payload.items.reduce((sum, item) => sum + item.quantity * item.unit_price_cents, 0) };
        quotes = [row, ...quotes];
        return ok(row);
      }
      if (call.op === 'update') {
        const payload = call.payload as Row & { items?: { quantity: number; unit_price_cents: number }[] };
        const total = payload.items ? { total_cents: payload.items.reduce((sum, item) => sum + item.quantity * item.unit_price_cents, 0) } : {};
        quotes = quotes.map(item => (isEq(call, 'id', item.id) ? { ...item, ...payload, ...total } : item));
        return ok(quotes.find(item => isEq(call, 'id', item.id)) ?? null);
      }
      return ok(quotes);
    },
  };
});

const inserts = (table: string) => fake.tableCalls.filter(call => call.table === table && call.op === 'insert').map(call => call.payload);

describe('proposal', () => {
  const open = async () => {
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar o meu preço' }));
  };

  it('goes with the price and when, and nothing else', async () => {
    await open();
    expect(screen.getByLabelText('Mensagem para o cliente (opcional)')).not.toBeVisible();
    expect(screen.getByLabelText('Proposta válida até (opcional)')).not.toBeVisible();
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText('Seu preço (R$)'), '180');
    await userEvent.click(screen.getByRole('radio', { name: 'Amanhã' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    await waitFor(() => expect(proposals).toHaveLength(1));
    expect(proposals[0]).toMatchObject({ price_cents: 18000, available_from: addDays(todayInSaoPaulo(), 1), message: null, valid_until: null });
  });

  it('asks when, takes another day, and keeps the optional fields working', async () => {
    await open();
    await userEvent.type(screen.getByLabelText('Seu preço (R$)'), '180');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Diga quando você pode ir.');
    await userEvent.click(screen.getByRole('radio', { name: 'Outro dia' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha o dia em que você pode ir.');
    await userEvent.type(screen.getByLabelText('Qual dia?'), '2099-03-10');
    await userEvent.click(screen.getByText('Mais opções'));
    await userEvent.type(screen.getByLabelText('Mensagem para o cliente (opcional)'), 'Levo os produtos.');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    await waitFor(() => expect(proposals).toHaveLength(1));
    expect(proposals[0]).toMatchObject({ available_from: '2099-03-10', message: 'Levo os produtos.' });
  });

  it('is off, with the reason, when the request is full', async () => {
    requests = [request({ proposal_count: 3 })];
    renderPro('/pro/pedidos');
    const button = await screen.findByRole('button', { name: 'Mandar o meu preço' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/já recebeu 3 propostas, o máximo/);
  });
});

describe('hours', () => {
  it('takes one tap, and does not duplicate', async () => {
    renderPro('/pro/agenda');
    await userEvent.dblClick(await screen.findByRole('button', { name: 'Dias úteis, 8h às 18h' }));
    expect(await screen.findByText('Segunda a sexta, 8h às 18h')).toBeInTheDocument();
    expect(availability.map(item => item.weekday)).toEqual([1, 2, 3, 4, 5]);
    expect(availability[0]).toMatchObject({ start_time: '08:00', end_time: '18:00' });
    await userEvent.click(screen.getByRole('button', { name: 'Mudar horários' }));
    await userEvent.click(screen.getByRole('button', { name: 'Dias úteis, 8h às 18h' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sim, trocar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(availability).toHaveLength(5);
    expect(inserts('availability')).toHaveLength(1);
  });

  it('asks before replacing other hours, and gives them back when the new ones are refused', async () => {
    availability = [{ id: 'old', weekday: 1, start_time: '09:00:00', end_time: '12:00:00' }];
    renderPro('/pro/agenda');
    expect(await screen.findByText('Segunda, 9h às 12h')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mudar horários' }));
    await userEvent.click(screen.getByRole('button', { name: 'Todos os dias, 8h às 18h' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Voltar' }));
    expect(availability).toHaveLength(1);
    refuseInsert = 1;
    await userEvent.click(screen.getByRole('button', { name: 'Todos os dias, 8h às 18h' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sim, trocar' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(availability).toMatchObject([{ weekday: 1, start_time: '09:00', end_time: '12:00' }]);
    await userEvent.click(screen.getByRole('button', { name: 'Todos os dias, 8h às 18h' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sim, trocar' }));
    await waitFor(() => expect(availability).toHaveLength(7));
  });

  it('keeps the day-by-day editor behind "Escolher"', async () => {
    renderPro('/pro/agenda');
    expect(await screen.findByRole('button', { name: 'Escolher' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Dia da semana')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Escolher' }));
    expect(screen.getByLabelText('Dia da semana')).toBeInTheDocument();
  });

  it('tells the week in few lines', () => {
    const row = (weekday: number, start_time = '08:00', end_time = '18:00') => ({ id: `${weekday}${start_time}`, weekday, start_time, end_time });
    expect(weekSummary([0, 1, 2, 3, 4, 5, 6].map(day => row(day)))).toEqual(['Todos os dias, 8h às 18h']);
    expect(weekSummary([row(6, '09:30', '12:00'), row(1), row(2), row(4), row(4, '19:00', '21:00')]))
      .toEqual(['Segunda a terça, 8h às 18h', 'Quinta, 8h às 18h e 19h às 21h', 'Sábado, 9h30 às 12h']);
  });
});

describe('agenda', () => {
  it('shows one action per job and leaves the rest under the options', async () => {
    bookings = [
      booking('late', { status: 'in_progress', period: '[2020-01-15T12:00:00Z,2020-01-15T16:00:00Z)' }),
      booking('next'),
      booking('done', { status: 'completed', period: '[2020-01-10T12:00:00Z,2020-01-10T16:00:00Z)' }),
      booking('own', { status: 'accepted', origin: 'own' }),
    ];
    renderPro('/pro/agenda');
    const list = within(await screen.findByRole('region', { name: 'Próximos atendimentos' }));
    // A job that started is still there after its hour, waiting for "Concluir"
    expect(list.getAllByRole('heading', { level: 3 })).toHaveLength(3);
    expect(list.getByRole('button', { name: 'Concluir' })).toBeVisible();
    expect(list.getAllByRole('button', { name: 'Começar' })).toHaveLength(2);
    expect(list.getByRole('button', { name: 'Cancelar atendimento' })).not.toBeVisible();
    expect(screen.getByText('Folgas')).not.toBeVisible();
    expect(screen.getByText('Anteriores')).not.toBeVisible();
    await userEvent.click(screen.getByText('Mais opções'));
    expect(screen.getByText('Folgas')).toBeVisible();
    expect(screen.getByText('Novo atendimento com cliente seu')).toBeVisible();
    expectAccessibleScreen();
  });

  it('opens the options when it comes from a client of the person', async () => {
    renderPro('/pro/agenda?cliente=cli-1');
    expect(await screen.findByLabelText('Cliente')).toBeVisible();
    expect(screen.getByLabelText('Cliente')).toHaveValue('cli-1');
  });
});

describe('quote', () => {
  const open = async () => {
    renderPro('/pro/orcamentos');
    await userEvent.click(await screen.findByRole('button', { name: 'Novo orçamento' }));
  };

  it('needs three answers and opens WhatsApp with the link', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    await open();
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText('Nome do cliente'), 'Ana');
    await userEvent.type(screen.getByLabelText('O que é o serviço'), 'Pintura da sala');
    await userEvent.type(screen.getByLabelText('Quanto custa (R$)'), '250');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar pelo WhatsApp' }));
    const link = await screen.findByRole('link', { name: 'Abrir o WhatsApp' });
    expect(quotes).toHaveLength(1);
    expect(quotes[0]).toMatchObject({ status: 'sent', client_name: 'Ana', title: 'Pintura da sala', items: [{ description: 'Pintura da sala', quantity: 1, unit_price_cents: 25000 }] });
    expect(decodeURIComponent(opened.mock.calls[0][0] as string)).toContain(`/orcamento/${TOKEN}`);
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toMatch(/Olá, Ana!.*250,00/);
    // A new price takes the old link away until it is sent again, and updates the same quote
    await userEvent.clear(screen.getByLabelText('Quanto custa (R$)'));
    await userEvent.type(screen.getByLabelText('Quanto custa (R$)'), '300');
    expect(screen.queryByRole('link', { name: 'Abrir o WhatsApp' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar pelo WhatsApp' }));
    expect(decodeURIComponent((await screen.findByRole('link', { name: 'Abrir o WhatsApp' })).getAttribute('href') ?? '')).toContain('300,00');
    expect(quotes).toHaveLength(1);
    opened.mockRestore();
  });

  it('says what is missing in the words of the screen', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar pelo WhatsApp' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Diga o que é o serviço.');
    await userEvent.type(screen.getByLabelText('O que é o serviço'), 'Pintura');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar pelo WhatsApp' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Diga quanto custa.'));
    expect(quotes).toHaveLength(0);
  });

  it('splits into items without losing what was typed', async () => {
    await open();
    await userEvent.type(screen.getByLabelText('O que é o serviço'), 'Pintura');
    await userEvent.type(screen.getByLabelText('Quanto custa (R$)'), '250');
    await userEvent.click(screen.getByText('Mais opções'));
    await userEvent.click(screen.getByRole('button', { name: 'Separar em vários itens' }));
    expect(screen.getByLabelText('Item 1: descrição')).toHaveValue('Pintura');
    expect(screen.getByLabelText('Item 1: preço unitário (R$)')).toHaveValue('250');
    await userEvent.type(screen.getByLabelText('Item 2: descrição'), 'Material');
    await userEvent.type(screen.getByLabelText('Item 2: preço unitário (R$)'), '50');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar sem enviar' }));
    expect(await screen.findByText(/O cliente ainda não recebeu/)).toBeInTheDocument();
    expect(quotes[0]).toMatchObject({ status: 'draft', total_cents: 30000 });
  });

  it('opens a quote with several items showing the items', async () => {
    quotes = [{ id: 'q-9', public_token: TOKEN, title: 'Reforma', client_name: 'Ana', client_phone: null, provider_client_id: null, valid_until: null, notes: null, status: 'draft', completed_at: null, created_at: '2030-02-01T12:00:00Z', updated_at: '2030-02-01T12:00:00Z', total_cents: 30000, items: [{ description: 'Mão de obra', quantity: 2, unit_price_cents: 15000 }] }];
    renderPro('/pro/orcamentos');
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir Reforma' }));
    expect(screen.getByLabelText('Item 1: quantidade')).toHaveValue('2');
    expect(screen.queryByLabelText('Quanto custa (R$)')).not.toBeInTheDocument();
  });
});
