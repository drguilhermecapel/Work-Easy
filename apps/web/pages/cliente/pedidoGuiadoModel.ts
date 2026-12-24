import { foldText } from '../../catalog/lexicalSearch';
import { pedido as t } from '../../copy/cliente/pedido';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { DESCRIPTION_MAX, DESCRIPTION_MIN, type WantedPeriod } from '../../services/requests';

// The pure part of the guided request (plan SC-05): what is kept as a draft and how "when" becomes the day,
// the period and the words the provider reads.

/** `now` calls who is free (plan SC-12); the screen offers it only when there is someone to call. */
export type WhenChoice = 'now' | 'asap' | 'today' | 'tomorrow' | 'day';

export interface GuidedDraft {
  occupationSlug: string;
  /** What the person typed in the first question; kept as the description. */
  phrase: string;
  /** Neighborhood id (backend). */
  neighborhood: string;
  when: WhenChoice | '';
  /** YYYY-MM-DD, only for "Escolher dia". */
  day: string;
  period: WantedPeriod;
  details: string;
  /** What the assistant missed in the phrase, asked beside the details (plan SC-13). */
  question?: string;
  name: string;
  /** Hour chosen to book at once (plan SC-11), kept through the sign-in. `key` is the answers it belongs to. */
  instant?: { key: string; serviceId: string; start: string } | null;
  /** The answers for which the person preferred to receive proposals. */
  proposalsFor?: string;
}

export const EMPTY_GUIDED: GuidedDraft = {
  occupationSlug: '',
  phrase: '',
  neighborhood: '',
  when: '',
  day: '',
  period: 'qualquer',
  details: '',
  name: '',
};

/** YYYY-MM-DD plus some days, on the calendar (no time zone involved). */
export const addDays = (day: string, days: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** The day wanted for an answer, or null while it is incomplete. */
export const wantedDay = (draft: Pick<GuidedDraft, 'when' | 'day'>, today = todayInSaoPaulo()): string | null => {
  if (draft.when === 'now' || draft.when === 'asap' || draft.when === 'today') return today;
  if (draft.when === 'tomorrow') return addDays(today, 1);
  if (draft.when === 'day') return /^\d{4}-\d{2}-\d{2}$/.test(draft.day) && draft.day >= today ? draft.day : null;
  return null;
};

/** "Amanhã (22/12/2026), à tarde": what preferred_dates keeps and the summary shows. */
export const whenText = (draft: Pick<GuidedDraft, 'when' | 'day' | 'period'>, today = todayInSaoPaulo()): string => {
  const day = wantedDay(draft, today);
  if (draft.when === 'now') return t.quandoTexto.now;
  if (draft.when === 'asap') return t.quandoTexto.asap;
  if (!day || !draft.when) return '';
  const label = formatDateBR(day);
  const head = draft.when === 'today' ? t.quandoTexto.today(label) : draft.when === 'tomorrow' ? t.quandoTexto.tomorrow(label) : t.quandoTexto.day(label);
  return `${head}, ${t.quandoTexto.periodo[draft.period]}`;
};

/**
 * The description sent: what the person typed (the first phrase and the optional details), or, when that is
 * too short, a sentence made of the 3 answers. Always within the database bounds.
 */
export const buildDescription = (draft: GuidedDraft, occupationName: string, neighborhoodName: string, today = todayInSaoPaulo()): string => {
  // A phrase that is only the service's name adds nothing to the request
  const phrase = foldText(draft.phrase.trim()) === foldText(occupationName) ? '' : draft.phrase.trim();
  const typed = [phrase, draft.details.trim()].filter(Boolean).join('\n');
  const text = typed.length >= DESCRIPTION_MIN ? typed : [t.descricaoAuto(occupationName, neighborhoodName, whenText(draft, today)), typed].filter(Boolean).join('\n');
  return text.slice(0, DESCRIPTION_MAX);
};

/** Whether the "when" question has a complete answer. */
export const whenReady = (draft: GuidedDraft, today = todayInSaoPaulo()): boolean => wantedDay(draft, today) !== null;
