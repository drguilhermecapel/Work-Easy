import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import RideLoading from '../../components/mobility/screen/RideLoading';
import RequireSession from '../../components/RequireSession';
import { linkClass, simpleButton, simpleSecondaryButton } from '../../components/ui/classes';
import { useAuth } from '../../contexts/AuthContext';
import { motorista as t } from '../../copy/corrida/motorista';
import { useAsync } from '../../lib/useAsync';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { driverWaitlistOpen } from '../../services/driverWaitlist';

/** Rides closed, for who does not drive here yet: something else to do, instead of a button that repeats the same answer. */
export function DriverClosed({ visitor = false }: { visitor?: boolean }) {
  const { search } = useLocation();
  // Not read, or closed: the list is not mentioned
  const list = useAsync(() => visitor ? driverWaitlistOpen().catch(() => false) : Promise.resolve(false), `lista-motorista:${visitor}`);
  return <>
    <p role="status">{t.fechado.texto}</p>
    {list.data && <>
      <p>{t.fechado.avisar}</p>
      <Link to="/entrar?next=%2Fmotorista" className={simpleButton}>{t.fechado.entrarNaLista}</Link>
    </>}
    <Link to="/pro/cadastro" className={list.data ? simpleSecondaryButton : simpleButton}>{t.fechado.servicos}</Link>
    <Link to="/" className={simpleSecondaryButton}>{t.fechado.inicio}</Link>
    {/* A driver who is signed out keeps what a notice asked to open (platform/driverPush.ts) */}
    {visitor && <p><Link to={'/entrar?next=' + encodeURIComponent('/motorista' + search)} className={`${linkClass} inline-flex min-h-11 items-center`}>{t.fechado.jaSou}</Link></p>}
  </>;
}

function VisitorDoor({ children }: { children: ReactNode }) {
  const network = useRideNetwork();
  if (network.open) return children;
  return <div className="mx-auto w-full max-w-xl space-y-4 px-4 py-6 text-base text-gray-900">
    <h1 className="text-2xl font-bold">{t.titulo}</h1>
    {network.loading || network.failed ? <RideLoading label={t.carregando} failed={network.failed} onRetry={network.retry} /> : <DriverClosed visitor />}
  </div>;
}

/**
 * The way into the driver's screens (DD235): with the rides closed, a visitor gets the answer before an account is asked
 * for. With the rides open, or signed in, the session decides as everywhere else.
 */
export default function DriverDoor({ children }: { children: ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  const inside = <RequireSession>{children}</RequireSession>;
  return loading || isAuthenticated ? inside : <VisitorDoor>{inside}</VisitorDoor>;
}
