import { WEEKDAY_LABELS } from '../../services/proFormat';
import type { AvailabilityRow } from '../../services/proAgenda';

/** Monday first, as the Brazilian week is read; the value is availability.weekday (0 = Sunday). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/** "08:00" is said "8h"; "08:30", "8h30". */
const hour = (time: string) => `${Number(time.slice(0, 2))}h${time.slice(3, 5) === '00' ? '' : time.slice(3, 5)}`;
const short = (day: number) => WEEKDAY_LABELS[day].replace('-feira', '');

/** The week in few lines: neighboring days with the same hours come together ("Segunda a sexta, 8h às 18h"). */
export const weekSummary = (rows: readonly AvailabilityRow[]): string[] => {
  const groups: { first: number; last: number; hours: string }[] = [];
  let previous: (typeof groups)[number] | null = null;
  for (const day of WEEK_ORDER) {
    const windows = rows.filter(row => row.weekday === day).sort((a, b) => a.start_time.localeCompare(b.start_time));
    const hours = windows.map(row => `${hour(row.start_time)} às ${hour(row.end_time)}`).join(' e ');
    if (!hours) previous = null;
    else if (previous && previous.hours === hours) previous.last = day;
    else groups.push((previous = { first: day, last: day, hours }));
  }
  return groups.map(({ first, last, hours }) => {
    if (first === 1 && last === 0) return `Todos os dias, ${hours}`;
    return `${short(first)}${first === last ? '' : ` a ${short(last).toLowerCase()}`}, ${hours}`;
  });
};
