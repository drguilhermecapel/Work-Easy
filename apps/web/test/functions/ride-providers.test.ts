import { describe, expect, it } from 'vitest';
import type { ProviderQuote, QuoteOutcome, TripRequest } from '../../supabase/functions/_shared/ride-providers/contract.ts';
import { cheapestQuote, QUOTE_MAX_CENTS } from '../../supabase/functions/_shared/ride-providers/selector.ts';
import { simulatedProvider } from '../../supabase/functions/_shared/ride-providers/simulated.ts';

// Lowest price among outside operators (DD148). Not in use: no real adapter exists. These tests fix
// the rules of the choice with simulated providers only.

const NOW = Date.parse('2026-12-13T12:00:00Z');
const trip: TripRequest = {
  origin: { lat: -23.618, lng: -46.639, label: 'Praça de Ensaio' },
  destination: { lat: -23.646, lng: -46.641, label: 'Mercado de Ensaio' },
  pickupAt: null,
};
const quote = (name: string, fareCents: number, more: Partial<ProviderQuote> = {}): QuoteOutcome => ({
  status: 'quoted',
  quote: { provider: 'sim-' + name, quoteRef: 'q-' + name, fareCents, currency: 'BRL', expiresAt: '2026-12-13T12:05:00Z', etaMinutes: 4, product: 'comum', ...more },
});
const provider = (name: string, answer: QuoteOutcome | (() => Promise<QuoteOutcome>), capabilities = {}) =>
  simulatedProvider(name, typeof answer === 'function' ? answer : () => answer, capabilities);

describe('menor preço entre operadores externos (inativo)', () => {
  it('chooses the lowest valid price and passes the whole amount to the operator', async () => {
    const result = await cheapestQuote([provider('a', quote('a', 2590)), provider('b', quote('b', 2140)), provider('c', quote('c', 3010))], trip, NOW);
    expect(result.chosen?.provider).toBe('sim-b');
    expect(result).toMatchObject({ passengerChargeCents: 2140, operatorPayoutCents: 2140, platformFeeCents: 0 });
    expect(result.considered.map((r) => [r.provider, r.outcome])).toEqual([['sim-a', 'quoted'], ['sim-b', 'quoted'], ['sim-c', 'quoted']]);
  });

  it('breaks a tie by the order given, not by which answer arrived first', async () => {
    const slow = provider('a', () => new Promise((resolve) => setTimeout(() => resolve(quote('a', 2000)), 20)));
    const result = await cheapestQuote([slow, provider('b', quote('b', 2000))], trip, NOW);
    expect(result.chosen?.provider).toBe('sim-a');
  });

  it('leaves out a quote that does not hold: wrong provider, currency, amount, expiry or reference', async () => {
    const result = await cheapestQuote([
      provider('other', quote('x', 100)),
      provider('usd', quote('usd', 100, { currency: 'USD' as 'BRL' })),
      provider('zero', quote('zero', 0)),
      provider('half', quote('half', 10.5)),
      provider('huge', quote('huge', QUOTE_MAX_CENTS + 1)),
      provider('old', quote('old', 100, { expiresAt: '2026-12-13T12:00:30Z' })),
      provider('nodate', quote('nodate', 100, { expiresAt: 'amanhã' })),
      provider('noref', quote('noref', 100, { quoteRef: ' ' })),
      provider('ok', quote('ok', 5000)),
    ], trip, NOW);
    expect(result.chosen?.provider).toBe('sim-ok');
    expect(result.considered.filter((r) => r.outcome === 'invalid').map((r) => r.provider)).toEqual(
      ['sim-other', 'sim-usd', 'sim-zero', 'sim-half', 'sim-huge', 'sim-old', 'sim-nodate', 'sim-noref']);
  });

  it('goes on without a provider that fails, times out, is unavailable or was not granted quotes', async () => {
    const result = await cheapestQuote([
      provider('down', () => Promise.reject(new Error('boom'))),
      provider('slow', () => new Promise(() => {})),
      provider('none', { status: 'unavailable', reason: 'fora da área' }),
      provider('unknown', { status: 'unknown' }),
      provider('closed', quote('closed', 1), { quote: false }),
      provider('ok', quote('ok', 4200)),
    ], trip, NOW, 30);
    expect(result.chosen?.provider).toBe('sim-ok');
    expect(result.considered.map((r) => [r.provider, r.outcome, 'reason' in r ? r.reason : ''])).toEqual([
      ['sim-down', 'failed', 'error'], ['sim-slow', 'failed', 'timeout'], ['sim-none', 'unavailable', 'fora da área'],
      ['sim-unknown', 'failed', 'unknown'], ['sim-closed', 'not_granted', 'quote'], ['sim-ok', 'quoted', ''],
    ]);
  });

  it('answers no choice and no amount when nobody quoted, and asks a repeated provider once', async () => {
    const none = await cheapestQuote([provider('none', { status: 'unavailable', reason: 'sem carro' })], trip, NOW);
    expect(none).toMatchObject({ chosen: null, passengerChargeCents: null, operatorPayoutCents: null, platformFeeCents: 0 });
    expect((await cheapestQuote([], trip, NOW)).considered).toEqual([]);
    const twice = provider('a', quote('a', 900));
    expect((await cheapestQuote([twice, twice], trip, NOW)).considered).toHaveLength(1);
  });
});
