import type { MobilityProvider, ProviderQuote, TripRequest } from './contract.ts';

// Lowest price among outside operators (DD148). NOT IN USE: see contract.ts.
//
// Rules, each of them a decision that a later change must keep or reopen with the owner:
// - Only a price the operator itself answered now is compared. Nothing is estimated here.
// - The passenger is charged exactly the operator's price: the platform adds nothing and keeps
//   nothing (the owner's instruction of 13/12/2026, "o valor recebido seja destinado integralmente").
// - A tie goes to the provider that comes first in the list given by the caller, so the order of
//   the configuration decides, not the order in which the answers arrived.
// - A provider that fails, times out or answers something that does not hold is left out and
//   reported; it never stops the others.

/** A quote must still be valid for at least this long to be offered: the person needs time to accept. */
export const QUOTE_MIN_VALIDITY_MS = 60_000;
export const QUOTE_TIMEOUT_MS = 8_000;
/** No single ride is accepted above this: a larger number is a unit mistake of the adapter (R$ 5.000,00). */
export const QUOTE_MAX_CENTS = 500_000;

export type ProviderResult =
  | { provider: string; outcome: 'quoted'; quote: ProviderQuote }
  | { provider: string; outcome: 'unavailable' | 'invalid' | 'failed' | 'not_granted'; reason: string };

export interface Selection {
  /** The lowest valid quote, or null when no provider answered one. */
  chosen: ProviderQuote | null;
  /** What the passenger pays: the chosen fare, with nothing added. Null without a choice. */
  passengerChargeCents: number | null;
  /** What goes to the operator: the same amount. */
  operatorPayoutCents: number | null;
  /** Always zero: the platform keeps nothing of an outside operator's ride. */
  platformFeeCents: 0;
  /** Every provider asked, in the order given, with what it answered. */
  considered: ProviderResult[];
}

function problem(quote: ProviderQuote, provider: string, now: number): string | null {
  if (!quote || typeof quote !== 'object') return 'no quote';
  if (quote.provider !== provider) return 'quote of another provider';
  if (typeof quote.quoteRef !== 'string' || !quote.quoteRef.trim() || quote.quoteRef.length > 200) return 'no reference';
  if (quote.currency !== 'BRL') return 'currency';
  if (!Number.isSafeInteger(quote.fareCents) || quote.fareCents <= 0 || quote.fareCents > QUOTE_MAX_CENTS) return 'fare';
  const expires = typeof quote.expiresAt === 'string' ? Date.parse(quote.expiresAt) : NaN;
  if (!Number.isFinite(expires) || expires - now < QUOTE_MIN_VALIDITY_MS) return 'expired';
  if (quote.etaMinutes !== null && (!Number.isFinite(quote.etaMinutes) || quote.etaMinutes < 0)) return 'eta';
  return null;
}

async function ask(provider: MobilityProvider, trip: TripRequest, now: number, timeoutMs: number): Promise<ProviderResult> {
  const code = provider.code;
  if (!provider.capabilities.quote) return { provider: code, outcome: 'not_granted', reason: 'quote' };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      provider.quote(trip, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
    if (answer.status === 'unavailable') return { provider: code, outcome: 'unavailable', reason: String(answer.reason).slice(0, 120) };
    if (answer.status !== 'quoted') return { provider: code, outcome: 'failed', reason: 'unknown' };
    const wrong = problem(answer.quote, code, now);
    return wrong ? { provider: code, outcome: 'invalid', reason: wrong } : { provider: code, outcome: 'quoted', quote: answer.quote };
  } catch (error) {
    controller.abort();
    return { provider: code, outcome: 'failed', reason: error instanceof Error && error.message === 'timeout' ? 'timeout' : 'error' };
  } finally {
    clearTimeout(timer);
  }
}

/** Asks every provider at once and chooses the lowest valid price. Never throws for a provider's failure. */
export async function cheapestQuote(
  providers: readonly MobilityProvider[],
  trip: TripRequest,
  now: number = Date.now(),
  timeoutMs: number = QUOTE_TIMEOUT_MS,
): Promise<Selection> {
  const seen = new Set<string>();
  const unique = providers.filter((p) => !seen.has(p.code) && seen.add(p.code));
  const considered = await Promise.all(unique.map((provider) => ask(provider, trip, now, timeoutMs)));
  let chosen: ProviderQuote | null = null;
  for (const result of considered)
    if (result.outcome === 'quoted' && (!chosen || result.quote.fareCents < chosen.fareCents)) chosen = result.quote;
  const amount = chosen ? chosen.fareCents : null;
  return { chosen, passengerChargeCents: amount, operatorPayoutCents: amount, platformFeeCents: 0, considered };
}
