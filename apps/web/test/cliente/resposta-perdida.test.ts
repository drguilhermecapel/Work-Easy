import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIENT_ID, type FakeSupabase, type TableCall } from '../cliente/fake';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
const { supabase } = await import('../../lib/supabase');
const { createRequest } = await import('../../services/requests');
const { errorMessage } = await import('../../lib/errors');
const { bookDirect } = await import('../../services/discovery');
const fake = supabase as unknown as FakeSupabase;

const LOST = { data: null, error: { message: 'TypeError: Failed to fetch' } };
const ID = '11111111-1111-4111-8111-111111111111';
const ask = () => createRequest({ clientId: CLIENT_ID, requestId: ID, occupationSlug: 'diarista', neighborhoodId: 'nb-lapa', description: 'Limpeza da casa inteira' });

let rows: Map<string, Record<string, unknown>>;
let made = 0;
/** What the network does to each call, in order; 'ok' after that. */
let net: Array<'ok' | 'lost' | 'never left'>;
const server = (call: TableCall) => {
  const how = net.shift() ?? 'ok';
  if (how === 'never left') return LOST;
  let result;
  if (call.op === 'insert') {
    const row = call.payload as { id?: string };
    const id = row.id ?? `srv-${(made += 1)}`;
    if (rows.has(id)) result = { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "requests_pkey"' } };
    else { rows.set(id, { status: 'open', ...row, id }); result = { data: rows.get(id), error: null }; }
  } else {
    result = { data: rows.get(call.filters.find(([, column]) => column === 'id')?.[2] as string) ?? null, error: null };
  }
  return how === 'lost' ? LOST : result;
};
const opened = () => [...rows.values()].filter(row => row.status === 'open').length;

beforeEach(() => {
  rows = new Map();
  made = 0;
  net = [];
  fake.reset();
  fake.tables = { requests: server as never };
});

describe('createRequest', () => {
  it('sent, answer lost, canceled, asked again (answer lost), and the same tap again: one open request', async () => {
    net = ['lost', 'never left'];
    await expect(ask()).rejects.toMatchObject({ code: 'network' });
    rows.get(ID)!.status = 'canceled';
    // insert with the old id, the read that finds it canceled, and the insert of the new one: that answer is lost
    net = ['ok', 'ok', 'lost'];
    await ask().catch(() => undefined);
    expect(opened()).toBe(1);
    await ask();
    expect(opened()).toBe(1);
  });

  it('what is read when the second tap reaches the server and the read after it does not', async () => {
    net = ['lost', 'never left'];
    await expect(ask()).rejects.toMatchObject({ code: 'network' });
    net = ['ok', 'never left'];
    const said = await ask().then(() => 'ok', errorMessage);
    expect(said).toContain('Confira a internet');
  });
});

describe('bookDirect', () => {
  it('what is read when the hour is refused and the read after it does not come back', async () => {
    fake.rpcs = { book_direct: () => ({ data: null, error: { code: 'P0001', message: 'slot_unavailable' } }) };
    fake.tables = { bookings: () => LOST };
    const said = await bookDirect({
      clientId: CLIENT_ID, providerId: 'prov-1', serviceId: 'svc-1',
      period: { start: new Date('2030-01-15T12:00:00Z'), end: new Date('2030-01-15T13:30:00Z') },
    }).then(() => 'ok', errorMessage);
    expect(said).toContain('Confira a internet');
  });
});
