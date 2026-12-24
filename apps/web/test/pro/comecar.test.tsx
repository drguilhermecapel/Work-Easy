import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { baseTables, ok, providerRow, signInProvider, type ProFake } from './fake';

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
const { default: BookingActions } = await import('../../components/cliente/BookingActions');
const { waitsForPayment } = await import('../../components/pro/paymentGate');
const fake = supabase as unknown as ProFake;

// Plan decision 22 (QT-09): "Começar" only after the Pix is paid.

const booking = (id: string, overrides: Record<string, unknown> = {}) => ({
  id, client_id: null, provider_client_id: null, occupation_slug: 'diarista', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)',
  price_cents: 15000, status: 'accepted', origin: 'platform', platform_fee_cents: 0, notes: null, canceled_reason: null,
  created_at: '2030-01-01T12:00:00Z', ...overrides,
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'opt_in' }));
  fake.reset();
  signInProvider(fake);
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

  it('keeps the old agenda as it was', async () => {
    localStorage.setItem('we-ui', 'atual');
    setup();
    expect((await item('15/01/2030, 09:00 às 13:00')).getByRole('button', { name: 'Iniciar' })).toBeInTheDocument();
    expect(screen.queryByText(/O cliente ainda não pagou/)).not.toBeInTheDocument();
  });
});

describe('booking page', () => {
  type Props = React.ComponentProps<typeof BookingActions>;
  const show = (status: string, payFirst: boolean) => render(
    <BookingActions
      booking={{ ...booking('b-1', { status }), role: 'provider', period: { start: new Date('2030-01-15T12:00:00Z'), end: new Date('2030-01-15T16:00:00Z') } } as unknown as Props['booking']}
      now={Date.parse('2030-01-15T12:00:00Z')}
      onDone={() => undefined}
      payFirst={payFirst}
    />,
  );

  it('waits for the payment only in the new journey', () => {
    const waiting = show('accepted', true);
    expect(screen.getByText(/O cliente ainda não pagou/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Começar|Iniciar/ })).not.toBeInTheDocument();
    waiting.unmount();
    const paid = show('paid', true);
    expect(screen.getByRole('button', { name: 'Começar' })).toBeInTheDocument();
    paid.unmount();
    show('accepted', false);
    expect(screen.getByRole('button', { name: 'Iniciar atendimento' })).toBeInTheDocument();
  });
});
