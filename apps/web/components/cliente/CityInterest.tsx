import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import Select from '../ui/Select';
import { simpleButton, simpleInput, simpleLabel } from '../ui/classes';
import { cidade as t } from '../../copy/cliente/cidade';
import { useAuth } from '../../contexts/AuthContext';
import { useDraft } from '../../lib/useDraft';
import { joinCityWaitlist, registerCityInterest } from '../../services/cityInterest';

// Plan SC-07: "Não é de São Paulo?" opens, in place, the question of the city. Without an account the database only
// adds 1 to the city's counter; "Quero receber aviso" needs an account and keeps the person on the city's list.
// The answers are kept for a day, so signing in on the way comes back with them filled.

interface Draft {
  open: boolean;
  uf: string;
  city: string;
  /** Already counted: coming back from sign-in goes straight to the waiting list. */
  registered: boolean;
}

const UFS = Object.keys(t.estados) as Array<keyof typeof t.estados>;
const UF_OPTIONS = UFS.map(uf => ({ value: uf, label: `${t.estados[uf]} (${uf})` }));

const CityInterest: React.FC = () => {
  const auth = useAuth();
  const location = useLocation();
  const [draft, setDraft, forget] = useDraft<Draft>('cidade', { open: false, uf: '', city: '', registered: false });
  const [stage, setStage] = useState<'ask' | 'registered' | 'served' | 'waiting'>(draft.registered ? 'registered' : 'ask');
  const [waitingFor, setWaitingFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const signedIn = auth.isAuthenticated && !!auth.authUser;
  const ready = draft.uf !== '' && draft.city.trim().length >= 2;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const register = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || busy) return;
    void run(async () => {
      const answer = await registerCityInterest(draft.uf, draft.city);
      setStage(answer.served ? 'served' : 'registered');
      if (!answer.served) setDraft({ ...draft, registered: true });
    });
  };

  const join = () =>
    run(async () => {
      const answer = await joinCityWaitlist(draft.uf, draft.city);
      setWaitingFor(draft.city.trim());
      setStage(answer.served ? 'served' : 'waiting');
      forget();
    });

  if (!draft.open) {
    return (
      <LinkButton
        onClick={() => setDraft({ ...draft, open: true })}
        className="inline-flex items-center gap-2 text-base font-medium underline-offset-2"
        aria-expanded="false"
      >
        <MapPin size={16} aria-hidden="true" /> {t.abrir}
      </LinkButton>
    );
  }

  return (
    <section aria-labelledby="cidade-titulo" className="space-y-4 rounded-2xl border border-gray-100 bg-white p-5">
      <h2 id="cidade-titulo" className="text-lg font-bold text-gray-800">
        {t.titulo}
      </h2>
      {stage === 'ask' && (
        <form onSubmit={register} noValidate className="space-y-4">
          <Select label={t.estado} options={UF_OPTIONS} value={draft.uf || null} onChange={uf => setDraft({ ...draft, uf })} />
          <div>
            <label htmlFor="cidade-nome" className={simpleLabel}>
              {t.cidade}
            </label>
            <input
              id="cidade-nome"
              className={simpleInput}
              autoComplete="address-level2"
              maxLength={60}
              placeholder={t.cidadeAjuda}
              value={draft.city}
              onChange={e => setDraft({ ...draft, city: e.target.value })}
            />
          </div>
          <p className="text-sm text-gray-600">{t.semDado}</p>
          <ErrorAlert error={error} />
          <Button type="submit" variant="simple" disabled={!ready || busy}>
            {busy ? t.registrando : t.registrar}
          </Button>
        </form>
      )}
      {stage === 'served' && (
        <p role="status" className="text-base text-gray-800">
          {t.servida}
        </p>
      )}
      {stage === 'registered' && (
        <div className="space-y-3">
          <p role="status" className="text-base text-gray-800">
            {t.honesto}
          </p>
          <p className="text-base text-gray-700">{t.avisarAjuda}</p>
          <ErrorAlert error={error} />
          {signedIn ? (
            <Button variant="simple" disabled={busy} onClick={() => void join()}>
              {t.avisar}
            </Button>
          ) : (
            <Link
              to={`/entrar?next=${encodeURIComponent(location.pathname + location.search)}`}
              className={simpleButton}
            >
              {t.entrar}
            </Link>
          )}
        </div>
      )}
      {stage === 'waiting' && (
        <p role="status" className="text-base text-gray-800">
          {t.avisado(waitingFor)}
        </p>
      )}
      {stage !== 'waiting' && (
        <Button
          variant="simpleSecondary"
          onClick={() => {
            forget();
            setStage('ask');
          }}
        >
          {t.fechar}
        </Button>
      )}
    </section>
  );
};

export default CityInterest;
