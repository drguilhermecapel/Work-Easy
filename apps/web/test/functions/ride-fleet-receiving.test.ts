import { describe, expect, it } from 'vitest';
import { AsaasClient, ASAAS_PRODUCTION_URL, ASAAS_SANDBOX_URL } from '../../supabase/functions/_shared/asaas-client.ts';
import { liveContract } from '../../supabase/functions/_shared/ride-live-psp.ts';
import { orderPaymentContract } from '../../supabase/functions/_shared/ride-order-psp.ts';
import { orderRefund, type RefundDeps } from '../../supabase/functions/_shared/ride-order-adjustments.ts';
import { rideCheckout, rideWebhook, type Intent, type Observation, type RidePaymentContract, type RidePspDeps } from '../../supabase/functions/_shared/ride-psp.ts';

const id = 'bd2129f1-ae75-4603-9234-d80ebb62a0bd';
const frozenFleetWallet = 'fe57a2f6-e718-448d-a6b5-27ba593b101c';
const driverOrNewWallet = 'caa839fa-edac-4c39-a048-88dd7d837ce8';
const token = 'fixture-fleet-webhook-key';
const request = (data: unknown, webhook = false) => new Request('https://fixture.test', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(webhook ? { 'asaas-access-token': token } : {}) }, body: JSON.stringify(data),
});
const contracts: [string, RidePaymentContract, string][] = [
  ['ordem simulation', orderPaymentContract('simulation'), ASAAS_SANDBOX_URL],
  ['ordem live', orderPaymentContract('live'), ASAAS_PRODUCTION_URL],
  ['Pix live legado', liveContract, ASAAS_PRODUCTION_URL],
];

function fixture(contract: RidePaymentContract, baseUrl: string, remote: (method: string, path: string, body: Record<string, unknown> | null) => unknown) {
  const facts: Observation[] = [];
  const intent: Intent = { leg_id: id, customer: 'cus_fleet', wallet: frozenFleetWallet, amount_cents: 3000,
    driver_cents: 2700, extras_cents: 0, method: 'PIX', payment_id: null, create: true };
  let leased = false;
  const deps: RidePspDeps = {
    api: new AsaasClient({ apiKey: 'fixture-only', baseUrl, fetch: async (input, init) => {
      const url = new URL(input);
      expect(url.origin).toBe(new URL(baseUrl).origin);
      return Response.json(await remote(init?.method ?? 'GET', url.pathname + url.search, init?.body ? JSON.parse(String(init.body)) : null));
    } }), token, session: async () => 'payer', now: () => new Date('2026-11-29T12:00Z'),
    prepare: async () => intent, find: async () => intent,
    claimSend: async () => { if (leased) return false; leased = true; return true; },
    observe: async (_, fact) => { facts.push(fact); return { state: fact.status }; },
  };
  const piece = { id: 'split_fleet_original', walletId: frozenFleetWallet, fixedValue: 27, totalValue: 27, status: 'DONE' };
  const charge = { id: 'pay_fleet', customer: intent.customer, externalReference: contract.prefix + id, billingType: 'PIX',
    value: 30, netValue: 29, status: 'RECEIVED', split: [piece], invoiceUrl: `https://${contract.invoiceHost}/i/fleet` };
  return { deps, intent, facts, charge, piece };
}

for (const [name, contract, baseUrl] of contracts) describe(`split da frota · ${name} · protocolo injetado sem rede`, () => {
  it('preserva a carteira do compromisso após timeout e reconsulta sem criar segunda cobrança', async () => {
    let issued = false, posts = 0;
    const f = fixture(contract, baseUrl, (method, path, body) => {
      if (path.includes('externalReference')) return { data: issued ? [f.charge] : [], hasMore: false, totalCount: issued ? 1 : 0 };
      if (path.endsWith('/simulate')) return { value: 30, pix: { netValue: 29 } };
      if (method === 'POST') {
        posts++;
        expect(body).toMatchObject({ split: [{ walletId: frozenFleetWallet, fixedValue: 27 }] });
        issued = true;
        throw new Error('Lost acknowledgement');
      }
      return f.charge;
    });
    expect((await rideCheckout(request({ leg_id: id, wallet: driverOrNewWallet }), f.deps, contract)).status).toBe(409);
    expect((await rideCheckout(request({ leg_id: id, wallet: driverOrNewWallet }), f.deps, contract)).status).toBe(200);
    expect(posts).toBe(1);
    expect(f.facts).toHaveLength(1);
    expect(f.facts[0]).toMatchObject({ status: 'paid', splitCents: 2700, paidToDriver: 2700 });
    expect(f.intent.wallet).toBe(frozenFleetWallet);
  });

  it('encaminha carteira divergente e devolução de split alheio para revisão', async () => {
    let incorrectWallet = true;
    const f = fixture(contract, baseUrl, (method) => {
      expect(method).toBe('GET');
      return incorrectWallet
        ? { ...f.charge, split: [{ ...f.piece, walletId: driverOrNewWallet }] }
        : { ...f.charge, refunds: [{ status: 'DONE', value: 10, refundedSplits: [{ id: 'other_split', value: 9, done: true }] }] };
    });
    await rideWebhook(request({ payment: { id: f.charge.id } }, true), f.deps, contract);
    expect(f.facts[0]).toMatchObject({ status: 'review', reason: 'unverified_split', invoice: null });
    incorrectWallet = false;
    await rideWebhook(request({ payment: { id: f.charge.id } }, true), f.deps, contract);
    expect(f.facts[1]).toMatchObject({ status: 'review', reason: 'unverified_split_reversal', invoice: null });
  });
});

for (const [name, contract, baseUrl] of contracts.slice(0, 2)) describe(`estorno da frota · ${name}`, () => {
  it('devolve ao split original e recupera timeout sem novo POST', async () => {
    let refunded = false, posts = 0;
    const f = fixture(contract, baseUrl, (method, path, body) => {
      if (method === 'POST') {
        expect(path).toMatch(/pay_fleet\/refund$/);
        expect(body).toMatchObject({ value: 10, splitRefunds: [{ id: f.piece.id, value: 9 }] });
        refunded = true; posts++;
        throw new Error('Lost refund acknowledgement');
      }
      return { ...f.charge, refunds: refunded ? [{ status: 'DONE', value: 10, refundedSplits: [{ id: f.piece.id, value: 9, done: true }] }] : [] };
    });
    f.intent.payment_id = f.charge.id;
    const deps: RefundDeps = { ...f.deps,
      refund: async () => ({ case_id: id, order_id: id, payment: f.charge.id, amount: 1000, target: 1000,
        split_return: 900, wallet: frozenFleetWallet, create: true }),
      claimRefund: async () => !refunded,
    };
    const input = { case_id: id, extras_cents: 0, evidence: 'REF-FLEET', wallet: driverOrNewWallet };
    expect((await orderRefund(request(input), deps, contract)).status).toBe(409);
    expect((await orderRefund(request(input), deps, contract)).status).toBe(200);
    expect(posts).toBe(1);
    expect(f.facts.at(-1)).toMatchObject({ status: 'paid', refunded: 1000, returnedByDriver: 900 });
  });
});
