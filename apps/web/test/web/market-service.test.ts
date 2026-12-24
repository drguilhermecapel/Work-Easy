import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const answer = vi.hoisted(() => ({ value: { data: null as unknown, error: null as unknown }, fails: false, filters: [] as unknown[][] }));
vi.mock('../../lib/supabase', () => {
  const query = {
    select: () => query,
    eq: (...filter: unknown[]) => {
      answer.filters.push(filter);
      return query;
    },
    maybeSingle: async () => {
      if (answer.fails) throw new TypeError('Failed to fetch');
      return answer.value;
    },
  };
  return { supabase: { from: () => query }, backendEnabled: true };
});

import { currentMarket, DEFAULT_MARKET, setCurrentMarket } from '../../lib/market';
import { formatMoney } from '../../lib/money';
import { loadMarket } from '../../services/market';

const row = { id: 'sao-paulo', country: 'BR', city: 'São Paulo', locale: 'pt-BR', currency: 'BRL', minor_unit: 2, timezone: DEFAULT_MARKET.timeZone };

describe('the market from the server (plan FD-08)', () => {
  beforeEach(() => {
    answer.value = { data: null, error: null };
    answer.fails = false;
    answer.filters = [];
  });
  afterEach(() => setCurrentMarket(DEFAULT_MARKET));

  it('is São Paulo, with the same values the build carries', async () => {
    answer.value = { data: row, error: null };
    expect(await loadMarket()).toEqual(DEFAULT_MARKET);
    expect(answer.filters).toEqual([['id', 'sao-paulo']]);
  });

  it('feeds currentMarket(), which money and dates read', async () => {
    answer.value = { data: { ...row, currency: 'EUR', locale: 'pt-PT' }, error: null };
    await loadMarket();
    expect(currentMarket()).toMatchObject({ currency: 'EUR', locale: 'pt-PT', emergencyPhone: DEFAULT_MARKET.emergencyPhone });
    expect(formatMoney(123456).replace(/\s/g, ' ')).toBe('1234,56 €');
  });

  it.each([
    ['no active market', { data: null, error: null }],
    ['a refused read', { data: null, error: { message: 'relation does not exist' } }],
    ['a market of another country', { data: { ...row, country: 'PT', currency: 'EUR' }, error: null }],
  ])('keeps the values of the build with %s', async (_name, value) => {
    answer.value = value;
    expect(await loadMarket()).toBe(DEFAULT_MARKET);
  });

  it('keeps them without a connection too', async () => {
    answer.fails = true;
    expect(await loadMarket()).toBe(DEFAULT_MARKET);
  });
});
