import { describe, expect, it, vi } from 'vitest';
import { type Alert, alertMessage, sendAlert } from '../../supabase/functions/ride-alerts/providers.ts';

const key = async (alg: 'RSA' | 'EC') => {
  const pair = await crypto.subtle.generateKey(
    alg === 'RSA'
      ? {
          name: 'RSASSA-PKCS1-v1_5',
          hash: 'SHA-256',
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
        }
      : { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const raw = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  return btoa(String.fromCharCode(...new Uint8Array(raw)));
};
const LEG = '11111111-2222-4333-8444-555555555555';
const alert = (more: Partial<Alert> = {}): Alert => ({
  kind: 'offer', notice: null, leg: LEG, device: 'd', transport: 'ios', token: 'device', attempt: 1,
  expires_at: new Date(Date.now() + 20_000).toISOString(), ...more,
});
describe('entrega de avisos de oferta', () => {
  it('diz o tipo, o código e a validade; nenhum valor, endereço ou nome', () => {
    const now = Date.now();
    const message = alertMessage(alert({ expires_at: new Date(now + 12_300).toISOString() }), now);
    expect(message).toMatchObject({ ttl: 13, channel: 'ofertas', sound: 'oferta', tag: LEG });
    expect(Object.keys(message.data ?? {})).toEqual(['kind', 'leg', 'expires_at']);
    expect(message.route).toBeUndefined();
    expect(alertMessage(alert({ expires_at: new Date(now - 5000).toISOString() }), now).ttl).toBe(1);
    for (const kind of ['cancelled', 'change'] as const) {
      const news = alertMessage(alert({ kind }), now);
      expect(news.channel).toBe('avisos-corrida');
      expect(news.sound).toBeUndefined();
    }
  });
  it('requer credencial do backend antes de chamar o transporte', async () => {
    const send = vi.fn();
    await expect(sendAlert(alert(), () => undefined, send)).rejects.toThrow(
      'configuration_missing',
    );
    expect(send).not.toHaveBeenCalled();
  });
  it('usa a conta APNs de homologação e alerta sem dados de trajeto', async () => {
    const pem = await key('EC');
    const send = vi.fn(async () => new Response(null, { status: 200 }));
    const env: Record<string, string> = {
      RIDE_APNS_TEAM: 'fixture',
      RIDE_APNS_KEY_ID: 'fixture',
      RIDE_APNS_PRIVATE_KEY: pem,
      RIDE_APNS_SANDBOX: 'true',
    };
    await sendAlert(alert(), (n) => env[n], send);
    expect(send).toHaveBeenCalledWith(
      'https://api.sandbox.push.apple.com/3/device/device',
      expect.objectContaining({ headers: expect.objectContaining({ 'apns-collapse-id': LEG, 'apns-priority': '10' }) }),
    );
    const body = JSON.parse(String((send.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body).toMatchObject({ kind: 'offer', leg: LEG, aps: { sound: 'oferta.caf', 'interruption-level': 'time-sensitive' } });
  });
  it('requisição FCM separa a autenticação Google da entrega ao dispositivo', async () => {
    const pem = await key('RSA');
    const calls: {url:string; body:unknown}[] = [];
    const send: typeof fetch = async (input, options) => {
      calls.push({url:String(input),body:options?.body});
      return calls.length === 1 ? Response.json({access_token:'short-token'}) : Response.json({name:'notice'});
    };
    const env: Record<string, string> = {
      RIDE_FCM_PROJECT: 'fixture',
      RIDE_FCM_PRIVATE_KEY: pem,
      RIDE_FCM_CLIENT_EMAIL: 'fixture@example.org',
    };
    await sendAlert(alert({ transport: 'android' }), (n) => env[n], send);
    expect(calls[0].url).toBe('https://oauth2.googleapis.com/token');
    expect(calls[1].url).toBe('https://fcm.googleapis.com/v1/projects/fixture/messages:send');
    const { message } = JSON.parse(String(calls[1].body));
    expect(JSON.stringify(message.notification)).not.toContain(LEG);
    expect(message.data).toMatchObject({ kind: 'offer', leg: LEG });
    expect(message.android).toMatchObject({ priority: 'high', collapse_key: LEG, notification: { channel_id: 'ofertas', sound: 'oferta', tag: LEG } });
    expect(message.android.ttl).toMatch(/^(19|20)s$/);
  });
});
