import { pedido } from '../../copy/cliente/pedido';
import { pedidoVivo } from '../../copy/cliente/pedidoVivo';
import { dayInWords } from '../../lib/dayInWords';
import { DESCRIPTION_MAX, DESCRIPTION_MIN, type RequestLiveStatus, type WantedPeriod } from '../../services/requests';
import type { RequestRow } from '../../services/types';
import { chosenDay } from './meusServicosList';

// The pure part of the request on the simple screens: which moment it is in, the day in words and what the person wrote.

/** What the person is living with this request; each moment has its own title and at most one blue button. */
export type Moment = 'nobody' | 'waiting' | 'quiet' | 'answered' | 'matched' | 'closed' | 'canceled';

/**
 * `toChoose`: there is an answer that can be chosen. `live` is null when its read failed: then nothing is said about who
 * was told. The database closes an expired request up to 15 minutes later, and refuses a choice made meanwhile.
 */
export const momentOf = (request: Pick<RequestRow, 'status' | 'expires_at'>, live: RequestLiveStatus | null, toChoose: boolean, now: number): Moment => {
  if (request.status !== 'open') return request.status;
  if (Date.parse(request.expires_at) <= now) return 'closed';
  if (toChoose) return 'answered';
  if (live?.eligible === 'none' && live.notified === 0) return 'nobody';
  return live && now >= Date.parse(live.renotify_after) ? 'quiet' : 'waiting';
};

/** "sábado, 26/12, de manhã"; without a chosen day, the words of the request ("O quanto antes", or what was typed). */
export const whenInWords = (request: Pick<RequestRow, 'wanted_day' | 'wanted_period' | 'preferred_dates'>): string => {
  const day = chosenDay(request);
  return day ? `${dayInWords(day)}, ${pedido.quandoTexto.periodo[request.wanted_period as WantedPeriod]}` : (request.preferred_dates ?? '');
};

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// How the app itself wrote the day after that line, until December 2026
const OLD_WHEN = 'Agora|O quanto antes|(?:Hoje|Amanhã|Dia) \\(?\\d{2}/\\d{2}/\\d{4}\\)?, (?:de manhã|à tarde|à noite|em qualquer horário)';

/**
 * The line the app puts in the place of a short text, "Diarista em Vila Madalena (Pinheiros).", and the place in it.
 * Only that exact line counts: "Diarista em Moema." for a request in Pinheiros is what somebody typed.
 */
const automaticLine = (description: string, occupationName: string, neighborhoodName: string) => {
  const match = new RegExp(`^(?:Pedido de )?${escaped(occupationName)}(?: em ([^\\n]+?))?(\\. (?:${OLD_WHEN}))?\\.(?:\\n|$)`).exec(description);
  if (!match) return null;
  const [line, place, oldWhen] = match;
  const ours = !place || oldWhen || (neighborhoodName ? place === neighborhoodName || place.endsWith(` (${neighborhoodName})`) : / \(.+\)$/.test(place));
  return ours ? { line, place } : null;
};

/**
 * What the person wrote, without the line of the app. Service, bairro and day have their own place on the screen, and
 * an old line goes on saying the day that was changed later.
 */
export const writtenWords = (description: string, occupationName: string, neighborhoodName: string): string =>
  description.slice(automaticLine(description, occupationName, neighborhoodName)?.line.length ?? 0).trim();

/** The bairro with the name the person used for it, "Vila Madalena (Pinheiros)": only the line of the app keeps it. */
export const placeName = (description: string, occupationName: string, neighborhoodName: string): string =>
  automaticLine(description, occupationName, neighborhoodName)?.place ?? neighborhoodName;

/** What goes to the database for the words of the box: alone, or after the app's own line while they are too short. */
export const descriptionOf = (words: string, occupationName: string, neighborhoodName: string, place = neighborhoodName): string =>
  words.length >= DESCRIPTION_MIN && place === neighborhoodName
    ? words
    : [pedidoVivo.descricaoCurta(occupationName, place), words].filter(Boolean).join('\n').slice(0, DESCRIPTION_MAX);
