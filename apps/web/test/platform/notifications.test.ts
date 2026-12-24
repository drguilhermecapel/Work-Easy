import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asIphone, clearBrowserPush, fakeBrowserPush, PUBLIC_KEY } from './pushFakes';
import type { FakeSupabase } from '../web/fakeSupabase';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
const settings = vi.hoisted(() => ({ devicePushEnabled: true, webPushPublicKey: '' }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, ...settings }) };
});

const { supabase } = await import('../../lib/supabase');
const { disablePush, dropPush, enablePush, pushState, refreshPush } = await import('../../platform/notifications');
const { deviceMark, withDevice } = await import('../../lib/deviceNotices');
const fake = supabase as unknown as FakeSupabase;

const ANA = 'user-ana';
const registered = () => fake.rpcCalls.map(call => [call.name, call.args?.p_enable, call.args?.p_token]);

describe('platform/notifications', () => {
  beforeEach(() => {
    fake.reset();
    fake.rpcs = { register_device: args => ({ data: args?.p_enable === true, error: null }) };
    Object.assign(settings, { devicePushEnabled: true, webPushPublicKey: PUBLIC_KEY });
  });
  afterEach(() => {
    vi.useRealTimers();
    clearBrowserPush();
  });

  it('says what this browser can do, without ever asking for permission', async () => {
    expect(await pushState(ANA)).toBe('unsupported');
    const push = fakeBrowserPush('default');
    expect(await pushState(ANA)).toBe('ask');
    fakeBrowserPush('denied');
    expect(await pushState(ANA)).toBe('blocked');
    settings.webPushPublicKey = '';
    expect(await pushState(ANA)).toBe('off');
    Object.assign(settings, { devicePushEnabled: false, webPushPublicKey: PUBLIC_KEY });
    expect(await pushState(ANA)).toBe('off');
    expect(push.requestPermission).not.toHaveBeenCalled();
  });

  it('on an iPhone, the site goes to the home screen first', async () => {
    asIphone();
    expect(await pushState(ANA)).toBe('install');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    fakeBrowserPush('default');
    expect(await pushState(ANA)).toBe('ask');
  });

  it('turns on: permission, address with the key of the site, server', async () => {
    const push = fakeBrowserPush('default');
    expect(await enablePush(ANA)).toBe('on');
    expect(push.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) });
    expect(fake.rpcCalls).toEqual([{
      name: 'register_device',
      args: { p_transport: 'web', p_token: 'https://fcm.googleapis.com/fcm/send/1', p_enable: true, p_keys: { p256dh: 'p', auth: 'a' } },
    }]);
    expect(await pushState(ANA)).toBe('on');
    // On a shared browser, the notices of one person do not count for another
    expect(await pushState('user-bia')).toBe('ask');
  });

  it('does not mark the device when the person refuses or the server does not answer', async () => {
    fakeBrowserPush('default', 'denied');
    expect(await enablePush(ANA)).toBe('blocked');
    expect(fake.rpcCalls).toEqual([]);
    fakeBrowserPush('default');
    fake.rpcs = { register_device: () => ({ data: null, error: { message: 'x', code: 'XX000' } }) };
    await expect(enablePush(ANA)).rejects.toThrow();
    expect(deviceMark()).toBeNull();
    expect(await pushState(ANA)).toBe('ask');
  });

  it('makes a new address when the key of the site changed', async () => {
    const push = fakeBrowserPush('default');
    await enablePush(ANA);
    settings.webPushPublicKey = `B${'B'.repeat(86)}`;
    await enablePush(ANA);
    expect(push.unsubscribe).toHaveBeenCalledTimes(1);
    expect(registered().at(-1)).toEqual(['register_device', true, 'https://fcm.googleapis.com/fcm/send/2']);
  });

  it('turns off on the server and in the browser, even when the server does not answer', async () => {
    const push = fakeBrowserPush('default');
    await enablePush(ANA);
    await disablePush();
    expect(registered().at(-1)).toEqual(['register_device', false, 'https://fcm.googleapis.com/fcm/send/1']);
    expect([push.subscription, deviceMark()]).toEqual([null, null]);

    await enablePush(ANA);
    fake.rpcs = { register_device: () => ({ data: null, error: { message: 'x', code: 'XX000' } }) };
    await expect(disablePush()).rejects.toThrow();
    expect([push.subscription, deviceMark()]).toEqual([null, null]);
  });

  it('says once a day that the device is in use, and repairs an address the browser lost', async () => {
    const push = fakeBrowserPush('default');
    await enablePush(ANA);
    fake.rpcCalls.length = 0;
    await refreshPush(ANA);
    expect(fake.rpcCalls).toEqual([]);
    vi.useFakeTimers({ now: Date.now() + 25 * 60 * 60_000, toFake: ['Date'] });
    push.subscription = null;
    await refreshPush(ANA);
    expect(registered()).toEqual([['register_device', true, 'https://fcm.googleapis.com/fcm/send/2']]);
  });

  it('stops the notices of the previous person when another one signs in on the browser', async () => {
    const push = fakeBrowserPush('default');
    await enablePush(ANA);
    fake.rpcCalls.length = 0;
    await refreshPush('user-bia');
    expect([push.subscription, deviceMark()]).toEqual([null, null]);
    expect(fake.rpcCalls).toEqual([]);
  });

  it('a session that ended elsewhere only touches the browser', async () => {
    const push = fakeBrowserPush('default');
    await enablePush(ANA);
    fake.rpcCalls.length = 0;
    await dropPush();
    expect([push.subscription, fake.rpcCalls.length]).toEqual([null, 0]);
  });

  it('signing out never waits for a server that hangs', async () => {
    fakeBrowserPush('default');
    await enablePush(ANA);
    fake.rpc = () => new Promise(() => undefined);
    vi.useFakeTimers();
    const left = withDevice('disablePush');
    await vi.advanceTimersByTimeAsync(2500);
    await expect(left).resolves.toBeUndefined();
  });
});
