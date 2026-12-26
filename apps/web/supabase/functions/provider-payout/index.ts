import {
  authenticate, config, logError, must, now, readProviderAccount, recipientWallet, recordPayout, serve, serviceClient,
} from '../_runtime/supabase.ts';
import type { Payout } from '../_shared/payouts.ts';
import { handler, type PayoutContext, type PayoutDeps } from './handler.ts';

const deps: PayoutDeps = {
  siteUrl: config.siteUrl,
  allowDevOrigins: config.allowDevOrigins,
  now,
  logError,
  async session(req) {
    const caller = await authenticate(req);
    return caller && { user: caller.user, getProvider: () => readProviderAccount(caller.db, caller.user.id) };
  },
  wallet: recipientWallet,
  store: {
    async context(providerId) {
      return must(await serviceClient().rpc('payout_context', { p_provider: providerId })) as PayoutContext;
    },
    async saveKey(providerId, type, key, mask) {
      must(await serviceClient().rpc('payout_save_key', { p_provider: providerId, p_type: type, p_key: key, p_mask: mask }));
    },
    async start(providerId, requestId, balanceCents) {
      return must(
        await serviceClient().rpc('payout_start', { p_provider: providerId, p_request: requestId, p_balance_cents: balanceCents }),
      ) as Payout & { send: boolean; key?: string };
    },
    record: recordPayout,
  },
};

serve(req => handler(req, deps));
