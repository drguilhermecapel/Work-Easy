import { parseRideLiveEvent, type RideLiveTransport } from '../platform/rideLive';
import { db } from './client';

/**
 * Private channel of Supabase Realtime. Joining is allowed by the policy `ride_live_read` (20261222240001) and only the
 * database sends to it. The client tries again on its own after a drop, and says so through `onLive`.
 */
export const supabaseRideLive: RideLiveTransport = {
  open(topic, { onEvent, onLive }) {
    const client = db();
    let open = true;
    const channel = client
      .channel(topic, { config: { private: true } })
      .on('broadcast', { event: '*' }, message => {
        const event = parseRideLiveEvent(message.event, message.payload);
        if (open && event) onEvent(event);
      })
      .subscribe(status => {
        if (open) onLive(status === 'SUBSCRIBED');
      });
    return () => {
      open = false;
      void client.removeChannel(channel);
    };
  },
};
