import type {
  CancelOutcome,
  FinalCost,
  MobilityProvider,
  ProviderCapabilities,
  ProviderQuote,
  QuoteOutcome,
  ScheduleOutcome,
  TripRequest,
  TripStatus,
} from './contract.ts';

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
    quote: (trip) => Promise.resolve(answer(trip)),
    schedule: (quote: ProviderQuote) => Promise.resolve<ScheduleOutcome>({ status: 'confirmed', tripRef: `${code}:${quote.quoteRef}` }),
    status: () => Promise.resolve<TripStatus>({ status: 'unknown' }),
    cancel: () => Promise.resolve<CancelOutcome>({ status: 'cancelled', feeCents: null }),
    finalCost: () => Promise.resolve<FinalCost>({ status: 'pending' }),
  };
}
