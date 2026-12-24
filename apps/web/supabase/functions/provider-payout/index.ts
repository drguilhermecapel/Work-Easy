import {
  authenticate, config, logError, must, now, readProviderAccount, recipientWallet, serve, serviceClient,
} from '../_runtime/supabase.ts';
import { handler, type Payout, type PayoutContext, type PayoutDeps } from './handler.ts';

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
    async record(id, status, ref, feeCents, reason) {
      return must(
        await serviceClient().rpc('payout_record', { p_payout: id, p_status: status, p_ref: ref, p_fee_cents: feeCents, p_reason: reason }),
      ) as Payout;
    },
  },
};

serve(req => handler(req, deps));
