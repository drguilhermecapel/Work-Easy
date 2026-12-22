// Plan DM-05: the notices of the driver on the phone. An offer, a cancellation or a change of a ride arrives with its
// kind and the code of the ride, and nothing else (supabase/functions/ride-alerts/providers.ts): the screen reads the rest.
//
// Loaded by native.ts when the app opens, so that the tap that opened a closed app is heard, and by driverPresence.ts.

import { PushNotifications } from '@capacitor/push-notifications';
import { online as copy } from '../copy/corrida/online';
import { presenceState, setPresence } from './presenceStore';

const LEG = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DRIVER_SCREEN = /^#\/(corridas\/)?motorista(\?|$)/;

/** The address in the app of a notice, or null when it is not one of the driver's. Built here: a notice never names one. */
const routeOf = (data: unknown): string | null => {
  const { kind, leg } = (data ?? {}) as { kind?: unknown; leg?: unknown };
  if (typeof leg !== 'string' || !LEG.test(leg)) return null;
  if (kind === 'offer') return '/motorista?oferta=' + leg;
  return kind === 'cancelled' || kind === 'change' ? '/motorista?corrida=' + leg : null;
};

/** The native build uses hash addresses. On the driver's screen there is nowhere to go: it reads its panel again. */
export const showDriverScreen = (route = '/motorista') => {
  if (!DRIVER_SCREEN.test(window.location.hash)) window.location.hash = route;
};
const readAgain = () => setPresence({ pushed: presenceState().pushed + 1 });

export async function listenDriverPush(): Promise<void> {
  // With the app open the system shows nothing: the screen comes forward by itself
  await PushNotifications.addListener('pushNotificationReceived', ({ data }) => {
    const route = routeOf(data);
    if (!route) return;
    // The mark of the offer in the address is only for who tapped the notice
    showDriverScreen(route.includes('?oferta=') ? undefined : route);
    readAgain();
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const route = routeOf(notification.data);
    if (!route) return;
    window.location.hash = route;
    readAgain();
  });
}

/** Android: the sound and the vibration belong to the channel, and the driver may change them in the system. */
export async function createDriverChannels(): Promise<void> {
  const common = { importance: 5, visibility: 1, vibration: true } as const;
  await PushNotifications.createChannel({ id: 'ofertas', name: copy.canais.ofertas, sound: 'oferta.wav', ...common });
  await PushNotifications.createChannel({ id: 'avisos-corrida', name: copy.canais.avisos, ...common });
}
