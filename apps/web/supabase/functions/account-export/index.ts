import { authenticate, config, logError, must, now, serve, serviceClient } from '../_runtime/supabase.ts';
import { type ExportDeps, handler } from './handler.ts';

type Row = Record<string, unknown>;

const deps: ExportDeps = {
  siteUrl: config.siteUrl,
  allowDevOrigins: config.allowDevOrigins,
  now,
  logError,
  async session(req) {
    const caller = await authenticate(req);
    if (!caller) return null;
    const profile = must(await caller.db.from('profiles').select('id').eq('id', caller.user.id).is('deleted_at', null).maybeSingle());
    if (!profile) return null;
    return {
      user: caller.user,
      async teamShifts() {
        return must(await caller.db.rpc('team_shift_export')) as Row;
      },
      async waitlists() {
        return must(await caller.db.rpc('my_waitlists_export')) as Row;
      },
      async selectOwned(table, orFilter, columns) {
        const select = columns?.length ? columns.join(', ') : '*';
        // The column list is built at runtime, so the client cannot type the rows
        return (must(await caller.db.from(table).select(select).or(orFilter).limit(10000)) as unknown as Row[] | null) ?? [];
      },
      async selectIn(table, column, values) {
        return (must(await caller.db.from(table).select('*').in(column, values).limit(10000)) as Row[] | null) ?? [];
      },
    };
  },
  admin: {
    async recordRequest(row) {
      must(await serviceClient().from('data_requests').insert(row));
    },
  },
};

serve(req => handler(req, deps));
