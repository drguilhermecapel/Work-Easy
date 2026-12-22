// Plan DM-02: the driver online, for as long as the app lives. One watcher of the position and one heartbeat for the whole
// app, tied to no screen: changing screens, locking the phone or opening another app does not stop them.
//
//   * the watcher asks for every measurement (no minimum distance), because its callback is what keeps the heartbeat on
//     time with the screen locked: timers of a hidden page are held back by the system. A parked driver stays eligible.
//   * the heartbeat goes by the native layer (nativeRpc) and the server sets the pace.
//   * three minutes without internet take the driver off; back on the network, the app asks to be online again by itself.

import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { online as copy } from '../copy/corrida/online';
import { db } from '../services/client';
import { goOffline, type Heartbeat, type PositionOutcome, type WentOnline } from '../services/driverPresence';
import { showDriverScreen } from './driverPush';
import { canRegisterDevice, enableRideAlerts, gps, nativeRpc } from './rideSignals';
import { OFFLINE, presenceState, setPresence as set, type PresenceNotice, type PresenceProblem } from './presenceStore';
import { localStore } from './storage';

interface Point { time: number; lat: number; lng: number; accuracy: number; heading: number | null; speed: number | null }

const MARK = 'workeasy:driver-online';
/** Older than this, a measurement says nothing about now (the server refuses it too). */
const FRESH_MS = 25_000;
const FIRST_POINT_MS = 20_000;
const RETRY_MS = 5_000;

let current: Session | null = null;

const REFUSALS: Record<string, PresenceProblem> = {
  area_not_served: 'area',
  driver_ineligible: 'cadastro',
  not_allowed: 'cadastro',
  location_disabled: 'desligado',
  ride_feature_disabled: 'desligado',
  location_imprecise: 'gps',
  location_consent_required: 'caiu',
};
const NOTICES: Partial<Record<PositionOutcome, PresenceNotice>> = {
  none: 'gps', imprecise: 'gps', outside: 'fora', stale: 'relogio',
};

class Session {
  private ended = false;
  private watch: string | undefined;
  private last: Point | null = null;
  private firstPoint: ((point: Point | null) => void) | null = null;
  private ready = false;
  private busy = false;
  private due = 0;
  private refusedInARow = 0;
  private readonly alerts = new AbortController();
  private timer: ReturnType<typeof setInterval> | undefined;
  private unwatchAccount: (() => void) | undefined;

  constructor(private readonly userId: string) {}

  async start(consent: boolean) {
    set({ ...OFFLINE, status: 'starting' });
    try {
      // The notice of the system that shows the location in use must be visible
      if (Capacitor.getPlatform() === 'android' && (await PushNotifications.requestPermissions()).receive !== 'granted')
        return this.end('notificacao');
      if (this.ended) return;
      const first = new Promise<Point | null>(resolve => { this.firstPoint = resolve; });
      const giveUp = setTimeout(() => this.firstPoint?.(null), FIRST_POINT_MS);
      const watch = await gps.addWatcher(
        { backgroundTitle: copy.notificacao.titulo, backgroundMessage: copy.notificacao.texto, requestPermissions: true, stale: true, distanceFilter: 0 },
        (point, error) => {
          if (this.ended) return;
          if (error) return void this.leave('permissao').catch(() => undefined);
          if (!point?.time || point.simulated) return;
          this.last = {
            time: point.time, lat: point.latitude, lng: point.longitude, accuracy: point.accuracy,
            heading: point.bearing, speed: point.speed,
          };
          if (point.accuracy <= 200 && Date.now() - point.time <= FRESH_MS) this.firstPoint?.(this.last);
          void this.beat();
        },
      );
      this.watch = watch;
      if (this.ended) return this.release();
      const point = await first;
      clearTimeout(giveUp);
      if (this.ended) return;
      if (!point) return this.end('gps');
      if (!(await this.enter(point, consent))) return;
      localStore.set(MARK, this.userId);
      this.ready = true;
      // In a garage the watcher goes quiet: the timer keeps saying that the app is alive
      this.timer = setInterval(() => void this.beat(), RETRY_MS);
      const { data } = db().auth.onAuthStateChange((_event, session) => {
        if (session?.user.id !== this.userId && !this.ended) this.end('sessao');
      });
      this.unwatchAccount = () => data.subscription.unsubscribe();
      if (this.ended) return this.release();
      if (canRegisterDevice())
        await enableRideAlerts(this.alerts.signal, text => {
          if (!this.ended) set({ alerts: text.startsWith('Alertas ativos') });
        }).catch(() => undefined);
    } catch {
      if (!this.ended) this.end(this.watch ? 'rede' : 'permissao');
    }
  }

  /** Going online at the server. False when refused, and then everything here has already stopped. */
  private async enter(point: Point, consent: boolean): Promise<boolean> {
    const { data, error } = await db().auth.getSession();
    if (!data.session) {
      if (error) throw error;
      this.end('sessao');
      return false;
    }
    const response = await nativeRpc('driver_go_online', data.session.access_token, {
      p_lat: point.lat, p_lng: point.lng, p_accuracy: point.accuracy, p_platform: Capacitor.getPlatform(), p_consent: consent,
    });
    const went = response.status === 200;
    if (this.ended) {
      // The driver left while the answer was on its way
      if (went) await goOffline().catch(() => undefined);
      return false;
    }
    if (!went) {
      const refusal = REFUSALS[(response.data as { message?: string } | null)?.message ?? ''];
      if (!refusal) throw new Error('no_answer');
      this.end(refusal);
      return false;
    }
    const answer = response.data as WentOnline;
    this.due = Date.now() + answer.next_seconds * 1000;
    set({ status: 'online', problem: null, notice: NOTICES[answer.position] ?? null, until: answer.shift_until });
    return true;
  }

  private async beat() {
    if (!this.ready || this.ended || this.busy || Date.now() < this.due) return;
    this.busy = true;
    try {
      const { data, error } = await db().auth.getSession();
      if (this.ended) return;
      if (!data.session) {
        if (!error) return this.end('sessao');
        throw error;
      }
      const point = this.last && Date.now() - this.last.time <= FRESH_MS ? this.last : null;
      const response = await nativeRpc('driver_heartbeat', data.session.access_token, point ? {
        p_at: new Date(point.time).toISOString(), p_lat: point.lat, p_lng: point.lng, p_accuracy: point.accuracy,
        p_heading: point.heading, p_speed: point.speed,
      } : {});
      if (this.ended) return;
      if (response.status === 401 || response.status === 403) {
        // The next one goes with a renewed session; a session that no longer renews is over
        if (++this.refusedInARow >= 5) return this.end('sessao');
        throw new Error('refused');
      }
      const answer = response.data as Heartbeat | null;
      if (response.status !== 200 || !answer || typeof answer.online !== 'boolean') throw new Error('no_answer');
      this.refusedInARow = 0;
      if (!answer.online) {
        if (answer.reason !== 'silence') return this.end(answer.reason === 'shift' ? 'turno' : 'caiu');
        // Without a position there is no way back yet: the next measurement tries again
        if (!point || point.accuracy > 200) throw new Error('no_position');
        await this.enter(point, false);
        return;
      }
      this.due = Date.now() + (answer.next_seconds ?? 12) * 1000;
      const offer = answer.offer?.leg ?? null;
      // Without the notice of the system (no permission, no Firebase), the offer still takes the screen of the open app
      if (offer && offer !== presenceState().offer) showDriverScreen();
      set({
        status: 'online',
        offer,
        ...(answer.position !== 'discarded' && { notice: (answer.position && NOTICES[answer.position]) ?? null }),
      });
    } catch {
      if (this.ended) return;
      this.due = Date.now() + RETRY_MS;
      set({ status: 'reconnecting' });
    } finally {
      this.busy = false;
    }
  }

  /** Stops everything on this phone. The server is told by leave(); without it, the silence ends the presence. */
  end(problem: PresenceProblem | null) {
    if (this.ended) return;
    this.ended = true;
    this.firstPoint?.(null);
    clearInterval(this.timer);
    this.alerts.abort();
    this.release();
    localStore.remove(MARK);
    if (current === this) current = null;
    set({ ...OFFLINE, problem });
  }

  async leave(problem: PresenceProblem | null, withdrawConsent = false) {
    this.end(problem);
    await goOffline(withdrawConsent);
  }

  private release() {
    this.unwatchAccount?.();
    if (this.watch) void gps.removeWatcher({ id: this.watch }).catch(() => undefined);
    this.watch = undefined;
  }
}

/** The tap on "Ficar online". `consent` is true only right after the driver read and accepted the text. */
export async function startPresence(userId: string, consent: boolean): Promise<void> {
  if (current || !Capacitor.isNativePlatform()) return;
  current = new Session(userId);
  await current.start(consent);
}

export async function stopPresence(withdrawConsent = false): Promise<void> {
  try {
    if (current) await current.leave(null, withdrawConsent);
    else await goOffline(withdrawConsent);
  } catch {
    if (!current) set({ problem: 'saidaSemRede' });
  }
}

/** The system closed the app while this phone was online and the driver opened it again: continue without a new tap. */
export function resumePresence(userId: string): void {
  if (!current && localStore.get(MARK) === userId) void startPresence(userId, false);
}
