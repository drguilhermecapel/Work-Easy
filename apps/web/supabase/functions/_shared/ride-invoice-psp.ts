import { asCents, type RidePaymentContract } from './ride-psp.ts';

// Corporate cash reimburses the contracted voucher receivable. It never sends
// another split to the driver or posts another ride payment. Sources checked
// 2026-11-29: docs.asaas.com/reference/criar-nova-cobranca and
// docs.asaas.com/docs/webhook-para-cobrancas. CONFIRMED is not available cash.
export function invoicePaymentContract(environment: 'simulation' | 'live'): RidePaymentContract {
  return {
    prefix: environment === 'live' ? 'we-invoice-live:' : 'we-invoice-test:',
    invoiceHost: environment === 'live' ? 'www.asaas.com' : 'sandbox.asaas.com',
    description: environment === 'live' ? 'WorkEasy · fatura corporativa' : 'WorkEasy · fatura corporativa de ensaio',
    method: () => 'PIX',
    reconcile(deps, intent, remote, observed) {
      const review = (reason: string) =>
        deps.observe(intent.leg_id, { ...observed, status: 'review', invoice: null, reason });
      if (observed.status === 'review') return review('provider_status_requires_review');
      if (!intent.due_date || remote.dueDate !== intent.due_date) return review('unverified_due_date');
      if ((remote.split ?? []).length !== 0) return review('unexpected_split');
      if (remote.netValue == null) return review('missing_net');
      const net = asCents(remote.netValue);
      if (net > intent.amount_cents) return review('net_mismatch');
      const refunds = (remote.refunds ?? []).filter((refund) => refund.status === 'DONE');
      if (refunds.reduce((sum, refund) => sum + asCents(refund.value), 0) !== observed.refunded ||
          refunds.some((refund) => (refund.refundedSplits ?? []).length > 0))
        return review('unverified_refund');
      const settling = remote.status === 'CONFIRMED';
      return deps.observe(intent.leg_id, {
        ...observed,
        status: settling ? 'settling' : observed.status,
        invoice: settling ? null : observed.invoice,
        pspFee: intent.amount_cents - net,
      });
    },
  };
}
