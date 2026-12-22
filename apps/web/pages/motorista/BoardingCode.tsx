import { useId, useState, type FormEvent } from 'react';
import Button from '../../components/ui/Button';
import { simpleInput, simpleLabel } from '../../components/ui/classes';
import { motorista } from '../../copy/corrida/motorista';
import { safety } from '../../services/rideSafety';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';

const t = motorista.local;

/** The passenger says the code, the driver types it, and the ride starts. */
export default function BoardingCode({ leg, busy, run }: Pick<ConsoleActions, 'busy' | 'run'> & { leg: string }) {
  const id = useId();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const start = (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6) return setError(t.codigoCurto);
    setError('');
    // The code never goes to the storage of the phone: this intent stays in memory
    void run(`board:${leg}:${code}`, async key => {
      const answer = await safety.board(leg, code, key);
      if (!answer.ok) setError(answer.reason === 'locked' ? t.codigoTravado : answer.reason === 'unavailable' ? t.codigoAusente : t.codigoErrado);
    });
  };
  return <form onSubmit={start} noValidate className="space-y-3">
    <div>
      <label htmlFor={id} className={simpleLabel}>{t.codigo}</label>
      <p id={`${id}-dica`} className="mb-2">{t.codigoDica}</p>
      <input id={id} className={`${simpleInput} text-center text-2xl font-bold`} inputMode="numeric" autoComplete="off" maxLength={6} value={code}
        aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-erro ${id}-dica` : `${id}-dica`}
        onChange={event => { setCode(event.target.value.replace(/\D/g, '')); setError(''); }} />
      {error && <p id={`${id}-erro`} role="alert" className="mt-2 font-semibold text-red-700">{error}</p>}
    </div>
    <Button type="submit" variant="simple" disabled={busy}>{t.iniciar}</Button>
  </form>;
}
