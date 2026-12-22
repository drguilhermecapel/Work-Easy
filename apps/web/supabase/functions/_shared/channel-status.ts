// Plan FD-12: which channels have a credential in this deployment, as a plain yes or no for the screen
// "O que está ligado". A credential, or any part of one, never leaves this module.
import { type FunctionConfig, emailConfigured, whatsappConfigured } from './config.ts';
import { routersFromEnv } from './ride-router.ts';
import { parseVapidKeys } from './web-push.ts';

export const CHANNELS = [
  'email', 'whatsapp', 'web_push', 'android_push', 'ios_push', 'payments', 'payments_webhook', 'ai', 'route', 'address',
] as const;
export type Channel = (typeof CHANNELS)[number];

type Env = (name: string) => string | undefined;

export function channelStatus(config: FunctionConfig, env: Env): Record<Channel, boolean> {
  const all = (...names: string[]) => names.every(name => Boolean(env(name)?.trim()));
  return {
    email: emailConfigured(config),
    whatsapp: whatsappConfigured(config),
    web_push: Boolean(parseVapidKeys(config.webPushVapidPrivate)),
    android_push: all('RIDE_FCM_CLIENT_EMAIL', 'RIDE_FCM_PRIVATE_KEY', 'RIDE_FCM_PROJECT'),
    ios_push: all('RIDE_APNS_KEY_ID', 'RIDE_APNS_TEAM', 'RIDE_APNS_PRIVATE_KEY'),
    payments: Boolean(config.asaas.apiKey && config.asaas.baseUrl),
    payments_webhook: Boolean(config.asaas.webhookToken),
    ai: Boolean(config.anthropicApiKey),
    route: routersFromEnv(env).length > 0,
    address: all('GEOAPIFY_API_KEY') || all('GEOCODER_URL'),
  };
}

const HOUR = 60 * 60 * 1000;

/** Reports at most once an hour per running instance. A failure is logged and never stops the notices. */
export function channelReporter(
  status: () => Record<Channel, boolean>,
  send: (status: Record<Channel, boolean>) => Promise<void>,
  now: () => Date,
  logError: (error: unknown) => void,
): () => Promise<void> {
  let last = -Infinity;
  return async () => {
    const at = now().getTime();
    if (at - last < HOUR) return;
    last = at;
    try {
      await send(status());
    } catch (error) {
      logError(error);
    }
  };
}
