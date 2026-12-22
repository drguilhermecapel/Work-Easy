import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mobile = vi.hoisted(() => ({
  native: vi.fn(), platform: vi.fn(), permission: vi.fn(), watcher: vi.fn(), remove: vi.fn(), http: vi.fn(),
  session: vi.fn(), rpc: vi.fn(), onAuth: vi.fn(), alerts: vi.fn(), register: vi.fn(), channel: vi.fn(),
}));
vi.mock('../../services/client', () => ({
  db: () => ({ rpc: mobile.rpc, auth: { getSession: mobile.session, onAuthStateChange: mobile.onAuth } }),
  unwrap: ({ data, error }: { data: unknown; error: unknown }) => { if (error) throw error; return data; },
  unwrapMaybe: ({ data }: { data: unknown }) => data,
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: mobile.native, getPlatform: mobile.platform },
  CapacitorHttp: { post: mobile.http },
  registerPlugin: () => ({ addWatcher: mobile.watcher, removeWatcher: mobile.remove }),
}));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: { requestPermissions: mobile.permission, addListener: mobile.alerts, register: mobile.register, createChannel: mobile.channel },
}));

type Presence = typeof import('../../platform/driverPresence');
let presence: Presence & { presenceState: typeof import('../../platform/presenceStore').presenceState };
const NOW = new Date('2026-12-22T15:00:00Z');
const ME = 'driver-1';
type Raw = { time: number; latitude: number; longitude: number; accuracy: number; simulated?: boolean };
const point = (more: Partial<Raw> = {}): Raw => ({ time: Date.now(), latitude: -23.6, longitude: -46.6, accuracy: 8, ...more });
const emit = (more: Partial<Raw> = {}) => mobile.watcher.mock.calls.at(-1)![1](point(more));
const calls = (name: string) => mobile.http.mock.calls.map(([request]) => request).filter(request => request.url.endsWith('/' + name));
const beats = () => calls('driver_heartbeat');
let heartbeat: () => unknown;
let enter: () => unknown;

/** One second at a time, with the measurement the plugin gives every second. */
async function pass(seconds: number, moving = true) {
  for (let i = 0; i < seconds; i++) {
    await vi.advanceTimersByTimeAsync(1000);
    if (moving) emit();
    await vi.advanceTimersByTimeAsync(0);
  }
}
async function goOnline(consent = false) {
  const started = presence.startPresence(ME, consent);
  await vi.advanceTimersByTimeAsync(0);
  if (mobile.watcher.mock.calls.length) emit();
  await started;
}

describe('motorista online pelo aplicativo', () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    localStorage.clear();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://workeasy.example');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-fixture');
    heartbeat = () => ({ status: 200, data: { online: true, next_seconds: 12, position: 'stored', offer: null, leg: null } });
    enter = () => ({ status: 200, data: { online: true, next_seconds: 12, position: 'stored', shift_until: '2026-12-23T03:00:00Z', area: 'Bairro A' } });
    mobile.native.mockReturnValue(true);
    mobile.platform.mockReturnValue('android');
    mobile.permission.mockResolvedValue({ receive: 'granted' });
    mobile.watcher.mockResolvedValue('watch-1');
    mobile.remove.mockResolvedValue(undefined);
    mobile.session.mockResolvedValue({ data: { session: { access_token: 'fixture' } }, error: null });
    mobile.onAuth.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    mobile.rpc.mockResolvedValue({ data: { online: false }, error: null });
    mobile.http.mockImplementation(async ({ url }: { url: string }) => (url.endsWith('driver_go_online') ? enter() : heartbeat()));
    presence = { ...(await import('../../platform/driverPresence')), presenceState: (await import('../../platform/presenceStore')).presenceState };
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it('um toque: um observador, entrada com a posição e o consentimento', async () => {
    await Promise.all([goOnline(true), presence.startPresence(ME, true)]);
    expect(mobile.watcher).toHaveBeenCalledTimes(1);
    expect(mobile.watcher.mock.calls[0][0]).toMatchObject({ distanceFilter: 0, requestPermissions: true });
    expect(calls('driver_go_online').map(request => request.data)).toEqual([
      { p_lat: -23.6, p_lng: -46.6, p_accuracy: 8, p_platform: 'android', p_consent: true },
    ]);
    expect(presence.presenceState()).toMatchObject({ status: 'online', until: '2026-12-23T03:00:00Z', problem: null });
  });

  it('segue o ritmo que o servidor pede: 12 s livre, 5 s em corrida', async () => {
    await goOnline();
    await pass(60);
    expect(beats().length).toBeGreaterThanOrEqual(4);
    expect(beats().length).toBeLessThanOrEqual(5);
    heartbeat = () => ({ status: 200, data: { online: true, next_seconds: 5, position: 'stored', offer: null, leg: { id: 'l', status: 'boarded' } } });
    await pass(13);
    const before = beats().length;
    await pass(30);
    expect(beats().length - before).toBeGreaterThanOrEqual(5);
  });

  it('parado, ou sem GPS na garagem, continua dizendo que está vivo, sem repetir medida velha', async () => {
    await goOnline();
    await pass(60, false);
    expect(beats().length).toBeGreaterThanOrEqual(3);
    expect(beats().at(-1)!.data).toEqual({});
  });

  it('ignora posição simulada', async () => {
    const started = presence.startPresence(ME, false);
    await vi.advanceTimersByTimeAsync(0);
    emit({ simulated: true });
    await vi.advanceTimersByTimeAsync(20_000);
    await started;
    expect(mobile.http).not.toHaveBeenCalled();
    expect(presence.presenceState()).toMatchObject({ status: 'offline', problem: 'gps' });
    expect(mobile.remove).toHaveBeenCalledWith({ id: 'watch-1' });
  });

  it.each([
    ['area_not_served', 'area'], ['driver_ineligible', 'cadastro'], ['location_disabled', 'desligado'], ['qualquer_outro', 'rede'],
  ])('recusa %s vira o aviso "%s" e desliga o GPS', async (message, problem) => {
    enter = () => ({ status: 400, data: { message } });
    await goOnline();
    expect(presence.presenceState()).toMatchObject({ status: 'offline', problem });
    expect(mobile.remove).toHaveBeenCalledWith({ id: 'watch-1' });
  });

  it('sem a notificação do sistema não liga o GPS', async () => {
    mobile.permission.mockResolvedValue({ receive: 'denied' });
    await goOnline();
    expect(mobile.watcher).not.toHaveBeenCalled();
    expect(presence.presenceState().problem).toBe('notificacao');
  });

  it('sem internet avisa e tenta de novo; fora do ar por silêncio, volta sozinho', async () => {
    await goOnline();
    heartbeat = () => { throw new Error('offline'); };
    await pass(20);
    expect(presence.presenceState().status).toBe('reconnecting');
    heartbeat = () => ({ status: 200, data: { online: false, reason: 'silence' } });
    await pass(6);
    expect(calls('driver_go_online')).toHaveLength(2);
    expect(calls('driver_go_online')[1].data.p_consent).toBe(false);
    expect(presence.presenceState().status).toBe('online');
  });

  it.each([['shift', 'turno'], ['driver', 'caiu'], ['other', 'caiu']])('fora do ar por %s para de vez', async (reason, problem) => {
    await goOnline();
    heartbeat = () => ({ status: 200, data: { online: false, reason } });
    await pass(14);
    expect(presence.presenceState()).toMatchObject({ status: 'offline', problem });
    const sent = mobile.http.mock.calls.length;
    await pass(30);
    expect(mobile.http.mock.calls).toHaveLength(sent);
  });

  it('para ao ficar offline, e diz a verdade quando o servidor não soube', async () => {
    await goOnline();
    await presence.stopPresence(true);
    expect(mobile.rpc).toHaveBeenCalledWith('driver_go_offline', { p_withdraw_consent: true });
    expect(mobile.remove).toHaveBeenCalledWith({ id: 'watch-1' });
    expect(presence.presenceState()).toMatchObject({ status: 'offline', problem: null });
    await goOnline();
    mobile.rpc.mockResolvedValue({ data: null, error: new Error('offline') });
    await presence.stopPresence();
    expect(presence.presenceState()).toMatchObject({ status: 'offline', problem: 'saidaSemRede' });
  });

  it('para ao sair da conta ou trocar de conta', async () => {
    await goOnline();
    const changed = mobile.onAuth.mock.calls[0][0];
    changed('TOKEN_REFRESHED', { user: { id: ME } });
    expect(presence.presenceState().status).toBe('online');
    changed('SIGNED_OUT', null);
    expect(presence.presenceState()).toMatchObject({ status: 'offline', problem: 'sessao' });
    expect(mobile.remove).toHaveBeenCalledWith({ id: 'watch-1' });
  });

  it('avisa do sinal fraco, da área e do relógio; a oferta nova chega à tela', async () => {
    window.location.hash = '#/conta';
    await goOnline();
    for (const [position, notice] of [['imprecise', 'gps'], ['outside', 'fora'], ['stale', 'relogio'], ['stored', null]]) {
      heartbeat = () => ({ status: 200, data: { online: true, next_seconds: 5, position, offer: { leg: 'leg-9' }, leg: null } });
      await pass(13);
      expect(presence.presenceState()).toMatchObject({ notice, offer: 'leg-9' });
      // It comes forward once: who leaves the screen on purpose is not pulled back by the same offer
      expect(window.location.hash).toBe(position === 'imprecise' ? '#/motorista' : '#/conta');
      window.location.hash = '#/conta';
    }
  });

  it('só registra o aparelho para avisos no pacote com Firebase', async () => {
    await goOnline();
    expect(mobile.rpc).not.toHaveBeenCalledWith('ride_push_ready');
    expect(mobile.register).not.toHaveBeenCalled();
    await presence.stopPresence();
    vi.stubEnv('VITE_NATIVE_PUSH', '1');
    mobile.rpc.mockResolvedValue({ data: true, error: null });
    mobile.alerts.mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) });
    await goOnline();
    expect(mobile.channel.mock.calls.map(([channel]) => channel)).toEqual([
      expect.objectContaining({ id: 'ofertas', sound: 'oferta.wav', importance: 5 }), expect.objectContaining({ id: 'avisos-corrida' }),
    ]);
    expect(mobile.register).toHaveBeenCalledTimes(1);
  });

  it('reabrir o aplicativo continua o turno só no celular que estava online', async () => {
    presence.resumePresence(ME);
    expect(mobile.permission).not.toHaveBeenCalled();
    localStorage.setItem('workeasy:driver-online', ME);
    presence.resumePresence('outra-conta');
    expect(mobile.permission).not.toHaveBeenCalled();
    presence.resumePresence(ME);
    expect(mobile.permission).toHaveBeenCalledTimes(1);
  });

  it('no site não faz nada', async () => {
    mobile.native.mockReturnValue(false);
    await presence.startPresence(ME, true);
    expect(mobile.permission).not.toHaveBeenCalled();
  });
});
