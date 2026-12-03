import { useRef, useState } from 'react';
import { publishServiceProjectNotice } from '../../services/projectPlans';
import ErrorAlert from '../ErrorAlert';

const button = 'rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50';

export default function ProjectNoticePublisher({ bookingId, period, revision }: {
  bookingId: string;
  period: string;
  revision: number;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>();
  const pending = useRef(false);

  const publish = async () => {
    if (pending.current || done) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await publishServiceProjectNotice(bookingId, period, revision);
      setDone(true);
      setOpen(false);
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  };

  return (
    <div className="space-y-2 text-sm">
      {done ? <p role="status">Aviso disponível no atendimento para você e o profissional.</p> : (
        <>
          <button type="button" className={button} aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}>
            {open ? 'Fechar aviso' : 'Preparar aviso ao profissional'}
          </button>
          {open && (
            <div className="space-y-2 rounded-lg border border-gray-200 p-3">
              <p>O aviso pede que o profissional combine com você uma revisão do horário deste atendimento.</p>
              <button type="button" className={button} disabled={busy} onClick={() => void publish()}>
                {busy ? 'Registrando…' : 'Confirmar aviso no atendimento'}
              </button>
              <ErrorAlert error={error} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
