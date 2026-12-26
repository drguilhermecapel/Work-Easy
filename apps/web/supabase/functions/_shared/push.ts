// Notices on a device (plan FD-10): one sender for the browser (Web Push) and for the store apps (APNs, FCM).
// ride-alerts/providers.ts sends the offers of the rides through sendNative too.
//
// Nothing here logs or returns the address of a device. The text of a notice is fixed per template and carries no
// name, price or address: it shows on a locked screen.

import type { FetchLike } from './asaas-client.ts';
import type { TemplateName } from './notifications.ts';
import { sendWebPush, type VapidKeys } from './web-push.ts';

type Env = (name: string) => string | undefined;

/** sent: the push service took it; gone: the address no longer exists; failed: not delivered, the address may be good. */
export type PushResult = 'sent' | 'gone' | 'failed';

export interface PushDevice {
  id: string;
  transport: 'web' | 'android' | 'ios';
  token: string;
  p256dh: string | null;
  auth: string | null;
}

export interface PushMessage {
  title: string;
  body: string;
  /** Two notices with the same tag show once. */
  tag: string;
  /** Seconds the push service keeps the notice for a device that is off. */
  ttl: number;
  /** In-app path of the closed list (isNotificationRoute), opened by one tap. */
  route?: string | null;
  /** Read by the app when the notice arrives or is tapped. Never a name, a price or an address. */
  data?: Record<string, string>;
  /** Android: the channel the app created, which holds the sound and the vibration. */
  channel?: string;
  /** File inside the app without its extension: res/raw/<sound>.wav on Android, <sound>.caf on the iPhone. */
  sound?: string;
  /** iPhone: may pass the focus mode, because it is worth nothing in a few seconds. */
  urgent?: boolean;
}

/** Title of the notice of each template. A template without a title never goes to a device: the next channel takes it. */
export const PUSH_TITLES: Partial<Record<TemplateName, string>> = {
  proposta_recebida: 'Chegou uma resposta ao seu pedido',
  pedido_expirado: 'Seu pedido foi encerrado',
  atendimento_confirmado: 'Atendimento confirmado',
  atendimento_cancelado: 'Atendimento cancelado',
  confirmar_servico: 'O serviço foi feito?',
  lembrete_atendimento: 'Lembrete de atendimento',
  agendamento_solicitado: 'Alguém quer marcar um horário',
  pagamento_recebido: 'Pagamento recebido',
  orcamento_respondido: 'Resposta a um orçamento seu',
  plantao_oferecido: 'Plantão oferecido a você',
  shift_canceled_by_deletion: 'Um plantão seu foi cancelado',
  booking_canceled_by_deletion: 'Uma reserva sua foi cancelada',
  pedido_novo: 'Pedido novo na sua região',
  chamado_agora: 'Chamado para agora',
  // The result of a review is read inside the app, not on a locked screen
  cadastro_aprovado: 'Novidade no seu cadastro',
  cadastro_pendencia: 'Novidade no seu cadastro',
  cadastro_recusado: 'Novidade no seu cadastro',
  ocupacao_liberada: 'Novidade no seu cadastro',
  motorista_aprovado: 'Novidade no seu cadastro',
  motorista_pendencia: 'Novidade no seu cadastro',
  atualizacao_corrida: 'Atualização da sua corrida',
  corrida_aceita: 'Um motorista aceitou',
  corrida_chegou: 'Seu motorista chegou',
  corrida_concluida: 'Sua corrida terminou',
};
export const PUSH_BODY = 'Toque para ver no WorkEasy.';
/** A device that stays off longer finds the item on the screen, not a stale notice. */
export const PUSH_TTL_SECONDS = 12 * 60 * 60;
/** "The driver is here" is worth nothing an hour later. */
export const PUSH_TTL_OF: Partial<Record<TemplateName, number>> = { corrida_aceita: 10 * 60, corrida_chegou: 10 * 60 };

const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const encode = (value: unknown) => b64(new TextEncoder().encode(JSON.stringify(value)));

const requireSetting = (env: Env, name: string) => {
  const value = env(name);
  if (!value) throw new Error('ride_push_configuration_missing');
  return value;
};

async function jwt(header: Record<string, string>, claims: object, pem: string) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s|\\n/g, '')), c => c.charCodeAt(0));
  const rsa = header.alg === 'RS256';
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der,
    rsa ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } : { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const message = encode(header) + '.' + encode(claims);
  const signature = await crypto.subtle.sign(
    rsa ? 'RSASSA-PKCS1-v1_5' : { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(message),
  );
  return message + '.' + b64(new Uint8Array(signature));
}

const errorCode = async (response: Response): Promise<string> => {
  try {
    const body = await response.json() as { reason?: unknown; error?: { details?: Array<{ errorCode?: unknown }> } };
    return String(body.reason ?? body.error?.details?.find(item => item.errorCode)?.errorCode ?? '');
  } catch {
    return '';
  }
};

/** Sends through APNs or FCM. Rejects when the credential is missing, the sign-in fails or the network does. */
export async function sendNative(
  platform: 'ios' | 'android',
  token: string,
  message: PushMessage,
  env: Env,
  send: FetchLike = fetch,
): Promise<PushResult> {
  const now = Math.floor(Date.now() / 1000);
  const timeout = () => AbortSignal.timeout(8000);
  if (platform === 'ios') {
    const auth = await jwt(
      { alg: 'ES256', kid: requireSetting(env, 'RIDE_APNS_KEY_ID') },
      { iss: requireSetting(env, 'RIDE_APNS_TEAM'), iat: now },
      requireSetting(env, 'RIDE_APNS_PRIVATE_KEY'),
    );
    const host = env('RIDE_APNS_SANDBOX') === 'true' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
    const response = await send('https://' + host + '/3/device/' + encodeURIComponent(token), {
      method: 'POST',
      signal: timeout(),
      headers: {
        authorization: 'bearer ' + auth,
        'apns-topic': 'br.com.workeasy',
        'apns-push-type': 'alert',
        'apns-collapse-id': message.tag,
        'apns-priority': '10',
        'apns-expiration': String(now + message.ttl),
      },
      body: JSON.stringify({
        ...message.data,
        aps: {
          alert: { title: message.title, body: message.body },
          sound: message.sound ? message.sound + '.caf' : 'default',
          ...(message.urgent ? { 'interruption-level': 'time-sensitive' } : {}),
        },
        ...(message.route ? { route: message.route } : {}),
      }),
    });
    if (response.ok) return 'sent';
    return response.status === 410 || (await errorCode(response)) === 'BadDeviceToken' ? 'gone' : 'failed';
  }
  const account = requireSetting(env, 'RIDE_FCM_CLIENT_EMAIL');
  const authUrl = 'https://oauth2.googleapis.com/token';
  const assertion = await jwt({ alg: 'RS256', typ: 'JWT' }, {
    iss: account,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: authUrl,
    iat: now,
    exp: now + 900,
  }, requireSetting(env, 'RIDE_FCM_PRIVATE_KEY'));
  const auth = await send(authUrl, {
    method: 'POST',
    signal: timeout(),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!auth.ok) throw new Error('fcm_auth_failed');
  const access = (await auth.json()).access_token;
  if (typeof access !== 'string' || !access) throw new Error('fcm_auth_failed');
  const project = encodeURIComponent(requireSetting(env, 'RIDE_FCM_PROJECT'));
  const response = await send('https://fcm.googleapis.com/v1/projects/' + project + '/messages:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
    signal: timeout(),
    body: JSON.stringify({
      message: {
        token,
        notification: { title: message.title, body: message.body },
        ...(message.route || message.data ? { data: { ...message.data, ...(message.route ? { route: message.route } : {}) } } : {}),
        android: {
          priority: 'high',
          ttl: message.ttl + 's',
          collapse_key: message.tag,
          notification: {
            tag: message.tag,
            ...(message.channel ? { channel_id: message.channel } : {}),
            ...(message.sound ? { sound: message.sound } : {}),
          },
        },
      },
    }),
  });
  if (response.ok) return 'sent';
  return (await errorCode(response)) === 'UNREGISTERED' ? 'gone' : 'failed';
}

export interface PushSender {
  /** null: the key pair of the browser notices is not configured. */
  vapid: VapidKeys | null;
  /** Site address, the contact the push services ask for. */
  subject?: string;
  env: Env;
  fetch: FetchLike;
}

/** One notice to one device. Never rejects: what goes wrong with a device must not stop the others. */
export async function sendToDevice(device: PushDevice, message: PushMessage, sender: PushSender): Promise<PushResult> {
  try {
    if (device.transport !== 'web') return await sendNative(device.transport, device.token, message, sender.env, sender.fetch);
    if (!sender.vapid || !sender.subject || !device.p256dh || !device.auth) return 'failed';
    return await sendWebPush(
      { endpoint: device.token, p256dh: device.p256dh, auth: device.auth },
      JSON.stringify({ title: message.title, body: message.body, tag: message.tag, route: message.route ?? null }),
      { vapid: sender.vapid, subject: sender.subject, ttl: message.ttl, fetch: sender.fetch },
    );
  } catch {
    return 'failed';
  }
}
