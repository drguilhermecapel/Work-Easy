// @vitest-environment node
// The copy of the own data brings every row, not only the first page PostgREST answers.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type ExportDeps, handler as accountExport } from '../../supabase/functions/account-export/handler.ts';
import { EXPORT_PLAN, LINKED_CHILDREN } from '../../supabase/functions/_shared/lgpd-export.ts';
import {
  type ExportClient, exportReader, IDS_PER_REQUEST, pageKey, type PageOrder,
} from '../../supabase/functions/_shared/lgpd-export-reader.ts';
import { DbError } from '../../supabase/functions/_shared/handler-kit.ts';
import { baseDeps, post, read, USER } from './helpers.ts';

type Row = Record<string, unknown>;

interface Request {
  ids: number;
  from: number;
}

/**
 * PostgREST in memory: filters, orders, cuts the range and then cuts again at max_rows, in silence.
 * `failing` answers an error for that table from that row on.
 */
function postgrest(tables: Record<string, Row[]>, { maxRows = 1000, failing }: { maxRows?: number; failing?: [string, number] } = {}) {
  const requests: Request[] = [];
  /** The steps of a query, in the order the reader takes them. */
  const query = (table: string, ids = 0, keep: (row: Row) => boolean = () => true): PageOrder => ({
    order: column => ({
      range: (from, to) => {
        requests.push({ ids, from });
        if (failing?.[0] === table && from >= failing[1]) return Promise.resolve({ data: null, error: { message: 'timeout', code: '57014' } });
        const rows = (tables[table] ?? []).filter(keep);
        // What the order does not decide may come in another sequence at each request
        rows.push(...rows.splice(0, (requests.length * 37) % (rows.length || 1)));
        rows.sort((a, b) => String(a[column]).localeCompare(String(b[column])));
        return Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + maxRows)), error: null });
      },
    }),
  });
  const client: ExportClient = {
    from: table => ({
      select: () => ({
        or: filters => {
          const pairs = filters.split(',').map(part => part.split('.eq.'));
          return query(table, 0, row => pairs.some(([column, value]) => row[column] === value));
        },
        filter: (column, _operator, list) => {
          const ids = list.slice(1, -1).split(',');
          return query(table, ids.length, row => ids.includes(String(row[column])));
        },
      }),
    }),
    rpc: name => query(name),
  };
  return { client, requests };
}

const many = (count: number, row: (n: number) => Row): Row[] => Array.from({ length: count }, (_, n) => row(n));
const id = (prefix: string, n: number) => `${prefix}-${String(n).padStart(6, '0')}`;
const idsOf = (rows: Row[]) => rows.map(row => row.id);
const MINE = `client_id.eq.${USER.id},provider_id.eq.${USER.id}`;

describe('exportReader', () => {
  it('brings every row when they do not fit in one page, once each', async () => {
    const bookings = many(2350, n => ({ id: id('b', n), client_id: n % 2 ? USER.id : 'other', provider_id: n % 2 ? 'other' : USER.id }));
    const { client, requests } = postgrest({ bookings: [...bookings, { id: 'zz', client_id: 'other', provider_id: 'other' }] });
    const rows = await exportReader(client).selectOwned('bookings', MINE);
    expect(rows).toHaveLength(2350);
    expect(new Set(idsOf(rows)).size).toBe(2350);
    expect(idsOf(rows)).not.toContain('zz');
    expect(requests.map(request => request.from)).toEqual([0, 1000, 2000, 2350]);
  });

  it('does not stop at a full page, nor at one the server made shorter', async () => {
    const notifications = (count: number) => many(count, n => ({ id: id('n', n), user_id: USER.id }));
    const mine = `user_id.eq.${USER.id}`;
    expect(await exportReader(postgrest({ notifications: notifications(1000) }).client).selectOwned('notifications', mine)).toHaveLength(1000);
    expect(await exportReader(postgrest({ notifications: notifications(950) }, { maxRows: 400 }).client).selectOwned('notifications', mine)).toHaveLength(950);
    expect(await exportReader(postgrest({}).client).selectOwned('notifications', mine)).toEqual([]);
  });

  it('reads the children of many parents in requests of a limited size, each one to the end', async () => {
    const parents = Array.from({ length: 250 }, (_, n) => id('b', n));
    const booking_events = many(2750, n => ({ id: id('e', n), booking_id: parents[n % 250] }));
    const { client, requests } = postgrest({ booking_events }, { maxRows: 600 });
    const rows = await exportReader(client).selectIn('booking_events', 'booking_id', parents);
    expect(rows).toHaveLength(2750);
    expect(new Set(idsOf(rows)).size).toBe(2750);
    expect(Math.max(...requests.map(request => request.ids))).toBe(IDS_PER_REQUEST);
    expect(await exportReader(client).selectIn('booking_events', 'booking_id', [])).toEqual([]);
  });

  it('reads the shifts of the caregiver to the end, in an order that never ties', async () => {
    const caregiver_shifts = many(1200, n => ({ id: id('s', n), shift_id: id('s', n), status: 'completed' }));
    const rows = await exportReader(postgrest({ caregiver_shifts }).client).caregiverShifts();
    expect(rows).toHaveLength(1200);
    expect(new Set(idsOf(rows)).size).toBe(1200);
  });

  it('gives an error, never half of a list, when a page fails', async () => {
    const requests = many(1500, n => ({ id: id('r', n), client_id: USER.id }));
    const { client } = postgrest({ requests }, { failing: ['requests', 1000] });
    const error = await exportReader(client).selectOwned('requests', `client_id.eq.${USER.id}`).catch(e => e);
    expect(error).toBeInstanceOf(DbError);
    expect(error).toMatchObject({ message: 'timeout', code: '57014' });
  });

  it('orders each table of the export by a column that the table has', () => {
    const types = readFileSync('lib/database.types.ts', 'utf8');
    const tables = new Set([...EXPORT_PLAN.map(query => query.table), ...LINKED_CHILDREN.map(child => child.table)]);
    for (const table of tables) {
      const from = types.indexOf(`"${table}": {`);
      expect(from, `${table} is in lib/database.types.ts`).toBeGreaterThan(0);
      const row = types.slice(types.indexOf('Row: {', from), types.indexOf('ComputedFields', from));
      expect(row, `${table}.${pageKey(table)}`).toContain(`"${pageKey(table)}": `);
    }
  });
});

describe('account-export with more than one page', () => {
  const shift = (n: number): Row => ({
    shift_id: id('s', n), period: '["2026-10-01 07:00+00","2026-10-01 19:00+00")', status: 'completed', offer_status: null,
    caregiver_payout_cents: 18000, neighborhood_name: 'Bairro fictício', notes: 'Recado fictício da casa', recipient_first_name: 'Nome fictício',
  });
  const TABLES: Record<string, Row[]> = {
    bookings: many(1100, n => ({ id: id('b', n), client_id: USER.id, provider_id: 'other' })),
    booking_events: many(1100, n => ({ id: id('e', n), booking_id: id('b', n) })),
    subscription_status_history: [{ id: 7, provider_id: USER.id, from_status: null, to_status: 'active', changed_at: '2026-10-01T00:00:00Z' }],
    caregiver_shifts: many(1050, shift),
  };

  function exportOf(tables: Record<string, Row[]>, options?: Parameters<typeof postgrest>[1]) {
    const errors: unknown[] = [];
    const deps: ExportDeps = {
      ...baseDeps,
      logError: error => void errors.push(error),
      session: async () => ({ user: USER, ...exportReader(postgrest(tables, options).client) }),
      admin: { recordRequest: async () => {} },
    };
    return { deps, errors };
  }

  it('the document has them all, with the history of the plan and the shifts of the caregiver', async () => {
    const { deps, errors } = exportOf(TABLES);
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(errors).toEqual([]);
    expect(res.body.data.unavailable).toEqual([]);
    const { data } = res.body.data;
    expect([data.bookings.length, data.booking_events.length, data.caregiver_shifts.length]).toEqual([1100, 1100, 1050]);
    expect(data.subscription_status_history).toEqual(TABLES.subscription_status_history);
  });

  it('leaves out of a shift what is about the household and the person cared for', async () => {
    const res = await read(await accountExport(post('account-export', {}), exportOf(TABLES).deps));
    expect(res.body.data.data.caregiver_shifts[0]).toEqual({
      shift_id: 's-000000', period: '["2026-10-01 07:00+00","2026-10-01 19:00+00")', status: 'completed', offer_status: null,
      caregiver_payout_cents: 18000, neighborhood_name: 'Bairro fictício',
    });
    expect(JSON.stringify(res.body)).not.toContain('Recado fictício da casa');
  });

  it('a list that stops halfway is declared as missing, not given as whole', async () => {
    const missing = { bookings: ['booking_events', 'bookings', 'service_project_notices'], caregiver_shifts: ['caregiver_shifts'] };
    for (const [table, lists] of Object.entries(missing)) {
      const { deps, errors } = exportOf(TABLES, { failing: [table, 1000] });
      const res = await read(await accountExport(post('account-export', {}), deps));
      expect(res.status).toBe(200);
      expect(res.body.data.unavailable).toEqual(lists);
      expect(res.body.data.data[table]).toBeUndefined();
      expect(errors).toHaveLength(1);
    }
  });

  it('is what the function runs, with the session of the person', () => {
    const source = readFileSync('supabase/functions/account-export/index.ts', 'utf8');
    expect(source).toContain('...exportReader(caller.db)');
    expect(source).not.toContain('.limit(');
  });
});
