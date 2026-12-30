import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import ErrorAlert from '../ErrorAlert';
import { pedido as t } from '../../copy/cliente/pedido';
import { joinWaitlist } from '../../services/requests';
import Button from '../ui/Button';
import { simpleButton } from '../ui/classes';

interface Props {
  /** Where the service is wanted. */
  district: { value: string; name: string };
  occupationSlug: string | null;
  /** The name of the service still to come (config/launchCell.ts). */
  soonService: string;
  /** Null when nobody is signed in: the list needs an account to know who to tell. */
  userId: string | null;
}

/**
 * Waiting list for a service that has not opened yet. It records the account, the place and the service wanted, so the
 * owner sees where the demand is. Nothing is promised: no date and no notice by itself.
 */
const PilotWaitlist: React.FC<Props> = ({ district, occupationSlug, soonService, userId }) => {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const join = async () => {
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      await joinWaitlist({ userId, neighborhoodId: district.value, occupationSlug });
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-amber-100 bg-amber-50 p-5 text-base text-gray-800">
      <p role="status" className="font-semibold">
        {done ? t.anotadoServico(soonService, district.name) : t.emBreve(soonService)}
      </p>
      <p>{t.emBreveAjuda}</p>
      <ErrorAlert error={error} />
      {done ? null : userId ? (
        <Button variant="simple" disabled={busy} onClick={() => void join()}>
          {busy ? t.anotando : t.anotarServico}
        </Button>
      ) : (
        <Link to={`/entrar?next=${encodeURIComponent('/pedido')}`} className={simpleButton}>
          {t.entrarEspera}
        </Link>
      )}
    </div>
  );
};

export default PilotWaitlist;
