import { DbError } from './handler-kit.ts';

// Whose is an account that already exists at Asaas: asaas-onboard asks here before it links an account it did not create.
// It lives here, free of Deno APIs, so Vitest can check both questions; asaas-onboard/index.ts only hands over the client.

interface ReadResult {
  data: unknown[] | null;
  error: { message: string; code?: string } | null;
}

/**
 * The slice of the Supabase query builder used here (the real client satisfies it). It is `filter`, what `eq` and `neq`
 * write in the request, because the types of those two follow the column through the schema and do not fit an interface.
 */
export interface OwnerFilter {
  filter(column: string, operator: 'eq' | 'neq', value: string): OwnerFilter;
  limit(count: number): PromiseLike<ReadResult>;
}

export interface OwnersReader {
  from(table: 'provider_payment_accounts' | 'audit_log'): { select(columns: string): OwnerFilter };
}

async function any(query: PromiseLike<ReadResult>): Promise<boolean> {
  const { data, error } = await query;
  if (error) throw new DbError(error.message, error.code);
  return (data?.length ?? 0) > 0;
}

/**
 * Whether the account is of another provider, or was until that person closed their login: the row says who has it now, and
 * audit_log who had it (created, recovered, orphan, repaired by hand, and unlinked by the database itself).
 *
 * The row is read first: closing a login drops it and writes the entry in one transaction, so there is no moment in
 * which both reads miss it. A read that fails throws: without an answer nothing is linked.
 */
export async function linkedToAnotherProvider(client: OwnersReader, asaasAccountId: string, providerId: string): Promise<boolean> {
  return (
    (await any(
      client
        .from('provider_payment_accounts')
        .select('provider_id')
        .filter('asaas_account_id', 'eq', asaasAccountId)
        .filter('provider_id', 'neq', providerId)
        .limit(1),
    )) ||
    (await any(
      client
        .from('audit_log')
        .select('id')
        .filter('entity', 'eq', 'provider_payment_accounts')
        .filter('data->>asaas_account_id', 'eq', asaasAccountId)
        .filter('entity_id', 'neq', providerId)
        .limit(1),
    ))
  );
}
