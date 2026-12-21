// account-export (usuário): returns a JSON document with the caller's own data
// (LGPD art. 18). Reads run with the caller's JWT (RLS) and an explicit owner
// filter; the request is logged in data_requests.

import { type AuthUser, type BaseDeps, corsOf } from '../_shared/handler-kit.ts';
import { errors, route } from '../_shared/http.ts';
import {
  buildExport, EXPORT_PLAN, LINKED_CHILDREN, mergeRows, ownerFilter, stripColumns,
} from '../_shared/lgpd-export.ts';

type Row = Record<string, unknown>;

export interface ExportDeps extends BaseDeps {
  session(req: Request): Promise<{
    user: AuthUser;
    teamShifts?(): Promise<Row>;
    /** Places in the waiting lists kept in private tables (work and city). */
    waitlists?(): Promise<Row>;
    /** select <columns | *> from table where <PostgREST or-filter> */
    selectOwned(table: string, orFilter: string, columns?: string[]): Promise<Row[]>;
    selectIn(table: string, column: string, values: string[]): Promise<Row[]>;
  } | null>;
  admin: {
    recordRequest(row: { user_id: string; kind: 'export'; status: string; completed_at: string }): Promise<void>;
  };
}

export function handler(req: Request, deps: ExportDeps): Promise<Response> {
  return route(req, { methods: ['POST', 'GET'], ...corsOf(deps), onError: deps.logError }, async () => {
    const session = await deps.session(req);
    if (!session) throw errors.unauthorized();
    const { user } = session;

    const tables: Record<string, Row[]> = {};
    const unavailable: string[] = [];
    for (const query of EXPORT_PLAN) {
      try {
        const rows = await session.selectOwned(query.table, ownerFilter(query, user.id), query.columns);
        tables[query.table] = mergeRows(tables[query.table], stripColumns(rows, query.omit));
      } catch (error) {
        deps.logError(error);
        unavailable.push(query.table);
      }
    }

    for (const child of LINKED_CHILDREN) {
      const parentIds = (tables[child.parent] ?? []).map(row => String(row.id)).filter(Boolean);
      if (!parentIds.length) continue;
      try {
        const rows = await session.selectIn(child.table, child.column, parentIds);
        tables[child.table] = mergeRows(tables[child.table], rows);
      } catch (error) {
        deps.logError(error);
        if (!unavailable.includes(child.table)) unavailable.push(child.table);
      }
    }

    if (session.teamShifts) {
      try {
        tables.team_shifts = [await session.teamShifts()];
      } catch (error) {
        deps.logError(error);
        unavailable.push('team_shifts');
      }
    }
    if (session.waitlists) {
      try {
        tables.waitlists = [await session.waitlists()];
      } catch (error) {
        deps.logError(error);
        unavailable.push('waitlists');
      }
    }
    const now = deps.now();
    const document = buildExport({ user, tables, unavailable, now });
    try {
      await deps.admin.recordRequest({ user_id: user.id, kind: 'export', status: 'completed', completed_at: now.toISOString() });
    } catch (error) {
      // The export itself succeeded; the log entry is best effort
      deps.logError(error);
    }
    return { data: document };
  });
}
