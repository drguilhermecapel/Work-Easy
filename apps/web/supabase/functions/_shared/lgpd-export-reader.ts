// The reads of account-export: every row of the person, however many there are. It is free of Deno APIs, so the tests run
// it; account-export/index.ts only hands over the client that carries the session of the person (row security applies).
//
// PostgREST cuts each answer at max_rows (supabase/config.toml: 1000), whatever limit the request asks, and does not
// say that it did. So every list is read page by page until an empty page, in an order that never ties: with a tie, a
// row could change places between two pages, and be missed.

import { fetchAllRows } from './assist.ts';
import { DbError } from './handler-kit.ts';

type Row = Record<string, unknown>;

interface ReadResult {
  data: unknown;
  error: { message: string; code?: string } | null;
}

export interface PageRange {
  range(from: number, to: number): PromiseLike<ReadResult>;
}

export interface PageOrder {
  order(column: string): PageRange;
}

/**
 * The slice of the Supabase query builder used here, in the order it is called (the real client satisfies it). It is
 * `filter`, what `in` writes in the request, because the types of `in` follow the column through the schema and do not
 * fit an interface.
 */
export interface ExportClient {
  from(table: string): {
    select(columns: string): {
      or(filters: string): PageOrder;
      filter(column: string, operator: 'in', list: string): PageOrder;
    };
  };
  rpc(name: 'caregiver_shifts'): PageOrder;
}

/** What never repeats among the rows of one person, in the tables without `id`. */
const PAGE_KEY: Record<string, string> = {
  customer_payment_profiles: 'user_id',
  provider_neighborhoods: 'neighborhood_id',
  provider_occupations: 'occupation_slug',
  provider_payment_accounts: 'provider_id',
  request_media_preferences: 'account_id',
  service_project_notices: 'booking_id',
  service_project_plans: 'client_id',
  shift_offers: 'shift_id',
  subscriptions: 'provider_id',
};

/** The column that orders the pages of a table. */
export const pageKey = (table: string): string => PAGE_KEY[table] ?? 'id';

/** Ids in one request: they travel in its address, which has a size limit. */
export const IDS_PER_REQUEST = 100;

function allPages(query: () => PageRange): Promise<Row[]> {
  return fetchAllRows<Row>(
    async (from, to) => {
      const { data, error } = await query().range(from, to);
      if (error) throw new DbError(error.message, error.code);
      return (data as Row[] | null) ?? [];
    },
    undefined,
    Infinity,
  );
}

export function exportReader(db: ExportClient) {
  return {
    selectOwned(table: string, orFilter: string, columns?: string[]): Promise<Row[]> {
      const select = columns?.length ? columns.join(', ') : '*';
      return allPages(() => db.from(table).select(select).or(orFilter).order(pageKey(table)));
    },
    async selectIn(table: string, column: string, values: string[]): Promise<Row[]> {
      let rows: Row[] = [];
      for (let at = 0; at < values.length; at += IDS_PER_REQUEST) {
        const ids = `(${values.slice(at, at + IDS_PER_REQUEST).join(',')})`;
        rows = rows.concat(await allPages(() => db.from(table).select('*').filter(column, 'in', ids).order(pageKey(table))));
      }
      return rows;
    },
    caregiverShifts(): Promise<Row[]> {
      return allPages(() => db.rpc('caregiver_shifts').order('shift_id'));
    },
  };
}
