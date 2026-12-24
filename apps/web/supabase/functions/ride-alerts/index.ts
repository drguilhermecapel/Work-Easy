// Deployment credentials come from the designated APNs/FCM accounts. No
// location, passenger name, fare or endpoint token is logged or sent in an alert.
import { config, must, serve, serviceClient } from "../_runtime/supabase.ts";
import { bearerToken, secretMatches } from "../_shared/secrets.ts";
import { type Alert, sendAlert } from "./providers.ts";

serve(async (req) => {
  if (req.method !== "POST" && req.method !== "HEAD") {
    return new Response(null, { status: 405 });
  }
  if (
    !secretMatches(
      bearerToken(req.headers.get("Authorization")),
      config.rideCronSecret,
    )
  ) return new Response(null, { status: 401 });
  if (req.method === "HEAD") return new Response(null, { status: 204 });
  const db = serviceClient();
  const alerts = must(await db.rpc("claim_ride_offer_alerts")) as Alert[];
  const outcomes = await Promise.allSettled(alerts.map(async (alert) => {
    const result = await sendAlert(alert, (name) => Deno.env.get(name));
    // The address no longer exists: it leaves with everything that waited for it
    if (result === "gone") {
      return must(
        await db.rpc("drop_ride_device", {
          p_device: alert.device,
          p_token: alert.token,
        }),
      );
    }
    must(
      alert.notice
        ? await db.rpc("ack_ride_driver_notice", { p_notice: alert.notice })
        : await db.rpc("ack_ride_alert", {
          p_leg: alert.leg,
          p_device: alert.device,
          p_attempt: alert.attempt,
        }),
    );
  }));
  const delivered = outcomes.filter((outcome) =>
    outcome.status === "fulfilled"
  ).length;
  return Response.json({ claimed: alerts.length, delivered }, {
    status: delivered === alerts.length ? 200 : 503,
  });
});
