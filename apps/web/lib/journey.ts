import { loadPublicSettings } from '../config/features';
import { supabase } from './supabase';

// Where people stop in each journey (plan FD-01), without knowing who they are. Each call sends only the journey, the
// step, start or done, a random attempt id kept for this visit, whether the person has an account, which screen and
// which surface. It never blocks the screen and never throws; it sends nothing without a backend or while the
// journey_tracking_enabled switch is off. The list of journeys and steps is closed in the database.

export const JOURNEY_STEPS = {
  pedido: ['jornada', 'enviado', 'busca', 'sem_resultado', 'oque', 'onde', 'quando', 'confirmar'],
  /** After the request is sent (plan SC-14): the first answer, the hour, the Pix, the end. */
  contratar: ['novidade', 'horario', 'qr', 'pago', 'confirmado', 'avaliado'],
  corrida: ['jornada', 'preco', 'pedida', 'motorista', 'sem_motorista', 'busca_cancelada'],
  entrar: ['jornada', 'codigo_enviado', 'entrou'],
  cadastro: ['jornada', 'enviado'],
  resposta: ['jornada', 'pedido_visto', 'proposta_enviada'],
} as const;

export type TrackedJourney = keyof typeof JOURNEY_STEPS;
export type JourneyStep<J extends TrackedJourney> = (typeof JOURNEY_STEPS)[J][number];
export type StepPhase = 'start' | 'done';
export type Surface = 'web' | 'pwa' | 'android' | 'ios';

export interface TrackOptions {
  hasAccount: boolean;
  /** Which screen the person saw: the old one or the new, simpler one (ui_journeys). */
  uiVersion?: 'atual' | 'nova';
}

const attemptKey = (journey: TrackedJourney) => `we-journey-${journey}`;

const randomId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.floor(Math.random() * 16);
        return (c === 'x' ? r : (r % 4) + 8).toString(16);
      });

const session = (): Storage | null => {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
};

/** The attempt id of a journey in this visit: the same until the journey ends well, then a new one. */
export const attemptId = (journey: TrackedJourney): string => {
  const store = session();
  const known = store?.getItem(attemptKey(journey));
  if (known) return known;
  const id = randomId();
  store?.setItem(attemptKey(journey), id);
  return id;
};

const endAttempt = (journey: TrackedJourney): void => session()?.removeItem(attemptKey(journey));

/** web, pwa (installed on the home screen), android or ios (the native apps). */
export const currentSurface = (): Surface => {
  const native = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
  if (native?.isNativePlatform?.()) return native.getPlatform?.() === 'ios' ? 'ios' : 'android';
  if (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches) return 'pwa';
  return 'web';
};

/** A search with no result, so the word list can grow (plan SC-14): the words alone, without digits or account. */
export const logSearchMiss = (term: string): void => {
  const client = supabase;
  const words = term.replace(/\d/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!client || words.length < 3 || term.includes('@')) return;
  void loadPublicSettings()
    .then(settings => (settings.searchMissLogEnabled ? client.rpc('log_search_miss', { p_term: words }) : undefined))
    .then(undefined, () => undefined);
};

/** Records one step. Fire and forget: errors are swallowed, so measuring can never break a journey. */
export const trackStep = <J extends TrackedJourney>(journey: J, step: JourneyStep<J>, phase: StepPhase, options: TrackOptions): void => {
  const client = supabase;
  if (!client) return;
  const attempt = attemptId(journey);
  // The whole journey ended well: the next visit to it is a new attempt
  if (step === 'jornada' && phase === 'done') endAttempt(journey);
  void loadPublicSettings()
    .then(settings => {
      if (!settings.journeyTrackingEnabled) return;
      return client.rpc('track_journey_step', {
        p_journey: journey,
        p_step: step,
        p_phase: phase,
        p_attempt: attempt,
        p_has_account: options.hasAccount,
        p_ui_version: options.uiVersion ?? 'atual',
        p_surface: currentSurface(),
      });
    })
    .then(undefined, () => undefined);
};
