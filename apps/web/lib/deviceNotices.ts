import { localStore } from '../platform/storage';

// The mark that this browser receives the notices of an account (plan FD-10). It ships with the first screen, so the
// code that talks to the browser (platform/notifications.ts) only loads where there is a mark.

const KEY = 'we-avisos';

export interface DeviceMark {
  user: string;
  /** When the server last heard of this device (ms). */
  at: number;
}

export const deviceMark = (): DeviceMark | null => localStore.getJson<DeviceMark>(KEY);
export const setDeviceMark = (user: string): boolean => localStore.setJson(KEY, { user, at: Date.now() });
export const clearDeviceMark = (): boolean => localStore.remove(KEY);

/** Runs a step of platform/notifications.ts where there is a mark; never fails and never holds the caller for long. */
export const withDevice = async (step: 'refreshPush' | 'disablePush' | 'dropPush', userId = ''): Promise<void> => {
  if (!deviceMark()) return;
  await Promise.race([
    import('../platform/notifications').then(device => device[step](userId)).catch(() => undefined),
    new Promise(resolve => setTimeout(resolve, 2500)),
  ]);
};
