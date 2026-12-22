// Notices on this device through the browser (Web Push, plan FD-10). Loaded only when needed: by the card that offers
// them, by the account screen and, on a device that already receives them, when the app opens and on sign-out
// (lib/deviceNotices.ts). The permission is asked only by enablePush, inside the tap of the person.
//
// The store apps answer "unsupported" here: their registration needs the Firebase project of DM-02, and asking for a
// token without it closes the Android app. The database and the sender already take their devices.

import { clearDeviceMark, deviceMark, setDeviceMark } from '../lib/deviceNotices';
import { loadPublicSettings } from '../config/features';
import { registerDevice } from '../services/devices';
import { needsInstallForPush } from './install';

/**
 * off: the platform has it switched off; unsupported: this browser cannot; install: an iPhone where the site is not on
 * the home screen yet; ask: may be turned on; blocked: the person refused in the browser; on: receiving.
 */
export type PushState = 'off' | 'unsupported' | 'install' | 'ask' | 'blocked' | 'on';

const native = () =>
  Boolean((globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** The worker of the site. Without one (development, a blocked storage) `ready` never answers. */
const worker = (): Promise<ServiceWorkerRegistration> =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('no_service_worker')), 10_000)),
  ]);

const current = async (): Promise<PushSubscription | null> =>
  (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null;

const keyBytes = (key: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));

const sameKey = (subscription: PushSubscription, key: Uint8Array): boolean => {
  const used = subscription.options?.applicationServerKey;
  return !used || String(new Uint8Array(used)) === String(key);
};

export const pushState = async (userId: string): Promise<PushState> => {
  const { devicePushEnabled, webPushPublicKey } = await loadPublicSettings();
  if (!devicePushEnabled || !webPushPublicKey) return 'off';
  if (native()) return 'unsupported';
  if (needsInstallForPush()) return 'install';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  // The mark names the account: on a shared browser, the notices of someone else do not count as this person's
  return Notification.permission === 'granted' && deviceMark()?.user === userId && (await current()) ? 'on' : 'ask';
};

const subscribe = async (userId: string): Promise<void> => {
  const key = keyBytes((await loadPublicSettings()).webPushPublicKey);
  const { pushManager } = await worker();
  let subscription = await pushManager.getSubscription();
  // The key pair of the site changed: an address made with the old one no longer receives
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await registerDevice(subscription, true);
  setDeviceMark(userId);
};

/** Turns the notices on. Call it straight from the tap: browsers only show the question then. */
export const enablePush = async (userId: string): Promise<PushState> => {
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') return answer === 'denied' ? 'blocked' : 'ask';
  await subscribe(userId);
  return 'on';
};

/** The browser forgets its address; the push service then refuses it and the server deletes it on the next notice. */
export const dropPush = async (): Promise<void> => {
  clearDeviceMark();
  if (supported()) await (await current())?.unsubscribe();
};

/** Turns off here and on the server. Used by the account screen and before signing out. */
export const disablePush = async (): Promise<void> => {
  const subscription = supported() ? await current() : null;
  try {
    if (subscription) await registerDevice(subscription, false);
  } finally {
    await dropPush();
  }
};

const DAY_MS = 24 * 60 * 60_000;

/** At most once a day when the app opens: says the device is still in use and repairs an address the browser changed. */
export const refreshPush = async (userId: string): Promise<void> => {
  const mark = deviceMark();
  if (!mark) return;
  // Another person signed in on this browser: the notices of the previous one stop
  if (mark.user !== userId) return dropPush();
  if (Date.now() - mark.at < DAY_MS || !(await loadPublicSettings()).devicePushEnabled) return;
  if (!supported() || Notification.permission !== 'granted') return void clearDeviceMark();
  await subscribe(userId);
};
