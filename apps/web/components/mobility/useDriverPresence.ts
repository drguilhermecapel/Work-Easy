import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAsync } from '../../lib/useAsync';
import { resumePresence } from '../../platform/driverPresence';
import { usePresence } from '../../platform/presenceStore';
import { readDriverPresence } from '../../services/driverPresence';

/** The driver online on this phone: resumes after the system closed the app, and tells the screen when something changed. */
export function useDriverPresence(userId: string, onChange: () => void) {
  const presence = usePresence();
  const { data, loading, reload } = useAsync(readDriverPresence, userId);
  const native = Capacitor.isNativePlatform();
  const { status, offer, pushed } = presence;
  useEffect(() => { if (native && data?.available && data.consented) resumePresence(userId); }, [native, data, userId]);
  const seen = useRef({ status, offer, pushed });
  useEffect(() => {
    if (seen.current.status === status && seen.current.offer === offer && seen.current.pushed === pushed) return;
    seen.current = { status, offer, pushed };
    onChange();
    if (status === 'offline') reload();
  }, [status, offer, pushed, onChange, reload]);
  return { presence, native, data, loading, reload };
}
