import { useState } from 'react';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { motorista } from '../../copy/corrida/motorista';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { useNow } from '../../lib/useNow';
import { usePolling } from '../../lib/usePolling';
import { cancelPreview, passengerAbsent } from '../../services/rideCancel';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';

const t = motorista.espera;

/** At the pickup: how long the driver still waits and, after it, the way to end a ride nobody came to (plan DM-13). */
export default function PickupWait({ leg, busy, run }: Pick<ConsoleActions, 'busy' | 'run'> & { leg: string }) {
  const { data: rule, loading, reload } = useAsync(() => cancelPreview(leg), leg);
  usePolling(() => { if (!loading) reload(); }, { intervalMs: 20_000 });
  const now = useNow(1000);
  const [asking, setAsking] = useState(false);
  if (!rule?.no_show_at) return null;
  const left = Math.ceil((Date.parse(rule.no_show_at) - now - rule.skew) / 1000);
  if (left > 0) return <p>{t.falta(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)}</p>;
  // The same intent as any cancellation of the driver: the screen never tells it as the passenger's
  const end = () => { setAsking(false); void run(`${leg}:cancelled`, key => passengerAbsent(leg, key)); };
  return <>
    <p>{t.acabou}</p>
    <Button variant="simpleSecondary" disabled={busy} onClick={() => setAsking(true)}>{t.acao}</Button>
    <ConfirmDialog open={asking} title={t.titulo} confirmLabel={t.sim} cancelLabel={t.nao} busy={busy} onConfirm={end} onCancel={() => setAsking(false)}>
      {rule.no_show_cents ? t.comTaxa(formatCents(rule.no_show_cents)) : t.semTaxa}
    </ConfirmDialog>
  </>;
}
