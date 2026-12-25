import { useEffect, useState } from 'react';
import Button from '../../ui/Button';
import Loading from '../../ui/Loading';
import { leitura as t } from '../../../copy/corrida/leitura';
import { WAIT_MS } from '../../../lib/useRideNetwork';

/**
 * While a ride or driver screen waits for the server: the loading line for at most 8 s, then what happened and one way
 * on. The reading goes on behind the message, so an answer that comes late still opens the screen.
 */
export default function RideLoading({ failed, label, onRetry }: { failed: boolean; label?: string; onRetry: () => void }) {
  const [late, setLate] = useState(false);
  const waiting = !failed && !late;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  if (waiting) return <Loading label={label} lines={2} />;
  return <div className="space-y-4">
    <p role="alert" className="text-base text-gray-700">{t.falhou}</p>
    <Button variant="simple" onClick={() => { setLate(false); onRetry(); }}>{t.tentar}</Button>
  </div>;
}
