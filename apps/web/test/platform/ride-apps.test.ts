import { afterEach, describe, expect, it, vi } from 'vitest';
import { openExternalLink, parseExternalUrl } from '../../platform/external';
import {
  buildRideAppLink,
  openRideApp,
  reserveRideAppTab,
  rideAppPrefills,
  rideAppSchemeWorks,
  RIDE_APP_LABEL_MAX,
  type RideAppCode,
  type RideAppLink,
  type RidePoint,
} from '../../platform/rideApps';

// Links that hand a trip to another ride app. The strings are exact on purpose: a change in the
// format of a link is a change the review must see.

const origin: RidePoint = { latitude: -23.618, longitude: -46.639, label: 'Praça de Ensaio' };
const destination: RidePoint = { latitude: -23.646, longitude: -46.641, label: 'Mercado de Ensaio' };
const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';

const realLocation = window.location;
/** jsdom does not navigate: the href setter is replaced to observe what would be opened. */
function watchLocation(over: Partial<Location> = {}) {
  const assigned = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { protocol: 'https:', hostname: 'workeasy.example', ...over, set href(value: string) { assigned(value); } },
  });
  return assigned;
}
/** A blank tab as window.open('') answers it; `went` records the link clicked inside it. */
function blankTab() {
  const page = document.implementation.createHTMLDocument('');
  const went = vi.fn();
  page.addEventListener('click', (event) => {
    const link = event.target as HTMLAnchorElement;
    went(link.href, link.rel);
    event.preventDefault();
  });
  const tab = { document: page, opener: window as unknown, closed: false, close: vi.fn() };
  return { tab: tab as unknown as Window & { close: ReturnType<typeof vi.fn> }, went };
}
const agent = (value: string) => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(value);

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('platform/rideApps: the link of each app', () => {
  it('Uber: the universal link with pickup and drop[0] as encoded JSON, and no client id', () => {
    const link = buildRideAppLink('uber', origin, destination);
    expect(link).toEqual({
      code: 'uber',
      href:
        'https://m.uber.com/looking' +
        '?pickup=%7B%22latitude%22%3A-23.618%2C%22longitude%22%3A-46.639%2C%22addressLine1%22%3A%22Pra%C3%A7a%20de%20Ensaio%22%7D' +
        '&drop[0]=%7B%22latitude%22%3A-23.646%2C%22longitude%22%3A-46.641%2C%22addressLine1%22%3A%22Mercado%20de%20Ensaio%22%7D',
    });
    expect(link?.href).not.toMatch(/client_id/);
    // It passes the general allow-list untouched, and reads back as the two points
    const url = parseExternalUrl(link?.href);
    expect(url?.href).toBe(link?.href);
    expect(JSON.parse(url!.searchParams.get('pickup')!)).toEqual({ latitude: -23.618, longitude: -46.639, addressLine1: 'Praça de Ensaio' });
    expect(JSON.parse(url!.searchParams.get('drop[0]')!)).toEqual({ latitude: -23.646, longitude: -46.641, addressLine1: 'Mercado de Ensaio' });
  });

  it('99: the taxis99 link with the six fields, no client or product id, and the site as the fallback', () => {
    const link = buildRideAppLink('99', origin, destination);
    expect(link).toEqual({
      code: '99',
      href:
        'taxis99://call?pickup_latitude=-23.618&pickup_longitude=-46.639&pickup_title=Pra%C3%A7a+de+Ensaio' +
        '&dropoff_latitude=-23.646&dropoff_longitude=-46.641&dropoff_title=Mercado+de+Ensaio',
      fallbackHref: 'https://99app.com/',
    });
    expect(link?.href).not.toMatch(/client_id|product_id/);
  });

  it('inDrive: only its site, with no point in the address', () => {
    expect(buildRideAppLink('indrive', origin, destination)).toEqual({ code: 'indrive', href: 'https://indrive.com/' });
    expect(buildRideAppLink('indrive', null, null)).toEqual({ code: 'indrive', href: 'https://indrive.com/' });
  });

  it('encodes accents, &, #, quotes and spaces of a label so they stay inside their field', () => {
    const tricky: RidePoint = { latitude: -23.5, longitude: -46.6, label: 'Av. São João & Cia #12 "fundos"?x=1' };
    const uber = new URL(buildRideAppLink('uber', tricky, destination)!.href);
    expect([...uber.searchParams.keys()]).toEqual(['pickup', 'drop[0]']);
    expect(uber.hash).toBe('');
    expect(JSON.parse(uber.searchParams.get('pickup')!).addressLine1).toBe('Av. São João & Cia #12 "fundos"?x=1');
    const ninety = buildRideAppLink('99', tricky, destination)!.href;
    expect(ninety).toContain('pickup_title=Av.+S%C3%A3o+Jo%C3%A3o+%26+Cia+%2312+%22fundos%22%3Fx%3D1&dropoff_latitude=');
    const query = new URLSearchParams(ninety.slice('taxis99://call?'.length));
    expect([...query.keys()]).toEqual(['pickup_latitude', 'pickup_longitude', 'pickup_title', 'dropoff_latitude', 'dropoff_longitude', 'dropoff_title']);
    expect(query.get('pickup_title')).toBe('Av. São João & Cia #12 "fundos"?x=1');
  });

  it('cleans a label: control characters out, single spaces, trimmed and capped', () => {
    const label = '  Rua\u0000 de\tEnsaio\r\n  10\u009f  ';
    const link = new URL(buildRideAppLink('uber', { ...origin, label }, destination)!.href);
    expect(JSON.parse(link.searchParams.get('pickup')!).addressLine1).toBe('Rua de Ensaio 10');
    const long = new URL(buildRideAppLink('uber', { ...origin, label: 'ã'.repeat(300) }, destination)!.href);
    expect(JSON.parse(long.searchParams.get('pickup')!).addressLine1).toBe('ã'.repeat(RIDE_APP_LABEL_MAX));
  });

  it('keeps six decimals and never writes a coordinate in exponent notation', () => {
    const link = buildRideAppLink('99', { latitude: 0.00000001, longitude: -46.63912345678, label: 'A' }, destination)!;
    expect(link.href).toContain('pickup_latitude=0&pickup_longitude=-46.639123&');
  });

  it('refuses coordinates that are not finite numbers inside the range, and a missing or empty label', () => {
    const bad: unknown[] = [
      { ...origin, latitude: 90.0001 },
      { ...origin, latitude: -91 },
      { ...origin, longitude: 180.5 },
      { ...origin, longitude: -181 },
      { ...origin, latitude: NaN },
      { ...origin, longitude: Infinity },
      { ...origin, latitude: '-23.618' },
      { ...origin, latitude: null },
      { ...origin, label: '   ' },
      { ...origin, label: '\u0000\u0007' },
      { ...origin, label: 12 },
      { latitude: -23.618, longitude: -46.639 },
      null,
      undefined,
      'taxis99://call?x=1',
    ];
    for (const point of bad) {
      for (const code of ['uber', '99'] as RideAppCode[]) {
        expect(buildRideAppLink(code, point as RidePoint, destination), JSON.stringify(point)).toBeNull();
        expect(buildRideAppLink(code, origin, point as RidePoint), JSON.stringify(point)).toBeNull();
      }
    }
    expect(buildRideAppLink('uber', { latitude: 90, longitude: -180, label: 'Limite' }, destination)).not.toBeNull();
  });

  it('refuses an app it does not know', () => {
    for (const code of ['cabify', 'UBER', '', 'javascript:alert(1)']) expect(buildRideAppLink(code as RideAppCode, origin, destination)).toBeNull();
  });
});

describe('platform/rideApps: the scheme allow-list', () => {
  it('leaves the general refusal of custom schemes as it was, taxis99 included', () => {
    for (const raw of ['taxis99://call?pickup_latitude=1', 'uber://?action=setPickup', 'indrive://ride', 'intent://call#Intent;scheme=taxis99;end', 'javascript:alert(1)']) {
      expect(parseExternalUrl(raw), raw).toBeNull();
      expect(openExternalLink(raw), raw).toBe(false);
    }
  });

  it('opens the 99 scheme on a phone, by navigation and without a new window', () => {
    agent(PHONE);
    const assigned = watchLocation();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const link = buildRideAppLink('99', origin, destination)!;
    expect(rideAppSchemeWorks()).toBe(true);
    expect(rideAppPrefills('99')).toBe(true);
    expect(openRideApp(link)).toBe('app');
    expect(assigned).toHaveBeenCalledWith(link.href);
    expect(assigned.mock.calls[0][0]).toMatch(/^taxis99:\/\/call\?/);
    expect(open).not.toHaveBeenCalled();
  });

  it('offers only the https fallback on a desktop browser and in the desktop app (Tauri)', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const shells: [string, Partial<Location>, boolean][] = [
      [DESKTOP, {}, false],
      [PHONE, { protocol: 'tauri:', hostname: 'localhost' }, false],
      [PHONE, { protocol: 'http:', hostname: 'tauri.localhost' }, false],
      [PHONE, {}, true],
    ];
    for (const [userAgent, location, internals] of shells) {
      agent(userAgent);
      const assigned = watchLocation(location);
      if (internals) Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
      open.mockClear();
      expect(rideAppSchemeWorks()).toBe(false);
      expect(rideAppPrefills('99')).toBe(false);
      expect(rideAppPrefills('uber')).toBe(true);
      expect(rideAppPrefills('indrive')).toBe(false);
      expect(openRideApp(buildRideAppLink('99', origin, destination))).toBe('fallback');
      expect(open).toHaveBeenCalledWith('https://99app.com/', '_blank', 'noopener,noreferrer');
      expect(assigned).not.toHaveBeenCalled();
    }
  });

  it('returns false when the browser blocks the 99 scheme and can retry the same issued link', () => {
    agent(PHONE);
    const assigned = watchLocation();
    assigned.mockImplementationOnce(() => { throw new DOMException('Blocked', 'SecurityError'); });
    const link = buildRideAppLink('99', origin, destination)!;
    expect(openRideApp(link)).toBe(false);
    expect(openRideApp(link)).toBe('app');
    expect(assigned.mock.calls).toEqual([[link.href], [link.href]]);
  });

  it('opens the Uber link and the inDrive site as web links, with noopener and noreferrer', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const uber = buildRideAppLink('uber', origin, destination)!;
    expect(openRideApp(uber)).toBe('app');
    expect(open).toHaveBeenLastCalledWith(uber.href, '_blank', 'noopener,noreferrer');
    expect(openRideApp(buildRideAppLink('indrive', null, null))).toBe('app');
    expect(open).toHaveBeenLastCalledWith('https://indrive.com/', '_blank', 'noopener,noreferrer');
  });

  it('keeps a blank tab inside the click, cut from this page, and none where the 99 scheme navigates this window', () => {
    const tab = blankTab();
    const open = vi.spyOn(window, 'open').mockImplementation(() => tab.tab);
    for (const code of ['uber', 'indrive', '99'] as RideAppCode[]) {
      tab.tab.opener = window;
      expect(reserveRideAppTab(code)).toBe(tab.tab);
      expect(open).toHaveBeenLastCalledWith('', '_blank');
      expect(tab.tab.opener).toBeNull();
    }
    open.mockClear();
    agent(PHONE);
    watchLocation();
    expect(reserveRideAppTab('99')).toBeNull();
    expect(open).not.toHaveBeenCalled();
    expect(reserveRideAppTab('uber')).toBe(tab.tab);
    // A browser that refuses the window, by answering null or by throwing
    open.mockImplementation(() => null);
    expect(reserveRideAppTab('uber')).toBeNull();
    open.mockImplementation(() => { throw new Error('blocked'); });
    expect(reserveRideAppTab('uber')).toBeNull();
  });

  it('sends a kept tab to the web link through a noreferrer link of its own, and opens no other window', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const uber = buildRideAppLink('uber', origin, destination)!;
    let tab = blankTab();
    expect(openRideApp(uber, tab.tab)).toBe('app');
    expect(tab.went.mock.calls).toEqual([[uber.href, 'noopener noreferrer']]);
    tab = blankTab();
    expect(openRideApp(buildRideAppLink('indrive', null, null), tab.tab)).toBe('app');
    expect(tab.went.mock.calls).toEqual([['https://indrive.com/', 'noopener noreferrer']]);
    // 99 on a desktop: the kept tab gets the site
    agent(DESKTOP);
    tab = blankTab();
    expect(openRideApp(buildRideAppLink('99', origin, destination), tab.tab)).toBe('fallback');
    expect(tab.went.mock.calls).toEqual([['https://99app.com/', 'noopener noreferrer']]);
    expect(tab.tab.close).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('closes the kept tab when it cannot be used: a tab the person closed, a refused link, the 99 scheme', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const uber = buildRideAppLink('uber', origin, destination)!;
    let tab = blankTab();
    (tab.tab as { closed: boolean }).closed = true;
    expect(openRideApp(uber, tab.tab)).toBe(false);
    expect(tab.went).not.toHaveBeenCalled();
    tab = blankTab();
    expect(openRideApp({ ...uber }, tab.tab)).toBe(false);
    expect(tab.tab.close).toHaveBeenCalledTimes(1);
    expect(tab.went).not.toHaveBeenCalled();
    tab = blankTab();
    expect(openRideApp(null, tab.tab)).toBe(false);
    expect(tab.tab.close).toHaveBeenCalledTimes(1);
    agent(PHONE);
    const assigned = watchLocation();
    tab = blankTab();
    const ninety = buildRideAppLink('99', origin, destination)!;
    expect(openRideApp(ninety, tab.tab)).toBe('app');
    expect(assigned).toHaveBeenCalledWith(ninety.href);
    expect(tab.tab.close).toHaveBeenCalledTimes(1);
    expect(tab.went).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('refuses anything buildRideAppLink did not produce, whatever its address', () => {
    agent(PHONE);
    const assigned = watchLocation();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const built = buildRideAppLink('99', origin, destination)!;
    const forged: unknown[] = [
      { ...built },
      { code: '99', href: built.href, fallbackHref: built.fallbackHref },
      { code: '99', href: 'taxis99://call?pickup_latitude=1' },
      { code: 'uber', href: 'https://m.uber.com/looking' },
      { code: '99', href: 'uber://?action=setPickup' },
      { code: '99', href: 'taxis99://pay?to=1' },
      { code: '99', href: 'javascript:alert(1)' },
      { code: '99', href: 'intent://call#Intent;scheme=taxis99;end' },
      built.href,
      null,
      undefined,
    ];
    for (const link of forged) expect(openRideApp(link as RideAppLink), JSON.stringify(link)).toBe(false);
    expect(assigned).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('a built link cannot be changed into another address afterwards', () => {
    const link = buildRideAppLink('99', origin, destination)!;
    expect(Object.isFrozen(link)).toBe(true);
    expect(() => { (link as { href: string }).href = 'uber://x'; }).toThrow(TypeError);
  });
});
