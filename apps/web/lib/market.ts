// The market (praça) a screen serves: country, language, currency and time zone (plan FD-05).
// Today there is one, São Paulo, and currentMarket() is a constant; FD-08 reads it from the server.
// Screens take money and dates through lib/money.ts and lib/timezone.ts, which read it from here.

export interface Market {
  id: string;
  /** ISO 3166-1 alpha-2 */
  country: string;
  /** BCP 47, for Intl */
  locale: string;
  /** ISO 4217 */
  currency: string;
  /** Digits after the decimal point that the database stores (2 for cents) */
  minorUnit: number;
  /** IANA time zone */
  timeZone: string;
  /** The public number for an emergency, free from any telephone */
  emergencyPhone: string;
}

export const DEFAULT_MARKET: Market = {
  id: 'sao-paulo',
  country: 'BR',
  locale: 'pt-BR',
  currency: 'BRL',
  minorUnit: 2,
  timeZone: 'America/Sao_Paulo',
  emergencyPhone: '190',
};

export const currentMarket = (): Market => DEFAULT_MARKET;

/** The time of the day in the market, as 14:05. */
export const clockTime = (at: string): string => {
  const { locale, timeZone } = currentMarket();
  return new Date(at).toLocaleTimeString(locale, { timeZone, hour: '2-digit', minute: '2-digit' });
};
