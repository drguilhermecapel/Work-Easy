// A stand-in of the quotes table that keeps the rules of the database (private.guard_quote, 20261109000002) and answers
// when the test says so: the answer arrives, is lost after the server did it, or the call never got there.
import { isEq, ok, resendQuote, ruleError, type Result, type TableCall } from './fake';

export type Row = Record<string, unknown>;
type Item = { quantity: number; unit_price_cents: number };
export type How = 'ok' | 'lost' | 'fail';
const OFFLINE: Result = { data: null, error: { name: 'TypeError', message: 'Failed to fetch' } };

const total = (items: Item[]) => items.reduce((sum, item) => sum + Math.round(item.quantity * item.unit_price_cents), 0);
const offer = (row: Row) => JSON.stringify([row.title, row.items, row.valid_until, row.notes]);

export const quoteRow = (overrides: Row = {}): Row => ({
  id: 'q-9', provider_id: 'prov-1', public_token: 'token-9', title: 'Reforma', client_name: 'Carlos Dias', client_phone: '+5511987654321',
  provider_client_id: 'cli-1', valid_until: null, notes: null, status: 'draft', completed_at: null, created_at: '2030-02-01T12:00:00Z',
  updated_at: '2030-02-01T12:00:00Z', total_cents: 30000, items: [{ description: 'Reforma', quantity: 1, unit_price_cents: 30000 }], ...overrides,
});

export class QuotesServer {
  quotes: Row[] = [];
  /** Who is signed in: each professional reads and writes only their own (row level security). */
  me = 'prov-1';
  /** Whether this professional may send quotes (private.can_send_quotes). */
  canSend = true;
  /** Which calls wait for the test. */
  hold: (call: TableCall) => boolean = () => false;
  waiting: Array<(how?: How) => void> = [];
  private clock = 0;

  private run(call: TableCall): Result {
    const own = this.quotes.filter(item => item.provider_id === this.me);
    if (call.op === 'select') return ok(own);
    const updated_at = `2030-02-01T13:00:00.${String(++this.clock).padStart(6, '0')}Z`;
    if (call.op === 'insert') {
      const payload = call.payload as Row & { items: Item[] };
      if (this.quotes.some(item => item.id === payload.id)) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "quotes_pkey"' } };
      if (payload.status === 'sent' && !this.canSend) return ruleError('not_allowed');
      const row = quoteRow({ public_token: `token-${this.clock}`, ...payload, updated_at, total_cents: total(payload.items) });
      this.quotes = [row, ...this.quotes];
      return ok(row);
    }
    const old = own.find(item => isEq(call, 'id', item.id));
    if (call.op === 'delete') {
      if (old?.status === 'draft') this.quotes = this.quotes.filter(item => item !== old);
      return ok(null);
    }
    if (!old) return { data: null, error: { code: 'PGRST116', message: 'no rows' } };
    const change = call.payload as Row & { items?: Item[] };
    const next: Row = { ...old, ...change, updated_at, ...(change.items ? { total_cents: total(change.items) } : {}) };
    if (!['draft', 'sent'].includes(old.status as string)) return ruleError('invalid_transition');
    if (old.status === 'sent' && next.status === 'sent' && offer(old) !== offer(next)) return ruleError('invalid_transition');
    if (next.status === 'sent' && old.status !== 'sent' && !this.canSend) return ruleError('not_allowed');
    this.quotes = this.quotes.map(item => (item === old ? next : item));
    return ok(next);
  }

  handler = (call: TableCall): Result => this.answer(call, () => this.run(call));

  /** The function of the database that changes the offer of a sent quote: one call, all of it or nothing. */
  resend = (args: Record<string, unknown> | undefined): Result =>
    this.answer({ table: 'quotes', op: 'update', payload: args } as unknown as TableCall, () => resendQuote(call => this.run(call), args));

  private answer(call: TableCall, run: () => Result): Result {
    if (!this.hold(call)) return run();
    return new Promise<Result>(resolve => {
      this.waiting.push((how = 'ok') => {
        const done = how === 'fail' ? OFFLINE : run();
        resolve(how === 'ok' ? done : OFFLINE);
      });
    }) as never;
  }
}
