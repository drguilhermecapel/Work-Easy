import { openExternalLink, parseExternalUrl } from './external';

// Hands a trip to another ride app (Uber, 99, inDrive). Nothing is read from those companies: the
// link only carries the two points the passenger chose, and the passenger continues in that app.
//
// - Uber: the documented universal link https://m.uber.com/looking with pickup and drop[0] as JSON.
// - 99: the taxis99://call link. Its format has no current official documentation and was not
//   exercised on a device: it is a best effort, always paired with the https address of the 99
//   site. It is the only custom scheme this app opens, and only through this module.
// - inDrive: no prefilled link exists. Its site opens and the person types the destination there.
//
// No client id, product id or any other identifier of this app goes in a link.

export type RideAppCode = 'uber' | '99' | 'indrive';
export interface RidePoint {
  latitude: number;
  longitude: number;
  label: string;
}
export interface RideAppLink {
  readonly code: RideAppCode;
  readonly href: string;
  /** An https address to offer when `href` is a custom scheme that may open nothing. */
  readonly fallbackHref?: string;
}

export const RIDE_APP_CODES: readonly RideAppCode[] = ['uber', '99', 'indrive'];
export const RIDE_APP_LABEL_MAX = 120;
/** The one custom scheme allowed, with its host and the start of its query. */
export const RIDE_APP_SCHEME_PREFIX = 'taxis99://call?';
const UBER_BASE = 'https://m.uber.com/looking';
const NINETY_NINE_SITE = 'https://99app.com/';
const INDRIVE_SITE = 'https://indrive.com/';

// Links this module built. openRideApp opens nothing else, so a link assembled elsewhere, or a
// copy with another address, is refused whatever its text.
const issued = new WeakSet<RideAppLink>();

const coordinate = (value: unknown, limit: number): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) return null;
  // Six decimals are about 11 cm, and they keep the number out of the exponent notation
  return Number(value.toFixed(6));
};

/** The label without control characters, with single spaces, trimmed and capped; '' when nothing is left. */
const cleanLabel = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const text = value
    // eslint-disable-next-line no-control-regex -- removing control characters is the purpose
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(text).slice(0, RIDE_APP_LABEL_MAX).join('').trim();
};

const cleanPoint = (point: RidePoint | null | undefined): RidePoint | null => {
  if (!point || typeof point !== 'object') return null;
  const latitude = coordinate(point.latitude, 90);
  const longitude = coordinate(point.longitude, 180);
  const label = cleanLabel(point.label);
  if (latitude === null || longitude === null || !label) return null;
  return { latitude, longitude, label };
};

const uberPoint = ({ latitude, longitude, label }: RidePoint) =>
  encodeURIComponent(JSON.stringify({ latitude, longitude, addressLine1: label }));

const issue = (link: RideAppLink): RideAppLink => {
  issued.add(Object.freeze(link));
  return link;
};

/**
 * The link that opens `code` with the trip, or null when the app is unknown or a point is not
 * valid: a link is never built from data that did not pass the checks. inDrive takes no points.
 */
export const buildRideAppLink = (
  code: RideAppCode,
  origin: RidePoint | null | undefined,
  destination: RidePoint | null | undefined,
): RideAppLink | null => {
  if (code === 'indrive') return issue({ code, href: INDRIVE_SITE });
  if (code !== 'uber' && code !== '99') return null;
  const from = cleanPoint(origin);
  const to = cleanPoint(destination);
  if (!from || !to) return null;
  if (code === 'uber') return issue({ code, href: `${UBER_BASE}?pickup=${uberPoint(from)}&drop[0]=${uberPoint(to)}` });
  const query = new URLSearchParams({
    pickup_latitude: String(from.latitude),
    pickup_longitude: String(from.longitude),
    pickup_title: from.label,
    dropoff_latitude: String(to.latitude),
    dropoff_longitude: String(to.longitude),
    dropoff_title: to.label,
  });
  return issue({ code, href: RIDE_APP_SCHEME_PREFIX + query.toString(), fallbackHref: NINETY_NINE_SITE });
};

/**
 * Whether a link to another app's own scheme can open something here: only on a phone or tablet
 * (the website or the Android/iOS app). The desktop app (Tauri) and a desktop browser have no
 * ride app to hand the link to, so they get the https address instead.
 */
export const rideAppSchemeWorks = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const { protocol, hostname } = window.location;
  if ('__TAURI_INTERNALS__' in window || protocol === 'tauri:' || hostname === 'tauri.localhost') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
};

/** What the action of `code` does here: the trip arrives filled in, or only the app or its site opens. */
export const rideAppPrefills = (code: RideAppCode): boolean =>
  code === 'uber' || (code === '99' && rideAppSchemeWorks());

/**
 * A blank tab kept for a web link that is only known after an answer of the server. Browsers open
 * a new window only inside the click that asked for it (Safari at once, the others after a few
 * seconds), so the component calls this in the click, before anything is awaited, and hands the
 * tab to openRideApp. Null where no tab is needed (the 99 scheme on a phone navigates this
 * window) or the browser gave none: the page then shows the link for the person to open.
 */
export const reserveRideAppTab = (code: RideAppCode): Window | null => {
  if (typeof window === 'undefined' || (code === '99' && rideAppSchemeWorks())) return null;
  try {
    const tab = window.open('', '_blank');
    // The page that will be loaded there must not reach this one
    if (tab) tab.opener = null;
    return tab;
  } catch {
    return null;
  }
};

/** Sends a kept tab to a web address through a noreferrer link of its own, so this app's address is not sent along. */
const sendTab = (tab: Window, raw: string | undefined): boolean => {
  const url = parseExternalUrl(raw);
  try {
    if (url?.protocol !== 'https:' || tab.closed) throw new Error('refused');
    const anchor = tab.document.createElement('a');
    anchor.rel = 'noopener noreferrer';
    anchor.href = url.href;
    tab.document.body.appendChild(anchor);
    anchor.click();
    return true;
  } catch {
    try {
      tab.close();
    } catch {
      // The tab is already gone
    }
    return false;
  }
};

/**
 * Opens a link built by buildRideAppLink and says what was opened: 'app' (the link itself),
 * 'fallback' (its https address, where the custom scheme cannot work) or false (refused, or no
 * window). Web links go to `tab` when one was kept by reserveRideAppTab; without it they go through
 * openExternalLink and its allow-list, which only works inside a click. The 99 scheme is the
 * single exception to the allow-list, checked by its exact prefix.
 */
export const openRideApp = (link: RideAppLink | null | undefined, tab?: Window | null): 'app' | 'fallback' | false => {
  const web = (href: string | undefined) => (tab ? sendTab(tab, href) : openExternalLink(href));
  if (!link || !issued.has(link) || typeof window === 'undefined') {
    tab?.close();
    return false;
  }
  if (parseExternalUrl(link.href)?.protocol === 'https:') return web(link.href) ? 'app' : false;
  if (!link.href.startsWith(RIDE_APP_SCHEME_PREFIX) || link.code !== '99') {
    tab?.close();
    return false;
  }
  if (!rideAppSchemeWorks()) return web(link.fallbackHref) ? 'fallback' : false;
  tab?.close();
  try {
    window.location.href = link.href;
    return 'app';
  } catch {
    // A browser may reject the custom scheme after the server wait. The page can offer
    // this same issued link again from a fresh click, without recording another choice.
    return false;
  }
};
