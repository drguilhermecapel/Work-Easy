import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAsync } from '../../lib/useAsync';
import { watchDriverInbox } from '../../services/driverJourney';
import { getRideDashboard, type RideDashboard } from '../../services/rides';

export interface ConsoleActions {
  dashboard: RideDashboard;
  userId: string;
  busy: boolean;
  reload: () => void;
  run: (intent: string, action: (key: string) => Promise<unknown>) => Promise<void>;
}

interface Options {
  /**
   * The driver's own screen (plan DM-04): a routine read does not switch the buttons off, or a tap on the road would be
   * lost. They still wait for the first read, for the one after an action and for the one after the internet is back.
   */
  steady?: boolean;
  refreshMs?: number;
}

/** The driver's panel and the engine of its actions, shared by the full panel and by the driver's own screen. */
export function useDriverConsole(userId: string, { steady = false, refreshMs = 30_000 }: Options = {}) {
  const { data, loading, reload, error: loadError } = useAsync(getRideDashboard, userId);
  const pending = useRef(false);
  const keys = useRef(new Map<string, string>());
  const [working, setWorking] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  // The read made before an action or a lost connection: no longer enough to decide on
  const [outdated, setOutdated] = useState<RideDashboard>();
  const latest = useRef(data);
  useLayoutEffect(() => { latest.current = data; });
  useEffect(() => {
    // Remove expired action tokens on startup. Stored values contain no location or passenger details.
    try {
      for (const key of Object.keys(localStorage).filter(k => k.startsWith('workeasy:ride-intent:'))) {
        try { if (JSON.parse(localStorage.getItem(key) ?? '{}').until<=Date.now()) localStorage.removeItem(key); }
        catch { localStorage.removeItem(key); }
      }
    } catch { /* Private browsing can disable storage. */ }
    const online = () => { setOutdated(latest.current); setOffline(false); reload(); };
    const lost = () => setOffline(true);
    window.addEventListener('online',online);window.addEventListener('offline',lost);
    return () => {window.removeEventListener('online',online);window.removeEventListener('offline',lost);};
  }, [reload]);
  useEffect(() => {
    if (data?.dispatch_waves && data.driver?.online) return watchDriverInbox(userId, () => {
      if (document.visibilityState === 'visible' && !pending.current) reload();
    });
  }, [data?.dispatch_waves,data?.driver?.online,reload,userId]);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!data?.enabled) return;
    const refresh = () => {
      if (document.visibilityState === 'visible' && !pending.current) reload();
    };
    const timer = window.setInterval(refresh, refreshMs);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [data?.enabled, reload, refreshMs]);

  const reading = steady ? !data || data === outdated : loading;
  const refreshDisabled = offline || reading || working;
  const busy = refreshDisabled || loadError !== null;
  const run: ConsoleActions['run'] = async (intent, action) => {
    if (busy || pending.current || !data?.enabled) return;
    pending.current = true;
    setWorking(true);
    setError(null);
    try {
      // Retrying an uncertain response reuses the key for that exact transition.
      // Persist only opaque leg-action tokens. A cold restart may follow a lost response.
      const durable = /^(accept:|decline:|release:|no-show:|[0-9a-f]{8}-)/i.test(intent);
      const storageKey = 'workeasy:ride-intent:'+userId+':'+intent;
      let persisted: string | undefined;
      if (durable) {
        try {
          const record = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as {key:string;until:number}|null;
          if (record && record.until>Date.now()) persisted=record.key;
        } catch { /* Storage may be disabled in a webview. The in-memory key remains available. */ }
      }
      const key = keys.current.get(intent) ?? persisted ?? crypto.randomUUID();
      if (durable) {
        try { localStorage.setItem(storageKey,JSON.stringify({key,until:Date.now()+86400000})); } catch { /* optional storage */ }
      }
      keys.current.set(intent, key);
      await action(key);
      keys.current.delete(intent);
      if (durable) { try { localStorage.removeItem(storageKey); } catch { /* optional storage */ } }
    } catch (err) {
      setError(err);
    } finally {
      pending.current = false;
      setOutdated(latest.current);
      setWorking(false);
      reload();
    }
  };

  return { data, loading, loadError, error, offline, refreshDisabled, busy, run, reload };
}
