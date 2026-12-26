import { config, logError, must, now, serve, serviceClient } from '../_runtime/supabase.ts';
import { handler, type OpenPayout, type WithdrawalDeps } from './handler.ts';

const deps: WithdrawalDeps = {
  now,
  logError,
  token: config.asaas.withdrawalToken,
  store: {
    async enabled() {
      const row = must(
        await serviceClient().from('platform_settings').select('value').eq('key', 'provider_payout_enabled').maybeSingle(),
      ) as { value: unknown } | null;
      return row?.value === true;
    },
    async payout(id) {
      return must(
        await serviceClient().from('provider_payouts').select('id, amount_cents, provider_ref, payment_id, status').eq('id', id).maybeSingle(),
      ) as OpenPayout | null;
    },
  },
};

serve(req => handler(req, deps));
