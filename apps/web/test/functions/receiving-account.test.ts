// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DbError } from '../../supabase/functions/_shared/handler-kit.ts';
import {
  linkedToAnotherProvider, type OwnerFilter, type OwnersReader,
} from '../../supabase/functions/_shared/receiving-account.ts';

type Row = Record<string, unknown>;
type Tables = { provider_payment_accounts?: Row[]; audit_log?: Row[] };

const ANA = '11111111-1111-4111-8111-111111111111';
const BIA = '22222222-2222-4222-8222-222222222222';
const ACCOUNT = 'acc_ficticia';

/** `column->>key` reads a key of a jsonb column. */
function cell(row: Row, column: string): unknown {
  const [name, key] = column.split('->>');
  return key ? (row[name] as Row | undefined)?.[key] : row[name];
}

/** The two tables, filtered the way PostgREST does: every filter must match, and `neq` leaves null out. */
function database(tables: Tables, failing?: keyof Tables) {
  const reads: string[] = [];
  const client: OwnersReader = {
    from: table => ({
      select: () => {
        const filters: Array<(row: Row) => boolean> = [];
        const query: OwnerFilter = {
          filter: (column, operator, value) => {
            filters.push(row => cell(row, column) != null && (cell(row, column) === value) === (operator === 'eq'));
            return query;
          },
          limit: count => {
            reads.push(table);
            if (failing === table) return Promise.resolve({ data: null, error: { message: 'connection lost', code: '08006' } });
            const rows = (tables[table] ?? []).filter(row => filters.every(filter => filter(row)));
            return Promise.resolve({ data: rows.slice(0, count), error: null });
          },
        };
        return query;
      },
    }),
  };
  return { client, reads };
}

const row = (provider: string, account: string | null = ACCOUNT): Row => ({ provider_id: provider, asaas_account_id: account });
const entry = (action: string, provider: string, account = ACCOUNT, entity = 'provider_payment_accounts'): Row => ({
  id: 1, action, entity, entity_id: provider, data: { asaas_account_id: account },
});

describe('linkedToAnotherProvider', () => {
  it('an account nobody had can be linked', async () => {
    const { client, reads } = database({ provider_payment_accounts: [row(ANA, 'acc_outra'), row(BIA, null)] });
    expect(await linkedToAnotherProvider(client, ACCOUNT, BIA)).toBe(false);
    expect(reads).toEqual(['provider_payment_accounts', 'audit_log']);
  });

  it('who starts the own registration again keeps the own account', async () => {
    const { client } = database({
      provider_payment_accounts: [row(ANA)],
      audit_log: [entry('payment_account.create', ANA), entry('payment_account.unlinked', ANA), entry('payment_account.orphan', ANA)],
    });
    expect(await linkedToAnotherProvider(client, ACCOUNT, ANA)).toBe(false);
  });

  it('is of another provider while the row is there', async () => {
    const { client } = database({ provider_payment_accounts: [row(ANA)] });
    expect(await linkedToAnotherProvider(client, ACCOUNT, BIA)).toBe(true);
  });

  it.each([
    'payment_account.unlinked', 'payment_account.create', 'payment_account.recovered', 'payment_account.orphan', 'payment_account.manual_repair',
  ])('is still of another provider when only the trail knows it (%s)', async action => {
    const { client } = database({ audit_log: [entry(action, ANA)] });
    expect(await linkedToAnotherProvider(client, ACCOUNT, BIA)).toBe(true);
  });

  it('a trail about another account, or about another subject, does not count', async () => {
    const { client } = database({
      audit_log: [
        entry('payment_account.unlinked', ANA, 'acc_outra'),
        entry('payment_event.unverified', ANA, ACCOUNT, 'payment_event'),
        // A refused activation says how many accounts there are, never which one: it does not block who the account is of
        { id: 2, action: 'payment_account.onboarding_ambiguous', entity: 'provider_payment_accounts', entity_id: ANA, data: { accounts_found: 1 } },
      ],
    });
    expect(await linkedToAnotherProvider(client, ACCOUNT, BIA)).toBe(false);
  });

  it.each(['provider_payment_accounts', 'audit_log'] as const)('a failed read of %s is an error, not a "no"', async table => {
    const { client } = database({ audit_log: [entry('payment_account.unlinked', BIA)] }, table);
    const error = await linkedToAnotherProvider(client, ACCOUNT, BIA).catch(e => e);
    expect(error).toBeInstanceOf(DbError);
    expect(error).toMatchObject({ message: 'connection lost', code: '08006' });
  });

  it('is what asaas-onboard asks, with the service role', () => {
    const source = readFileSync('supabase/functions/asaas-onboard/index.ts', 'utf8');
    expect(source).toContain('return linkedToAnotherProvider(serviceClient(), asaasAccountId, providerId);');
  });
});
