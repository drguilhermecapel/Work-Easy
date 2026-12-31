import assert from 'node:assert/strict';
import { openJournal, sandboxEvent, followSandboxBooking } from './automatic-split-sandbox.ts';

async function scenario(run) {
  const db = openJournal(':memory:');
  const booking = {
    booking: 'booking1', issuer: 'sub1', customer: 'cus_one', client: 'one', wallet: 'platform',
    amount: 20000, fee: 2000, method: 'CREDIT_CARD', dueDate: '2099-01-01', expiresAt: Date.now() + 60000,
    approved: true, eligible: true, confirmedByClient: false, status: 'accepted',
  };
  const input = {
    issuer: 'sub1', key: '$aact_hmlg_fake', journal: db.journal, load: async () => ({ ...booking }),
    card: { customer: 'cus_one', token: 'synthetic-only', remoteIp: '192.0.2.1' },
  };
  const state = { creates: 0, captures: 0, net: 195, fail: false };
  async function transport(url, init) {
    assert.equal(new URL(url).origin, 'https://api-sandbox.asaas.com');
    assert.equal(init.headers.access_token, input.key);
    const body = init.body && JSON.parse(init.body);
    const path = new URL(url).pathname;
    if (path === '/v3/payments/simulate') return Response.json({ value: 200, creditCard: { netValue: state.net }, pix: { netValue: state.net } });
    if (path === '/v3/payments') {
      state.creates++;
      state.body = body;
      state.payment = { id: 'pay_one', status: body.billingType === 'PIX' ? 'PENDING' : 'AUTHORIZED',
        value: body.value, netValue: state.net, customer: body.customer, split: body.split,
        externalReference: body.externalReference, billingType: body.billingType };
    } else if (path === '/v3/payments/pay_one/captureAuthorizedPayment') {
      state.captures++;
      assert.equal(init.method, 'POST');
      state.payment.status = 'CONFIRMED';
      if (state.fail) throw Error('lost response');
    } else if (path === '/v3/payments/pay_one/pixQrCode') return Response.json({ payload: 'qr', encodedImage: 'test' });
    else assert.equal(path, '/v3/payments/pay_one');
    return Response.json(state.payment);
  }
  const event = () => sandboxEvent(input, transport);
  const finish = () => Object.assign(booking, { status: 'completed', confirmedByClient: true });
  try { await run({ input, event, booking, state, finish, transport }); } finally { db.close(); }
}
await scenario(async ({ input, event, booking, state, finish }) => {
  await Promise.allSettled([event(), event()]);
  assert.equal(state.creates, 1);
  assert.equal(state.body.authorizeOnly, true);
  assert.equal(state.body.creditCardToken, input.card.token);
  assert.deepEqual(state.body.split, [{ walletId: 'platform', fixedValue: 15 }]);
  assert.equal(JSON.stringify(input.journal.get('booking1')).includes(input.card.token), false);
  delete input.card;
  booking.status = 'completed';
  assert.equal((await event()).stage, 'reserved');
  assert.equal(state.captures, 0);
  finish();
  await Promise.allSettled([event(), event()]);
  assert.equal((await event()).stage, 'confirmed');
  assert.equal(state.captures, 1);
  state.payment.status = 'RECEIVED';
  assert.equal((await event()).stage, 'received');
});
await scenario(async ({ event, booking, state }) => {
  booking.method = 'PIX';
  assert.equal((await event()).qr.payload, 'qr');
  assert.equal('authorizeOnly' in state.body, false);
  assert.equal('creditCardToken' in state.body, false);
  state.payment.status = 'RECEIVED';
  assert.equal((await event()).stage, 'received');
  assert.equal(state.captures, 0);
});
for (const status of ['canceled', 'disputed']) await scenario(async ({ event, booking, state }) => {
  await event();
  booking.status = status;
  assert.equal((await event()).stage, 'review');
  assert.equal(state.captures, 0);
});
await scenario(async ({ event, state, finish }) => {
  await event();
  finish();
  state.fail = true;
  assert.equal((await event()).stage, 'review');
  assert.equal((await event()).stage, 'review');
  assert.equal(state.captures, 1);
});
for (const patch of [{ value: 1 }, { netValue: 194 }, { customer: 'other' }, { split: [] }, { status: 'EXPIRED' }, { deleted: true }]) {
  await scenario(async ({ event, state, finish }) => {
    await event();
    finish();
    Object.assign(state.payment, patch);
    assert.equal((await event()).stage, 'review');
    assert.equal(state.captures, 0);
  });
}
await scenario(async ({ input, booking, state, event }) => {
  state.net = 179;
  await assert.rejects(event, /insufficient net/);
  state.net = 195;
  booking.expiresAt = Date.now() - 1;
  await assert.rejects(event, /not payable/);
  booking.approved = false;
  await assert.rejects(event, /ineligible/);
  input.key = 'not-a-sandbox-key';
  await assert.rejects(event, /sandbox key/);
  assert.equal(state.creates, 0);
});
await scenario(async ({ input, state, finish, transport }) => {
  const result = await followSandboxBooking(input, AbortSignal.timeout(4000), async (url, init) => {
    const response = await transport(url, init);
    if (url.endsWith('/payments')) finish();
    return response;
  }, 1000);
  assert.equal(result.stage, 'confirmed');
  assert.equal(state.captures, 1);
});
console.log('automatic split checks passed');
