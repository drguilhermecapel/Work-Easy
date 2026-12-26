// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AsaasClient } from '../../supabase/functions/_shared/asaas-client.ts';
import { HttpError } from '../../supabase/functions/_shared/http.ts';
import { asaasProvider } from '../../supabase/functions/_shared/payment-provider/asaas.ts';
import { type ChargeInput, orThrow, type PaymentProvider } from '../../supabase/functions/_shared/payment-provider/contract.ts';
import { selectPaymentProvider } from '../../supabase/functions/_shared/payment-provider/selector.ts';
import { simulatedPaymentProvider } from '../../supabase/functions/_shared/payment-provider/simulated.ts';
import {
  handler as paymentsCreate, type NewPayment, type PaymentRecord, type PaymentsCreateDeps,
} from '../../supabase/functions/payments-create/handler.ts';
import { asaasWith, baseDeps, BOOKING_ID, memoryClaims, post, PROVIDER, read, USER, VALID_CPF } from './helpers.ts';

// Plan FD-13: the contract of payment providers, its simulated provider and the Asaas adapter.

const CHARGE: ChargeInput = {
  payerRef: 'cus_1', method: 'pix', amountCents: 15001, dueDate: '2026-10-20', description: 'teste', reference: 'booking:1',
  idempotencyKey: 'k1',
};

describe('provedor simulado', () => {
  it('creates, reads, takes the payment and gives it back', async () => {
    const provider = simulatedPaymentProvider('a', { feeCents: 199 });
    const { charge } = orThrow(await provider.createCharge(CHARGE));
    expect(charge).toMatchObject({ grossCents: 15001, netCents: 14802 });
    expect(await provider.chargeState(charge.ref)).toEqual({ status: 'known', state: 'pending' });
    expect(await provider.pixCode(charge.ref)).toMatchObject({ status: 'ready' });
    provider.pay(charge.ref);
    expect(await provider.cancelCharge(charge.ref)).toMatchObject({ status: 'refused', reason: 'state' });
    expect(await provider.refundCharge(charge.ref, { idempotencyKey: 'r1' })).toEqual({ status: 'refunded' });
    expect(await provider.refundCharge(charge.ref, { idempotencyKey: 'r1' })).toEqual({ status: 'refunded' });
    expect(await provider.chargeState(charge.ref)).toEqual({ status: 'known', state: 'refunded' });
  });

  it('the same key never makes a second charge, and another key does', async () => {
    const provider = simulatedPaymentProvider('a');
    const first = orThrow(await provider.createCharge(CHARGE));
    expect(orThrow(await provider.createCharge(CHARGE)).charge.ref).toBe(first.charge.ref);
    expect(provider.charges).toHaveLength(1);
    await provider.createCharge({ ...CHARGE, idempotencyKey: 'k2' });
    expect(provider.charges).toHaveLength(2);
  });

  it('refuses without a key', async () => {
    const provider = simulatedPaymentProvider('a');
    expect(await provider.createCharge({ ...CHARGE, idempotencyKey: ' ' })).toMatchObject({ status: 'refused' });
    expect(provider.charges).toHaveLength(0);
  });

  it('a lost answer is unknown, and repeating the key finds the charge that was made', async () => {
    const provider = simulatedPaymentProvider('a');
    provider.failNext('createCharge', 'lost');
    expect(await provider.createCharge(CHARGE)).toMatchObject({ status: 'unknown' });
    expect(provider.charges).toHaveLength(1);
    expect(orThrow(await provider.createCharge(CHARGE)).charge.ref).toBe(provider.charges[0].ref);
    expect(provider.charges).toHaveLength(1);
  });

  it('answers unsupported, without doing anything, outside its capabilities', async () => {
    const provider = simulatedPaymentProvider('a', { capabilities: { payouts: false } });
    expect(await provider.payout({ recipientRef: 'r', amountCents: 1, reference: 'x', idempotencyKey: 'p' }))
      .toMatchObject({ status: 'refused', reason: 'unsupported' });
    expect(provider.asked).toEqual([]);
  });
});

describe('escolha do provedor por praça', () => {
  const asaas = asaasProvider(asaasWith({}).client);
  it('São Paulo charges through Asaas', () => {
    expect(selectPaymentProvider('sao-paulo', [simulatedPaymentProvider('a'), asaas])).toBe(asaas);
  });
  it('answers null, never another provider, when the market has none or it is not configured', () => {
    expect(selectPaymentProvider('sao-paulo', [null, simulatedPaymentProvider('a')])).toBeNull();
    expect(selectPaymentProvider('lisboa', [asaas])).toBeNull();
    expect(selectPaymentProvider('constructor', [asaas])).toBeNull();
  });
});

describe('adaptador do Asaas', () => {
  const answering = (status: number, body: unknown = { errors: [{ code: 'x', description: 'motivo' }] }) =>
    asaasProvider(asaasWith({
      'POST /v3/payments': { status, body }, 'GET /v3/payments/pay_1': { status, body },
      'POST /v3/payments/pay_1/refund': { status, body },
    }).client);
  const failing = (error: Error) =>
    asaasProvider(new AsaasClient({ apiKey: 'k', baseUrl: 'https://api-sandbox.asaas.com/v3', fetch: () => Promise.reject(error) }));

  it('a 4xx is a refusal with its reason', async () => {
    for (const [status, reason] of [[400, 'state'], [409, 'state'], [401, 'credentials'], [404, 'not_found'], [422, 'request']] as const) {
      expect(await answering(status).createCharge(CHARGE), String(status)).toMatchObject({ status: 'refused', reason });
    }
  });

  it('a 5xx, a timeout, a cut connection and an unreadable answer are unknown, never a refusal', async () => {
    const timeout = Object.assign(new Error('late'), { name: 'TimeoutError' });
    const unreadable = asaasProvider(new AsaasClient({
      apiKey: 'k', baseUrl: 'https://api-sandbox.asaas.com/v3', fetch: () => Promise.resolve(new Response('<html>')),
    }));
    for (const provider of [answering(500), failing(timeout), failing(new TypeError('cut')), unreadable]) {
      expect(await provider.createCharge(CHARGE)).toMatchObject({ status: 'unknown' });
    }
    const late = await failing(timeout).createCharge(CHARGE);
    expect(late.status === 'unknown' && late.error).toBeInstanceOf(HttpError);
    expect(late.status === 'unknown' && late.cause).toBe(timeout);
  });

  it('reads the state of a charge', async () => {
    const cases = [['PENDING', 'pending'], ['OVERDUE', 'pending'], ['RECEIVED', 'paid'], ['CONFIRMED', 'paid'], ['REFUNDED', 'refunded'], ['CHARGEBACK_REQUESTED', 'other']];
    for (const [status, state] of cases) {
      expect(await answering(200, { id: 'pay_1', status }).chargeState('pay_1'), status).toEqual({ status: 'known', state });
    }
    expect(await answering(200, { id: 'pay_1', status: 'PENDING', deleted: true }).chargeState('pay_1')).toEqual({ status: 'known', state: 'gone' });
    expect(await answering(404).chargeState('pay_1')).toEqual({ status: 'known', state: 'gone' });
  });

  it('lists the charges of a reference, page by page', async () => {
    const { client, calls } = asaasWith({
      'GET /v3/payments': ({ url }) => {
        const first = new URL(url).searchParams.get('offset') === '0';
        return { body: { hasMore: first, data: [{ id: first ? 'pay_1' : 'pay_2', status: first ? 'PENDING' : 'RECEIVED', externalReference: 'booking:1' }] } };
      },
    });
    expect(await asaasProvider(client).findCharges('booking:1')).toEqual({
      status: 'found', charges: [{ ref: 'pay_1', state: 'pending' }, { ref: 'pay_2', state: 'paid' }],
    });
    expect(calls.map(({ url }) => new URL(url).searchParams.get('externalReference'))).toEqual(['booking:1', 'booking:1']);
  });

  it('a list with the charge of someone else, or that cannot be read, is unknown and never "none"', async () => {
    const listing = (body: unknown) => asaasProvider(asaasWith({ 'GET /v3/payments': { body } }).client).findCharges('booking:1');
    for (const body of [
      { hasMore: false, data: [{ id: 'pay_9', status: 'PENDING', externalReference: 'booking:2' }] },
      { hasMore: false, data: [{ id: 'pay_9', status: 'PENDING' }] },
      {}, { data: [] }, { hasMore: false },
    ]) {
      expect(await listing(body), JSON.stringify(body)).toMatchObject({ status: 'unknown' });
    }
  });

  it('gives amounts in whole cents, or none when the answer is not exact', async () => {
    const created = async (value: unknown, netValue?: unknown) =>
      orThrow(await answering(200, { id: 'pay_1', status: 'PENDING', value, netValue }).createCharge(CHARGE)).charge;
    expect(await created(150.01, 148.02)).toMatchObject({ grossCents: 15001, netCents: 14802 });
    expect(await created(150.01, 148.021)).toMatchObject({ netCents: null });
    expect(await created('150.01')).toMatchObject({ grossCents: null, netCents: null });
  });

  it('never keeps card data in the answer', async () => {
    const provider = answering(200, { id: 'pay_1', status: 'PENDING', value: 1, creditCard: { creditCardToken: 't' } });
    expect(orThrow(await provider.createCharge(CHARGE)).charge.raw).toEqual({ id: 'pay_1', status: 'PENDING', value: 1 });
  });

  it('tells a refund that finished from one in progress', async () => {
    const refund = (status: string) => answering(200, { id: 'pay_1', status }).refundCharge('pay_1', { idempotencyKey: 'r' });
    expect(await refund('REFUNDED')).toEqual({ status: 'refunded' });
    expect(await refund('REFUND_IN_PROGRESS')).toEqual({ status: 'in_progress' });
  });

  it('does not offer what it does not do yet, and sends nothing', async () => {
    const { client, calls } = asaasWith({});
    const provider = asaasProvider(client);
    expect(provider.capabilities).toMatchObject({ custody: false, recipients: false, payouts: false, nativeIdempotency: false });
    expect(await provider.payout({ recipientRef: 'r', amountCents: 1, reference: 'x', idempotencyKey: 'p' })).toMatchObject({ reason: 'unsupported' });
    expect(calls).toHaveLength(0);
  });
});

describe('payments-create com o provedor simulado, sem rede', () => {
  function world(provider: PaymentProvider) {
    const rows: Array<NewPayment & { id: string }> = [];
    let customer: string | null = null;
    const open = () => (rows.find(row => row.status === 'pending') ?? null) as PaymentRecord | null;
    const claims = memoryClaims();
    const deps: PaymentsCreateDeps = {
      ...baseDeps,
      claims,
      logError: () => undefined,
      payments: provider,
      session: async () => ({
        user: USER,
        getBooking: async () => ({
          id: BOOKING_ID, client_id: USER.id, provider_id: PROVIDER.id, occupation_slug: 'eletricista', status: 'accepted',
          origin: 'platform', price_cents: 15000, platform_fee_cents: 1500,
        }),
      }),
      admin: {
        hasPaidPayment: async () => false,
        findOpenPayment: async () => open(),
        chargeTerms: async () => ({ hold: false, key: false }),
        getProviderWallet: async () => 'wallet',
        getCustomerId: async () => customer,
        saveCustomerId: async (_user, ref) => void (customer = ref),
        getProfile: async () => ({ full_name: 'Ana Cliente', phone: null }),
        insertPayment: async row => {
          rows.push({ ...row, id: `row-${rows.length + 1}` });
          return { id: `row-${rows.length}` };
        },
        markPaymentCanceled: async id => void (rows.find(row => row.id === id)!.status = 'canceled'),
        audit: async () => undefined,
      },
    };
    const charge = async (method = 'pix') =>
      read(await paymentsCreate(post('payments-create', { booking_id: BOOKING_ID, method, cpf_cnpj: VALID_CPF }), deps));
    return { rows, charge, claims };
  }

  it('charges by Pix, shares the amount and reuses the open charge', async () => {
    const provider = simulatedPaymentProvider('a');
    const { rows, charge } = world(provider);
    const first = await charge();
    expect(first.status).toBe(201);
    expect(first.body.data.pix.payload).toBe(`pix:${provider.charges[0].ref}`);
    expect(provider.charges[0].input.share).toEqual({ recipientRef: 'wallet', amountCents: 13500, basis: 'proportional' });
    expect((await charge()).body.data.reused).toBe(true);
    expect(provider.charges).toHaveLength(1);
    expect(rows).toHaveLength(1);
  });

  const payable = (provider: ReturnType<typeof simulatedPaymentProvider>) =>
    provider.charges.filter(({ state }) => state === 'pending').map(({ ref }) => ref);

  it('after a lost answer nothing is created until the claim expires, and then one charge is payable', async () => {
    const provider = simulatedPaymentProvider('a');
    const { rows, charge, claims } = world(provider);
    provider.failNext('createCharge', 'lost');
    for (let i = 0; i < 2; i++) {
      const waiting = await charge();
      expect(waiting.status).toBe(409);
      expect(waiting.body.error.code).toBe('payment_in_progress');
    }
    expect(provider.charges).toHaveLength(1);
    expect(rows).toHaveLength(0);
    claims.expire();
    expect((await charge()).status).toBe(201);
    expect(provider.charges.map(({ state }) => state)).toEqual(['gone', 'pending']);
    expect(rows.map(row => row.asaas_payment_id)).toEqual(payable(provider));
  });

  it('a creation that never happened is simply made again after the claim expires', async () => {
    const provider = simulatedPaymentProvider('a');
    const { rows, charge, claims } = world(provider);
    provider.failNext('createCharge', 'cut');
    expect((await charge()).status).toBe(409);
    claims.expire();
    expect((await charge()).status).toBe(201);
    expect(rows.map(row => row.asaas_payment_id)).toEqual(payable(provider));
  });

  it('a lost charge that turns out paid is never charged again', async () => {
    const provider = simulatedPaymentProvider('a');
    const { rows, charge, claims } = world(provider);
    provider.failNext('createCharge', 'lost');
    await charge();
    provider.pay(provider.charges[0].ref);
    claims.expire();
    expect((await charge()).body.error.code).toBe('already_paid');
    expect(provider.charges).toHaveLength(1);
    expect(rows).toHaveLength(0);
  });

  it('creates nothing when it cannot look for, or cannot remove, what was left behind', async () => {
    for (const operation of ['findCharges', 'cancelCharge'] as const) {
      const provider = simulatedPaymentProvider('a');
      const { rows, charge, claims } = world(provider);
      provider.failNext('createCharge', 'lost');
      await charge();
      claims.expire();
      provider.failNext(operation, 'cut');
      expect((await charge()).status, operation).toBeGreaterThanOrEqual(409);
      expect(provider.charges, operation).toHaveLength(1);
      // Nothing was created, so the next attempt does not wait
      expect((await charge()).status, operation).toBe(201);
      expect(rows.map(row => row.asaas_payment_id), operation).toEqual(payable(provider));
    }
  });

  it('losing the answer while changing the method keeps the open charge as the only one shown', async () => {
    const provider = simulatedPaymentProvider('a');
    const { rows, charge, claims } = world(provider);
    await charge();
    provider.failNext('createCharge', 'lost');
    expect((await charge('boleto')).status).toBe(409);
    expect((await charge()).body.data).toMatchObject({ reused: true, asaas_payment_id: rows[0].asaas_payment_id });
    claims.expire();
    expect((await charge('boleto')).status).toBe(201);
    expect(payable(provider)).toEqual([rows[1].asaas_payment_id]);
    expect(rows.map(({ status }) => status)).toEqual(['canceled', 'pending']);
  });

  it('changing the method makes another charge and removes the open one', async () => {
    const provider = simulatedPaymentProvider('a');
    const { rows, charge } = world(provider);
    await charge();
    expect((await charge('boleto')).status).toBe(201);
    expect(provider.charges.map(({ state }) => state)).toEqual(['gone', 'pending']);
    expect(rows.map(({ status }) => status)).toEqual(['canceled', 'pending']);
  });

  it('a charge paid meanwhile is not replaced', async () => {
    const provider = simulatedPaymentProvider('a');
    const { charge } = world(provider);
    await charge();
    provider.pay(provider.charges[0].ref);
    const again = await charge('boleto');
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('already_paid');
    expect(provider.charges).toHaveLength(1);
  });

  it('a refusal stores nothing', async () => {
    const provider = simulatedPaymentProvider('a');
    const { rows, charge } = world(provider);
    provider.failNext('createCharge', 'refused');
    expect((await charge()).status).toBeGreaterThanOrEqual(400);
    expect(rows).toHaveLength(0);
  });
});
