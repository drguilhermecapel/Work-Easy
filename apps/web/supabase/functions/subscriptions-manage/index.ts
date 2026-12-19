import {
  asaasClient, audit, authenticate, config, logError, must, now, readProviderAccount,
  serve, serviceClient, setProviderPlan,
} from '../_runtime/supabase.ts';
import { handler, type SubscriptionRow, type SubscriptionsDeps } from './handler.ts';

const deps: SubscriptionsDeps = {
  siteUrl: config.siteUrl,
  allowDevOrigins: config.allowDevOrigins,
  now,
  logError,
  asaas: asaasClient(),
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
    async getSubscription(providerId) {
      return must(
        await serviceClient()
          .from('subscriptions')
          .select('provider_id, plan, status, asaas_subscription_id, current_period_end, canceled_at')
          .eq('provider_id', providerId)
          .maybeSingle(),
      ) as SubscriptionRow | null;
    },
    async saveSubscription(row) {
      // Only stop the matching renewal. A concurrent webhook may have corrected the paid period.
      must(await serviceClient().from('subscriptions')
        .update({ status: row.status, canceled_at: row.canceled_at })
        .eq('provider_id', row.provider_id)
        .eq('asaas_subscription_id', row.asaas_subscription_id)
        .select('provider_id').single());
    },
    setProviderPlan,
    audit,
  },
};

serve(req => handler(req, deps));
