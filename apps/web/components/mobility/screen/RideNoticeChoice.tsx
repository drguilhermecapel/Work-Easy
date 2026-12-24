import { useState } from 'react';
import { BellRing } from 'lucide-react';
import { avisosCorrida as t } from '../../../copy/corrida/avisos';
import { useAsync } from '../../../lib/useAsync';
import { getPassengerUpdates } from '../../../services/rideLocalMap';
import Button from '../../ui/Button';

/**
 * Notices of the ride outside the app: accepted, arrived and finished (plan CP-07). Shown only while the channel is
 * open, and off until the person taps.
 */
export default function RideNoticeChoice() {
  const updates = useAsync(() => getPassengerUpdates(), 'avisos');
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!updates.data?.external_available) return null;
  const turn = async (value: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      setOn((await getPassengerUpdates(value)).forward);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const active = on ?? updates.data.forward;
  return <div className="space-y-2">
    <p role="status">{active ? t.ligado : on === false ? t.desligado : ''}</p>
    {failed && <p role="alert">{t.falhou}</p>}
    <Button type="button" variant="simpleSecondary" disabled={busy} onClick={() => void turn(!active)}>
      <BellRing size={20} aria-hidden="true" /> {active ? t.desligar : t.ligar}
    </Button>
  </div>;
}
