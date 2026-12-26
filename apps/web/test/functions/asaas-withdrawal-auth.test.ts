// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handler, type OpenPayout } from '../../supabase/functions/asaas-withdrawal-auth/handler.ts';
import { payoutReference } from '../../supabase/functions/_shared/payouts.ts';
import { baseDeps, post } from './helpers.ts';

// DD232: Asaas asks before money leaves. Only a payout the platform opened, sent and recorded is approved.

const TOKEN = 'a9'.repeat(20);
const PAYOUT = '66666666-6666-4666-8666-666666666666';
let row: OpenPayout | null;
let enabled: boolean;
beforeEach(() => {
  row = { id: PAYOUT, amount_cents: 9010, provider_ref: 'tr-1', payment_id: null, status: 'sent' };
  enabled = true;
});
const transfer = (extra: object = {}) => ({ type: 'TRANSFER', transfer: { id: 'tr-1', value: 90.1, externalReference: payoutReference(PAYOUT), ...extra } });
const logError = vi.fn();
const ask = async (body: unknown, token: string | undefined = TOKEN, configured: string | undefined = TOKEN) => {
  const response = await handler(post('asaas-withdrawal-auth', body, token ? { 'asaas-access-token': token } : {}), {
    ...baseDeps, logError, token: configured,
    store: { enabled: async () => enabled, payout: async id => (row?.id === id ? row : null) },
  });
  return { status: response.status, body: (await response.json()) as { status?: string; error?: { code: string } } };
};

describe('asaas-withdrawal-auth', () => {
  it('approves the transfer it sent, with the status at the top of the answer', async () => {
    expect(await ask(transfer())).toEqual({ status: 200, body: { status: 'APPROVED' } });
  });

  it.each([
    ['another amount', transfer({ value: 90.11 })],
    ['an amount that is not a number', transfer({ value: '90.10' })],
    ['another transfer with the same reference', transfer({ id: 'tr-2' })],
    ['a transfer made outside the platform', transfer({ externalReference: null })],
    ['a payout that does not exist', transfer({ externalReference: payoutReference('77777777-7777-4777-8777-777777777777') })],
    ['another kind of operation', { ...transfer(), type: 'BILL' }],
    ['an empty body', {}],
  ])('refuses %s', async (_name, body) => {
    const answer = await ask(body);
    expect(answer.status).toBe(200);
    expect(answer.body.status).toBe('REFUSED');
  });

  it.each(['paid', 'failed'])('refuses a payout already %s', async status => {
    row!.status = status;
    expect((await ask(transfer())).body.status).toBe('REFUSED');
  });

  it('refuses everything once payouts are turned off', async () => {
    enabled = false;
    expect((await ask(transfer())).body.status).toBe('REFUSED');
  });

  it('still releases a kept payment: the client already confirmed the job (DD240)', async () => {
    enabled = false;
    row!.payment_id = '88888888-8888-4888-8888-888888888888';
    expect((await ask(transfer())).body.status).toBe('APPROVED');
    expect((await ask(transfer({ value: 200 }))).body.status).toBe('REFUSED');
  });

  it('gives no verdict while the reference is not stored, so Asaas asks again', async () => {
    Object.assign(row!, { status: 'requested', provider_ref: null });
    const answer = await ask(transfer());
    expect(answer.status).toBe(503);
    expect(answer.body.status).toBeUndefined();
  });

  it('answers nobody without the token, nor before it is configured', async () => {
    expect((await ask(transfer(), 'errado')).status).toBe(401);
    expect((await ask(transfer(), '')).status).toBe(401);
    expect((await ask(transfer(), TOKEN, '')).status).toBe(503);
  });
});
