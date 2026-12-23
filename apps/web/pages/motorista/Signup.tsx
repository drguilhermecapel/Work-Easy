import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import RequireSession from '../../components/RequireSession';
import Button from '../../components/ui/Button';
import { linkClass } from '../../components/ui/classes';
import Loading from '../../components/ui/Loading';
import { useAuth } from '../../contexts/AuthContext';
import { cadastro as t } from '../../copy/corrida/cadastro';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import { getDossierDue, getDriverDossier } from '../../services/driverDossier';
import { getRideDashboard } from '../../services/rides';
import DriverWaitlist from '../mobilidade/DriverWaitlist';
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
  if (!data || !state) return error ? <>
    <ErrorAlert error={error} />
    <Button variant="simple" onClick={reload}>{t.tentar}</Button>
  </> : <Loading label={t.carregando} lines={3} />;
  const openDetails = () => setDetails(true);
  return <div ref={box} className="scroll-mt-32 space-y-4">
    {data.dashboard.enabled && data.dashboard.simulation && <p>{t.teste}</p>}
    <ErrorAlert error={error} />
    {state === 'fechado' ? data.dashboard.enabled || data.dashboard.driver ? <p role="status">{t.fechado}</p> : <DriverWaitlist closed={<p role="status">{t.fechado}</p>} />
      : details || state === 'carro' || state === 'dados'
        ? <SignupDetails key={data.dossier?.id} reading={data} onSaved={refresh} onExit={() => details ? setDetails(false) : void navigate('/motorista')} />
        : state === 'fotos' ? <SignupPhotos dossier={data.dossier!} onChanged={refresh} onDetails={openDetails} />
          : <SignupStatus state={state} reading={data} onChanged={refresh} onDetails={openDetails} />}
    {(state === 'fechado' || state === 'analise' || state === 'devolvido') && !details
      && <p><Link to="/motorista" className={`${linkClass} inline-flex min-h-11 items-center`}>{t.voltar}</Link></p>}
  </div>;
}

/** The driver's registration in steps (plan DM-11), behind `ui_journeys.motorista` as the driver's own screen. */
export default function Signup() {
  const { mode, authUser } = useAuth();
  const journey = useJourney('motorista');
  if (journey.ready && (mode === 'demo' || !journey.isNew)) return <Navigate to="/corridas/motorista" replace />;
  return <div className="mx-auto w-full max-w-xl space-y-4 px-4 py-6 text-base text-gray-900">
    <h1 className="text-xl font-bold">{t.titulo}</h1>
    {journey.ready ? <RequireSession>{authUser && <Steps key={authUser.id} userId={authUser.id} />}</RequireSession> : <Loading label={t.carregando} lines={3} />}
  </div>;
}
