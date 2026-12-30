import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { isEq, profileRow, type FakeSupabase, type TableCall } from '../web/fakeSupabase';
import { combinado as t } from '../../copy/cliente/combinado';
import { ERROR_MESSAGES } from '../../copy/comum/erros';
import { pedidoVivo } from '../../copy/cliente/pedidoVivo';
import { dayChoices, distinctSlots, firstSlots, periodOf, startDay } from '../../components/cliente/slotPickerModel';

// Real free times, the address once and the contact after the accept (plan SC-08).

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: PedidoDetalhe } = await import('../../pages/cliente/PedidoDetalhe');
const { default: AtendimentoDetalhe } = await import('../../pages/cliente/AtendimentoDetalhe');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';
const PROVIDER_ID = 'prov-1';
// Wednesday 2030-01-02, 09:00 in São Paulo
const NOW = new Date('2030-01-02T12:00:00Z').getTime();
const REQUEST = {
  id: 'req-1',
  client_id: USER_ID,
  occupation_slug: 'diarista',
  neighborhood_id: 'nb-1',
  description: 'Faxina de apartamento de 2 quartos',
  preferred_dates: null,
  urgent: false,
  wanted_day: '2030-01-04',
  wanted_period: 'manha',
  status: 'open',
  expires_at: '2030-01-08T12:00:00Z',
  created_at: '2030-01-02T11:59:00Z',
};
const PROPOSAL = {
  id: 'prop-1',
  request_id: 'req-1',
  provider_id: PROVIDER_ID,
  price_cents: 18000,
  message: null,
  valid_until: null,
  available_from: null,
  status: 'sent',
  created_at: '2030-01-02T12:00:05Z',
};
const range = (day: string, from: string, to: string) => `["${day} ${from}:00+00","${day} ${to}:00+00")`;
const BOOKING = {
  id: 'book-1',
  client_id: USER_ID,
  provider_id: PROVIDER_ID,
  occupation_slug: 'diarista',
  service_id: null,
  period: range('2030-01-04', '11:00', '15:00'),
  price_cents: 18000,
  status: 'accepted',
  origin: 'platform',
  notes: null,
  canceled_reason: null,
  created_at: '2030-01-02T12:01:00Z',
};

let slotsByDay: Record<string, string[]> = {};
let myPhone: string | null = '+5511988887777';
let otherPhone: string | null = '+5511977776666';
let booking = BOOKING;
let address: Record<string, unknown> | null = null;

const setup = () => {
  fake.reset();
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
  fake.tables = {
    profiles: (call: TableCall) => {
      if (call.op === 'update') return { data: profileRow(USER_ID, { ...(call.payload as object) }), error: null };
      if (isEq(call, 'id', PROVIDER_ID)) return { data: { id: PROVIDER_ID, phone: otherPhone }, error: null };
      return { data: profileRow(USER_ID, { phone: myPhone }), error: null };
    },
    neighborhoods: () => ({ data: [{ id: 'nb-1', city: 'São Paulo', name: 'Bairro Teste', slug: 'bairro-teste', zone: 'Sul' }], error: null }),
    requests: (call: TableCall) => ({ data: isEq(call, 'id', 'req-1') ? REQUEST : [REQUEST], error: null }),
    proposals: () => ({ data: [PROPOSAL], error: null }),
    providers: () => ({ data: [{ id: PROVIDER_ID, display_name: 'Ana Souza Diarista', slug: 'ana-diarista' }], error: null }),
    bookings: () => ({ data: booking, error: null }),
    booking_events: () => ({ data: [], error: null }),
    payments: () => ({ data: [], error: null }),
    reviews: () => ({ data: null, error: null }),
  };
  fake.rpcs = {
    is_admin: () => ({ data: false, error: null }),
    request_live_status: () => ({
      data: { status: 'open', expires_at: REQUEST.expires_at, notified: 3, proposals: 1, eligible: 'many', renotify_after: '2030-01-03T11:59:00Z' },
      error: null,
    }),
    request_responders: () => ({ data: [], error: null }),
    available_slots: args => ({ data: slotsByDay[String(args?.p_day)] ?? [], error: null }),
    accept_proposal: () => ({ data: 'book-1', error: null }),
    set_booking_address: () => ({ data: null, error: null }),
    booking_address: () => ({ data: address, error: null }),
  };
};

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/pedidos/:id" element={<PedidoDetalhe />} />
          <Route path="/atendimentos/:id" element={<AtendimentoDetalhe />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const acceptCall = () => fake.rpcCalls.find(call => call.name === 'accept_proposal');

const openChoice = async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderAt('/pedidos/req-1');
  await user.click(await screen.findByRole('button', { name: pedidoVivo.escolher }));
  return user;
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  slotsByDay = {
    '2030-01-04': [range('2030-01-04', '11:00', '15:00'), range('2030-01-04', '15:00', '19:00')],
    '2030-01-06': [range('2030-01-06', '12:00', '16:00')],
    '2030-01-07': [range('2030-01-07', '12:00', '16:00')],
  };
  myPhone = '+5511988887777';
  otherPhone = '+5511977776666';
  booking = BOOKING;
  address = null;
  setup();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('choosing a time (plan SC-08)', () => {
  it('offers the first 3 free times from the day asked and one tap accepts', async () => {
    const user = await openChoice();
    const buttons = await screen.findAllByRole('button', { name: / · \d\d:\d\d – \d\d:\d\d$/ });
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toHaveTextContent('08:00 – 12:00');
    expect(buttons[2]).toHaveTextContent(/06\/01\/2030/);
    expect(screen.getByRole('button', { name: t.outroDia })).toBeInTheDocument();
    expect(screen.queryByLabelText('Dia')).not.toBeInTheDocument();
    expect(document.querySelector('input[type="time"], input[type="date"]')).toBeNull();

    await user.click(buttons[0]);
    await waitFor(() => expect(acceptCall()).toBeDefined());
    expect(acceptCall()?.args).toEqual({ p_proposal: 'prop-1', p_period: '[2030-01-04T11:00:00.000Z,2030-01-04T15:00:00.000Z)' });
    expect(await screen.findByText(t.aceitoTitulo)).toBeInTheDocument();
  });

  it('asks the address once right after the accept and saves it', async () => {
    const user = await openChoice();
    const [first] = await screen.findAllByRole('button', { name: / · \d\d:\d\d – \d\d:\d\d$/ });
    await user.click(first);
    await user.type(await screen.findByLabelText(t.rua), 'Rua das Flores');
    await user.type(screen.getByLabelText(t.numero), '123');
    await user.type(screen.getByLabelText(t.referencia), 'Portão azul');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    await waitFor(() => expect(fake.rpcCalls.some(call => call.name === 'set_booking_address')).toBe(true));
    expect(fake.rpcCalls.find(call => call.name === 'set_booking_address')?.args).toEqual({
      p_booking: 'book-1',
      p_street: 'Rua das Flores',
      p_number: '123',
      p_complement: null,
      p_reference: 'Portão azul',
    });
    expect(await screen.findByText(t.salvo)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.verAtendimento })).toHaveAttribute('href', '/atendimentos/book-1');
  });

  it('says the agenda could not be read, and tries again', async () => {
    fake.rpcs.available_slots = () => ({ data: null, error: { name: 'TypeError', message: 'Failed to fetch' } });
    const user = await openChoice();
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    expect(screen.queryByText(t.semAgenda)).not.toBeInTheDocument();
    fake.rpcs.available_slots = () => ({ data: [], error: null });
    await user.click(retry);
    expect(await screen.findByText(t.semAgenda)).toBeInTheDocument();
  });

  it('when somebody took the hour first, says so above the hours and offers the ones still free', async () => {
    const [taken, free] = slotsByDay['2030-01-04'];
    fake.rpcs.accept_proposal = () => {
      slotsByDay['2030-01-04'] = [free];
      return { data: null, error: { code: 'P0001', message: 'slot_unavailable' } };
    };
    const user = await openChoice();
    const hours = () => screen.getAllByRole('button', { name: / · \d\d:\d\d – \d\d:\d\d$/ });
    await waitFor(() => expect(hours()[0]).toHaveTextContent('08:00 – 12:00'));
    expect(taken).toContain('11:00');
    await user.click(hours()[0]);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ERROR_MESSAGES.slot_unavailable);
    // Where she is looking, and not written under the bar of the phone
    expect(document.activeElement).toContainElement(alert);
    await waitFor(() => expect(hours()[0]).toHaveTextContent('12:00 – 16:00'));
    expect(alert.compareDocumentPosition(hours()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: /08:00 – 12:00$/ })).not.toBeInTheDocument();

    fake.rpcs.accept_proposal = () => ({ data: 'book-1', error: null });
    await user.click(hours()[0]);
    expect(await screen.findByText(t.aceitoTitulo)).toBeInTheDocument();
  });

  it('refuses under a labor lock with a plain sentence, revealing no contact or record', async () => {
    // Even if the database gives the detail of the rule, the screen does not show it
    fake.rpcs.accept_proposal = () => ({ data: null, error: { code: 'P0001', message: 'labor_lock: o telefone confere com uma entrada do prestador', details: null, hint: null } });
    const user = await openChoice();
    await user.click((await screen.findAllByRole('button', { name: / · \d\d:\d\d – \d\d:\d\d$/ }))[0]);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não é possível aceitar este pedido agora. Fale com a equipe do WorkEasy.');
    expect(alert).not.toHaveTextContent(/telefone|entrada|cadastro|emprego doméstico|contrat/i);
  });

  it('keeps saying that it was accepted when the request cannot be read again', async () => {
    const user = await openChoice();
    const [first] = await screen.findAllByRole('button', { name: / · \d\d:\d\d – \d\d:\d\d$/ });
    fake.tables.requests = () => ({ data: null, error: { name: 'TypeError', message: 'Failed to fetch' } });
    await user.click(first);
    expect(await screen.findByText(t.aceitoTitulo)).toBeInTheDocument();
  });

  it('when the hours of the day chosen do not come, says so and tries again: never that there is none', async () => {
    const user = await openChoice();
    await user.click(await screen.findByRole('button', { name: t.outroDia }));
    // The day takes the place of the button that was tapped, and the focus with it
    const day = await screen.findByRole('button', { name: new RegExp(`^${t.dia} `) });
    expect(document.activeElement).toContainElement(day);

    const answer = fake.rpcs.available_slots;
    fake.rpcs.available_slots = () => ({ data: null, error: { name: 'TypeError', message: 'Failed to fetch' } });
    await user.click(day);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /06\/01\/2030/ }));
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    expect(screen.queryByText(t.nenhumNoDia)).not.toBeInTheDocument();
    fake.rpcs.available_slots = answer;
    await user.click(retry);
    expect(await screen.findByRole('button', { name: /09:00 – 13:00$/ })).toBeInTheDocument();
  });

  it('without an agenda, offers the day and three periods', async () => {
    slotsByDay = {};
    const user = await openChoice();
    expect(await screen.findByText(t.semAgenda)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.periodos.tarde }));
    await waitFor(() => expect(acceptCall()).toBeDefined());
    // 13:00 to 17:00 in São Paulo on the day asked
    expect(acceptCall()?.args?.p_period).toBe('[2030-01-04T16:00:00.000Z,2030-01-04T20:00:00.000Z)');
  });

  it('asks the phone once when the account has none', async () => {
    myPhone = null;
    const user = await openChoice();
    const [first] = await screen.findAllByRole('button', { name: / · \d\d:\d\d – \d\d:\d\d$/ });
    await user.click(first);
    expect(await screen.findByText(t.telefoneInvalido)).toBeInTheDocument();
    expect(acceptCall()).toBeUndefined();

    await user.type(screen.getByLabelText(t.telefoneTitulo), '(11) 96666-5555');
    await user.click(first);
    await waitFor(() => expect(acceptCall()).toBeDefined());
    const update = fake.tableCalls.find(call => call.table === 'profiles' && call.op === 'update');
    expect(update?.payload).toEqual({ phone: '+5511966665555' });
  });
});

describe('the agreement and the contact (plan SC-08)', () => {
  it('shows who, when, where and how much, with WhatsApp and a call after the accept', async () => {
    address = { street: 'Rua das Flores', number: '123', complement: 'Apto 4', reference: null, editable: true };
    renderAt('/atendimentos/book-1');
    const agreement = (await screen.findByText(/Rua das Flores, 123/)).closest('header') as HTMLElement;
    expect(within(agreement).getByRole('heading', { level: 1, name: /Diarista/ })).toBeInTheDocument();
    expect(within(agreement).getByText('Ana Souza Diarista')).toBeInTheDocument();
    expect(within(agreement).getByText(t.enderecoComplemento('Apto 4'))).toBeInTheDocument();
    expect(within(agreement).getByText('R$ 180,00')).toBeInTheDocument();
    const whatsapp = await screen.findByRole('link', { name: t.whatsapp });
    expect(whatsapp.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511977776666\?text=/);
    expect(decodeURIComponent(whatsapp.getAttribute('href') ?? '')).toContain('Diarista');
    expect(screen.getByRole('link', { name: /Ligar/ })).toHaveAttribute('href', 'tel:+5511977776666');
    expect(within(agreement).getByRole('button', { name: t.mudar })).toBeInTheDocument();
  });

  it('without the other phone, says who will call', async () => {
    address = { street: 'Rua das Flores', number: '123', complement: null, reference: null, editable: true };
    otherPhone = null;
    renderAt('/atendimentos/book-1');
    expect(await screen.findByText(t.semTelefone)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: t.whatsapp })).not.toBeInTheDocument();
  });

  it('does not take a phone that could not be read for no phone, and tries again', async () => {
    address = { street: 'Rua das Flores', number: '123', complement: null, reference: null, editable: true };
    const read = fake.tables.profiles;
    fake.tables.profiles = call => (isEq(call, 'id', PROVIDER_ID) ? { data: null, error: { message: 'Failed to fetch' } } : read(call));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderAt('/atendimentos/book-1');
    expect(await screen.findByText(t.telefoneFalhou)).toBeInTheDocument();
    expect(screen.queryByText(t.semTelefone)).not.toBeInTheDocument();
    fake.tables.profiles = read;
    await user.click(screen.getByRole('button', { name: t.tentar }));
    expect(await screen.findByRole('link', { name: t.whatsapp })).toBeInTheDocument();
  });

  it('asks the address on the booking while it is missing', async () => {
    renderAt('/atendimentos/book-1');
    expect(await screen.findByText(t.semEndereco)).toBeInTheDocument();
    expect(screen.getByLabelText(t.rua)).toBeInTheDocument();
  });

  it('keeps the address of who left the page before saving it, and never writes it on the phone', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { unmount } = renderAt('/atendimentos/book-1');
    await user.type(await screen.findByLabelText(t.rua), 'Rua das Flores');
    unmount();
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain('Flores');

    const again = renderAt('/atendimentos/book-1');
    expect(await screen.findByLabelText(t.rua)).toHaveValue('Rua das Flores');
    // "120 A" and "s/n" are numbers of a house too: the keyboard is the one with letters
    expect(screen.getByLabelText(t.numero)).not.toHaveAttribute('inputmode');
    await user.type(screen.getByLabelText(t.numero), '120 A');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(await screen.findByText(t.salvo)).toBeInTheDocument();
    again.unmount();
    renderAt('/atendimentos/book-1');
    expect(await screen.findByLabelText(t.rua)).toHaveValue('');
  });

  it('goes to the form of the address and back to what opened it', async () => {
    address = { street: 'Rua das Flores', number: '123', complement: null, reference: null, editable: true };
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderAt('/atendimentos/book-1');
    await user.click(await screen.findByRole('button', { name: t.mudar }));
    expect(document.activeElement).toContainElement(screen.getByLabelText(t.rua));
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.queryByLabelText(t.rua)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.mudar })).toHaveFocus();
  });

  it('shows no contact before the accept', async () => {
    booking = { ...BOOKING, status: 'requested' };
    renderAt('/atendimentos/book-1');
    await screen.findByRole('heading', { name: /Diarista/ });
    await waitFor(() => expect(fake.tableCalls.some(call => call.table === 'payments')).toBe(true));
    expect(screen.queryByRole('link', { name: t.whatsapp })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ligar/ })).not.toBeInTheDocument();
    expect(fake.rpcCalls.some(call => call.name === 'booking_address')).toBe(false);
  });
});

describe('slot rules (plan SC-08)', () => {
  it('starts at the day asked, never before today', () => {
    expect(startDay('2030-01-04', '2030-01-02')).toBe('2030-01-04');
    expect(startDay('2029-12-30', '2030-01-02')).toBe('2030-01-02');
    expect(startDay(null, '2030-01-02')).toBe('2030-01-02');
  });

  it('drops a period that already started', () => {
    expect(periodOf('2030-01-02', 'manha', NOW)).toBeNull();
    expect(periodOf('2030-01-02', 'tarde', NOW)?.start.toISOString()).toBe('2030-01-02T16:00:00.000Z');
  });

  it('keeps only times that do not overlap', () => {
    const at = (h: number) => ({ start: new Date(Date.UTC(2030, 0, 4, h)), end: new Date(Date.UTC(2030, 0, 4, h + 4)) });
    const half = { start: new Date(Date.UTC(2030, 0, 4, 11, 30)), end: new Date(Date.UTC(2030, 0, 4, 15, 30)) };
    expect(distinctSlots([at(11), half, at(12), at(15)]).map(s => s.start.getUTCHours())).toEqual([11, 15]);
  });

  it('lists days from today until a month after a far wanted day', () => {
    const days = dayChoices('2030-01-02', '2030-03-01');
    expect(days[0]).toBe('2030-01-02');
    expect(days).toContain('2030-03-01');
    expect(days.at(-1)).toBe('2030-03-30');
  });

  it('does not take a lost connection for an empty agenda', async () => {
    await expect(firstSlots(() => Promise.reject(new Error('offline')), '2030-01-04')).rejects.toThrow('offline');
    let reads = 0;
    const slot = { start: new Date('2030-01-05T12:00:00Z'), end: new Date('2030-01-05T16:00:00Z') };
    expect(await firstSlots(() => ((reads += 1) === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(reads === 2 ? [slot] : [])), '2030-01-04')).toEqual([slot]);
    expect(await firstSlots(() => Promise.resolve([]), '2030-01-04')).toEqual([]);
  });

  it('stops looking once it has enough', async () => {
    const asked: string[] = [];
    const slots = await firstSlots(async day => {
      asked.push(day);
      return [{ start: new Date(`${day}T12:00:00Z`), end: new Date(`${day}T16:00:00Z`) }];
    }, '2030-01-04');
    expect(slots).toHaveLength(3);
    expect(asked).toHaveLength(7);
  });
});
