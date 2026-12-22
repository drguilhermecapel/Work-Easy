import { currentMarket } from '../../lib/market';

export const km = (meters: number) => (meters / 1000).toLocaleString(currentMarket().locale, { maximumFractionDigits: 1 });
export const when = (at: string) => {
  const { locale, timeZone } = currentMarket();
  return new Date(at).toLocaleString(locale, { timeZone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};
