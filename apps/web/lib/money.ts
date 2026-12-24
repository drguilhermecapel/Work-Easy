import { currentMarket } from './market';

// Money is stored as an integer of the currency's minor unit (cents for BRL). Formatting goes
// through one cached Intl.NumberFormat per locale and currency (plan FD-05).

const formatters = new Map<string, Intl.NumberFormat>();

const formatterFor = (currency: string, locale: string): Intl.NumberFormat => {
  const key = `${locale}|${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(key, formatter);
  }
  return formatter;
};

/** Integer amount in the currency's minor unit → "R$ 1.234,56", "1234,56 €", "$1,234.56", "¥1,235". */
export const formatMoney = (minor: number, currency = currentMarket().currency, locale = currentMarket().locale): string => {
  const formatter = formatterFor(currency, locale);
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(minor / 10 ** digits);
};

/** Integer cents (as stored in the database) → "R$ 1.234,50", in the money of the current market. */
/** The symbol of the market's currency, for a field label ("R$" in the default market). */
export const currencySymbol = (currency = currentMarket().currency, locale = currentMarket().locale): string =>
  new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(0).find(part => part.type === 'currency')?.value ?? currency;

export const formatCents = (cents: number): string => formatMoney(cents);
