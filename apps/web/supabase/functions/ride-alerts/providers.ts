import { sendNative } from "../_shared/push.ts";

type Env = (name: string) => string | undefined;
const alertText = "Abra o WorkEasy para consultar as ofertas disponíveis.";

/** The offer of a ride on the driver's device: no route, fare or name in the text. */
export async function sendAlert(
  platform: "ios" | "android",
  token: string,
  leg: string,
  env: Env,
  send: typeof fetch = fetch,
) {
  const result = await sendNative(
    platform,
    token,
    { title: "WorkEasy", body: alertText, tag: leg, ttl: 60 },
    env,
    send,
  );
  if (result !== "sent") {
    throw new Error(
      platform === "ios" ? "apns_delivery_failed" : "fcm_delivery_failed",
    );
  }
}
