import { startTransition, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import RideLoading from '../../components/mobility/screen/RideLoading';
import { linkClass } from '../../components/ui/classes';
import { useAuth } from '../../contexts/AuthContext';
import { cadastro as t } from '../../copy/corrida/cadastro';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { getDossierDue, getDriverDossier } from '../../services/driverDossier';
import { getRideDashboard } from '../../services/rides';
import SignupDetails from './SignupDetails';
import SignupPhotos from './SignupPhotos';
import SignupStatus from './SignupStatus';
import { signupState, type SignupReading } from './signupSteps';

const read = async (): Promise<SignupReading> => {
  const dashboard = await getRideDashboard();
  if (!dashboard.enabled || dashboard.simulation) return { dashboard, open: false, dossier: null, due: null };
  const [view, due] = await Promise.all([getDriverDossier(), getDossierDue()]);
  return { dashboard, open: view.open, version: view.version, retentionDays: view.retention_days, dossier: view.dossier ?? null, due };
};

function Steps({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const { data, error, reload } = useAsync(read, userId);
  // The written part opened by hand, over what the server says: to correct it, or to start over
  const [details, setDetails] = useState(false);
  const refresh = () => {
    setDetails(false);
    reload();
  };
  const state = data && signupState(data, todayInSaoPaulo());
  const part = details ? 'dados' : state;
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(part);
  useEffect(() => {
    // A new part is announced and starts at the top; the first one leaves the focus where it is
    if (shown.current && part && shown.current !== part) {
      box.current?.querySelector('h2')?.focus({ preventScroll: true });
      box.current?.scrollIntoView?.({ block: 'start' });
    }
    shown.current = part;
  }, [part]);
  if (!data || !state) return <RideLoading label={t.carregando} failed={!!error} onRetry={reload} />;
  // With the rides closed there is one answer, in one place
  if (!data.dashboard.enabled) return <Navigate to="/motorista" replace />;
  const openDetails = () => {
    // The page still names the last question that was answered: who comes to correct starts at the first one. The
    // router moves in a transition, and so does this, or the last question would flash first
    void navigate('/motorista/cadastro', { replace: true, state: null });
    startTransition(() => setDetails(true));
  };
  return <div ref={box} className="scroll-mt-32 space-y-4">
    {data.dashboard.simulation && <p>{t.teste}</p>}
    <ErrorAlert error={error} />
    {state === 'fechado' ? <p role="status">{t.fechado}</p>
      : details || state === 'carro' || state === 'dados'
        ? <SignupDetails key={data.dossier?.id} reading={data} onSaved={refresh} onExit={() => details ? setDetails(false) : void navigate('/motorista')} />
        : state === 'fotos' ? <SignupPhotos dossier={data.dossier!} onChanged={refresh} onBack={() => setDetails(true)} onDetails={openDetails} />
          : <SignupStatus state={state} reading={data} onChanged={refresh} onDetails={openDetails} />}
    {(state === 'fechado' || state === 'analise' || state === 'devolvido') && !details
      && <p><Link to="/motorista" className={`${linkClass} inline-flex min-h-11 min-w-11 items-center`}>{t.voltar}</Link></p>}
  </div>;
}

/** The driver's registration in steps (plan DM-11). DriverArea decides who comes in, as for the driver's own screen. */
export default function Signup() {
  const { authUser } = useAuth();
  return <div className="mx-auto w-full max-w-xl space-y-4 px-4 py-6 text-base text-gray-900">
    <h1 className="text-xl font-bold">{t.titulo}</h1>
    {authUser && <Steps key={authUser.id} userId={authUser.id} />}
  </div>;
}
