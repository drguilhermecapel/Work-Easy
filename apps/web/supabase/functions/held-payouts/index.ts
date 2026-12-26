import { config, logError, must, now, paymentProvider, platformWallet, recordPayout, serve, serviceClient } from '../_runtime/supabase.ts';
import { type DuePayment, handler, type HeldPayoutsDeps } from './handler.ts';
import type { Payout } from '../_shared/payouts.ts';

const deps: HeldPayoutsDeps = {
  now,
  logError,
  cronSecret: config.cronSecret,
  payments: paymentProvider(),
  wallet: platformWallet(),
  store: {
    async queue() {
      return must(await serviceClient().rpc('held_payout_queue')) as { open: Payout[]; due: DuePayment[] };
    },
    async open(paymentId, netCents, refundedCents) {
      return must(
        await serviceClient().rpc('held_payout_open', { p_payment: paymentId, p_net_cents: netCents, p_refunded_cents: refundedCents }),
      ) as Partial<Payout> & { send: boolean; key?: string };
    },
    record: recordPayout,
  },
};

serve(req => handler(req, deps));
