// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { type ExportDeps, handler as accountExport } from '../../supabase/functions/account-export/handler.ts';
import { EXPORT_PLAN } from '../../supabase/functions/_shared/lgpd-export.ts';
import { baseDeps, post, read, USER } from './helpers.ts';

// Column grants of supabase/migrations/20261019000006_payments.sql. The API role has no table-level
// SELECT on these tables: `select *` is refused with 42501, and only the granted columns can be read.
const GRANTED: Record<string, string[]> = {
  my_ride_data_export: ['id', 'mobility'],
  my_devices_export: ['id', 'devices'],
  service_project_plans: ['client_id', 'revision', 'steps', 'updated_at'],
  request_media_preferences: ['choice', 'recorded_at'],
  payments: [
    'id', 'booking_id', 'quote_id', 'provider_id', 'payer_id', 'asaas_payment_id', 'method', 'amount_cents',
    'platform_fee_cents', 'status', 'escrow', 'invoice_url', 'pix_qr_code', 'pix_payload', 'due_date',
    'created_at', 'updated_at', 'expected_credit_on',
  ],
  provider_payment_accounts: ['provider_id', 'asaas_account_id', 'asaas_wallet_id', 'status', 'created_at'],
  // supabase/migrations/20261231123001_registration_registry_and_limits.sql
  content_reports: ['id', 'reporter_id', 'target_type', 'target_id', 'reason', 'details', 'status', 'created_at', 'resolved_at'],
};

const ROWS: Record<string, Record<string, unknown>[]> = {
  my_ride_data_export: [{ id: USER.id, mobility: { legs: [{ id: 'leg-1', payer: true }] } }],
  my_devices_export: [{ id: USER.id, devices: [{ transport: 'web', created_at: '2026-12-22T12:00:00Z', last_seen_at: '2026-12-22T12:00:00Z' }] }],
  service_project_plans: [{
    client_id: USER.id, revision: 1, updated_at: '2026-12-03T04:00:00Z',
    steps: [{ id: 1, occupation: 'diarista', after: [], requestId: null }],
  }],
  request_media_preferences: [{ choice: 'audio', recorded_at: '2026-12-03T04:00:00Z' }],
  payments: [{
    id: 'pay-1', payer_id: USER.id, provider_id: 'p-2', amount_cents: 15000, status: 'received', escrow: false,
    raw: { customer: { cpfCnpj: '52998224725', name: 'Ana' } }, pix_qr_code: null,
  }],
  provider_payment_accounts: [{
    provider_id: USER.id, asaas_account_id: 'acc_1', asaas_wallet_id: 'wal_1', status: 'active',
    created_at: '2026-10-01T00:00:00Z', api_key_secret_id: 'vault-secret-id',
  }],
  content_reports: [{
    id: 'report-1', reporter_id: USER.id, target_type: 'review', target_id: 'review-1', target_user_id: 'who-wrote-it', reason: 'spam',
    details: 'Texto fictício', status: 'dismissed', resolution_note: 'nota interna fictícia', resolved_by: 'who-answered',
    created_at: '2026-10-01T00:00:00Z', resolved_at: '2026-10-02T00:00:00Z',
  }],
};

/** selectOwned that answers like the API role: `select *` is denied, granted columns only. */
function grantedSession(failing: string[] = []) {
  const reads: Array<[string, string[] | undefined]> = [];
  const deps: ExportDeps = {
    ...baseDeps,
    session: async () => ({
      user: USER,
      async selectOwned(table, _orFilter, columns) {
        reads.push([table, columns]);
        if (failing.includes(table)) throw new Error(`relation "${table}" does not exist`);
        const granted = GRANTED[table];
        if (!granted) return [];
        if (!columns) throw new Error(`permission denied for table ${table}`);
        const denied = columns.filter(column => !granted.includes(column));
        if (denied.length) throw new Error(`permission denied for column ${denied[0]} of ${table}`);
        return (ROWS[table] ?? []).map(row => Object.fromEntries(columns.map(column => [column, row[column]])));
      },
      async selectIn() {
        return [];
      },
    }),
    admin: { recordRequest: async () => {} },
  };
  return { deps, reads };
}

describe('account-export: granted columns of payments', () => {
  it('includes the caller payments in the export', async () => {
    const { deps } = grantedSession();
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(res.status).toBe(200);
    expect(res.body.data.unavailable).not.toContain('payments');
    expect(res.body.data.data.payments).toHaveLength(1);
    expect(res.body.data.data.payments[0]).toMatchObject({ id: 'pay-1', amount_cents: 15000, status: 'received' });
  });

  it('includes the caller-specific ride projection in the downloaded JSON', async () => {
    const { deps } = grantedSession();
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(res.body.data.data.my_ride_data_export).toEqual(ROWS.my_ride_data_export);
    expect(EXPORT_PLAN.find(query => query.table === 'my_ride_data_export')?.ownerColumns).toEqual(['id']);
  });

  it('includes the devices that receive notices, without their address', async () => {
    const { deps } = grantedSession();
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(res.body.data.data.my_devices_export).toEqual(ROWS.my_devices_export);
  });

  it('includes the caller’s service project in the downloaded JSON', async () => {
    const { deps } = grantedSession();
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(res.body.data.data.service_project_plans).toEqual(ROWS.service_project_plans);
    expect(EXPORT_PLAN.find(query => query.table === 'service_project_plans')?.ownerColumns).toEqual(['client_id']);
  });

  it('includes only the account’s answer and timestamp from the media survey', async () => {
    const { deps } = grantedSession();
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(res.body.data.data.request_media_preferences).toEqual(ROWS.request_media_preferences);
    expect(EXPORT_PLAN.find(query => query.table === 'request_media_preferences')?.ownerColumns).toEqual(['account_id']);
  });

  it('includes what the person reported, without the account behind it nor the note of who answered', async () => {
    const { deps } = grantedSession();
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(res.body.data.data.content_reports).toEqual([{
      id: 'report-1', target_type: 'review', target_id: 'review-1', reason: 'spam', details: 'Texto fictício', status: 'dismissed',
      created_at: '2026-10-01T00:00:00Z', resolved_at: '2026-10-02T00:00:00Z',
    }]);
    expect(EXPORT_PLAN.find(query => query.table === 'content_reports')?.ownerColumns).toEqual(['reporter_id']);
  });

  it('never reads the raw gateway payload or the Vault reference', async () => {
    const { deps, reads } = grantedSession();
    await accountExport(post('account-export', {}), deps);
    const payments = reads.find(([table]) => table === 'payments')?.[1] ?? [];
    expect(payments).not.toContain('raw');
    const accounts = reads.find(([table]) => table === 'provider_payment_accounts')?.[1] ?? [];
    expect(accounts).not.toContain('api_key_secret_id');
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(JSON.stringify(res.body.data)).not.toContain('cpfCnpj');
    expect(JSON.stringify(res.body.data)).not.toContain('vault-secret-id');
  });

  it('reads only columns that are granted, for every table that has grants', async () => {
    const { deps, reads } = grantedSession();
    await accountExport(post('account-export', {}), deps);
    for (const [table, columns] of reads) {
      if (!GRANTED[table]) continue;
      expect(columns, `${table} must be read with an explicit column list`).toBeDefined();
      expect(columns!.every(column => GRANTED[table].includes(column))).toBe(true);
    }
  });

  it('keeps the plan entries for payments and provider accounts explicit', () => {
    const payments = EXPORT_PLAN.find(query => query.table === 'payments');
    const accounts = EXPORT_PLAN.find(query => query.table === 'provider_payment_accounts');
    expect(payments?.columns).toEqual(GRANTED.payments);
    expect(accounts?.columns).toEqual(GRANTED.provider_payment_accounts);
  });

  it('reports a table that fails to read in unavailable, without failing the whole export', async () => {
    const { deps } = grantedSession(['payments']);
    const res = await read(await accountExport(post('account-export', {}), deps));
    expect(res.status).toBe(200);
    expect(res.body.data.unavailable).toContain('payments');
  });
});
