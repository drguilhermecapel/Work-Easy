import { type PushMessage, type PushResult, sendNative } from "../_shared/push.ts";

type Env = (name: string) => string | undefined;

/** A row of claim_ride_offer_alerts: a new offer, or news of a ride the driver already has. */
export interface Alert {
  kind: "offer" | "cancelled" | "change";
  notice: string | null;
  leg: string;
  device: string;
  transport: "ios" | "android";
  token: string;
  attempt: number;
  expires_at: string;
}

// Shown on a locked screen: no value, place or name. The channels are created by the app (platform/driverPush.ts).
const TEXTS: Record<
  Alert["kind"],
  Pick<PushMessage, "title" | "body" | "channel" | "sound">
> = {
  offer: {
    title: "Nova corrida para você",
    body: "Toque para ver e responder.",
    channel: "ofertas",
    sound: "oferta",
  },
  cancelled: {
    title: "Corrida cancelada",
    body: "Pare com segurança e toque para ver.",
    channel: "avisos-corrida",
  },
  change: {
    title: "O passageiro pediu uma mudança",
    body: "Pare com segurança e toque para responder.",
    channel: "avisos-corrida",
  },
};

/** What goes to the phone. The app reads the rest from the server, signed in. */
export function alertMessage(alert: Alert, now = Date.now()): PushMessage {
  return {
    ...TEXTS[alert.kind],
    // News of a ride takes the place of its offer in the list of notices
    tag: alert.leg,
    ttl: Math.max(1, Math.ceil((Date.parse(alert.expires_at) - now) / 1000)),
    urgent: true,
    data: { kind: alert.kind, leg: alert.leg, expires_at: alert.expires_at },
  };
}

export async function sendAlert(
  alert: Alert,
  env: Env,
  send: typeof fetch = fetch,
): Promise<Exclude<PushResult, "failed">> {
  const result = await sendNative(
    alert.transport,
    alert.token,
    alertMessage(alert),
    env,
    send,
  );
  if (result === "failed") {
    throw new Error(
      alert.transport === "ios" ? "apns_delivery_failed" : "fcm_delivery_failed",
    );
  }
  return result;
}
