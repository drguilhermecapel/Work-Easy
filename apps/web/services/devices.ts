import { db, unwrap } from './client';

/** Tells the server to send, or to stop sending, the notices of this account to this browser (register_device, FD-10). */
export const registerDevice = async (subscription: PushSubscription, enable: boolean): Promise<boolean> => {
  const { p256dh, auth } = subscription.toJSON().keys ?? {};
  return unwrap<boolean>(
    await db().rpc('register_device', {
      p_transport: 'web',
      p_token: subscription.endpoint,
      p_enable: enable,
      ...(enable ? { p_keys: { p256dh, auth } } : {}),
    }),
  );
};
