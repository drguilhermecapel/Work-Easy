// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { DbError } from '../../supabase/functions/_shared/handler-kit.ts';
import { asaasWallet } from '../../supabase/functions/_shared/payment-provider/asaas.ts';
import { GIVE_UP_MS, type Payout, payoutReference } from '../../supabase/functions/_shared/payouts.ts';
import { handler, type PayoutContext, type PayoutDeps, pixKey } from '../../supabase/functions/provider-payout/handler.ts';
import { AsaasClient } from '../../supabase/functions/_shared/asaas-client.ts';
import { asaasWith, baseDeps, FIXED_NOW, post, PROVIDER, read, VALID_CPF } from './helpers.ts';

// Plan QT-12 (DD226): the balance to an own Pix key, with Asaas simulated over HTTP.

const REQUEST = '55555555-5555-4555-8555-555555555555';
const PAYOUT = '66666666-6666-4666-8666-666666666666';
const REF = payoutReference(PAYOUT);
type Routes = Parameters<typeof asaasWith>[0];
const transfer = (status: string, extra: object = {}) => ({ id: 'tr-1', value: 90, transferFee: 0, status, externalReference: REF, ...extra });

let context: PayoutContext;
let keyValue: string | null;
let rows: Payout[];
let approved: boolean;
let now: Date;

beforeEach(() => {
  context = { enabled: true, account: true, held_cents: 1000, key: { type: 'cpf', mask: '***.982.247-**', usable_at: '2026-01-01T00:00:00Z' }, last: null, automatic: null };
  keyValue = VALID_CPF;
  rows = [];
  approved = true;
  now = FIXED_NOW;
});

/** The rules of payout_start and payout_record (265_provider_payouts.test.sql), in memory. */
const depsWith = (client: AsaasClient | null): PayoutDeps => ({
  ...baseDeps,
  now: () => now,
  session: async () => ({
    user: PROVIDER,
    getProvider: async () => ({ id: PROVIDER.id, status: approved ? 'approved' : 'pending_review', occupations: [{ occupation_slug: 'diarista', approved: true, registry_status: 'not_required' }] }),
  }),
  wallet: async () => client && asaasWallet(client),
  store: {
    context: async () => ({ ...context, last: rows.at(-1) ?? null }),
    saveKey: async (_id, type, key, mask) => {
      keyValue = key;
      context.key = { type, mask, usable_at: now.toISOString() };
    },
    start: async (_id, _request, balance) => {
      const open = rows.find(row => row.status === 'requested' || row.status === 'sent');
      if (open) return { ...open, send: false };
      if (!keyValue) throw new DbError('payout_key_missing', 'P0001');
      if (balance - context.held_cents < 100) throw new DbError('payout_nothing', 'P0001');
      rows.push({
        id: PAYOUT, amount_cents: balance - context.held_cents, fee_cents: null, key_type: 'cpf', key_mask: context.key!.mask, provider_ref: null,
        status: 'requested', failure_reason: null, created_at: now.toISOString(), finished_at: null,
      });
      return { ...rows.at(-1)!, send: true, key: keyValue };
    },
    record: async (id, status, ref, fee, reason) => {
      const row = rows.find(item => item.id === id)!;
      Object.assign(row, { status, provider_ref: ref, fee_cents: fee, failure_reason: reason, finished_at: status === 'sent' ? null : now.toISOString() });
      return { ...row };
    },
  },
});

const world = (routes: Routes) => {
  const { client, calls } = asaasWith({ 'GET /v3/finance/balance': { body: { balance: 100 } }, 'GET /v3/transfers': { body: { data: [], hasMore: false } }, ...routes });
  const deps = depsWith(client);
  return {
    calls,
    sent: () => calls.filter(call => call.method === 'POST' && call.url.endsWith('/transfers')),
    ask: async (body: object) => read(await handler(post('provider-payout', body), deps)),
  };
};
const request = { action: 'request', request_id: REQUEST };

describe('provider-payout: the balance', () => {
  it('shows what is free and what waits for the job, and never the whole key', async () => {
    const { ask } = world({});
    const { status, body } = await ask({ action: 'summary' });
    expect(status).toBe(200);
    expect(body.data).toEqual({ available_cents: 9000, held_cents: 1000, key: { ...context.key, ready: true }, automatic: null, last: null });
    expect(JSON.stringify(body)).not.toContain(VALID_CPF);
  });

  it('is refused with the switch off, without an account and before the approval', async () => {
    const { ask, sent } = world({});
    context.enabled = false;
    expect((await ask(request)).status).toBe(403);
    context = { ...context, enabled: true, account: false };
    expect((await ask(request)).status).toBe(403);
    context.account = true;
    approved = false;
    expect((await ask(request)).body.error.code).toBe('provider_not_approved');
    expect(sent()).toHaveLength(0);
  });
});

describe('provider-payout: payments kept until the client confirms (DD240)', () => {
  const automatic = { on: true, waiting_cents: 5000, released_cents: 0, last: null };

  it('keeps the key without a receiving account, asks Asaas nothing and sends nothing by hand', async () => {
    context = { enabled: false, account: false, held_cents: 0, key: null, last: null, automatic };
    const { ask, calls } = world({});
    const saved = await ask({ action: 'save_key', key_type: 'cpf', key: VALID_CPF });
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({ available_cents: 0, held_cents: 0, key: { type: 'cpf', ready: true }, automatic: { waiting_cents: 5000 }, last: null });
    expect(JSON.stringify(saved.body)).not.toContain(VALID_CPF);
    expect((await ask(request)).status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it('does not show the reference of the transfer', async () => {
    const last: Payout = {
      id: PAYOUT, amount_cents: 5000, fee_cents: 0, key_type: 'cpf', key_mask: '***', provider_ref: 'tr-9', status: 'paid', failure_reason: null,
      created_at: '2026-01-01T00:00:00Z', finished_at: '2026-01-01T00:00:00Z',
    };
    context = { ...context, enabled: false, automatic: { ...automatic, last } };
    const { ask } = world({});
    const { body } = await ask({ action: 'summary' });
    expect(body.data.automatic.last).toMatchObject({ status: 'paid', amount_cents: 5000 });
    expect(JSON.stringify(body)).not.toContain('tr-9');
  });
});

describe('provider-payout: the request', () => {
  it('sends once, waits for the confirmation and tells when it arrived', async () => {
    let status = 'PENDING';
    const { ask, sent } = world({
      'POST /v3/transfers': () => ({ body: transfer(status) }),
      'GET /v3/transfers/tr-1': () => ({ body: transfer(status) }),
    });
    const first = await ask(request);
    expect(first.body.data.last).toMatchObject({ status: 'sent', amount_cents: 9000, key_mask: '***.982.247-**' });
    expect(first.body.data.last).not.toHaveProperty('provider_ref');
    expect(sent().map(call => call.body)).toEqual([{
      value: 90, operationType: 'PIX', pixAddressKey: VALID_CPF, pixAddressKeyType: 'CPF', description: 'WorkEasy', externalReference: REF,
    }]);
    expect((await ask(request)).body.data.last.status).toBe('sent');
    status = 'DONE';
    expect((await ask({ action: 'summary' })).body.data.last.status).toBe('paid');
    expect(sent()).toHaveLength(1);
  });

  it('two taps at the same time send one transfer', async () => {
    const { ask, sent } = world({ 'POST /v3/transfers': { body: transfer('PENDING') } });
    await Promise.all([ask(request), ask(request)]);
    expect(sent()).toHaveLength(1);
  });

  it('a lost answer is looked up, not repeated', async () => {
    let listed: object[] = [];
    const { ask, sent } = world({
      'POST /v3/transfers': { status: 504, body: {} },
      'GET /v3/transfers': () => ({ body: { data: listed, hasMore: false } }),
    });
    expect((await ask(request)).body.data.last.status).toBe('requested');
    expect((await ask(request)).body.data.last.status).toBe('requested');
    listed = [transfer('DONE', { externalReference: 'payout:other', id: 'tr-0' }), transfer('DONE')];
    expect((await ask({ action: 'summary' })).body.data.last.status).toBe('paid');
    expect(sent()).toHaveLength(1);
  });

  it('gives up only after the whole list came without it, and after the wait', async () => {
    const list: { hasMore?: boolean } = {};
    const { ask } = world({ 'POST /v3/transfers': { status: 504, body: {} }, 'GET /v3/transfers': () => ({ body: { data: [], ...list } }) });
    await ask(request);
    now = new Date(FIXED_NOW.getTime() + GIVE_UP_MS);
    expect((await ask({ action: 'summary' })).body.data.last.status).toBe('requested');
    list.hasMore = false;
    expect((await ask({ action: 'summary' })).body.data.last).toMatchObject({ status: 'failed', failure_reason: 'not_sent' });
  });

  it('tells a wrong key from another refusal, and money that came back', async () => {
    let answer: { status?: number; body: unknown } = { status: 400, body: { errors: [{ code: 'invalid_action', description: 'A chave Pix informada não foi encontrada.' }] } };
    const { ask } = world({ 'POST /v3/transfers': () => answer });
    expect((await ask(request)).body.data.last).toMatchObject({ status: 'failed', failure_reason: 'key' });
    rows = [];
    answer = { status: 400, body: { errors: [{ code: 'invalid_value', description: 'Saldo insuficiente.' }] } };
    expect((await ask(request)).body.data.last).toMatchObject({ status: 'failed', failure_reason: 'refused' });
    rows = [];
    answer = { body: transfer('FAILED') };
    expect((await ask(request)).body.data.last).toMatchObject({ status: 'failed', failure_reason: 'returned' });
  });

  it('a transfer of another reference never finishes this one', async () => {
    const { ask } = world({ 'POST /v3/transfers': { body: transfer('DONE', { externalReference: 'payout:other' }) } });
    expect((await ask(request)).body.data.last.status).toBe('requested');
  });

  it('asks for the key first, and says when there is nothing', async () => {
    const { ask } = world({});
    keyValue = null;
    expect((await ask(request)).body.error.code).toBe('payout_key_missing');
    keyValue = VALID_CPF;
    context.held_cents = 10_000;
    expect((await ask(request)).body.error.code).toBe('payout_nothing');
  });
});

describe('provider-payout: the key', () => {
  it('is kept as the bank wants it and shown masked', async () => {
    const { ask } = world({});
    const { body } = await ask({ action: 'save_key', key_type: 'phone', key: '+55 (11) 98765-4321' });
    expect(keyValue).toBe('11987654321');
    expect(body.data.key).toMatchObject({ type: 'phone', mask: '(11) *****-4321', ready: true });
  });

  it('does not take a key of another type', async () => {
    const { ask } = world({});
    for (const [key_type, key] of [['cpf', '11987654321'], ['cnpj', VALID_CPF], ['phone', '1134567890'], ['email', 'ana'], ['random', 'abc'], [undefined, VALID_CPF]]) {
      expect((await ask({ action: 'save_key', key_type, key })).status, String(key_type)).toBe(400);
    }
    expect(keyValue).toBe(VALID_CPF);
  });

  it('masks every type', () => {
    expect(pixKey('cnpj', '11.222.333/0001-81')).toEqual({ key: '11222333000181', mask: '**.***.333/0001-**' });
    expect(pixKey('email', 'Ana.Souza@example.com')).toEqual({ key: 'ana.souza@example.com', mask: 'a***@example.com' });
    expect(pixKey('random', REQUEST)).toEqual({ key: REQUEST, mask: '5555…5555' });
  });
});
