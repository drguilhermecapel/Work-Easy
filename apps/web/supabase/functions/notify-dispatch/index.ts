import { config, logError, must, now, serve, serviceClient } from '../_runtime/supabase.ts';
import { channelReporter, channelStatus } from '../_shared/channel-status.ts';
import { type LookupDb, notificationContext } from '../_shared/notification-context.ts';
import type { NotificationRow } from '../_shared/notifications.ts';
import type { PushDevice } from '../_shared/push.ts';
import { parseVapidKeys } from '../_shared/web-push.ts';
import { handler, type NotifyDeps } from './handler.ts';

const lookup: LookupDb = {
  async one(table, select, column, value) {
    return must(await serviceClient().from(table).select(select).eq(column, value).maybeSingle()) as unknown as
      | Record<string, unknown>
      | null;
  },
};

const deps: NotifyDeps = {
  siteUrl: config.siteUrl,
  now,
  logError,
  cronSecret: config.cronSecret,
  whatsapp: config.whatsapp,
  email: config.email,
  push: { vapid: parseVapidKeys(config.webPushVapidPrivate), env: name => Deno.env.get(name) },
  reportChannels: channelReporter(
    () => channelStatus(config, name => Deno.env.get(name)),
    async status => {
      must(await serviceClient().rpc('report_channel_status', { p_status: status }));
    },
    now,
    logError,
  ),
  fetch: (input, init) => fetch(input, init),
  store: {
    async claim(limit) {
      return (must(await serviceClient().rpc('claim_notifications', { p_limit: limit })) as NotificationRow[] | null) ?? [];
    },
    async update(id, patch) {
      must(await serviceClient().from('notifications').update(patch).eq('id', id));
    },
    async devices(userId) {
      return (must(await serviceClient().rpc('notification_devices', { p_user: userId })) as PushDevice[] | null) ?? [];
    },
    async forgetDevice(device) {
      must(await serviceClient().rpc('forget_device', { p_id: device.id, p_token: device.token }));
    },
    context: row => notificationContext(row, lookup),
  },
};

serve(req => handler(req, deps));
