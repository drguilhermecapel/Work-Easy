import {
  asaasClient, audit, authenticate, chargeClaims, config, hasPaidPayment, insertPayment, logError, markPaymentCanceled, must, now,
  PAYMENT_COLUMNS, readProviderAccount, readSecret, serve, serviceClient,
} from '../_runtime/supabase.ts';
import {
  type ChargesCreateDeps, handler, type OpenCharge, type OwnBooking, type ProviderClient, type ProviderQuote,
} from './handler.ts';

/** The pending charge of the booking or quote, with the Asaas customer it bills (from the stored payload). */
async function findOpenCharge(column: 'booking_id' | 'quote_id', id: string): Promise<OpenCharge | null> {
  const rows = must(
    await serviceClient()
      .from('payments')
      .select(`${PAYMENT_COLUMNS}, asaas_customer_id:raw->>customer`)
      .eq(column, id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1),
  ) as OpenCharge[] | null;
  return rows?.[0] ?? null;
}

const deps: ChargesCreateDeps = {
  siteUrl: config.siteUrl,
  allowDevOrigins: config.allowDevOrigins,
  now,
  logError,
  asaas: asaasClient(),
  claims: chargeClaims,
  async session(req) {
    const caller = await authenticate(req);
    if (!caller) return null;
    const { db, user } = caller;
    return {
      user,
      getProvider() {
        return readProviderAccount(db, user.id);
      },
      async getBooking(id) {
        return must(
          await db
            .from('bookings')
            .select('id, provider_id, client_id, provider_client_id, occupation_slug, status, origin, price_cents')
            .eq('id', id)
            .maybeSingle(),
        ) as OwnBooking | null;
      },
      async getQuote(id) {
        return must(
          await db
            .from('quotes')
            .select('id, provider_id, provider_client_id, title, total_cents, status')
            .eq('id', id)
            .maybeSingle(),
        ) as ProviderQuote | null;
      },
      async getProviderClient(id) {
        return must(
          await db
            .from('provider_clients')
            .select('provider_id, name, phone, email, cpf_cnpj, client_id')
            .eq('id', id)
            .maybeSingle(),
        ) as ProviderClient | null;
      },
    };
  },
  admin: {
    async getSubaccountApiKey(providerId) {
      const key = await readSecret(providerId);
      const root = asaasClient();
      if (!key || !root) return null;
      return await root.withApiKey(key).generalApproval() ? key : null;
    },
    hasPaidCharge: target =>
      target.bookingId ? hasPaidPayment('booking_id', target.bookingId) : hasPaidPayment('quote_id', target.quoteId!),
    findOpenCharge: target =>
      target.bookingId ? findOpenCharge('booking_id', target.bookingId) : findOpenCharge('quote_id', target.quoteId!),
    insertPayment,
    markPaymentCanceled,
    audit,
  },
};

serve(req => handler(req, deps));
