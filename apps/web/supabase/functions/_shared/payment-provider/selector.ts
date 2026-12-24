import type { PaymentProvider } from './contract.ts';

// Which provider charges in each market. Today there is one of each; a second country adds a line here
// and an adapter, and nothing in the functions that charge.

export const DEFAULT_PAYMENT_MARKET = 'sao-paulo';

const PROVIDER_OF_MARKET: Readonly<Record<string, string>> = { [DEFAULT_PAYMENT_MARKET]: 'asaas' };

/**
 * The provider of the market, or null when the market has none or its adapter is not configured: the caller
 * then answers payments_not_configured. It never falls back to another provider, and a simulated one
 * (its code starts with "sim-") is never chosen, because no market names it.
 */
export function selectPaymentProvider(
  market: string,
  configured: ReadonlyArray<PaymentProvider | null>,
): PaymentProvider | null {
  const code = Object.hasOwn(PROVIDER_OF_MARKET, market) ? PROVIDER_OF_MARKET[market] : null;
  return configured.find(provider => provider !== null && provider.code === code) ?? null;
}
