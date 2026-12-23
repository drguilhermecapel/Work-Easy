// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CITY } from '../../catalog/prose.mjs';
import { DEFAULT_CITY } from '../../config/neighborhoods';
import { currentMarket, DEFAULT_MARKET } from '../../lib/market';
import { formatCents, formatMoney } from '../../lib/money';
import { APP_TIME_ZONE, formatDate, todayIn, todayInSaoPaulo, zonedDateTime } from '../../lib/timezone';
import { formatBRL, formatMoney as edgeFormatMoney } from '../../supabase/functions/_shared/money';
import { saoPauloDate, zonedDate } from '../../supabase/functions/_shared/dates';

// Intl puts a no-break space between the amount and the symbol in some locales; compare with plain spaces.
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('market (plan FD-05)', () => {
  it('starts with São Paulo as the only market', () => {
    expect(currentMarket()).toEqual(DEFAULT_MARKET);
    expect(APP_TIME_ZONE).toBe(DEFAULT_MARKET.timeZone);
  });

  it('formats money in the currency and language given', () => {
    expect(plain(formatMoney(123456, 'BRL', 'pt-BR'))).toBe('R$ 1.234,56');
    expect(plain(formatMoney(123456, 'EUR', 'pt-PT'))).toBe('1234,56 €');
    expect(plain(formatMoney(123456, 'USD', 'en-US'))).toBe('$1,234.56');
    // A currency without cents stores whole units.
    expect(plain(formatMoney(1235, 'JPY', 'ja-JP'))).toMatch(/1,235/);
  });

  it('keeps formatCents as the São Paulo default', () => {
    expect(plain(formatCents(150))).toBe('R$ 1,50');
    expect(plain(formatCents(0))).toBe('R$ 0,00');
  });

  it('reads the day in the market time zone', () => {
    // 23:30 in Lisbon on 31/12 (UTC+0 in winter) is already 01/01 in UTC+1 and still 31/12 in São Paulo (UTC-3).
    const instant = new Date('2026-12-31T23:30:00Z');
    expect(todayIn('Europe/Lisbon', instant)).toBe('2026-12-31');
    expect(todayIn('Europe/Paris', instant)).toBe('2027-01-01');
    expect(todayInSaoPaulo(instant)).toBe('2026-12-31');
    expect(todayInSaoPaulo(new Date('2027-01-01T02:59:00Z'))).toBe('2026-12-31');
    expect(todayInSaoPaulo(new Date('2027-01-01T03:00:00Z'))).toBe('2027-01-01');
  });

  it('builds a local date and time in any zone', () => {
    expect(zonedDateTime('2026-07-01', '09:00', 'Europe/Lisbon')?.toISOString()).toBe('2026-07-01T08:00:00.000Z');
    expect(zonedDateTime('2026-07-01', '09:00', APP_TIME_ZONE)?.toISOString()).toBe('2026-07-01T12:00:00.000Z');
    expect(formatDate('2026-07-01', 'Europe/Lisbon', 'pt-PT')).toBe('01/07/2026');
  });

  it('formats the same way in the edge functions, with São Paulo kept as default', () => {
    expect(edgeFormatMoney(123456)).toBe(formatBRL(123456));
    expect(edgeFormatMoney(123456, 'EUR', 'pt-PT')).toBe('1234,56 €');
    const instant = new Date('2027-01-01T02:00:00Z');
    expect(saoPauloDate(instant)).toBe('2026-12-31');
    expect(zonedDate(instant, 'Europe/Lisbon')).toBe('2027-01-01');
  });
});

describe('the city and the language of the public pages', () => {
  it('come from the market', () => {
    expect(CITY).toBe(DEFAULT_MARKET.city);
    expect(DEFAULT_CITY).toBe(DEFAULT_MARKET.city);
  });
});

describe('new migrations', () => {
  // From FD-05 on, a migration takes the market time zone from data (FD-08: public.markets), not from a literal.
  const FIRST_GUARDED = '20261221100004';
  const dir = join(process.cwd(), 'supabase', 'migrations');

  it('never write a time zone literal', () => {
    const offenders = readdirSync(dir)
      .filter(name => name.endsWith('.sql') && name.slice(0, 14) >= FIRST_GUARDED)
      .filter(name => /America\/Sao_Paulo/.test(readFileSync(join(dir, name), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
