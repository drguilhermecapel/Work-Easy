// Plan DM-04: the driver navigates in the app of their choice. The link carries only the point, never who is in the car.

import { Capacitor } from '@capacitor/core';
import { openExternalLink } from './external';
import { localStore } from './storage';

export type NavApp = 'waze' | 'google' | 'apple';
interface Point { lat: number; lng: number }

const CHOICE = 'workeasy:nav-app';

export const navLinks = ({ lat, lng }: Point): Record<NavApp, string> => {
  const at = encodeURIComponent(`${lat},${lng}`);
  return {
    waze: `https://waze.com/ul?ll=${at}&navigate=yes`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${at}&travelmode=driving`,
    apple: `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=d`,
  };
};

/** Apple Mapas opens only on Apple devices. */
export const navApps = (): NavApp[] =>
  Capacitor.getPlatform() === 'ios' || /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? ['waze', 'google', 'apple'] : ['waze', 'google'];

export const rememberedNav = (): NavApp | null => {
  const app = localStore.get(CHOICE) as NavApp | null;
  return app && navApps().includes(app) ? app : null;
};

/** Opens the point in that app and remembers it for the next one. */
export const openNav = (app: NavApp, point: Point): boolean => {
  localStore.set(CHOICE, app);
  return openExternalLink(navLinks(point)[app]);
};
