// Server only. Booking, issuer and payment instrument come from trusted repositories.
// Never serialize the card token, customer IP, processor payload or API keys in the journal.
import type { BookingStatus } from './types.ts';

export interface Order {
  booking: string;
  client: string;
  issuer: string;
  customer: string;
  wallet: string;
  amount: number; // cents
  fee: number; // contracted platform commission, before processor charges
  method: 'PIX' | 'CREDIT_CARD';
  dueDate: string;
  expiresAt: number; // conservative local cutoff, never a promise of processor validity
}
export interface Snapshot extends Order {
  status: BookingStatus;
  approved: boolean;
  eligible: boolean; // platform booking, no competing charge, no escrow, no dispute
  confirmedByClient: boolean;
}
export interface Charge {
  id: string;
  customer: string;
  billingType: string;
  status: string;
  value: number;
  netValue: number;
  externalReference: string;
  deleted?: boolean;
  split?: { walletId: string; fixedValue: number; percentualValue?: number | null; status?: string }[];
}
export interface Processor {
  net(order: Order): Promise<number>;
  create(order: Order, commission: number): Promise<Charge>;
  read(id: string): Promise<Charge>;
  capture(id: string): Promise<Charge>;
  qr(id: string): Promise<{ payload: string; encodedImage: string }>;
}
type Stage = 'creating' | 'reserved' | 'pix' | 'capturing' | 'confirmed' | 'received' | 'expired' | 'review';
export interface Entry {
  order: Order;
  stage: Stage;
  commission: number;
  id: string;
}
export interface Journal {
  get(key: string): Entry | undefined;
  // Atomic insert if absent or replace only if the previous stage matches.
  swap(key: string, expected: Stage | null, next: Entry): boolean;
}
function cents(n: number) {
  const v = Math.round(n * 100);
  if (!Number.isSafeInteger(v) || v <= 0 || Math.abs(n * 100 - v) > 0.000001) throw Error('invalid money');
  return v;
}
function orderOf(s: Snapshot): Order {
  const { booking, issuer, customer, client, wallet, amount, fee, method, dueDate, expiresAt } = s;
  if (!s.approved || !s.eligible || ![booking, issuer, customer, client, wallet].every(x => x?.trim())
    || !Number.isSafeInteger(amount) || !Number.isSafeInteger(fee) || fee <= 0 || fee >= amount
    || !Number.isSafeInteger(expiresAt) || !['CREDIT_CARD', 'PIX'].includes(method)) throw Error('ineligible');
  return { booking, issuer, customer, client, wallet, amount, fee, method, dueDate, expiresAt };
}
function verify(e: Entry, p: Charge) {
  const o = e.order;
  const part = p.split?.[0];
  if (!/^pay_[a-zA-Z0-9_-]+$/.test(p.id) || (e.id && e.id !== p.id) || p.deleted ||
    p.customer !== o.customer || p.externalReference !== 'we-auto-' + o.booking ||
    p.billingType !== o.method || cents(p.value) !== o.amount ||
    cents(p.netValue) !== o.amount - o.fee + e.commission || p.split?.length !== 1 ||
    !part || part.walletId !== o.wallet || part.percentualValue || cents(part.fixedValue) !== e.commission ||
    (part.status && !['PENDING', 'AWAITING_CREDIT', 'DONE'].includes(part.status))) throw Error('review split');
}
function paid(p: Charge): Stage {
  if (p.status === 'CONFIRMED') return 'confirmed';
  if (p.status === 'RECEIVED') return 'received';
  throw Error('not captured');
}

// Call on authenticated checkout and on trusted booking/payment changes. Re-read the
// source of truth after network I/O. Unknown write outcomes never trigger another POST.
export async function advanceSplit(
  load: () => Promise<Snapshot>, journal: Journal, processor: Processor, now = Date.now,
) {
  const snapshot = await load();
  const order = orderOf(snapshot);
  const key = order.booking;
  const fresh = async () => {
    const current = await load();
    if (JSON.stringify(orderOf(current)) !== JSON.stringify(order)) throw Error('order changed');
    return current;
  };
  const save = (expected: Stage | null, next: Entry) => {
    if (!journal.swap(key, expected, next)) throw Error('concurrent operation');
    return next;
  };
  const existing = journal.get(key);
  if (!existing) {
    if (snapshot.status !== 'accepted' || now() >= order.expiresAt) throw Error('not payable');
    const net = cents(await processor.net(order));
    const commission = net - (order.amount - order.fee);
    if (commission <= 0 || net > order.amount) throw Error('insufficient net');
    if ((await fresh()).status !== 'accepted' || now() >= order.expiresAt) throw Error('not payable');
    const attempt = save(null, { order, commission, id: '', stage: 'creating' });
    try {
      const p = await processor.create(order, commission);
      verify(attempt, p);
      const pix = order.method === 'PIX';
      if (p.status !== (pix ? 'PENDING' : 'AUTHORIZED')) throw Error('unexpected state');
      return save('creating', { ...attempt, id: p.id, stage: pix ? 'pix' : 'reserved' });
    } catch {
      return save('creating', { ...attempt, stage: 'review' });
    }
  }
  if (JSON.stringify(existing.order) !== JSON.stringify(order)) throw Error('order changed');
  const { stage, id } = existing;
  if (!['pix', 'reserved', 'confirmed'].includes(stage)) return existing;
  const move = (to: Stage) => save(stage, { ...existing, stage: to });
  const payment = await processor.read(id);
  try { verify(existing, payment); } catch { return move('review'); }
  if (stage === 'confirmed' || stage === 'pix') {
    if (stage === 'pix' && payment.status === 'PENDING') return existing;
    if (payment.status === 'RECEIVED') return move('received');
    if (payment.status === 'CONFIRMED') return stage === 'pix' ? move('confirmed') : existing;
    return move('review');
  }
  if (payment.status !== 'AUTHORIZED') return move('review');
  const current = await fresh();
  if (now() >= order.expiresAt) return move('expired');
  if (['disputed', 'canceled'].includes(current.status)) return move('review');
  if (current.status !== 'completed' || current.confirmedByClient !== true) return existing;
  move('capturing');
  let result: Stage;
  try {
    const response = await processor.capture(id);
    verify(existing, response);
    result = paid(response);
  } catch { result = 'review'; }
  return save('capturing', { ...existing, stage: result });
}
