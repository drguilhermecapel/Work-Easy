import { OCCUPATIONS } from '../../catalog';
import { foldText } from '../../catalog/lexicalSearch';
import { RIDE_DRIVERS } from '../../catalog/rideDrivers.mjs';
import type { Occupation } from '../../catalog/types';
import { pedido as t } from '../../copy/cliente/pedido';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { DESCRIPTION_MAX, DESCRIPTION_MIN, type WantedPeriod } from '../../services/requests';

// The pure part of the guided request (plan SC-05): what is kept as a draft and how "when" becomes the day,
// the period and the words the provider reads.

/** `now` calls who is free (plan SC-12); the screen offers it only when there is someone to call. */
type WhenChoice = 'now' | 'asap' | 'day';

export interface GuidedDraft {
  occupationSlug: string;
  /** What the person typed in the first question, or in the search that opened this screen. */
  phrase: string;
  /** Neighborhood id (backend). */
  neighborhood: string;
  /** Its official name, so the answer holds while the list loads or when it fails. */
  neighborhoodName?: string;
  /** The popular name the person used for it ("Vila Madalena"). */
  known?: string;
  when: WhenChoice | '';
  /** YYYY-MM-DD, with `day`. "Hoje" is kept as its date too: a draft reopened after midnight must not move to another day. */
  day: string;
  period: WantedPeriod;
  /** The box of the last screen, once the person changes it; `of` is the phrase it was made from. */
  told?: { of: string; text: string };
  /** What the assistant missed in the phrase, asked beside the box (plan SC-13). */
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
  name: '',
};

let serviceNames: Map<string, Occupation> | undefined;

/**
 * The service whose name is the whole text: the only typing that answers "O que você precisa?" by itself. Not who
 * drives people: that is a ride, and the way to it shows under the field.
 */
export const namedService = (text: string): Occupation | undefined => {
  serviceNames ??= new Map(OCCUPATIONS.filter(item => !RIDE_DRIVERS.has(item.slug)).map(item => [foldText(item.name), item]));
  return serviceNames.get(foldText(text));
};

/**
 * The draft when a link opens the screen: its service answers the first question, and what was said about another
 * service leaves with it (where, when and the name stay). The phrase typed in the screen before comes along.
 */
export const openedBy = (draft: GuidedDraft, slug: string | undefined, phrase: string | undefined): GuidedDraft => {
  if (slug && slug !== draft.occupationSlug) {
    const { neighborhood, neighborhoodName, known, when, day, period, name } = draft;
    return { ...EMPTY_GUIDED, neighborhood, neighborhoodName, known, when, day, period, name, occupationSlug: slug, phrase: phrase ?? '' };
  }
  if (phrase === undefined || phrase === draft.phrase) return draft;
  return { ...draft, phrase, question: undefined, occupationSlug: slug ?? namedService(phrase)?.slug ?? '' };
};

/** YYYY-MM-DD plus some days, on the calendar (no time zone involved). */
export const addDays = (day: string, days: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

const weekday = (day: string): string => t.semana[new Date(`${day}T00:00:00Z`).getUTCDay()];

/** "Hoje, sexta", "Amanhã, sábado", "Domingo, 27"...: one week from today, each day of the week once. */
export const dayOptions = (today: string): { day: string; label: string }[] =>
  Array.from({ length: 7 }, (_, index) => {
    const day = addDays(today, index);
    const name = weekday(day);
    return { day, label: index === 0 ? t.hoje(name) : index === 1 ? t.amanha(name) : t.diaDaSemana(name, Number(day.slice(8))) };
  });

/** The day wanted for an answer, or null while it is incomplete. */
export const wantedDay = (draft: Pick<GuidedDraft, 'when' | 'day'>, today = todayInSaoPaulo()): string | null => {
  if (draft.when === 'now' || draft.when === 'asap') return today;
  if (draft.when === 'day') return /^\d{4}-\d{2}-\d{2}$/.test(draft.day) && draft.day >= today ? draft.day : null;
  return null;
};

/** Whether the "when" question has a complete answer. */
export const whenReady = (draft: Pick<GuidedDraft, 'when' | 'day'>, today = todayInSaoPaulo()): boolean => wantedDay(draft, today) !== null;

/** Whether the three questions have an answer. */
export const allAnswered = (draft: GuidedDraft, today = todayInSaoPaulo()): boolean =>
  !!draft.occupationSlug && !!draft.neighborhood && whenReady(draft, today);

type When = Pick<GuidedDraft, 'when' | 'day' | 'period'>;

/** The year only when it is not obvious. */
const whenWith = (draft: When, today: string, name: (day: string) => string): string => {
  if (draft.when === 'now' || draft.when === 'asap') return t.quandoTexto[draft.when];
  const day = wantedDay(draft, today);
  if (!day) return '';
  const [year, month, date] = day.split('-');
  const obvious = year === today.slice(0, 4) || day <= addDays(today, 7);
  return t.quandoTexto.dia(name(day), obvious ? `${date}/${month}` : formatDateBR(day), t.quandoTexto.periodo[draft.period]);
};

/** "Amanhã, 25/12, de manhã": the answer on the screen of who is asking now. */
export const whenText = (draft: When, today = todayInSaoPaulo()): string =>
  whenWith(draft, today, day => (day === today ? t.quandoTexto.hoje : day === addDays(today, 1) ? t.quandoTexto.amanha : weekday(day)));

/** "Sexta, 25/12, de manhã": what preferred_dates keeps. Whoever works may read it days later, and "Amanhã" would lie. */
export const whenToKeep = (draft: When, today = todayInSaoPaulo()): string => whenWith(draft, today, weekday);

/** The box of the last screen: what the person wrote in it or, before that, the phrase that opened the request. */
export const toldText = ({ phrase, told }: Pick<GuidedDraft, 'phrase' | 'told'>, occupationName: string): string => {
  // The service's name, or its beginning, tells nothing the request does not say already
  const words = foldText(occupationName).startsWith(foldText(phrase)) ? '' : phrase.trim();
  if (!told) return words;
  if (told.of === phrase || !words) return told.text;
  // The first question was answered again with other words: they take the place of the old ones, and the rest stays
  const old = told.of.trim();
  return old && told.text.includes(old) ? told.text.replace(old, () => words) : [words, told.text].filter(Boolean).join('\n');
};

/**
 * The description sent: what is in that box or, when it is too short, a sentence made of the service and the place.
 * Always within the database bounds.
 */
export const buildDescription = (draft: GuidedDraft, occupationName: string, place: string): string => {
  const told = toldText(draft, occupationName).trim();
  // Her own name for the bairro is kept only in the line of the app: with one, the line always goes first
  if (told.length >= DESCRIPTION_MIN && !draft.known) return told.slice(0, DESCRIPTION_MAX);
  const automatic = t.descricaoAuto(occupationName, place);
  // "DJ em Sé." is shorter than the database takes
  return [automatic.length < DESCRIPTION_MIN ? t.descricaoAutoCurta(occupationName, place) : automatic, told].filter(Boolean).join('\n').slice(0, DESCRIPTION_MAX);
};
