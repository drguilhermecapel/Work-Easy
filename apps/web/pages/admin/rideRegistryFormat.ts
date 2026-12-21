import { APP_TIME_ZONE, todayInSaoPaulo, validityEnd } from '../../lib/timezone';
import { toInstant } from '../../components/mobility/modes/modeState';

// Plain helpers of the registry panels of the operation (DD125).

export { centsToInput, parseReaisToCents } from '../../services/proFormat';
export const row = 'space-y-2 border-t border-gray-100 pt-3 first:border-t-0 first:pt-0';
export const LIVE_RULE =
  'No ambiente real, ligar exige a referência da evidência conferida (não de ensaio) e uma validade de no máximo 24 meses.';

/** "até 31/12/2027" or, for an open-ended rehearsal row, "sem prazo (ensaio)". */
export const untilText = (until: string | null) =>
  until ? 'válido até ' + new Date(until).toLocaleDateString('pt-BR', { timeZone: APP_TIME_ZONE }) : 'sem prazo (ensaio)';
/** The São Paulo day of a stored validity end (exclusive midnight → the last valid day). */
export const untilDay = (until: string | null) => {
  if (!until) return '';
  const last = new Date(Date.parse(until) - 1);
  return todayInSaoPaulo(last);
};
/** The date field as the instant the server stores: the end of that São Paulo day. */
export const untilInstant = (day: string) => (day ? (validityEnd(day)?.toISOString() ?? null) : null);

/** Editing another field must not round an existing document's expiry to midnight. */
export const validityForSave = (day: string, original?: string | null) =>
  original && day === untilDay(original) ? original : untilInstant(day);

/** Format the wall time in the operating timezone, independent of the browser timezone. */
export function localTime(instant: string | null | undefined) {
  if (!instant) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant));
  const part = (key: string) => parts.find((p) => p.type === key)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}
export function validPeriod(start: string, end: string) {
  const from = toInstant(start), until = toInstant(end);
  return from && until && Date.parse(until) > Date.parse(from) ? { from, until } : null;
}

