// notify-dispatch (scheduler, CRON_SECRET): claims due notifications with
// claim_notifications and delivers them through the WhatsApp Cloud API
// (approved templates) or Resend. Without credentials a notification is
// marked `skipped`; temporary failures go back to the queue with backoff.
//
// Channel order (FD-09): a row queued with notify_failover_enabled on carries the
// channels still to try in `next_channels`. When the current channel has no
// credential, no contact or fails for good, the run moves on to the next one at
// once and records the channel it ended on; `skipped` only when the list is over.
// A temporary failure is retried later on the same channel. A row without
// `next_channels` (switch off) is handled exactly as before.
//
// Device channel (FD-10): the notice goes to every active device of the person. One that took it is enough. An
// address the push service no longer knows is deleted at once; without a device, or when every device failed, the
// next channel takes over in the same run. The text is fixed per template (PUSH_TITLES), without personal data.
//
// Time: an Edge Function is cut at its wall-clock limit (150 s on the free
// plan), so the run keeps a budget (`budgetMs`, default 100 s). Each request is
// capped by what is left of it, and rows claimed but not reached are returned
// to the queue untouched instead of staying in `sending`. A failed row update
// is logged and does not stop the rest of the batch.

import type { FetchLike } from '../_shared/asaas-client.ts';
import type { FunctionConfig } from '../_shared/config.ts';
import { type BaseDeps, corsOf, validated } from '../_shared/handler-kit.ts';
import { HttpError, readJson, route } from '../_shared/http.ts';
import {
  buildResendEmail, buildWhatsAppTemplate, isNotificationRoute, isRetryableStatus, isTemplateName, nextNotificationState,
  type NotificationRow, type NotificationUpdate, releaseNotification, resolveParams, RESEND_URL, type SendOutcome, TemplateError,
  type TemplateName, whatsAppUrl,
} from '../_shared/notifications.ts';
import { PUSH_BODY, PUSH_TITLES, PUSH_TTL_OF, PUSH_TTL_SECONDS, type PushDevice, type PushSender, sendToDevice } from '../_shared/push.ts';
import type { NotificationChannel } from '../_shared/types.ts';
import { bearerToken, secretMatches } from '../_shared/secrets.ts';
import { int, object, optional } from '../_shared/validate.ts';

export interface NotifyDeps extends BaseDeps {
  cronSecret?: string;
  /** Time the run may spend sending, in ms (default 100 s). */
  budgetMs?: number;
  whatsapp: FunctionConfig['whatsapp'];
  email: FunctionConfig['email'];
  /** Credentials of the device notices; absent = the next channel takes over. */
  push?: Pick<PushSender, 'vapid' | 'env'>;
  /** Tells the database which channels have a credential, as yes or no (FD-12). */
  reportChannels?(): Promise<void>;
  fetch: FetchLike;
  store: {
    claim(limit: number): Promise<NotificationRow[]>;
    update(id: string, patch: NotificationUpdate): Promise<void>;
    /**
     * Values the template needs that notifications.params lacks (occupation,
     * other party, payer, neighborhood), looked up by the ids in params.
     * Rejects on a database failure, which the run treats as retryable.
     */
    context?(row: NotificationRow): Promise<Record<string, unknown>>;
    /** Active devices of a person (notification_devices). */
    devices?(userId: string): Promise<PushDevice[]>;
    /** Deletes a device whose address the push service no longer knows. */
    forgetDevice?(device: PushDevice): Promise<void>;
  };
}

const Body = object({ limit: optional(int({ min: 1, max: 100 })) });

export const DEFAULT_BUDGET_MS = 100_000;
const REQUEST_TIMEOUT_MS = 10_000;

async function providerError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: string } | string; message?: string };
    const message = typeof body.error === 'string' ? body.error : body.error?.message ?? body.message;
    return `http_${response.status}${message ? `: ${String(message).slice(0, 200)}` : ''}`;
  } catch {
    return `http_${response.status}`;
  }
}

async function post(
  deps: NotifyDeps,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
): Promise<SendOutcome> {
  try {
    const response = await deps.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return { kind: 'sent' };
    return { kind: 'error', reason: await providerError(response), retryable: isRetryableStatus(response.status) };
  } catch (error) {
    return { kind: 'error', reason: `network: ${error instanceof Error ? error.message : 'erro'}`, retryable: true };
  }
}

async function paramsFor(row: NotificationRow, template: TemplateName, deps: NotifyDeps): Promise<unknown> {
  const context = deps.store.context ? await deps.store.context(row) : {};
  return resolveParams(template, row.params, context);
}

async function deliverToDevices(
  row: NotificationRow & { user_id: string; template: TemplateName },
  route: string | null,
  deps: NotifyDeps,
): Promise<SendOutcome> {
  const title = PUSH_TITLES[row.template];
  if (!title || !deps.push || !deps.store.devices) return { kind: 'skipped', reason: 'push_not_available' };
  const { vapid, env } = deps.push;
  const devices = await deps.store.devices(row.user_id);
  if (devices.length === 0) return { kind: 'skipped', reason: 'no_device' };
  const message = { title, body: PUSH_BODY, tag: row.id, ttl: PUSH_TTL_OF[row.template] ?? PUSH_TTL_SECONDS, route };
  const results = await Promise.all(devices.map(async device => {
    const result = await sendToDevice(device, message, { vapid, env, subject: deps.siteUrl, fetch: deps.fetch });
    // Not deleted now, it is on the next notice: the answer of the others does not wait for this
    if (result === 'gone') await deps.store.forgetDevice?.(device).catch(deps.logError);
    return result;
  }));
  if (results.includes('sent')) return { kind: 'sent' };
  if (!results.includes('failed')) return { kind: 'skipped', reason: 'no_device' };
  // Another channel now is better than this one in a few minutes; with no other, try again later
  return row.next_channels?.length ? { kind: 'skipped', reason: 'push_failed' } : { kind: 'error', reason: 'push_failed', retryable: true };
}

export async function deliver(row: NotificationRow, deps: NotifyDeps, timeoutMs = REQUEST_TIMEOUT_MS): Promise<SendOutcome> {
  // Only approved templates reach a recipient, and only from a row that names a user: the
  // triggers queue each message for a confirmed contact of that user. Neither case is retried.
  if (!isTemplateName(row.template)) return { kind: 'error', reason: `unknown_template: ${row.template}`, retryable: false };
  if (!row.user_id) return { kind: 'skipped', reason: 'unlinked_recipient' };
  // A path outside the closed list is refused: the message then links to the site itself
  const route = isNotificationRoute(row.route) ? row.route : null;
  try {
    if (row.channel === 'push') {
      return await deliverToDevices({ ...row, user_id: row.user_id, template: row.template }, route, deps);
    }
    if (row.channel === 'whatsapp') {
      const { token, phoneNumberId, graphVersion } = deps.whatsapp;
      if (!token || !phoneNumberId) return { kind: 'skipped', reason: 'whatsapp_not_configured' };
      if (!row.phone) return { kind: 'skipped', reason: 'missing_phone' };
      const message = buildWhatsAppTemplate({ to: row.phone, template: row.template, params: await paramsFor(row, row.template, deps), route });
      return await post(deps, whatsAppUrl(phoneNumberId, graphVersion), { Authorization: `Bearer ${token}` }, message, timeoutMs);
    }
    if (row.channel === 'email') {
      const { resendApiKey, from } = deps.email;
      if (!resendApiKey || !from) return { kind: 'skipped', reason: 'email_not_configured' };
      if (!row.email) return { kind: 'skipped', reason: 'missing_email' };
      const email = buildResendEmail({
        from, to: row.email, template: row.template, params: await paramsFor(row, row.template, deps), siteUrl: deps.siteUrl, route,
      });
      return await post(
        deps,
        RESEND_URL,
        { Authorization: `Bearer ${resendApiKey}`, 'Idempotency-Key': `notification-${row.id}` },
        email,
        timeoutMs,
      );
    }
    return { kind: 'error', reason: `unknown_channel: ${String(row.channel)}`, retryable: false };
  } catch (error) {
    if (error instanceof TemplateError) return { kind: 'error', reason: `invalid_params: ${error.message}`, retryable: false };
    throw error;
  }
}

/** Row-level outcomes that no other channel can change. */
const ROW_LEVEL = /^(unknown_template|unlinked_recipient)/;

const movesOn = (outcome: SendOutcome): outcome is Exclude<SendOutcome, { kind: 'sent' }> =>
  (outcome.kind === 'skipped' || (outcome.kind === 'error' && !outcome.retryable)) && !ROW_LEVEL.test(outcome.reason);

export interface Delivery {
  outcome: SendOutcome;
  /** Set when the run moved on from the claimed channel. */
  channel?: NotificationChannel;
  next_channels?: NotificationChannel[];
  /** The time budget ran out before the next channel could be tried. */
  outOfTime?: boolean;
}

/**
 * Tries the row's channel and, while it has no credential, no contact or fails for good, the next ones
 * in `next_channels`. A skipped row records every channel it passed, in order.
 */
export async function deliverInOrder(row: NotificationRow, deps: NotifyDeps, timeout: () => number): Promise<Delivery> {
  let channel = row.channel;
  const rest = [...(row.next_channels ?? [])];
  const passed: string[] = [];
  for (;;) {
    let outcome: SendOutcome;
    try {
      outcome = await deliver({ ...row, channel }, deps, timeout());
    } catch (error) {
      deps.logError(error);
      outcome = { kind: 'error', reason: 'internal', retryable: true };
    }
    const moved = channel !== row.channel ? { channel, next_channels: rest } : {};
    if (!movesOn(outcome) || rest.length === 0) {
      if (outcome.kind === 'skipped' && passed.length) outcome = { kind: 'skipped', reason: [...passed, outcome.reason].join(', ') };
      return { outcome, ...moved };
    }
    passed.push(outcome.reason);
    channel = rest.shift() as NotificationChannel;
    if (timeout() <= 0) return { outcome, channel, next_channels: rest, outOfTime: true };
  }
}

export async function handler(req: Request, deps: NotifyDeps): Promise<Response> {
  const response = await route(req, { methods: ['POST', 'HEAD'], ...corsOf(deps), onError: deps.logError }, async () => {
    if (!deps.cronSecret) throw new HttpError(503, 'cron_not_configured', 'CRON_SECRET não configurado no servidor.');
    const received = req.headers.get('x-cron-secret') ?? bearerToken(req.headers.get('Authorization'));
    if (!secretMatches(received, deps.cronSecret)) throw new HttpError(401, 'unauthorized', 'Segredo do agendador inválido.');
    if (req.method === 'HEAD') return { data: null };

    const input = validated(Body, await readJson(req));
    const rows = await deps.store.claim(input.limit ?? 50);
    await deps.reportChannels?.();
    const summary = { claimed: rows.length, sent: 0, skipped: 0, retried: 0, failed: 0, released: 0 };
    const startedAt = deps.now().getTime();
    const budget = deps.budgetMs ?? DEFAULT_BUDGET_MS;
    const remaining = () => budget - (deps.now().getTime() - startedAt);

    const save = async (row: NotificationRow, patch: NotificationUpdate): Promise<boolean> => {
      try {
        await deps.store.update(row.id, patch);
        return true;
      } catch (error) {
        // The row stays in `sending`; the claim function takes stale ones back
        deps.logError(error);
        return false;
      }
    };

    for (const row of rows) {
      if (remaining() <= 0) {
        if (await save(row, releaseNotification(row.attempts))) summary.released++;
        continue;
      }
      const delivery = await deliverInOrder(row, deps, () => Math.min(REQUEST_TIMEOUT_MS, remaining()));
      const moved = delivery.channel ? { channel: delivery.channel, next_channels: delivery.next_channels ?? [] } : {};
      if (delivery.outOfTime) {
        // Back to the queue on the channel it reached, without spending an attempt
        if (await save(row, { ...releaseNotification(row.attempts), ...moved })) summary.released++;
        continue;
      }
      const patch: NotificationUpdate = { ...nextNotificationState(delivery.outcome, row.attempts, deps.now()), ...moved };
      if (!(await save(row, patch))) continue;
      if (patch.status === 'sent') summary.sent++;
      else if (patch.status === 'skipped') summary.skipped++;
      else if (patch.status === 'queued') summary.retried++;
      else summary.failed++;
    }
    return { data: summary };
  });
  if (req.method !== 'HEAD') return response;

  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(null, { status: response.ok ? 204 : response.status, headers });
}
