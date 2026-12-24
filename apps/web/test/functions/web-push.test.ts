// @vitest-environment node
// FD-10: the browser notice, from the encryption to the choice of channel. The push services are played by a fake fetch.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { handler as dispatch, type NotifyDeps } from '../../supabase/functions/notify-dispatch/handler.ts';
import type { NotificationRow, NotificationUpdate } from '../../supabase/functions/_shared/notifications.ts';
import { TEMPLATES } from '../../supabase/functions/_shared/notifications.ts';
import { PUSH_BODY, PUSH_TITLES, type PushDevice } from '../../supabase/functions/_shared/push.ts';
import {
  encryptMessage, fromBase64Url, parseVapidKeys, sendWebPush, toBase64Url, vapidAuthorization, WEB_PUSH_HOSTS,
} from '../../supabase/functions/_shared/web-push.ts';

const REQUEST = '8f3c2a10-1111-4111-8111-111111111111';
const USER = '7a1b2c3d-0000-4000-8000-000000000001';
const P256 = { name: 'ECDH', namedCurve: 'P-256' };

const jwkOf = (point: string, d?: string) => {
  const raw = fromBase64Url(point);
  return { kty: 'EC', crv: 'P-256', x: toBase64Url(raw.slice(1, 33)), y: toBase64Url(raw.slice(33)), ...(d ? { d } : {}) };
};

const vapid = async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { pair, keys: parseVapidKeys(JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)))! };
};

/** A device that can open what it receives, as the browser does. */
const newDevice = async (id: string, endpoint = `https://fcm.googleapis.com/fcm/send/${id}`) => {
  const pair = await crypto.subtle.generateKey(P256, true, ['deriveBits']);
  const point = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const device: PushDevice = { id, transport: 'web', token: endpoint, p256dh: toBase64Url(point), auth: toBase64Url(auth) };
  const open = async (body: Uint8Array<ArrayBuffer>) => {
    const text = (value: string) => new TextEncoder().encode(value);
    const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap(part => [...part]));
    const hkdf = async (secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) =>
      new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info },
        await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), bytes * 8));
    const salt = body.slice(0, 16);
    const sender = body.slice(21, 86);
    const shared = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'ECDH', public: await crypto.subtle.importKey('raw', sender, P256, false, []) }, pair.privateKey, 256));
    const secret = await hkdf(shared, auth, join(text('WebPush: info\0'), point, sender), 32);
    const key = await crypto.subtle.importKey('raw', await hkdf(secret, salt, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: await hkdf(secret, salt, text('Content-Encoding: nonce\0'), 12) }, key, body.slice(86)));
    return JSON.parse(new TextDecoder().decode(plain.slice(0, -1))) as Record<string, unknown>;
  };
  return { device, open };
};

describe('web push message', () => {
  it('matches the vector of RFC 8291, appendix A', async () => {
    const sender = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
    const body = await encryptMessage('When I grow up, I want to be a watermelon', {
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    }, {
      salt: fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'),
      keys: {
        privateKey: await crypto.subtle.importKey('jwk', jwkOf(sender, 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), P256, true, ['deriveBits']),
        publicKey: await crypto.subtle.importKey('jwk', jwkOf(sender), P256, true, []),
      },
    });
    expect(toBase64Url(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('refuses a text that does not fit one record', async () => {
    const { device } = await newDevice('long');
    await expect(encryptMessage('x'.repeat(4000), { p256dh: device.p256dh!, auth: device.auth! })).rejects.toThrow('push_message_too_long');
  });

  it('signs for the origin of the push service, with a contact and less than 24 hours', async () => {
    const { pair, keys } = await vapid();
    const now = Date.UTC(2030, 0, 2);
    const header = await vapidAuthorization('https://web.push.apple.com/abc/def', keys, 'https://workeasy.ia.br', now);
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(key).toBe(keys.publicKey);
    expect(key).toMatch(/^B[A-Za-z0-9_-]{86}$/);
    const [head, claims, signature] = token.split('.');
    const read = (part: string) => JSON.parse(new TextDecoder().decode(fromBase64Url(part)));
    expect(read(head)).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(read(claims)).toEqual({ aud: 'https://web.push.apple.com', exp: now / 1000 + 12 * 3600, sub: 'https://workeasy.ia.br' });
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, fromBase64Url(signature),
      new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
  });

  it('counts a secret that is not a P-256 private key as not configured', () => {
    for (const secret of [undefined, '', 'abc', '{}', '{"kty":"RSA"}', '{"kty":"EC","crv":"P-256","x":"AA","y":"AA","d":"AA"}', 'null']) {
      expect(parseVapidKeys(secret), String(secret)).toBeNull();
    }
  });
});

describe('where the server may post', () => {
  it('contacts the push services of the browsers and nobody else', async () => {
    for (const url of ['https://fcm.googleapis.com/fcm/send/a:b-c_d', 'https://updates.push.services.mozilla.com/wpush/v2/gA', 'https://web.push.apple.com/Q',
      'https://wns2-by3p.notify.windows.com/w/?token=BQ%3d']) expect(WEB_PUSH_HOSTS.test(url), url).toBe(true);
    const refused = ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com@evil.example/x',
      'https://evilpush.apple.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8443/x', 'https://fcm.googleapis.com/a b'];
    const { keys } = await vapid();
    for (const endpoint of refused) {
      expect(WEB_PUSH_HOSTS.test(endpoint), endpoint).toBe(false);
      const fetch = () => { throw new Error('must not be called'); };
      expect(await sendWebPush({ endpoint, p256dh: '', auth: '' }, 'x', { vapid: keys, subject: 'https://workeasy.ia.br', ttl: 1, fetch })).toBe('gone');
    }
  });

  it('keeps the same list in the database', () => {
    const dir = new URL('../../supabase/migrations/', import.meta.url);
    const sql = readdirSync(dir).sort().map(name => readFileSync(new URL(name, dir), 'utf8')).filter(text => text.includes('function public.register_device(')).at(-1)!;
    expect(sql).toContain(`'${WEB_PUSH_HOSTS.source.replaceAll('\\/', '/')}'`);
  });
});

describe('the device channel of notify-dispatch', () => {
  const row = (over: Partial<NotificationRow> = {}): NotificationRow => ({
    id: 'n1', user_id: USER, phone: null, email: 'a@example.com', channel: 'push', next_channels: ['email'], route: `/pedidos/${REQUEST}`,
    template: 'proposta_recebida', params: { provider_name: 'Marlene Souza', occupation_name: 'Diarista', price_cents: 18000, address: 'Rua das Flores, 12' },
    attempts: 1, ...over,
  });

  const run = async (rows: NotificationRow[], devices: PushDevice[], status: (url: string) => number | 'network', over: Partial<NotifyDeps> = {}) => {
    const { keys } = await vapid();
    const updates: NotificationUpdate[] = [];
    const forgotten: string[] = [];
    const sent: Array<{ url: string; init: RequestInit }> = [];
    const deps: NotifyDeps = {
      siteUrl: 'https://workeasy.ia.br', now: () => new Date(), logError: () => undefined, cronSecret: 's',
      whatsapp: { graphVersion: 'v26.0' }, email: { resendApiKey: 're', from: 'WorkEasy <a@example.com>' },
      push: { vapid: keys, env: () => undefined },
      fetch: async (input, init) => {
        const url = String(input);
        sent.push({ url, init: init! });
        const code = url.includes('resend') ? 200 : status(url);
        if (code === 'network') throw new TypeError('failed');
        return new Response(code === 201 ? null : '{}', { status: code });
      },
      store: {
        claim: async () => rows,
        update: async (_id, patch) => void updates.push(patch),
        devices: async () => devices,
        forgetDevice: async device => void forgotten.push(device.id),
      },
      ...over,
    };
    const response = await dispatch(new Request('https://x.example', { method: 'POST', headers: { 'x-cron-secret': 's' }, body: '{}' }), deps);
    expect(response.status).toBe(200);
    return { updates, forgotten, sent };
  };

  it('sends to every device, with a text that says nothing of the person, the price or the address', async () => {
    const [phone, tablet] = [await newDevice('phone'), await newDevice('tablet', 'https://web.push.apple.com/tablet')];
    const { updates, sent, forgotten } = await run([row()], [phone.device, tablet.device], () => 201);
    expect(updates[0]).toMatchObject({ status: 'sent' });
    expect(updates[0].channel).toBeUndefined();
    expect(forgotten).toEqual([]);
    expect(sent.map(call => call.url).sort()).toEqual([phone.device.token, tablet.device.token].sort());
    const { init } = sent.find(call => call.url === phone.device.token)!;
    expect(init.redirect).toBe('manual');
    expect(init.headers).toMatchObject({ 'Content-Encoding': 'aes128gcm', Urgency: 'high', TTL: '43200' });
    expect(await phone.open(init.body as Uint8Array<ArrayBuffer>)).toEqual({
      title: 'Chegou uma resposta ao seu pedido', body: PUSH_BODY, tag: 'n1', route: `/pedidos/${REQUEST}`,
    });
  });

  it('has a fixed title for every template that goes to a person, without a place for a value', () => {
    expect(Object.keys(TEMPLATES).filter(name => !(name in PUSH_TITLES))).toEqual(['alerta_operacional']);
    for (const title of Object.values(PUSH_TITLES)) {
      expect(title).not.toMatch(/[{}\d]|R\$/);
      expect(title!.length).toBeLessThanOrEqual(40);
    }
  });

  it('deletes the address on the first 410 and goes to e-mail in the same run', async () => {
    const { device } = await newDevice('old');
    const { updates, forgotten, sent } = await run([row()], [device], () => 410);
    expect(forgotten).toEqual(['old']);
    expect(updates[0]).toMatchObject({ status: 'sent', channel: 'email', next_channels: [] });
    expect(sent.at(-1)!.url).toContain('resend');
  });

  it('one device that took it is enough, and the dead one leaves', async () => {
    const [good, dead] = [await newDevice('good'), await newDevice('dead')];
    const { updates, forgotten } = await run([row()], [good.device, dead.device], url => (url.endsWith('dead') ? 404 : 201));
    expect(updates[0]).toMatchObject({ status: 'sent' });
    expect(updates[0].channel).toBeUndefined();
    expect(forgotten).toEqual(['dead']);
  });

  it('without a device, or without the key pair, the next channel takes over', async () => {
    expect((await run([row()], [], () => 201)).updates[0]).toMatchObject({ status: 'sent', channel: 'email' });
    const { device } = await newDevice('a');
    const noKeys = await run([row()], [device], () => 201, { push: { vapid: null, env: () => undefined } });
    expect(noKeys.updates[0]).toMatchObject({ status: 'sent', channel: 'email' });
    expect(noKeys.forgotten).toEqual([]);
  });

  it('a push service that is down does not hold the notice; with no other channel it is tried again', async () => {
    const { device } = await newDevice('a');
    for (const answer of [503, 'network'] as const) {
      const { updates, forgotten } = await run([row()], [device], () => answer);
      expect(updates[0]).toMatchObject({ status: 'sent', channel: 'email' });
      expect(forgotten).toEqual([]);
    }
    const alone = await run([row({ next_channels: [], email: null })], [device], () => 503);
    expect(alone.updates[0]).toMatchObject({ status: 'queued', error: 'push_failed' });
  });
});
