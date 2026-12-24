import { Capacitor, CapacitorHttp, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import { PushNotifications } from '@capacitor/push-notifications';
import { db } from '../services/client';
import { createDriverChannels } from './driverPush';

export const gps = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

/** One call of the database by the native layer: with the screen locked the page's own requests are held back. */
export function nativeRpc(name: string, token: string, data: Record<string, unknown>) {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
  return CapacitorHttp.post({
    url: `${url}/rest/v1/rpc/${name}`,
    disableRedirects: true,
    headers: {
      apikey: (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim(),
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    data,
    connectTimeout: 5000,
    readTimeout: 5000,
  });
}

/**
 * Asking Android for the address of the device without the Firebase project inside the package closes the app, so only a
 * package built with it (android/app/google-services.json) says so here. The iPhone does not have that failure.
 */
export const canRegisterDevice = () =>
  Capacitor.getPlatform() === 'ios' || import.meta.env.VITE_NATIVE_PUSH === '1';

export async function startRideLocation(
  legId: string,
  signal: AbortSignal,
  onStatus: (text: string) => void,
) {
  if (!Capacitor.isNativePlatform())
    throw new Error('Use o aplicativo Android ou iOS para compartilhar a posição.');
  const client = db();
  const permission = await client.rpc('ride_can_transmit', { p_leg: legId });
  if (permission.error || !permission.data)
    throw new Error('Este trecho ainda não está habilitado para localização.');
  if (signal.aborted) return;
  // The foreground-service notification must be visible even if the driver
  // does not subscribe to offer alerts.
  if (
    Capacitor.getPlatform() === 'android' &&
    (await PushNotifications.requestPermissions()).receive !== 'granted'
  )
    throw new Error('Permita a notificação que indica quando a localização está ativa.');
  if (signal.aborted) return;
  let watch: string | undefined;
  let ended = false;
  let busy = false;
  let lastSent = 0;
  function stop() {
    ended = true;
    if (watch)
      void gps
        .removeWatcher({ id: watch })
        .catch(() => onStatus('Confira a permissão de localização no sistema.'));
    signal.removeEventListener('abort', stop);
  }
  signal.addEventListener('abort', stop, { once: true });
  try {
    watch = await gps.addWatcher(
      {
        backgroundTitle: 'WorkEasy · trecho em andamento',
        backgroundMessage: 'A posição está sendo compartilhada. Abra o trecho para interromper.',
        requestPermissions: true,
        stale: false,
        distanceFilter: 25,
      },
      async (point, error) => {
        if (ended || signal.aborted) return;
        if (error) {
          onStatus('Localização indisponível. Confira a permissão no sistema.');
          stop();
          return;
        }
        if (!point?.time || point.simulated || point.accuracy > 200 || busy || point.time < lastSent + 4000)
          return;
        busy = true;
        try {
          const session = (await client.auth.getSession()).data.session;
          if (!session || ended) {
            stop();
            return;
          }
          const response = await nativeRpc('ride_send_position', session.access_token, {
            p_leg: legId,
            p_at: new Date(point.time).toISOString(),
            p_lat: point.latitude,
            p_lng: point.longitude,
            p_accuracy: point.accuracy,
          });
          if (ended) return;
          if (
            response.status === 401 ||
            response.status === 403 ||
            response.data?.message === 'transmission_ended'
          ) {
            onStatus('Compartilhamento encerrado pelo servidor.');
            stop();
            return;
          }
          if (response.status !== 200 || response.data !== true) throw new Error('position_unsent');
          lastSent = point.time;
          onStatus('Compartilhamento ativo.');
        } catch {
          if (!ended) onStatus('Sem confirmação da posição. Tentaremos na próxima atualização.');
        } finally {
          busy = false;
        }
      },
    );
    if (signal.aborted || ended) stop();
  } catch (error) {
    stop();
    throw error;
  }
}

// The backend keeps one token per driver and platform. A new opt-in can reuse the
// same token, so its registration must follow any revocation from the previous one.
let deviceUpdate = Promise.resolve();
function queueDeviceUpdate(update: () => Promise<void>) {
  const next = deviceUpdate.then(update);
  deviceUpdate = next.catch(() => undefined);
  return next;
}

export async function enableRideAlerts(
  signal: AbortSignal,
  onStatus: (text: string) => void,
  onRegistrationFailure?: () => void,
) {
  const transport = Capacitor.getPlatform();
  if (transport !== 'android' && transport !== 'ios')
    throw new Error('Os alertas precisam do aplicativo móvel.');
  if (!canRegisterDevice()) throw new Error('Os alertas ainda não estão disponíveis nesta versão do aplicativo.');
  const client = db();
  const ready = await client.rpc('ride_push_ready');
  if (ready.error || !ready.data) throw new Error('Alertas ainda indisponíveis neste turno.');
  if (signal.aborted) return;
  if ((await PushNotifications.requestPermissions()).receive !== 'granted')
    throw new Error('Autorize as notificações nas configurações do aparelho.');
  if (signal.aborted) return;
  const handles: PluginListenerHandle[] = [];
  const submittedTokens = new Set<string>();
  let stopped = false;
  let registrationRequested = false;
  function remove(handle: PluginListenerHandle) {
    void handle.remove().catch(() => undefined);
  }
  function keep(handle: PluginListenerHandle) {
    if (stopped) remove(handle);
    else handles.push(handle);
    return !stopped;
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    signal.removeEventListener('abort', stop);
    handles.forEach(remove);
    void queueDeviceUpdate(async () => {
      // A registration may have reached the server even if its response was lost.
      for (const token of submittedTokens) {
        await client.rpc('ride_device', { p_transport: transport, p_token: token, p_enable: false })
          .then(() => undefined, () => undefined);
      }
    });
  }
  signal.addEventListener('abort', stop, { once: true });
  try {
    const registration = await PushNotifications.addListener('registration', ({ value }) => {
      // Android can replay an event from the previous attempt while attaching a listener.
      if (!registrationRequested || stopped) return;
      return queueDeviceUpdate(async () => {
        if (stopped) return;
        submittedTokens.add(value);
        try {
          const { error } = await client.rpc('ride_device', { p_transport: transport, p_token: value, p_enable: true });
          if (error) throw error;
          submittedTokens.clear();
          submittedTokens.add(value);
          if (!stopped) onStatus('Alertas ativos neste aparelho durante o turno.');
        } catch {
          if (!stopped) onStatus('Não foi possível registrar o aparelho.');
        }
      });
    });
    if (!keep(registration)) return;
    const registrationError = await PushNotifications.addListener('registrationError', () => {
      if (stopped || !registrationRequested) return;
      stop();
      onStatus('Falha ao registrar o aparelho para alertas.');
      onRegistrationFailure?.();
    });
    if (!keep(registrationError)) return;
    // Before the address exists: a notice whose channel is missing arrives without its sound
    if (transport === 'android') await createDriverChannels().catch(() => undefined);
    registrationRequested = true;
    await PushNotifications.register();
  } catch (error) {
    stop();
    throw error;
  }
}
