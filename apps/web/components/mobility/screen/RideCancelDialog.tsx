import { useRef, useState } from 'react';
import { cancelar as t } from '../../../copy/corrida/mudar';
import { clockTime } from '../../../lib/market';
import { formatCents } from '../../../lib/money';
import { cancelPreview, type CancelPreview } from '../../../services/rideCancel';
import { transitionRide } from '../../../services/rides';
import Button from '../../ui/Button';
import ConfirmDialog from '../../ui/ConfirmDialog';
import { simpleScope } from '../../ui/simpleScope';

interface Props {
  leg: string;
  onCancelled: () => void;
  /** Somebody got in meanwhile: the ride goes on by its state. */
  onChanged: (status: string) => void;
}

const say = (cost: CancelPreview | null) => !cost || (!cost.fee_cents && !cost.free_until) ? t.regra
  : cost.fee_cents ? t.custa(formatCents(cost.fee_cents)) : t.gratisAte(clockTime(cost.free_until!), formatCents(cost.later_cents));

/** Gives up a ride whose driver is on the way, with what it costs in one sentence before the last tap (plans CP-12 and DM-13). */
export default function RideCancelDialog({ leg, onCancelled, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Undefined while it is asked for, and an error when it could not be read: nobody is kept in a ride for that
  const [cost, setCost] = useState<CancelPreview | null | 'error'>();
  const running = useRef(false);
  // The same key after a lost answer: the server cancels once
  const key = useRef('');

  const read = () => cancelPreview(leg).catch(() => 'error' as const);
  const ask = async () => {
    setCost(undefined);
    setOpen(true);
    setCost(await read());
  };

  const cancel = async () => {
    if (running.current || cost === undefined) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    key.current ||= crypto.randomUUID();
    // The free time may have ended with the question open: a new amount is shown before it is accepted
    if (cost && cost !== 'error' && cost.free_until && !cost.fee_cents) {
      const now = await read();
      if (now && now !== 'error' && now.fee_cents) {
        setCost(now);
        running.current = false;
        return setBusy(false);
      }
    }
    try {
      const { status } = await transitionRide(leg, 'cancelled', key.current) as { status: string };
      if (status === 'cancelled') onCancelled();
      else onChanged(status);
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setBusy(false);
      setOpen(false);
    }
  };

  return <div className={simpleScope}>
    <Button type="button" variant="simpleSecondary" onClick={() => void ask()}>{t.botao}</Button>
    {failed && <p role="alert">{t.falhou}</p>}
    <ConfirmDialog open={open} title={t.titulo} confirmLabel={t.sim} cancelLabel={t.continuar} danger busy={busy}
      onConfirm={() => void cancel()} onCancel={() => setOpen(false)}>{cost === undefined ? t.conferindo : cost === 'error' ? t.semConferir : say(cost)}</ConfirmDialog>
  </div>;
}
