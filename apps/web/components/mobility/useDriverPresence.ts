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
  const { status, offer } = presence;
  useEffect(() => { if (native && data?.available && data.consented) resumePresence(userId); }, [native, data, userId]);
  const seen = useRef({ status, offer });
  useEffect(() => {
    if (seen.current.status === status && seen.current.offer === offer) return;
    seen.current = { status, offer };
    onChange();
    if (status === 'offline') reload();
  }, [status, offer, onChange, reload]);
  return { presence, native, data, loading, reload };
}
