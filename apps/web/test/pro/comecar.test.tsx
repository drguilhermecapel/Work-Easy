import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { baseTables, ok, providerRow, ruleError, signInProvider, type ProFake } from './fake';

// Whether who works can open a receiving account (DD258)
const receiving = vi.hoisted(() => ({ open: true }));
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, receivingAccountsEnabled: receiving.open }) };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const { waitsForPayment } = await import('../../components/pro/paymentGate');
const fake = supabase as unknown as ProFake;

// Plan decision 22 (QT-09): "Começar" only after the Pix is paid.

const booking = (id: string, overrides: Record<string, unknown> = {}) => ({
  id, client_id: null, provider_client_id: null, occupation_slug: 'diarista', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)',
  price_cents: 15000, status: 'accepted', origin: 'platform', platform_fee_cents: 0, notes: null, canceled_reason: null,
  created_at: '2030-01-01T12:00:00Z', ...overrides,
});

beforeEach(() => {
  receiving.open = true;
  localStorage.clear();
  fake.reset();
  signInProvider(fake);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('waitsForPayment', () => {
  it('holds only an accepted platform booking with a price', () => {
    const base = { origin: 'platform', price_cents: 100, status: 'accepted' } as const;
    expect(waitsForPayment(base)).toBe(true);
    expect(waitsForPayment({ ...base, status: 'paid' })).toBe(false);
    expect(waitsForPayment({ ...base, origin: 'own' })).toBe(false);
    expect(waitsForPayment({ ...base, price_cents: 0 })).toBe(false);
    // Who cannot be paid in the app has no payment to wait for
    expect(waitsForPayment(base, false)).toBe(false);
  });
});

describe('agenda', () => {
  const setup = (account: { status: string } | null = { status: 'active' }) => {
    fake.tables = {
      ...baseTables({ provider: providerRow() }),
      provider_payment_accounts: () => ok(account),
      bookings: () => ok([
        booking('b-1'),
        booking('b-2', { status: 'paid', period: '[2030-01-16T12:00:00Z,2030-01-16T14:00:00Z)' }),
        booking('b-3', { origin: 'own', period: '[2030-01-17T12:00:00Z,2030-01-17T14:00:00Z)' }),
      ]),
    };
    renderPro('/pro/agenda');
  };
  const item = async (text: string) => within((await screen.findByText(text)).closest('li') as HTMLElement);

  it('offers "Começar" for what was paid and for the own client, and explains the wait', async () => {
    setup();
    expect((await item('16/01/2030, 09:00 às 11:00')).getByRole('button', { name: 'Começar' })).toBeInTheDocument();
    expect((await item('17/01/2030, 09:00 às 11:00')).getByRole('button', { name: 'Começar' })).toBeInTheDocument();
    const unpaid = await item('15/01/2030, 09:00 às 13:00');
    expect(unpaid.getByText(/O cliente ainda não pagou/)).toBeInTheDocument();
    expect(unpaid.queryByRole('button', { name: /Começar|Iniciar/ })).not.toBeInTheDocument();
  });

  it('does not wait for a payment the client has no way to make', async () => {
    setup(null);
    expect((await item('15/01/2030, 09:00 às 13:00')).getByRole('button', { name: 'Começar' })).toBeInTheDocument();
    expect(screen.queryByText(/O cliente ainda não pagou/)).not.toBeInTheDocument();
  });

  it('knows 20 seconds later that Asaas approved the account after the agenda opened', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const account = { status: 'pending_kyc' };
    setup(account);
    expect((await item('15/01/2030, 09:00 às 13:00')).getByRole('button', { name: 'Começar' })).toBeInTheDocument();
    account.status = 'active';
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect((await item('15/01/2030, 09:00 às 13:00')).getByText(/O cliente ainda não pagou/)).toBeInTheDocument();
    expect((await item('15/01/2030, 09:00 às 13:00')).queryByRole('button', { name: 'Começar' })).not.toBeInTheDocument();
  });

  it('shows "Começar" 20 seconds after the client pays, for who already receives', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    expect((await item('15/01/2030, 09:00 às 13:00')).getByText(/O cliente ainda não pagou/)).toBeInTheDocument();
    fake.tables.bookings = () => ok([booking('b-1', { status: 'paid' })]);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect((await item('15/01/2030, 09:00 às 13:00')).getByRole('button', { name: 'Começar' })).toBeInTheDocument();
  });

  it('waits for the payment when the account could not be read: not knowing counts as having one', async () => {
    setup();
    fake.tables.provider_payment_accounts = () => ruleError('not_allowed');
    const unpaid = await item('15/01/2030, 09:00 às 13:00');
    expect(unpaid.getByText(/O cliente ainda não pagou/)).toBeInTheDocument();
    expect(unpaid.queryByRole('button', { name: 'Começar' })).not.toBeInTheDocument();
  });

  it('rereads seldom for who has no account: neither a payment nor an approval can arrive', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup(null);
    await item('15/01/2030, 09:00 às 13:00');
    const reads = () => fake.tableCalls.filter(call => call.table === 'bookings').length;
    const first = reads();
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(reads()).toBe(first);
    await act(() => vi.advanceTimersByTimeAsync(180_000));
    expect(reads()).toBe(first + 1);
  });

  it('closes the question of "Começar" when the approval of the account arrives with it open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const account = { status: 'pending_kyc' };
    setup(account);
    fireEvent.click((await item('15/01/2030, 09:00 às 13:00')).getByRole('button', { name: 'Começar' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    account.status = 'active';
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect((await item('15/01/2030, 09:00 às 13:00')).getByText(/O cliente ainda não pagou/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('leaves "Marcar" and the suggested dates on while the clock rereads the agenda', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    fake.tables = {
      ...fake.tables,
      provider_clients: () => ok([{ id: 'c-1', provider_id: 'prov-1', client_id: null, name: 'Dona Lia', phone: null, email: null, cpf_cnpj: null, notes: null, origin: 'own', created_at: '2026-12-01T12:00:00Z' }]),
      provider_occupations: () => ok([{ provider_id: 'prov-1', occupation_slug: 'diarista', is_primary: true, registry_number: null, registry_uf: null, registry_status: 'not_required', approved: true }]),
      bookings: () => ok([booking('b-1'), booking('b-ref', { status: 'completed', origin: 'own', provider_client_id: 'c-1', period: '[2026-12-28T12:00:00Z,2026-12-28T14:30:00Z)' })]),
    };
    await item('15/01/2030, 09:00 às 13:00');
    fireEvent.change(screen.getByLabelText('Atendimento anterior (opcional)'), { target: { value: 'b-ref' } });
    fireEvent.change(screen.getByLabelText('Intervalo entre visitas (opcional)'), { target: { value: '7' } });
    const dates = () => within(screen.getByRole('list', { name: 'Próximos horários sugeridos' })).getAllByRole<HTMLButtonElement>('button');
    const free = dates().findIndex(button => !button.disabled);
    fireEvent.click(dates()[free]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'O cliente confirmou esta visita.' }));
    const submit = () => screen.getByRole('form', { name: 'Novo atendimento' }).querySelector('button[type=submit]');
    expect(submit()).toBeEnabled();
    const reads = () => fake.tableCalls.filter(call => call.table === 'bookings').length;
    const first = reads();
    // This reading never ends
    fake.tables.bookings = () => new Promise(() => {}) as never;
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(reads()).toBe(first + 1);
    expect(submit()).toBeEnabled();
    expect(dates()[free]).toBeEnabled();
  });

  it.each([
    ['a job of a past day, that left the list', {}, '[2020-01-15T12:00:00Z,2020-01-15T16:00:00Z)'],
    ['a suspended account, that Asaas is not asked about', { status: 'suspended' }, '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)'],
  ])('rereads seldom for %s', async (_what, provider, period) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup({ status: 'pending_kyc' });
    fake.tables = {
      ...fake.tables,
      ...baseTables({ provider: providerRow(provider) }),
      provider_payment_accounts: () => ok({ status: 'pending_kyc' }),
      bookings: () => ok([booking('b-1', { period }), booking('b-2', { status: 'paid', period: '[2030-01-16T12:00:00Z,2030-01-16T14:00:00Z)' })]),
    };
    await item('16/01/2030, 09:00 às 11:00');
    const reads = () => fake.tableCalls.filter(call => call.table === 'bookings').length;
    const first = reads();
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(reads()).toBe(first);
  });
});
