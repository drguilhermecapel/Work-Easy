import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

// Plan FD-07: one realtime channel per tab, on the person's own rows of public.user_inbox. A row says "something of
// this topic changed" and nothing else; whoever listens rereads the screen through the same protected reads.

export type InboxTopic = 'requests' | 'proposals' | 'bookings' | 'payments' | 'provider' | 'rides' | 'notices';

export interface InboxListener {
  topics: readonly InboxTopic[];
  onChange: () => void;
  /** Whether the database is delivering changes right now; called on subscribing and on every change of state. */
  onLive: (live: boolean) => void;
}

/** Leaving a screen for another keeps the channel for a moment, so the next one does not connect again. */
const LINGER_MS = 5_000;

const listeners = new Set<InboxListener>();
let channel: RealtimeChannel | null = null;
let owner = '';
let live = false;
let linger: ReturnType<typeof setTimeout> | null = null;
let watchingSignOut = false;

const setLive = (value: boolean) => {
  if (live === value) return;
  live = value;
  for (const listener of [...listeners]) listener.onLive(value);
};

const close = () => {
  if (linger) clearTimeout(linger);
  linger = null;
  const old = channel;
  channel = null;
  owner = '';
  setLive(false);
  if (old) void supabase?.removeChannel(old);
};

const open = (userId: string) => {
  if (!supabase || (channel && owner === userId)) return;
  close();
  owner = userId;
  const mine: RealtimeChannel = supabase.channel(`inbox:${userId}`);
  channel = mine;
  mine
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_inbox', filter: `user_id=eq.${userId}` }, payload => {
      const topic = (payload.new as { topic?: string }).topic;
      for (const listener of [...listeners]) if (listener.topics.some(item => item === topic)) listener.onChange();
    })
    // Joining the channel is not enough: changes flow only after the server says the database side is ready
    .on('system', {}, (payload: { extension?: string; status?: string }) => {
      if (channel === mine && payload.extension === 'postgres_changes') setLive(payload.status === 'ok');
    })
    .subscribe(status => {
      if (channel === mine && status !== 'SUBSCRIBED') setLive(false);
    });
  if (!watchingSignOut) {
    watchingSignOut = true;
    supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') close();
    });
  }
};

/** Listens to the topics of the signed-in person. Returns the function that stops listening. */
export const listenInbox = (userId: string, listener: InboxListener): (() => void) => {
  if (linger) clearTimeout(linger);
  linger = null;
  open(userId);
  listeners.add(listener);
  listener.onLive(live);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && channel) linger = setTimeout(close, LINGER_MS);
  };
};
