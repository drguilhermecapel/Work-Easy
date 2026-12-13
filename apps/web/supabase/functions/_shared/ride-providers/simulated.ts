import type { MobilityProvider, ProviderCapabilities, ProviderQuote, QuoteOutcome, TripRequest } from './contract.ts';

// A provider that answers what it was told to, for the tests of the selector. It talks to no one
// and is never a stand-in for an operator in a deployed environment: its code starts with "sim-".

const ALL: ProviderCapabilities = { quote: true, schedule: true, status: true, cancel: true, finalCost: true };

export function simulatedProvider(
  name: string,
  answer: (trip: TripRequest) => QuoteOutcome | Promise<QuoteOutcome>,
  capabilities: Partial<ProviderCapabilities> = {},
): MobilityProvider {
  const code = 'sim-' + name;
  return {
    code,
    capabilities: { ...ALL, ...capabilities },
    quote: async (trip) => answer(trip),
    schedule: async (quote: ProviderQuote) => ({ status: 'confirmed', tripRef: `${code}:${quote.quoteRef}` }),
    status: async () => ({ status: 'unknown' }),
    cancel: async () => ({ status: 'cancelled', feeCents: null }),
    finalCost: async () => ({ status: 'pending' }),
  };
}
