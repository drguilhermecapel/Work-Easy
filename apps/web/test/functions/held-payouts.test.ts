// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { type DuePayment, handler, type HeldPayoutsDeps } from '../../supabase/functions/held-payouts/handler.ts';
import { asaasProvider, asaasWallet } from '../../supabase/functions/_shared/payment-provider/asaas.ts';
import { GIVE_UP_MS, type Payout, payoutReference } from '../../supabase/functions/_shared/payouts.ts';
import { asaasWith, baseDeps, FIXED_NOW, post, read, VALID_CPF } from './helpers.ts';

// DD240: what the client confirmed goes to who worked. Asaas is simulated over HTTP; the rules of the database
// (266_held_payments.test.sql) are kept in memory.

const SECRET = 'cron-secret-0123456789abcdef';
const PAYMENT = '88888888-8888-4888-8888-888888888888';
const PAYOUT = '66666666-6666-4666-8666-666666666666';
const REF = payoutReference(PAYOUT);
const charge = (extra: object = {}) => ({ id: 'pay_1', status: 'RECEIVED', value: 200, netValue: 198.01, ...extra });
const transfer = (extra: object = {}) => ({ id: 'tr-1', value: 198.01, transferFee: 0, status: 'PENDING', externalReference: REF, ...extra });
type Routes = Parameters<typeof asaasWith>[0];

let due: DuePayment[];
let rows: Payout[];
let opened: Array<[number | null, number | null]>;
let now: Date;
beforeEach(() => {
  due = [{ payment_id: PAYMENT, charge: 'pay_1', amount_cents: 20000 }];
  rows = [];
  opened = [];
  now = FIXED_NOW;
});

const world = (routes: Routes, over: Partial<HeldPayoutsDeps> = {}) => {
  const { client, calls } = asaasWith({ 'GET /v3/payments/pay_1': { body: charge() }, 'GET /v3/transfers': { body: { data: [], hasMore: false } }, ...routes });
  const deps: HeldPayoutsDeps = {
    ...baseDeps,
    logError: () => {},
    now: () => now,
    cronSecret: SECRET,
    payments: asaasProvider(client),
    wallet: asaasWallet(client),
    store: {
      queue: async () => ({
        open: rows.filter(row => row.status === 'requested' || row.status === 'sent').map(row => ({ ...row })),
        due: rows.some(row => row.status !== 'failed') ? [] : due,
      }),
      open: async (_payment, net, refunded) => {
        opened.push([net, refunded]);
        const sendable = net !== null && refunded !== null && net > refunded;
        rows.push({
          id: PAYOUT, amount_cents: sendable ? net - refunded : 20000, fee_cents: null, key_type: 'cpf', key_mask: '***.982.247-**', provider_ref: null,
          status: sendable ? 'requested' : 'failed', failure_reason: sendable ? null : 'charge', created_at: now.toISOString(), finished_at: null,
        });
        return { ...rows.at(-1)!, send: sendable, ...(sendable ? { key: VALID_CPF } : {}) };
      },
      record: async (id, status, ref, fee, reason) => {
        const row = rows.find(item => item.id === id)!;
        Object.assign(row, { status, provider_ref: ref, fee_cents: fee, failure_reason: reason });
        return { ...row };
      },
    },
    ...over,
  };
  return {
    calls,
    sent: () => calls.filter(call => call.method === 'POST' && call.url.endsWith('/transfers')),
    run: async (headers: Record<string, string> = { 'x-cron-secret': SECRET }) => read(await handler(post('held-payouts', {}, headers), deps)),
  };
};

describe('held-payouts', () => {
  it('answers only the scheduler', async () => {
    const { run, calls } = world({});
    expect((await run({})).status).toBe(401);
    expect((await run({ 'x-cron-secret': 'outro' })).status).toBe(401);
    expect((await world({}, { cronSecret: undefined }).run()).status).toBe(503);
    expect((await world({}, { wallet: null }).run()).status).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it('sends what the bank left of the charge, once, and follows it until it arrives', async () => {
    let status = 'PENDING';
    const { run, sent } = world({
      'POST /v3/transfers': () => ({ body: transfer({ status }) }),
      'GET /v3/transfers/tr-1': () => ({ body: transfer({ status }) }),
    });
    expect((await run()).body.data).toEqual({ followed: 0, sent: 1, waiting: 0, failed: 0 });
    expect(opened).toEqual([[19801, 0]]);
    expect(sent().map(call => call.body)).toEqual([{
      value: 198.01, operationType: 'PIX', pixAddressKey: VALID_CPF, pixAddressKeyType: 'CPF', description: 'WorkEasy', externalReference: REF,
    }]);
    expect(rows[0]).toMatchObject({ status: 'sent', provider_ref: 'tr-1' });
    status = 'DONE';
    expect((await run()).body.data).toEqual({ followed: 1, sent: 0, waiting: 0, failed: 0 });
    expect(rows[0].status).toBe('paid');
    await run();
    expect(sent()).toHaveLength(1);
  });

  it.each([
    ['a card not credited yet', charge({ status: 'CONFIRMED' })],
    ['a chargeback', charge({ status: 'CHARGEBACK_REQUESTED' })],
    ['a refund', charge({ status: 'REFUNDED' })],
    ['money that never entered the account', charge({ status: 'RECEIVED_IN_CASH' })],
    ['a charge of another amount', charge({ value: 20 })],
  ])('sends nothing with %s', async (_name, body) => {
    const { run, sent } = world({ 'GET /v3/payments/pay_1': { body } });
    expect((await run()).body.data).toMatchObject({ sent: 0, waiting: 1 });
    expect(opened).toEqual([[null, null]]);
    expect(sent()).toHaveLength(0);
  });

  it('takes out what already went back to the client', async () => {
    const { run } = world({
      'GET /v3/payments/pay_1': { body: charge({ refunds: [{ status: 'DONE', value: 50 }, { status: 'PENDING', value: 10 }, { status: 'CANCELLED', value: 5 }] }) },
      'POST /v3/transfers': { body: transfer({ value: 138.01 }) },
    });
    await run();
    expect(opened).toEqual([[19801, 6000]]);
  });

  it('waits when the bank does not answer about the charge, without writing a failure', async () => {
    const { run, sent } = world({ 'GET /v3/payments/pay_1': { status: 503, body: {} } });
    expect((await run()).body.data).toEqual({ followed: 0, sent: 0, waiting: 1, failed: 0 });
    expect(opened).toHaveLength(0);
    expect(sent()).toHaveLength(0);
  });

  it('never sends twice after an answer that did not come', async () => {
    let listed: object[] = [];
    const { run, sent, calls } = world({
      'POST /v3/transfers': { status: 504, body: {} },
      'GET /v3/transfers': () => ({ body: { data: listed, hasMore: false } }),
    });
    await run();
    expect(rows[0].status).toBe('requested');
    await run();
    expect(sent()).toHaveLength(1);
    expect(calls.some(call => call.url.includes('dateCreated%5Bge%5D=') || call.url.includes('dateCreated[ge]='))).toBe(true);
    listed = [transfer({ status: 'DONE' })];
    await run();
    expect(rows[0]).toMatchObject({ status: 'paid', provider_ref: 'tr-1' });
    expect(sent()).toHaveLength(1);
  });

  it('gives up only after the whole list was read without it', async () => {
    const { run, sent } = world({ 'POST /v3/transfers': { status: 504, body: {} } });
    await run();
    now = new Date(FIXED_NOW.getTime() + GIVE_UP_MS);
    due = [];
    await run();
    expect(rows[0]).toMatchObject({ status: 'failed', failure_reason: 'not_sent' });
    expect(sent()).toHaveLength(1);
  });

  it('a payment that goes wrong does not stop the next one', async () => {
    due = [{ payment_id: 'x', charge: 'pay_0', amount_cents: 100 }, ...due];
    const { run, sent } = world({
      'GET /v3/payments/pay_0': { status: 503, body: {} },
      'POST /v3/transfers': { body: transfer() },
    });
    expect((await run()).body.data).toMatchObject({ sent: 1, waiting: 1 });
    expect(sent()).toHaveLength(1);
  });
});
