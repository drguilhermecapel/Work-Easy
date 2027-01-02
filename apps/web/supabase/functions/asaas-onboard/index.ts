import {
  asaasClient, audit, authenticate, config, DbError, logError, must, now, readProviderAccount, providerGenerallyApproved, subaccountAsaas, serve, serviceClient, storeSecret,
} from '../_runtime/supabase.ts';
import { isUniqueViolation } from '../_shared/handler-kit.ts';
import { linkedToAnotherProvider } from '../_shared/receiving-account.ts';
import { handler, type OnboardDeps, type PaymentAccount } from './handler.ts';

/** A `creating` claim older than this belongs to a run that died. */
const CLAIM_TTL_MS = 5 * 60_000;

const deps: OnboardDeps = {
  siteUrl: config.siteUrl,
  allowDevOrigins: config.allowDevOrigins,
  now,
  logError,
  asaas: asaasClient(),
  webhookUrl: config.supabaseUrl ? `${config.supabaseUrl.replace(/\/+$/, '')}/functions/v1/asaas-webhook` : null,
  webhookToken: config.asaas.webhookToken,
  async session(req) {
    const caller = await authenticate(req);
    if (!caller) return null;
    return {
      user: caller.user,
      getProvider() {
        return readProviderAccount(caller.db, caller.user.id);
      },
    };
  },
  admin: {
    async receivingAccountsOpen() {
      const row = must(
        await serviceClient().from('platform_settings').select('value').eq('key', 'receiving_accounts_enabled').maybeSingle(),
      ) as { value: unknown } | null;
      return row?.value === true;
    },
    async documentGroups(providerId) {
      const sub = await subaccountAsaas(providerId);
      if (!sub) throw new Error('Subaccount unavailable');
      return sub.request<unknown>('GET', '/myAccount/documents');
    },
    async refreshApproval(providerId) {
      const db = serviceClient();
      const row = must(await db.from('provider_payment_accounts')
        .select('status, asaas_account_id, asaas_wallet_id, api_key_secret_id')
        .eq('provider_id', providerId).maybeSingle()) as Omit<PaymentAccount, 'provider_id'> | null;
      if (!row?.asaas_account_id || !row.asaas_wallet_id || !row.api_key_secret_id ||
          row.status !== 'pending_kyc' || !await providerGenerallyApproved(providerId)) return false;
      const updated = must(await db.from('provider_payment_accounts').update({ status: 'active' })
        .eq('provider_id', providerId).eq('status', 'pending_kyc')
        .eq('asaas_account_id', row.asaas_account_id).eq('asaas_wallet_id', row.asaas_wallet_id)
        .eq('api_key_secret_id', row.api_key_secret_id).select('provider_id')) as unknown[] | null;
      return updated?.length === 1;
    },
    async getPaymentAccount(providerId) {
      return must(
        await serviceClient()
          .from('provider_payment_accounts')
          .select('provider_id, asaas_account_id, asaas_wallet_id, api_key_secret_id, status, created_at')
          .eq('provider_id', providerId)
          .maybeSingle(),
      ) as PaymentAccount | null;
    },
    accountLinkedToOther(asaasAccountId, providerId) {
      return linkedToAnotherProvider(serviceClient(), asaasAccountId, providerId);
    },
    async claimOnboarding(providerId) {
      const db = serviceClient();
      const inserted = await db.from('provider_payment_accounts').insert({ provider_id: providerId, status: 'creating' });
      if (!inserted.error) return true;
      if (!isUniqueViolation(new DbError(inserted.error.message, inserted.error.code))) {
        throw new DbError(inserted.error.message, inserted.error.code);
      }
      // A row exists: take it over only if it is a dead claim (no account, `creating`, old)
      const stale = new Date(Date.now() - CLAIM_TTL_MS).toISOString();
      const taken = must(
        await db
          .from('provider_payment_accounts')
          .update({ created_at: new Date().toISOString() })
          .eq('provider_id', providerId)
          .eq('status', 'creating')
          .is('asaas_wallet_id', null)
          .lt('created_at', stale)
          .select('provider_id'),
      ) as unknown[] | null;
      return (taken?.length ?? 0) > 0 ? 'resumed' : false;
    },
    async releaseOnboarding(providerId) {
      must(
        await serviceClient()
          .from('provider_payment_accounts')
          .delete()
          .eq('provider_id', providerId)
          .eq('status', 'creating')
          .is('asaas_wallet_id', null),
      );
    },
    storeSecret,
    async savePaymentAccount(row) {
      must(await serviceClient().from('provider_payment_accounts').upsert({
        ...row,
        // The claim may be older than the actual account. Start the document delay after creation.
        created_at: now().toISOString(),
      }, { onConflict: 'provider_id' }));
    },
    audit,
  },
};

serve(req => handler(req, deps));
