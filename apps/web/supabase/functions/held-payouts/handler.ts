// held-payouts (scheduler, cron secret): sends to who worked the payments kept in the platform's account whose job the
// client confirmed (DD240). Nobody calls it by hand and it takes no input: the database says what is ready, and it only
// says so after the client's answer.
//
// The transfer follows the rules of provider-payout: opened in the database before the money moves, sent only by who
// opened it, never repeated without an answer. Right before it, the charge is read at the bank again: what was given
// back, blocked or not credited yet does not leave.

import type { BaseDeps } from '../_shared/handler-kit.ts';
import { HttpError, route } from '../_shared/http.ts';
import { isFailure, type PaymentProvider, type RecipientWallet } from '../_shared/payment-provider/contract.ts';
import { type Payout, type PayoutRecorder, refreshPayout, sendPayout } from '../_shared/payouts.ts';
import { bearerToken, secretMatches } from '../_shared/secrets.ts';

export interface DuePayment {
  payment_id: string;
  /** Id of the charge at the bank. */
  charge: string;
  amount_cents: number;
}

export interface HeldPayoutsDeps extends BaseDeps {
  cronSecret?: string;
  /** The platform's account: where the money is kept. Null when payments are not configured. */
  payments: Pick<PaymentProvider, 'settledCharge'> | null;
  wallet: RecipientWallet | null;
  store: PayoutRecorder & {
    queue(): Promise<{ open: Payout[]; due: DuePayment[] }>;
    /** Null amounts: the bank did not confirm the payment, and the attempt is written as failed. */
    open(paymentId: string, netCents: number | null, refundedCents: number | null): Promise<Partial<Payout> & { send: boolean; key?: string }>;
  };
}

export function handler(req: Request, deps: HeldPayoutsDeps): Promise<Response> {
  return route(req, { methods: ['POST'], onError: deps.logError }, async () => {
    if (!deps.cronSecret) throw new HttpError(503, 'cron_not_configured', 'CRON_SECRET não configurado no servidor.');
    const received = req.headers.get('x-cron-secret') ?? bearerToken(req.headers.get('Authorization'));
    if (!secretMatches(received, deps.cronSecret)) throw new HttpError(401, 'unauthorized', 'Segredo do agendador inválido.');
    const { payments, wallet } = deps;
    if (!payments || !wallet) throw new HttpError(503, 'payments_not_configured', 'Pagamentos não configurados no servidor.');

    const summary = { followed: 0, sent: 0, waiting: 0, failed: 0 };
    const { open, due } = await deps.store.queue();
    for (const payout of open) {
      // One that goes wrong never stops the others
      try {
        await refreshPayout(deps, wallet, payout);
        summary.followed++;
      } catch (error) {
        deps.logError(error);
        summary.failed++;
      }
    }
    for (const payment of due) {
      try {
        const charge = await payments.settledCharge(payment.charge);
        if (charge.status === 'unknown') {
          // No answer: it is asked again on the next call
          deps.logError(charge.cause);
          summary.waiting++;
          continue;
        }
        const settled = !isFailure(charge) && charge.received && charge.grossCents === payment.amount_cents ? charge : null;
        if (isFailure(charge)) deps.logError(charge.cause);
        const { send, key, ...payout } = await deps.store.open(payment.payment_id, settled?.netCents ?? null, settled?.refundedCents ?? null);
        if (!send || !key) {
          summary.waiting++;
          continue;
        }
        const result = await sendPayout(deps, wallet, payout as Payout, key);
        if (result.status === 'failed') summary.failed++;
        else summary.sent++;
      } catch (error) {
        deps.logError(error);
        summary.failed++;
      }
    }
    return { data: summary };
  });
}
