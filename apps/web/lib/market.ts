import { DEFAULT_MARKET, type Market } from '../catalog/market.mjs';

// A market is a place where the platform works: its city, language, currency and time zone (plan FD-05, FD-08). There is
// one, São Paulo. services/market.ts reads its row and hands it to setCurrentMarket(); until then, and without a server, the
// values of the build answer.
export { DEFAULT_MARKET, type Market };

let current: Market = DEFAULT_MARKET;

export const currentMarket = (): Market => current;
export const setCurrentMarket = (market: Market): void => {
  current = market;
};

/** The time of the day in the market, as 14:05. */
export const clockTime = (at: string): string => {
  const { locale, timeZone } = currentMarket();
  return new Date(at).toLocaleTimeString(locale, { timeZone, hour: '2-digit', minute: '2-digit' });
};
