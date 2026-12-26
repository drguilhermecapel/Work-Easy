import { describe, expect, it } from 'vitest';
import { accountState, earningTotals, listEarnings } from '../../components/pro/earnings';
import type { EarningPaymentRow } from '../../services/charges';

const NOW = Date.parse('2030-02-15T12:00:00Z');
const MONTH = new Date('2030-02-01T03:00:00Z');
const pay = (id: string, status: EarningPaymentRow['status'], more: Partial<EarningPaymentRow> = {}): EarningPaymentRow => ({
  id, booking_id: `b-${id}`, quote_id: null, amount_cents: 10_000, platform_fee_cents: 1000, status, received_at: null, expected_credit_on: null, created_at: '2030-02-02T12:00:00Z',
  escrow: false, ...more,
});
type Booking = Parameters<typeof listEarnings>[1][number];
const job = (id: string, more: Partial<Booking> = {}): Booking => ({
  id, origin: 'platform', status: 'accepted', price_cents: 20_000, platform_fee_cents: 0, created_at: '2030-02-03T12:00:00Z',
  period: { start: new Date('2030-02-20T12:00:00Z'), end: new Date('2030-02-20T16:00:00Z') }, ...more,
});

describe('earnings', () => {
  it.each([
    ['pending', 9000, 0], ['confirmed', 9000, 0], ['held', 9000, 0], ['received', 0, 9000], ['released', 0, 9000],
    ['refunded', 0, 0], ['failed', 0, 0], ['canceled', 0, 0],
  ] as const)('counts a payment in %s after the commission', (status, toReceive, receivedThisMonth) => {
    const lines = listEarnings([pay('1', status, { received_at: '2030-02-10T12:00:00Z' })], [], NOW);
    expect(earningTotals(lines, MONTH)).toEqual({ toReceive, receivedThisMonth });
  });

  it('counts only the month in "received", and never guesses the day', () => {
    const lines = listEarnings([
      pay('jan', 'received', { received_at: '2030-02-01T02:59:59Z' }),
      pay('feb', 'received', { received_at: '2030-02-01T03:00:00Z' }),
      pay('old', 'received'),
    ], [], NOW);
    expect(earningTotals(lines, MONTH).receivedThisMonth).toBe(9000);
    expect(lines).toHaveLength(3);
  });

  it('uses the day the money reached the account, not the day the card was charged', () => {
    const lines = listEarnings([
      pay('card', 'received', { received_at: '2030-01-05T12:00:00Z', expected_credit_on: '2030-02-04' }),
      pay('next', 'received', { received_at: '2030-02-05T12:00:00Z', expected_credit_on: '2030-01-31' }),
    ], [], NOW);
    expect(earningTotals(lines, MONTH).receivedThisMonth).toBe(9000);
    expect(lines.find(item => item.id === 'card')?.receivedAt).toBe('2030-02-04T12:00:00Z');
  });

  it('adds the booked jobs without a payment, once', () => {
    const past = { start: new Date('2030-02-10T12:00:00Z'), end: new Date('2030-02-10T16:00:00Z') };
    const lines = listEarnings([pay('1', 'pending')], [
      job('b-1'), job('new'), job('asked', { status: 'requested' }), job('own', { origin: 'own' }), job('free', { price_cents: 0 }), job('late', { period: past }),
    ], NOW);
    expect(lines.map(item => item.id)).toEqual(['booking-new', '1']);
    expect(lines[0]).toMatchObject({ netCents: 20_000, tariff: true, state: 'esperando' });
    expect(earningTotals(lines, MONTH).toReceive).toBe(29_000);
  });

  it('leaves a job with an open problem out of both totals, and a refund stays a refund', () => {
    const lines = listEarnings([pay('1', 'received', { received_at: '2030-02-10T12:00:00Z' }), pay('2', 'refunded')], [job('b-1', { status: 'disputed' }), job('b-2', { status: 'disputed' })], NOW);
    expect(lines.map(item => item.state).sort()).toEqual(['devolvido', 'problema']);
    expect(earningTotals(lines, MONTH)).toEqual({ toReceive: 0, receivedThisMonth: 0 });
  });
});

it('reads the state of the receiving account', () => {
  const at = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
  expect(accountState(null, NOW)).toBe('none');
  expect(accountState({ status: 'active', created_at: at(1) }, NOW)).toBe('active');
  expect(accountState({ status: 'creating', created_at: at(1) }, NOW)).toBe('creating');
  expect(accountState({ status: 'creating', created_at: at(6) }, NOW)).toBe('stuck');
  expect(accountState({ status: 'key_not_stored', created_at: at(60) }, NOW)).toBe('help');
});

describe('payments kept until the client confirms (DD240)', () => {
  it.each([
    ['paid', 'received', 'guardado'], ['completed', 'received', 'guardado'], ['completed', 'confirmed', 'guardado'],
    ['released', 'received', 'pago'], ['released', 'released', 'recebido'], ['disputed', 'received', 'problema'], ['canceled', 'received', 'devolvido'],
  ] as const)('with the job %s and the payment %s it reads "%s"', (job_status, status, state) => {
    const [line] = listEarnings([pay('1', status, { escrow: true, expected_credit_on: '2030-02-10', provider_payouts: [{ status: 'failed', finished_at: '2030-02-11T12:00:00Z' }, { status: 'paid', finished_at: '2030-02-12T12:00:00Z' }] })], [job('b-1', { status: job_status })], NOW);
    expect(line).toMatchObject({ state, expectedOn: null, receivedAt: state === 'recebido' ? '2030-02-12T12:00:00Z' : null, kept: state === 'guardado' || state === 'pago' || state === 'problema' });
  });
});
