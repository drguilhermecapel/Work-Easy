import { useRef, useState } from 'react';
import { cancelar as t } from '../../../copy/corrida/mudar';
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

/** Gives up a ride whose driver is on the way, with the rule in one sentence before the last tap (plan CP-12). */
export default function RideCancelDialog({ leg, onCancelled, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const running = useRef(false);
  // The same key after a lost answer: the server cancels once
  const key = useRef('');

  const cancel = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    key.current ||= crypto.randomUUID();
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
    <Button type="button" variant="simpleSecondary" onClick={() => setOpen(true)}>{t.botao}</Button>
    {failed && <p role="alert">{t.falhou}</p>}
    <ConfirmDialog open={open} title={t.titulo} confirmLabel={t.sim} cancelLabel={t.continuar} danger busy={busy}
      onConfirm={() => void cancel()} onCancel={() => setOpen(false)}>{t.regra}</ConfirmDialog>
  </div>;
}
