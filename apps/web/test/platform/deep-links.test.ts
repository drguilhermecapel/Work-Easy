import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routeFromAppUrl } from '../../platform/deepLinks';

const SITE = 'https://workeasy.example';

describe('routeFromAppUrl', () => {
  it('preserves a trusted-trip fragment only on its own route', () => {
    const token='a'.repeat(64);
    expect(routeFromAppUrl(SITE+'/corridas/convite#convite='+token,SITE)).toBe('/corridas/convite#convite='+token);
    expect(routeFromAppUrl(SITE+'/pedidos#convite='+token,SITE)).toBe('/pedidos');
  });
  it('preserves the ride invite and the adhesion invite fragments on the invite route only', () => {
    const token = 'b'.repeat(64);
    for (const kind of ['viagem', 'adesao', 'acompanhar']) {
      expect(routeFromAppUrl(`${SITE}/corridas/convite#${kind}=${token}`, SITE)).toBe(`/corridas/convite#${kind}=${token}`);
      expect(routeFromAppUrl(`${SITE}/corridas#${kind}=${token}`, SITE)).toBe('/corridas');
      expect(routeFromAppUrl(`${SITE}/corridas/grupos#${kind}=${token}`, SITE)).toBe('/corridas/grupos');
    }
    // An older companion link carried a marker in the query; it still lands on the same view
    expect(routeFromAppUrl(`${SITE}/corridas/convite?tipo=acompanhante#adesao=${token}`, SITE)).toBe(
      `/corridas/convite?tipo=acompanhante#adesao=${token}`,
    );
  });
  it('drops a fragment that is not a well-formed invite token', () => {
    expect(routeFromAppUrl(`${SITE}/corridas/convite#viagem=${'b'.repeat(63)}`, SITE)).toBe('/corridas/convite');
    expect(routeFromAppUrl(`${SITE}/corridas/convite#adesao=${'B'.repeat(64)}`, SITE)).toBe('/corridas/convite');
    expect(routeFromAppUrl(`${SITE}/corridas/convite#outro=${'b'.repeat(64)}`, SITE)).toBe('/corridas/convite');
    expect(routeFromAppUrl(`${SITE}/corridas/convite#viagem=${'b'.repeat(64)}&x=1`, SITE)).toBe('/corridas/convite');
  });
  it('turns a link to the site into the route of the app, with its query', () => {
    expect(routeFromAppUrl('https://workeasy.example/pedidos/8f3c', SITE)).toBe('/pedidos/8f3c');
    expect(routeFromAppUrl('https://workeasy.example/entrar?next=%2Fconta', SITE)).toBe('/entrar?next=%2Fconta');
    expect(routeFromAppUrl('https://workeasy.example', SITE)).toBe('/');
  });

  it('opens the item of every notice link in the app (FD-09 closed list)', () => {
    const id = '33333333-3333-4333-8333-333333333333';
    for (const route of [`/pedidos/${id}`, `/atendimentos/${id}`, '/pro/pedidos', '/pro/cadastro', '/corridas']) {
      expect(routeFromAppUrl(`${SITE}${route}`, SITE)).toBe(route);
    }
  });

  it('reads the route after "#" of a link copied from the app', () => {
    expect(routeFromAppUrl('https://workeasy.example/#/orcamento/abc', SITE)).toBe('/orcamento/abc');
  });

  it('refuses links that are not https links to the site', () => {
    expect(routeFromAppUrl('http://workeasy.example/pedidos', SITE)).toBeNull();
    expect(routeFromAppUrl('https://evil.example/pedidos', SITE)).toBeNull();
    expect(routeFromAppUrl('https://workeasy.example.evil.example/pedidos', SITE)).toBeNull();
    expect(routeFromAppUrl('workeasy://pedidos', SITE)).toBeNull();
    expect(routeFromAppUrl('not a url', SITE)).toBeNull();
  });

  it('never returns something the router could read as another origin', () => {
    expect(routeFromAppUrl('https://workeasy.example//evil.example/x', SITE)).toBeNull();
    expect(routeFromAppUrl('https://workeasy.example/#//evil.example', SITE)).toBeNull();
  });

  it('does nothing while the site address of the build is unknown', () => {
    expect(routeFromAppUrl('https://workeasy.example/pedidos', null)).toBeNull();
    expect(routeFromAppUrl('https://workeasy.example/pedidos', 'workeasy.example')).toBeNull();
  });
});

const shell = vi.hoisted(() => ({ isNativePlatform: vi.fn(), addListener: vi.fn(), exitApp: vi.fn(), getLaunchUrl: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: shell.isNativePlatform } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: shell.addListener, exitApp: shell.exitApp, getLaunchUrl: shell.getLaunchUrl } }));

describe('platform/native: links opened in the app', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    shell.addListener.mockResolvedValue({ remove: vi.fn() });
    shell.isNativePlatform.mockReturnValue(true);
    shell.getLaunchUrl.mockResolvedValue(undefined);
    vi.stubEnv('VITE_SITE_URL', SITE);
    window.location.hash = '';
  });
  afterEach(() => vi.unstubAllEnvs());

  const listener = async () => {
    const { initNativeShell } = await import('../../platform/native');
    await initNativeShell();
    const call = shell.addListener.mock.calls.find(([name]) => name === 'appUrlOpen');
    return call?.[1] as (event: { url: string }) => void;
  };

  it('opens the route of a link to the site', async () => {
    (await listener())({ url: 'https://workeasy.example/atendimentos/42' });
    expect(window.location.hash).toBe('#/atendimentos/42');
  });

  it('opens the route of the link that launched the app (a cold start has no appUrlOpen event)', async () => {
    shell.getLaunchUrl.mockResolvedValue({ url: 'https://workeasy.example/pedidos/9' });
    await listener();
    expect(window.location.hash).toBe('#/pedidos/9');
  });

  it('ignores a launch link to another host, and a failure to read it', async () => {
    shell.getLaunchUrl.mockResolvedValue({ url: 'https://evil.example/pedidos/9' });
    await listener();
    expect(window.location.hash).toBe('');
    shell.getLaunchUrl.mockRejectedValue(new Error('unavailable'));
    await listener();
    expect(window.location.hash).toBe('');
  });

  it('ignores a link to another host', async () => {
    (await listener())({ url: 'https://evil.example/atendimentos/42' });
    expect(window.location.hash).toBe('');
  });
});
