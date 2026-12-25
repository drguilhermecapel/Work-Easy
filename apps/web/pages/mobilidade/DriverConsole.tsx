import { lazy, Suspense, type ComponentType } from 'react';
import { RefreshCw } from 'lucide-react';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { secondaryButton } from '../../components/admin/styles';
import { useAuth } from '../../contexts/AuthContext';
import { useDriverConsole, type ConsoleActions } from './useDriverConsole';

const DriverWaitlist = lazy(() => import('./DriverWaitlist'));

export type { ConsoleActions } from './useDriverConsole';

interface ConsoleProps {
  title: string;
  driverView?: boolean;
  content: ComponentType<ConsoleActions>;
}

function SessionConsole({ title, content: Content, userId, driverView }: ConsoleProps & { userId: string }) {
  const { data, loading, loadError, error, offline, refreshDisabled, busy, run, reload } = useDriverConsole(userId);

  // The operator reads which switch is off, and a driver what it means for the day
  const closed = (
    <p role="status" className="text-sm text-gray-700">
      {driverView ? 'As corridas não estão abertas agora.' : 'O módulo de corridas está desativado neste ambiente.'}
    </p>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={driverView ? "text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl" : "text-2xl font-bold text-gray-900"}>{title}</h1>
        <button type="button" className={driverView ? "inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-50" : secondaryButton} disabled={refreshDisabled} onClick={reload}>
          {driverView && <RefreshCw size={16} aria-hidden="true"/>}Atualizar
        </button>
      </div>
      {offline && <p role="status">Sem conexão. A etapa será conferida no servidor ao reconectar.</p>}
      <ErrorAlert error={loadError ?? error} />
      {loadError && data && !offline && (
        <p role="status">Atualize o painel para retomar as ações de ofertas e trechos.</p>
      )}
      {loading && !data && <PageStatus />}
      {data?.simulation && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          Ensaio com dados fictícios. Os eventos registrados aqui não acionam veículos, cobranças ou repasses reais.
        </p>
      )}
      {data &&
        (data.enabled ? (
          <Content dashboard={data} userId={userId} busy={busy} run={run} reload={reload} />
        ) : driverView && !data.driver ? (
          <Suspense fallback={<PageStatus />}><DriverWaitlist closed={closed} /></Suspense>
        ) : closed)}
    </div>
  );
}

export default function DriverConsole(props: ConsoleProps) {
  const { authUser } = useAuth();
  return authUser ? (
    <SessionConsole key={authUser.id} userId={authUser.id} {...props} />
  ) : (
    <p role="status" className="text-sm text-gray-700">
      Entre com uma conta para acessar o módulo de corridas.
    </p>
  );
}
