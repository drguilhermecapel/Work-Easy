import {
  audit, authenticate, chargeClaims, config, findOpenPayment, getCustomerId, getProfile, hasPaidPayment, insertPayment, logError, markPaymentCanceled,
  must, now, paymentProvider, saveCustomerId, serve, serviceClient, subaccountAsaas,
} from '../_runtime/supabase.ts';
import { type BookingForPayment, handler, type PaymentsCreateDeps } from './handler.ts';

const deps: PaymentsCreateDeps = {
  siteUrl: config.siteUrl,
  allowDevOrigins: config.allowDevOrigins,
  now,
  logError,
  payments: paymentProvider(),
  claims: chargeClaims,
  async session(req) {
    const caller = await authenticate(req);
    if (!caller) return null;
    return {
      user: caller.user,
      async getBooking(id) {
        return must(
          await caller.db
            .from('bookings')
            .select('id, client_id, provider_id, occupation_slug, status, origin, price_cents, platform_fee_cents, service_fee_policy_version, service_fee_covered_by_pro, service_fee_offered')
            .eq('id', id)
            .maybeSingle(),
        ) as BookingForPayment | null;
      },
    };
  },
  admin: {
    hasPaidPayment: bookingId => hasPaidPayment('booking_id', bookingId),
    findOpenPayment: bookingId => findOpenPayment('booking_id', bookingId),
    async getProviderWallet(providerId) {
      const row = must(
        await serviceClient()
          .from('provider_payment_accounts')
          .select('asaas_wallet_id')
          .eq('provider_id', providerId)
          .maybeSingle(),
      ) as { asaas_wallet_id: string | null } | null;
      if (!row?.asaas_wallet_id) return null;
      const client = await subaccountAsaas(providerId);
      return client && await client.generalApproval() ? row.asaas_wallet_id : null;
    },
    async chargeTerms(providerId) {
      return must(await serviceClient().rpc('held_charge_terms', { p_provider: providerId })) as { hold: boolean; key: boolean };
    },
    getCustomerId,
    saveCustomerId,
    getProfile,
    insertPayment,
    markPaymentCanceled,
    audit,
  },
};

serve(req => handler(req, deps));
