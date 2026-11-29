import { AsaasClient, ASAAS_PRODUCTION_URL, ASAAS_SANDBOX_URL } from '../_shared/asaas-client.ts';
import { invoicePaymentContract } from '../_shared/ride-invoice-psp.ts';
import type { Intent, RidePspDeps } from '../_shared/ride-psp.ts';
import { ridePspRpc } from './ride-rpc.ts';
import { authenticate, config } from './supabase.ts';

// A dedicated account/channel; no ride, personal or sandbox credential fallback.
const configured = Deno.env.get('RIDE_INVOICE_ENVIRONMENT');
const environment = configured === 'live' ? 'live' : 'simulation';
const namespace = environment === 'live' ? 'RIDE_INVOICE_LIVE' : 'RIDE_INVOICE_TEST';
const token = Deno.env.get(namespace + '_WEBHOOK_TOKEN')?.trim() ?? '';
const key = Deno.env.get(namespace + '_API_KEY')?.trim();
const enabled = configured === environment && Deno.env.get(namespace + '_ENABLED') === 'true' && token.length >= 32;
export const invoiceContract = invoicePaymentContract(environment);
export const invoiceDeps: RidePspDeps = {
  api: enabled && key ? new AsaasClient({
    apiKey: key,
    baseUrl: environment === 'live' ? ASAAS_PRODUCTION_URL : ASAAS_SANDBOX_URL,
    fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }),
  }) : null,
  token: enabled ? token : '',
  now: () => new Date(),
  siteUrl: config.siteUrl,
  allowDevOrigins: environment === 'simulation' && config.allowDevOrigins,
  session: async (req) => (await authenticate(req))?.user.id ?? null,
  prepare: (invoice, user) => ridePspRpc<Intent>('ride_prepare_invoice_payment', {
    p_invoice: invoice, p_user: user, p_environment: environment,
  }),
  find: (invoice) => ridePspRpc<Intent | null>('ride_find_invoice_payment', { p_invoice: invoice, p_environment: environment }),
  claimSend: (invoice) => ridePspRpc<boolean>('ride_claim_invoice_send', { p_invoice: invoice, p_environment: environment }),
  observe: (invoice, fact) => ridePspRpc('ride_observe_invoice_payment', { p_invoice: invoice, p_environment: environment, p_fact: fact }),
  reportAmbiguous: async (invoice, ids) => {
    await ridePspRpc('ride_observe_invoice_payment', {
      p_invoice: invoice, p_environment: environment, p_fact: { payment: ids[0], status: 'review', reason: 'ambiguous_reference' },
    });
  },
};
