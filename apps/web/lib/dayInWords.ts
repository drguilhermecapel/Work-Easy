import { currentMarket } from './market';

/** "quinta, 24/12" for a plain date, never shifted by a time zone. */
export const dayInWords = (date: string): string => {
  const show = (options: Intl.DateTimeFormatOptions) => new Date(date).toLocaleDateString(currentMarket().locale, { timeZone: 'UTC', ...options });
  return `${show({ weekday: 'long' }).replace('-feira', '')}, ${show({ day: '2-digit', month: '2-digit' })}`;
};
