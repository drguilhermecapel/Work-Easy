import { useRef, useState, type FormEvent } from 'react';
import { Ban } from 'lucide-react';
import ErrorAlert from '../../../ErrorAlert';
import { refusalCode } from '../modeState';
import { card, danger, field } from '../modeState';
import { rideTaxiMoto, type TaxiRouteRefusal as Reason } from '../../../../services/rideTaxiMoto';
import { REFUSAL_REASONS, TAXI_MOTO_REFUSALS } from './labels';

/**
 * The assigned taxi driver refuses the route before leaving for the pickup. The reason is
 * recorded and the leg returns to dispatch for another driver with a valid permit.
 */
export function TaxiRouteRefusal({ legId, onDone }: { legId: string; onDone?: () => void }) {
  const [reason, setReason] = useState<Reason>('road_blocked');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState('');
  const locked = useRef(false);
  // One key per intent (leg, reason, note), kept until it succeeds so a retry repeats it.
  const keys = useRef(new Map<string, string>());
  const needsNote = reason === 'other' && !note.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked.current || needsNote) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    const intent = JSON.stringify([legId, reason, note.trim()]);
    const key = keys.current.get(intent) ?? crypto.randomUUID();
    keys.current.set(intent, key);
    try {
      await rideTaxiMoto.refuseRoute(legId, reason, note.trim() || null, key);
      keys.current.delete(intent);
      setDone('Recusa registrada. O pedido voltou para outros taxistas com permissão.');
      onDone?.();
    } catch (err) {
      setError(err);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const failed = error ? TAXI_MOTO_REFUSALS[refusalCode(error)] : undefined;
  return (
    <section className={card} aria-labelledby={'recusa-' + legId}>
      <h3 id={'recusa-' + legId} className="flex items-center gap-2 font-semibold">
        <Ban aria-hidden="true" />
        Recusar o trajeto do táxi
      </h3>
      <p className="text-sm text-gray-700">
        Ensaio com dados fictícios. Recuse antes de sair para o embarque; o motivo fica registrado.
      </p>
      {done ? (
        <p role="status">{done}</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <fieldset disabled={busy} className="space-y-3">
            <label className="block">
              Motivo da recusa
              <select className={field} value={reason} onChange={(e) => setReason(e.target.value as Reason)}>
                {REFUSAL_REASONS.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              Descrição {reason === 'other' ? '(obrigatória)' : '(opcional)'}
              <textarea className={field} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button type="submit" className={danger} disabled={needsNote}>
              {busy ? 'Registrando…' : 'Recusar trajeto'}
            </button>
          </fieldset>
        </form>
      )}
      {failed ? (
        <p role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          {failed}
        </p>
      ) : (
        <ErrorAlert error={error} />
      )}
    </section>
  );
}
