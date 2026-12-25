import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import FieldError from '../../components/FieldError';
import RideLoading from '../../components/mobility/screen/RideLoading';
import Button from '../../components/ui/Button';
import Chips from '../../components/ui/Chips';
import { simpleButton, simpleInput, simpleLabel } from '../../components/ui/classes';
import Select from '../../components/ui/Select';
import { useFormFocus } from '../../components/ui/useFormFocus';
import { cidade } from '../../copy/cliente/cidade';
import { espera as t } from '../../copy/corrida/espera';
import { useAsync } from '../../lib/useAsync';
import { joinDriverWaitlist, leaveDriverWaitlist, myDriverWaitlist, type DriverWaitlistEntry } from '../../services/driverWaitlist';

const UFS = Object.entries(cidade.estados).map(([value, name]) => ({ value, label: `${name} (${value})` }));
const CAR = [{ value: 'sim', label: t.sim }, { value: 'nao', label: t.nao }];

function Form({ entry, busy, onSave }: { entry: DriverWaitlistEntry | null; busy: boolean; onSave: (entry: DriverWaitlistEntry) => void }) {
  // The city of the launch comes filled in: for most people the car is the only answer left
  const [uf, setUf] = useState(entry?.uf ?? 'SP');
  const [city, setCity] = useState<string>(entry?.city ?? cidade.estados.SP);
  const [car, setCar] = useState<string | null>(entry ? (entry.has_vehicle ? 'sim' : 'nao') : null);
  // Taps on the button with something missing: it never goes pale, it says what is missing and goes there
  const [attempts, setAttempts] = useState(0);
  const root = useRef<HTMLFormElement>(null);
  useFormFocus(root, false, attempts);
  const noCity = attempts > 0 && city.trim().length < 2;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (city.trim().length < 2 || car === null) return setAttempts(count => count + 1);
    onSave({ uf, city: city.trim(), has_vehicle: car === 'sim' });
  };
  return <form ref={root} onSubmit={send} noValidate className="space-y-4">
    <p>{t.intro}</p>
    <div>
      <label htmlFor="espera-cidade" className={simpleLabel}>{t.cidade}</label>
      <input id="espera-cidade" className={simpleInput} autoComplete="address-level2" maxLength={60} value={city}
        aria-invalid={noCity ? true : undefined} aria-describedby={noCity ? 'espera-cidade-erro' : undefined} onChange={e => setCity(e.target.value)} />
      {noCity && <FieldError id="espera-cidade-erro">{t.faltaCidade}</FieldError>}
    </div>
    <Select label={t.estado} options={UFS} value={uf} onChange={setUf} />
    <Chips legend={t.carro} options={CAR} value={car} error={attempts > 0 && car === null ? t.faltaCarro : null} onChange={setCar} />
    <p>{t.guarda}</p>
    <Button type="submit" variant="simple" disabled={busy}>{busy ? t.salvando : t.entrar}</Button>
  </form>;
}

/**
 * What someone who wants to drive finds while the rides are closed (plan QT-13). With the list closed too
 * (`driver_waitlist_enabled`), or not read, `closed` is shown: the plain sentence of the screen that asked.
 */
export default function DriverWaitlist({ closed }: { closed: ReactNode }) {
  const { data, error, loading, reload } = useAsync(myDriverWaitlist, 'driver-waitlist');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const entry = data?.entry ?? null;
  const waiting = !!entry && !editing;
  const before = useRef<boolean>(undefined);
  useEffect(() => {
    if (!data) return;
    // The change of the screen is announced; the first one leaves the focus where it is
    if (before.current !== undefined && before.current !== waiting) title.current?.focus();
    before.current = waiting;
  }, [data, waiting]);
  if (!data && loading) return <RideLoading label={t.carregando} failed={false} onRetry={reload} />;
  if (!data || (!data.open && !entry)) return <>{closed}<ErrorAlert error={error} withAction onRetry={reload} /></>;
  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try {
      await action();
      setEditing(false);
      reload();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };
  return <section aria-labelledby="espera-titulo" className="max-w-xl space-y-4 text-base text-gray-900">
    <h2 ref={title} id="espera-titulo" tabIndex={-1} className="text-xl font-bold focus:outline-hidden">{waiting ? t.naLista(entry.city) : t.titulo}</h2>
    <ErrorAlert error={failure ?? error} />
    {waiting ? <>
      <p>{t.depois}</p>
      <Link to="/pro/cadastro" className={simpleButton}>{t.enquanto}</Link>
      {data.open && <Button variant="simpleSecondary" disabled={busy} onClick={() => setEditing(true)}>{t.mudar}</Button>}
      <Button variant="simpleSecondary" disabled={busy} onClick={() => void act(leaveDriverWaitlist)}>{t.sair}</Button>
    </> : <Form entry={entry} busy={busy} onSave={answer => void act(() => joinDriverWaitlist(answer))} />}
  </section>;
}
