// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { channelReporter, CHANNELS, channelStatus } from '../../supabase/functions/_shared/channel-status.ts';
import { readConfig } from '../../supabase/functions/_shared/config.ts';

const statusOf = (values: Record<string, string>) => {
  const env = (name: string) => values[name];
  return channelStatus(readConfig(env), env);
};

describe('channel status (plan FD-12)', () => {
  it('says no to everything in an empty deployment', () => {
    expect(Object.values(statusOf({}))).toEqual(CHANNELS.map(() => false));
  });

  it('says yes only with every part of a credential, and never returns a value', () => {
    const partial = statusOf({ RIDE_FCM_PROJECT: 'p', RIDE_FCM_CLIENT_EMAIL: 'c', GEOAPIFY_API_KEY: ' ', WEB_PUSH_VAPID_PRIVATE: 'not a key' });
    expect(partial).toMatchObject({ android_push: false, address: false, web_push: false });
    const full = statusOf({
      RIDE_FCM_PROJECT: 'p', RIDE_FCM_CLIENT_EMAIL: 'c', RIDE_FCM_PRIVATE_KEY: 'segredo-fcm',
      RIDE_APNS_KEY_ID: 'k', RIDE_APNS_TEAM: 't', RIDE_APNS_PRIVATE_KEY: 'segredo-apns',
      ORS_API_KEY: 'segredo-ors', GEOAPIFY_API_KEY: 'segredo-geo', ANTHROPIC_API_KEY: 'segredo-ia',
    });
    expect(full).toMatchObject({ android_push: true, ios_push: true, route: true, address: true, ai: true, email: false });
    expect(JSON.stringify(full)).not.toContain('segredo');
    expect(Object.values(full).every(v => typeof v === 'boolean')).toBe(true);
  });

  it('reports once an hour, and a failure is logged without stopping the notices', async () => {
    let time = 0;
    let online = false;
    const send = vi.fn(async () => {
      if (!online) throw new Error('offline');
    });
    const logError = vi.fn();
    const report = channelReporter(() => statusOf({}), send, () => new Date(time), logError);
    await expect(report()).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledTimes(1);
    await report();
    expect(send).toHaveBeenCalledTimes(1);
    time = 60 * 60 * 1000;
    online = true;
    await report();
    expect(send).toHaveBeenCalledTimes(2);
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
