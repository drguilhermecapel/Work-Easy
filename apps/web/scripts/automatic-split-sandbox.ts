// No production URL, no public endpoint. One protected local SQLite file per sandbox.
import { DatabaseSync } from 'node:sqlite';
import { ASAAS_SANDBOX_URL, AsaasClient, type FetchLike } from '../supabase/functions/_shared/asaas-client.ts';
import { advanceSplit, type Charge, type Entry, type Journal, type Processor, type Snapshot } from '../supabase/functions/_shared/automatic-split.ts';

export function openJournal(path: string) {
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE IF NOT EXISTS attempts (booking TEXT PRIMARY KEY, stage TEXT NOT NULL, entry TEXT NOT NULL)');
  const journal: Journal = {
    get(key) {
      const row = db.prepare('SELECT entry FROM attempts WHERE booking=?').get(key);
      return row ? JSON.parse(String(row.entry)) as Entry : undefined;
    },
    swap(key, expected, next) {
      const data = JSON.stringify(next);
      const change = expected === null
        ? db.prepare('INSERT OR IGNORE INTO attempts VALUES (?,?,?)').run(key, next.stage, data)
        : db.prepare('UPDATE attempts SET stage=?, entry=? WHERE booking=? AND stage=?').run(next.stage, data, key, expected);
      return change.changes === 1;
    },
  };
  return { journal, close: () => db.close() };
}

export async function sandboxEvent(input: {
  issuer: string; key: string; journal: Journal; load: () => Promise<Snapshot>;
  card?: { customer: string; token: string; remoteIp: string };
}, transport: FetchLike = (url, init) => fetch(url, { ...init, redirect: 'error' })) {
  if (!input.key.startsWith('$aact_hmlg_')) throw Error('sandbox key required');
  const api = new AsaasClient({ baseUrl: ASAAS_SANDBOX_URL, apiKey: input.key, fetch: transport });
  const processor: Processor = {
    async net(o) {
      const sim = await api.simulatePayment(o.amount / 100, o.method);
      if (sim.value !== o.amount / 100) throw Error('simulation mismatch');
      return (o.method === 'PIX' ? sim.pix : sim.creditCard)?.netValue ?? 0;
    },
    create(o, commission) {
      const card = input.card;
      if (o.method === 'CREDIT_CARD' && (!card?.token || !card.remoteIp || card.customer !== o.customer)) throw Error('card required');
      return api.request<Charge>('POST', '/payments', {
        customer: o.customer, billingType: o.method, value: o.amount / 100, dueDate: o.dueDate,
        externalReference: 'we-auto-' + o.booking,
        split: [{ walletId: o.wallet, fixedValue: commission / 100 }],
        ...(o.method === 'CREDIT_CARD' && card ? { authorizeOnly: true, creditCardToken: card.token, remoteIp: card.remoteIp } : {}),
      });
    },
    read: id => api.request<Charge>('GET', '/payments/' + encodeURIComponent(id)),
    capture: id => api.request<Charge>('POST', '/payments/' + encodeURIComponent(id) + '/captureAuthorizedPayment', {}),
    qr: id => api.getPixQrCode(id),
  };
  const entry = await advanceSplit(async () => {
    const s = await input.load();
    if (s.issuer !== input.issuer) throw Error('wrong issuer');
    return s;
  }, input.journal, processor);
  return { stage: entry.stage, id: entry.id, qr: entry.stage === 'pix' ? await processor.qr(entry.id) : undefined };
}

// Run after an authenticated sandbox checkout. The server reads the booking again
// on every tick. On restart pass the same journal and omit the token for an open order.
export async function followSandboxBooking(
  input: Parameters<typeof sandboxEvent>[0], signal: AbortSignal,
  transport?: FetchLike, intervalMs = 30000,
) {
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1000) throw Error('invalid interval');
  const original = await input.load();
  const load = async () => {
    signal.throwIfAborted();
    const current = await input.load();
    if (current.booking !== original.booking || current.client !== original.client) throw Error('booking changed');
    return current;
  };
  const first = await sandboxEvent({ ...input, load }, transport);
  if (first.stage !== 'reserved') return first;
  for (;;) {
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const cancel = () => { clearTimeout(timer); reject(Error('stopped')); };
      const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, intervalMs);
      signal.addEventListener('abort', cancel, { once: true });
    });
    const result = await sandboxEvent({ ...input, load, card: undefined }, transport);
    if (result.stage !== 'reserved') return result;
  }
}
