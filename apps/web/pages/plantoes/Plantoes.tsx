import { Suspense, lazy, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight, Bell, BriefcaseBusiness, CalendarDays, CalendarOff, ClipboardList,
  Clock3, RefreshCw, Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync } from '../../lib/useAsync';
import { teamDashboard } from '../../services/teamShifts';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import TermsGate from '../../components/TermsGate';
import Button from '../../components/ui/Button';
import Field from '../../components/ui/Field';
import { inputClass, secondaryButton } from '../../components/ui/classes';
import { scopedDashboard } from '../../components/plantoes/agenda';

const Escala = lazy(() => import('../../components/plantoes/Escala'));
const Trocas = lazy(() => import('../../components/plantoes/Trocas'));
const Equipes = lazy(() => import('../../components/plantoes/Equipes'));
const Ausencias = lazy(() => import('../../components/plantoes/Ausencias'));
const Comunicacao = lazy(() => import('../../components/plantoes/Comunicacao'));
const Ponto = lazy(() => import('../../components/plantoes/Ponto'));
const Fechamento = lazy(() => import('../../components/plantoes/Fechamento'));

const tabs = [
  ['agenda', 'Agenda', CalendarDays],
  ['vagas', 'Vagas', BriefcaseBusiness],
  ['trocas', 'Trocas', ArrowLeftRight],
  ['ponto', 'Ponto', Clock3],
  ['fechamento', 'Relatórios', ClipboardList],
  ['equipes', 'Equipes', Users],
  ['ausencias', 'Ausências', CalendarOff],
  ['avisos', 'Avisos', Bell],
] as const;

const load = async () => ({ dashboard: await teamDashboard(), now: Date.now() });

function Painel({ manager, userId }: { manager: boolean; userId: string }) {
  const [params, setParams] = useSearchParams();
  const { loading, error, data, reload } = useAsync(load, userId);
  useEffect(() => {
    const update = () => { if (document.visibilityState === 'visible') reload(); };
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [reload]);

  if (!data && loading) return <PageStatus variant="skeleton" />;
  if (!data) return <div className="space-y-3"><ErrorAlert error={error} /><Button onClick={reload}>Tentar novamente</Button></div>;

  const role = scopedDashboard(data.dashboard, manager);
  const teams = role.teams;
  const firstAccess = !teams.length && !role.shifts.length;
  const sections = tabs.filter(([id]) => !manager || id !== 'ausencias');
  const active = firstAccess ? 'equipes' : sections.find(([id]) => id === params.get('aba'))?.[0] ?? 'agenda';
  const showTeamSelector = !['ausencias', 'equipes', 'avisos'].includes(active) && teams.length > 1;
  const teamId = showTeamSelector ? teams.find(team => team.id === params.get('equipe'))?.id : undefined;
  const dashboard = teamId ? scopedDashboard(data.dashboard, manager, teamId) : role;
  const props = { dashboard, manager, refresh: reload, now: data.now };
  const attendance = { manager, teamId, refresh: reload, updatedAt: data.now };
  const href = (tab: string) => `?aba=${tab}${teamId ? `&equipe=${teamId}` : ''}`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <p className="text-sm text-gray-600">
          <span className="hidden sm:inline">{manager ? 'Gerencie as escalas das suas equipes.' : 'Consulte seus plantões e as vagas das suas equipes.'} </span>
          Horário de Brasília
        </p>
        <Button variant="secondary" onClick={reload} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" /> <span className="max-sm:sr-only">{loading ? 'Atualizando…' : 'Atualizar'}</span>
        </Button>
      </div>
      <ErrorAlert error={error} />
      {!firstAccess && <nav aria-label="Seções de plantões"
        className={`grid grid-cols-4 rounded-2xl border border-gray-100 bg-white p-1 gap-1 text-xs sm:text-sm ${manager ? 'md:grid-cols-7' : 'md:grid-cols-8'}`}>
        {sections.map(([id, label, Icon]) => (
          <Link to={href(id)} key={id} aria-current={active === id ? 'page' : undefined}
            className={`rounded-xl flex flex-col justify-center items-center gap-1 py-2.5 font-semibold ${active === id ? 'bg-primary text-white' : 'text-gray-700 hover:bg-gray-50'}`}>
            <Icon size={18} aria-hidden="true" />{label}
          </Link>
        ))}
      </nav>}
      {showTeamSelector && <Field id="filtro-equipe" label="Equipe" className="max-w-md">
        <select id="filtro-equipe" value={teamId ?? ''} className={inputClass} onChange={event => {
          const next = new URLSearchParams(params);
          next.delete('turno');
          if (event.target.value) next.set('equipe', event.target.value);
          else next.delete('equipe');
          setParams(next);
        }}>
          <option value="">Todas as equipes</option>
          {teams.map(team => <option value={team.id} key={team.id}>{team.name} · {team.unit} · {team.sector}</option>)}
        </select>
      </Field>}
      <Suspense fallback={<PageStatus />}>
        {active === 'agenda' && <Escala {...props} />}
        {active === 'vagas' && <Escala {...props} key={teamId ?? 'todas'} vacancies />}
        {active === 'trocas' && <Trocas {...props} key={teamId ?? 'todas'} />}
        {active === 'equipes' && <Equipes {...props} />}
        {active === 'ausencias' && <Ausencias {...props} />}
        {active === 'avisos' && <Comunicacao dashboard={dashboard} refresh={reload} />}
        {active === 'ponto' && <Ponto {...attendance} />}
        {active === 'fechamento' && <Fechamento key={teamId ?? 'todas'} {...attendance} />}
      </Suspense>
    </>
  );
}

export default function Plantoes({ manager = false }: { manager?: boolean }) {
  const auth = useAuth();
  const title = manager ? 'Gestão de plantões' : 'Meus plantões';
  if (auth.mode === 'demo') {
    return (
      <BackendNotice title={title}>
        <p>As escalas são privadas e exigem uma conta com acesso à equipe. Os plantões ficam disponíveis na versão com login.</p>
      </BackendNotice>
    );
  }
  const userId = auth.authUser?.id ?? '';
  return (
    <RequireSession>
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-4 text-gray-800">
        <header className="flex items-center gap-3 flex-wrap justify-between">
          <h1 className="font-bold text-lg sm:text-2xl">{title}</h1>
          <Link to={manager ? '/plantoes' : '/plantoes/gestao'} className={secondaryButton}
            aria-label={manager ? 'Meus plantões' : 'Gerenciar equipes'}>
            <Users aria-hidden="true" size={16} className="hidden sm:inline" />
            <span className="hidden sm:inline">{manager ? 'Meus plantões' : 'Gerenciar equipes'}</span>
            <span className="sm:hidden">{manager ? 'Agenda' : 'Gestão'}</span>
          </Link>
        </header>
        <TermsGate userId={userId}>
          <Painel manager={manager} userId={userId} key={`${userId}-${manager}`} />
        </TermsGate>
      </div>
    </RequireSession>
  );
}
