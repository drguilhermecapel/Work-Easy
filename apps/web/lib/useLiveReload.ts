import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadPublicSettings } from '../config/features';
import type { InboxTopic } from './liveInbox';
import { watchSwitches } from './watchSwitches';
import { usePolling } from './usePolling';

// Plan FD-07: rereads a waiting screen when the person's inbox says one of its topics changed. With
// live_updates_enabled off, or without a channel, the screen rereads from time to time as before.

export interface LiveReloadOptions {
  userId: string | null | undefined;
  /** Off while the person fills something in: the change is kept and applied when it comes back on. */
  enabled?: boolean;
  /** Longest wait between two reads while the channel is not delivering. */
  fallbackMs?: number;
  /** Between two reads on this screen's first minutes, while the channel is not delivering. */
  intervalMs?: number;
}

const DEBOUNCE_MS = 250;
/** The channel does not promise delivery, so an open screen still rereads once a minute. */
const SAFETY_MS = 60_000;

export function useLiveReload(
  topics: readonly InboxTopic[],
  reload: (byClock?: true) => void,
  { userId, enabled = true, fallbackMs = 20_000, intervalMs }: LiveReloadOptions,
): void {
  const [on, setOn] = useState(false);
  const [live, setLive] = useState(false);
  const state = useRef({ enabled, reload });
  const missed = useRef(false);
  const topicKey = topics.join();

  useLayoutEffect(() => {
    state.current = { enabled, reload };
  });

  useEffect(() => {
    let active = true;
    const read = () => void loadPublicSettings().then(settings => active && setOn(settings.liveUpdatesEnabled));
    read();
    const stop = watchSwitches(read);
    return () => {
      active = false;
      stop();
    };
  }, []);

  useEffect(() => {
    if (!on || !userId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stop: (() => void) | null = null;
    const ring = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        // A hidden tab rereads when it is shown again (usePolling)
        if (!state.current.enabled) missed.current = true;
        else if (document.visibilityState !== 'hidden') state.current.reload();
      }, DEBOUNCE_MS);
    };
    // Loaded only when the switch is on; if it does not come, the screen keeps rereading on its own
    import('./liveInbox').then(
      ({ listenInbox }) => {
        if (!active) return;
        stop = listenInbox(userId, {
          topics: topicKey.split(',') as InboxTopic[],
          onChange: ring,
          onLive: value => {
            setLive(value);
            // What changed between the first read and the channel being ready
            if (value) ring();
          },
        });
      },
      () => undefined,
    );
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      stop?.();
      setLive(false);
    };
  }, [on, userId, topicKey]);

  useEffect(() => {
    if (!enabled || !missed.current) return;
    missed.current = false;
    state.current.reload();
  }, [enabled]);

  usePolling(reload, {
    enabled,
    ...(intervalMs && !live ? { intervalMs } : {}),
    ...(!on ? {} : live ? { intervalMs: SAFETY_MS, slowIntervalMs: SAFETY_MS } : { slowIntervalMs: fallbackMs }),
  });
}
