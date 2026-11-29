import { describe, expect, it, vi } from 'vitest';
import { AsaasClient, ASAAS_SANDBOX_URL } from '../../supabase/functions/_shared/asaas-client.ts';
import { invoicePaymentContract } from '../../supabase/functions/_shared/ride-invoice-psp.ts';
import { rideCheckout, rideWebhook, type Intent, type Observation, type RemoteRidePayment, type RidePspDeps } from '../../supabase/functions/_shared/ride-psp.ts';

const invoice = '718bb286-2ed9-439d-9b87-e648efdfac51';
const contract = invoicePaymentContract('simulation');
const token = 'invoice-test-webhook-token-local-only';
const canonical = (): RemoteRidePayment => ({
  id: 'pay_corporate', customer: 'cus_company', value: 48, netValue: 47.5,
  billingType: 'PIX', dueDate: '2030-01-25', status: 'PENDING',
  externalReference: 'we-invoice-test:' + invoice, invoiceUrl: 'https://sandbox.asaas.com/i/corporate',
});
const request = (body: unknown, webhook?: string) => new Request('https://example.test', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(webhook ? { 'asaas-access-token': webhook } : {}) }, body: JSON.stringify(body),
});
function fixture(payment: RemoteRidePayment = canonical()) {
  const calls: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
  const facts: Observation[] = [];
  const intent: Intent = { leg_id: invoice, customer: 'cus_company', amount_cents: 4800, payment_id: null,
    method: 'PIX', due_date: '2030-01-25', create: true };
  let listed: RemoteRidePayment[] = [];
  let failPost = false;
  const api = new AsaasClient({ apiKey: 'local-only', baseUrl: ASAAS_SANDBOX_URL, fetch: async (input, init) => {
    const url = new URL(input), method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null;
    calls.push({ method, path: url.pathname + url.search, body });
    expect(url.origin).toBe('https://api-sandbox.asaas.com');
    if (method === 'POST') {
      if (failPost) throw new Error('connection lost after the provider may have accepted it');
      return Response.json({ id: payment.id });
    }
    if (url.search) return Response.json({ data: listed, totalCount: listed.length, hasMore: false });
    return Response.json(payment);
  } });
  const deps: RidePspDeps = {
    api, token, now: () => new Date('2030-01-10T12:00:00Z'), session: async () => 'company-manager',
    prepare: async () => intent, find: async () => intent,
    claimSend: async () => { if (!intent.create) return false; intent.create = false; return true; },
    observe: async (_id, fact) => { facts.push(fact); return fact; },
    reportAmbiguous: vi.fn(),
  };
  return { deps, calls, facts, intent, payment, list: (items: RemoteRidePayment[]) => { listed = items; }, timeout: () => { failPost = true; } };
}

describe('cobrança da fatura corporativa no PSP', () => {
  it('usa cliente, valor e vencimento congelados, sem split ou dados das viagens, e relê o pagamento individual', async () => {
    const f = fixture();
    const response = await rideCheckout(request({ leg_id: invoice }), f.deps, contract);
    expect(response.status).toBe(200);
    expect(f.calls.find((call) => call.method === 'POST')?.body).toEqual({
      customer: 'cus_company', billingType: 'PIX', value: 48, dueDate: '2030-01-25',
      externalReference: 'we-invoice-test:' + invoice, description: contract.description,
    });
    expect(f.calls.at(-1)?.path).toBe('/v3/payments/pay_corporate');
    expect(f.facts[0]).toMatchObject({ amount: 4800, status: 'pending', pspFee: 50, invoice: canonical().invoiceUrl });
    expect(f.facts[0]).not.toHaveProperty('paidToDriver');
  });

  it('reconcilia a mesma referência encontrada após perda de resposta, sem criar outra cobrança', async () => {
    const f = fixture();
    f.list([canonical()]); f.intent.create = false;
    expect((await rideCheckout(request({ leg_id: invoice }), f.deps, contract)).status).toBe(200);
    expect(f.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
    expect(f.calls.at(-1)?.path).toBe('/v3/payments/pay_corporate');
  });

  it('uma criação com timeout perde a concessão de envio; repetir não faz um segundo POST', async () => {
    const f = fixture(); f.timeout();
    expect((await rideCheckout(request({ leg_id: invoice }), f.deps, contract)).status).toBe(409);
    expect((await rideCheckout(request({ leg_id: invoice }), f.deps, contract)).status).toBe(409);
    expect(f.calls.filter((call) => call.method === 'POST')).toHaveLength(1);
    expect(f.facts).toHaveLength(0);
  });

  it('duas respostas para a referência viram revisão e não liberam um link', async () => {
    const f = fixture(); f.list([canonical(), { ...canonical(), id: 'pay_duplicate' }]);
    expect((await rideCheckout(request({ leg_id: invoice }), f.deps, contract)).status).toBe(409);
    expect(f.deps.reportAmbiguous).toHaveBeenCalledWith(invoice, ['pay_corporate', 'pay_duplicate']);
    expect(f.facts).toHaveLength(0);
    expect(f.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('CONFIRMED conserva o saldo em liquidação; só RECEIVED registra recebido', async () => {
    const f = fixture({ ...canonical(), status: 'CONFIRMED' });
    expect((await rideWebhook(request({ payment: { id: 'pay_corporate', value: 99999, status: 'RECEIVED' } }, token), f.deps, contract)).status).toBe(200);
    expect(f.facts.at(-1)).toMatchObject({ status: 'settling', amount: 4800, invoice: null });
    f.payment.status = 'RECEIVED';
    await rideWebhook(request({ payment: { id: 'pay_corporate' } }, token), f.deps, contract);
    expect(f.facts.at(-1)?.status).toBe('paid');
    expect(f.calls.every((call) => call.method === 'GET')).toBe(true);
  });

  const mismatches: [string, Partial<RemoteRidePayment>][] = [
    ['cliente', { customer: 'cus_someone_else' }],
    ['valor', { value: 49 }],
    ['meio', { billingType: 'CREDIT_CARD' }],
    ['vencimento', { dueDate: '2030-02-10' }],
    ['moeda', { currency: 'USD' }],
    ['líquido', { netValue: 49 }],
    ['split não contratado', { split: [{ id: 'split_new', walletId: 'someone', fixedValue: 10 }] }],
    ['devolução sem detalhamento', { status: 'REFUNDED', refunds: [] }],
  ];
  it.each(mismatches)('divergência de %s fica em revisão, sem link', async (_label, change) => {
    const f = fixture({ ...canonical(), ...change });
    const response = await rideCheckout(request({ leg_id: invoice }), f.deps, contract);
    expect(response.status).toBe(200);
    expect(f.facts.at(-1)).toMatchObject({ status: 'review', invoice: null });
  });

  it('a devolução contabiliza apenas o comprovado no GET, sem gerar estorno ou pagamento de trecho', async () => {
    const f = fixture({ ...canonical(), status: 'RECEIVED', refunds: [{ status: 'DONE', value: 8 }, { status: 'PENDING', value: 20 }] });
    await rideWebhook(request({ payment: { id: 'pay_corporate' } }, token), f.deps, contract);
    expect(f.facts.at(-1)).toMatchObject({ status: 'paid', refunded: 800, amount: 4800 });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].method).toBe('GET');
    expect(f.facts.at(-1)).not.toHaveProperty('returnedByDriver');
  });

  it('recusa webhook sem token antes de consultar dados e exige sessão no checkout', async () => {
    const f = fixture();
    expect((await rideWebhook(request({ payment: { id: 'pay_corporate' } }, 'wrong'), f.deps, contract)).status).toBe(401);
    f.deps.session = async () => null;
    expect((await rideCheckout(request({ leg_id: invoice }), f.deps, contract)).status).toBe(401);
    expect(f.calls).toHaveLength(0);
  });

  it('produção aceita apenas referência e host de produção', async () => {
    const live = invoicePaymentContract('live');
    expect(live.prefix).toBe('we-invoice-live:');
    expect(live.invoiceHost).toBe('www.asaas.com');
    const f = fixture({ ...canonical(), externalReference: 'we-invoice-live:' + invoice });
    await rideCheckout(request({ leg_id: invoice }), f.deps, live);
    expect(f.facts.at(-1)?.invoice).toBeNull();
  });
});
