import { currentMarket, DEFAULT_MARKET, setCurrentMarket, type Market } from '../lib/market';
import { supabase } from '../lib/supabase';

/**
 * Reads the market of this build from the server and hands it to currentMarket() (plan FD-08). It never blocks or breaks
 * a screen: without an answer, or with a market that is not active, the values of the build stay. A row of another
 * country is left out too, because the emergency number and the legal texts belong to the country of the build.
 */
export const loadMarket = async (): Promise<Market> => {
  if (!supabase) return currentMarket();
  try {
    const { data } = await supabase
      .from('markets')
      .select('id, country, city, locale, currency, minor_unit, timezone')
      .eq('id', DEFAULT_MARKET.id)
      .maybeSingle();
    if (data?.id === DEFAULT_MARKET.id && data.country === DEFAULT_MARKET.country) {
      setCurrentMarket({
        ...DEFAULT_MARKET,
        city: data.city,
        locale: data.locale,
        currency: data.currency,
        minorUnit: data.minor_unit,
        timeZone: data.timezone,
      });
    }
  } catch {
    // Offline or an unavailable server: the values of the build answer
  }
  return currentMarket();
};
