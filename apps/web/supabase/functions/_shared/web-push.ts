// Web Push without a library, on WebCrypto: message encryption (RFC 8291, aes128gcm of RFC 8188) and the signature
// that identifies the site to the push service (VAPID, RFC 8292). The push service (Google, Apple, Mozilla, Microsoft)
// sees which device receives something and when, never the text.

import type { FetchLike } from './asaas-client.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);

export const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/**
 * The push services of the browsers. The address of a device comes from the browser of a person and the server posts to
 * it, so no other host is ever contacted. public.register_device keeps the same list.
 */
export const WEB_PUSH_HOSTS =
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)\/[!-~]+$/;

// ---------------------------------------------------------------------------
// The key pair of the site (VAPID)
// ---------------------------------------------------------------------------

export interface VapidKeys {
  /** Public half as the browser and the `k` parameter take it: the uncompressed point in base64url. */
  publicKey: string;
  jwk: { kty: 'EC'; crv: 'P-256'; x: string; y: string; d: string };
}

/** The secret WEB_PUSH_VAPID_PRIVATE is the private key as a JWK. Anything else counts as not configured. */
export function parseVapidKeys(secret: string | undefined): VapidKeys | null {
  if (!secret) return null;
  try {
    const { kty, crv, x, y, d } = JSON.parse(secret) as Record<string, unknown>;
    if (kty !== 'EC' || crv !== 'P-256' || typeof x !== 'string' || typeof y !== 'string' || typeof d !== 'string') return null;
    const point = concat(new Uint8Array([4]), fromBase64Url(x), fromBase64Url(y));
    return point.length === 65 ? { publicKey: toBase64Url(point), jwk: { kty, crv, x, y, d } } : null;
  } catch {
    return null;
  }
}

/** The Authorization header of RFC 8292. `subject` is an https address or a mailto: of whoever sends. */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, subject: string, now = Date.now()): Promise<string> {
  const part = (value: object) => toBase64Url(utf8(JSON.stringify(value)));
  // 12 hours: the push services refuse more than 24
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 60 * 60,
    sub: subject,
  })}`;
  const key = await crypto.subtle.importKey('jwk', vapid.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(text));
  return `vapid t=${text}.${toBase64Url(new Uint8Array(signature))}, k=${vapid.publicKey}`;
}

// ---------------------------------------------------------------------------
// The message
// ---------------------------------------------------------------------------

const RECORD_SIZE = 4096;

async function hkdf(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** One aes128gcm record that only the device can open. `fixed` sets the random parts, for the vector of RFC 8291. */
export async function encryptMessage(
  text: string,
  device: { p256dh: string; auth: string },
  fixed?: { salt: Uint8Array<ArrayBuffer>; keys: CryptoKeyPair },
): Promise<Uint8Array<ArrayBuffer>> {
  const plain = utf8(text);
  // Header (86) plus the delimiter and the tag of the record (17): the services take up to 4096 bytes
  if (plain.length > RECORD_SIZE - 103) throw new Error('push_message_too_long');
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const keys = fixed?.keys ?? (await crypto.subtle.generateKey(curve, true, ['deriveBits']) as CryptoKeyPair);
  const devicePoint = fromBase64Url(device.p256dh);
  const deviceKey = await crypto.subtle.importKey('raw', devicePoint, curve, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: deviceKey }, keys.privateKey, 256));
  const point = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey) as ArrayBuffer);

  const secret = await hkdf(shared, fromBase64Url(device.auth), concat(utf8('WebPush: info\0'), devicePoint, point), 32);
  const contentKey = await hkdf(secret, salt, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(secret, salt, utf8('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  // 0x02 closes the last (and only) record
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(plain, new Uint8Array([2])));

  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD_SIZE);
  return concat(salt, size, new Uint8Array([point.length]), point, new Uint8Array(sealed));
}

export interface WebPushOptions {
  vapid: VapidKeys;
  subject: string;
  /** Seconds the service keeps the message for a device that is off. */
  ttl: number;
  fetch: FetchLike;
}

/** Sends one message. 404 and 410 say that the address no longer exists. Rejects on a network failure. */
export async function sendWebPush(
  device: { endpoint: string; p256dh: string; auth: string },
  text: string,
  options: WebPushOptions,
): Promise<'sent' | 'gone' | 'failed'> {
  if (!WEB_PUSH_HOSTS.test(device.endpoint)) return 'gone';
  const response = await options.fetch(device.endpoint, {
    method: 'POST',
    // A push service never redirects; following one could reach a host outside the list
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: await vapidAuthorization(device.endpoint, options.vapid, options.subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(options.ttl),
      Urgency: 'high',
    },
    body: await encryptMessage(text, device),
  });
  if (response.ok) return 'sent';
  return response.status === 404 || response.status === 410 ? 'gone' : 'failed';
}
