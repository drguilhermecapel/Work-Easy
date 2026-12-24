// Types of catalog/market.mjs.
export interface Market {
  /** Same id as `public.markets.id` */
  id: string;
  /** ISO 3166-1 alpha-2 */
  country: string;
  city: string;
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

export const DEFAULT_MARKET: Market;
