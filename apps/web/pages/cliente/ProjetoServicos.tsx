import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { findOccupation, OCCUPATIONS } from '../../catalog';
import BackendNotice from '../../components/BackendNotice';
import { formatPeriod } from '../../components/cliente/format';
import ProjectNoticePublisher from '../../components/cliente/ProjectNoticePublisher';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import { useAuth } from '../../contexts/AuthContext';
import { isProjectOrderValid, readProjectDraft, saveProjectDraft, type ProjectDraft, type ProjectStep } from '../../lib/projectDraft';
import { backendEnabled } from '../../lib/supabase';
import { parseTstzRange } from '../../lib/tstzrange';
import { useAsync, type AsyncState } from '../../lib/useAsync';
import { listMyRequestBookings, type BookingStatus } from '../../services/bookings';
import { getMyProjectPlan, saveMyProjectPlan } from '../../services/projectPlans';
import { listMyRequestSummaries } from '../../services/requests';
import { searchOccupations } from '../../utils/search';
import { BOOKING_STATUS_LABELS, formatDate, REQUEST_STATUS_LABELS } from './labels';
import { inputClass, inputClassDisableable, secondaryButton } from '../../components/ui/classes';

const control = secondaryButton;
const link = 'font-medium text-primary underline';
const stepName = (step: ProjectStep, index: number) =>
  `${index + 1}. ${findOccupation(step.occupation)?.name ?? step.occupation}`;

function moved(steps: ProjectStep[], index: number, offset: -1 | 1): ProjectStep[] | null {
  const other = index + offset;
  if (other < 0 || other >= steps.length) return null;
  const reordered = [...steps];
  [reordered[index], reordered[other]] = [reordered[other], reordered[index]];
  return isProjectOrderValid(reordered) ? reordered : null;
}

const finished = (status: BookingStatus | undefined) => status === 'completed' || status === 'released';

async function loadBookings(accountId: string, requestIds: string[]) {
  const rows = await listMyRequestBookings(accountId, requestIds);
  const byRequest = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.request_id) continue;
    const matches = byRequest.get(row.request_id);
    if (matches) matches.push(row);
    else byRequest.set(row.request_id, [row]);
  }
  return { byRequest, checkedAt: Date.now() };
}

type RemotePlan = Pick<AsyncState<ProjectDraft>, 'data' | 'loading' | 'reload'> & { error: unknown };

function ProjectPlan({ accountId, remote }: { accountId: string; remote: RemotePlan }) {
  const [draft, setDraft] = useState(() => readProjectDraft(accountId) ?? remote.data ?? { revision: 0, steps: [] });
  const { steps } = draft;
  const [query, setQuery] = useState('');
  const [stored, setStored] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<unknown>();
  const [confirmLoad, setConfirmLoad] = useState(false);
  const inFlight = useRef(false);
  const requests = useAsync(() => listMyRequestSummaries(accountId), accountId);
  const available = requests.error || requests.loading ? [] : requests.data ?? [];
  const linkedRequests = steps.flatMap(step => {
    const request = available.find(row => row.id === step.requestId && row.occupation_slug === step.occupation);
    return request ? [request] : [];
  });
  const linkedIds = linkedRequests.map(row => row.id).sort();
  const appointments = useAsync(() => loadBookings(accountId, linkedIds), JSON.stringify([accountId, ...linkedIds]));
  const snapshot = !appointments.error && !appointments.loading ? appointments.data : undefined;
  const progress = new Map(linkedRequests.map(request => {
    const candidates = snapshot?.byRequest.get(request.id) ?? [];
    const active = candidates.filter(row => row.status !== 'canceled');
    const needsReview = active.length > 1;
    const booking = needsReview ? undefined : active[0] ?? candidates[0];
    return [request.id, { booking, period: parseTstzRange(booking?.period), needsReview }];
  }));
  const matches = query.trim().length >= 2 ? searchOccupations(OCCUPATIONS, query, 6) : [];

  const updateDraft = (next: ProjectDraft) => {
    setDraft(next);
    setStored(saveProjectDraft(accountId, next));
    setSyncMessage(null);
    setSaveError(undefined);
  };
  const update = (next: ProjectStep[]) => updateDraft({ ...draft, steps: next });
  const save = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setSaveError(undefined);
    setSyncMessage(null);
    try {
      const result = await saveMyProjectPlan(draft);
      if (result.status === 'conflict') {
        setSyncMessage('O plano da conta mudou. Seu rascunho continua neste navegador.');
      } else {
        updateDraft({ ...draft, revision: result.revision });
        setSyncMessage('Plano salvo na sua conta.');
      }
      remote.reload();
    } catch (error) {
      setSaveError(error);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  const changeStep = (id: number, patch: Partial<Pick<ProjectStep, 'after' | 'requestId'>>) =>
    update(steps.map(step => step.id === id ? { ...step, ...patch } : step));
  const accountPlan = !remote.error && !remote.loading ? remote.data : undefined;
  const differs = !!accountPlan && (accountPlan.revision !== draft.revision ||
    JSON.stringify(accountPlan.steps) !== JSON.stringify(steps));

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-5 text-gray-800">
      <header className="space-y-2">
        <Link to="/pedidos" className={link}>Meus pedidos</Link>
        <h1 className="text-2xl font-bold">Planejar vários serviços</h1>
        <p className="text-sm">Organize as etapas e indique quais precisam terminar primeiro. Cada pedido tem seu próprio orçamento e aceite.</p>
        <p className="text-sm">{stored ? 'Salve na sua conta para abrir o plano em outro dispositivo.' : 'O navegador não guardou o rascunho. Mantenha esta página aberta ou salve na sua conta.'}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={control} disabled={saving || !accountPlan || !differs} onClick={() => void save()}>
            {saving ? 'Salvando…' : 'Salvar na minha conta'}
          </button>
          {accountPlan && accountPlan.revision > 0 && differs && !confirmLoad && (
            <button type="button" className={control} disabled={saving} onClick={() => setConfirmLoad(true)}>Carregar plano da conta</button>
          )}
          {(draft.revision > 0 || !!remote.error) && (
            <button type="button" className={control} disabled={remote.loading || saving} onClick={remote.reload}>Atualizar plano da conta</button>
          )}
        </div>
        {confirmLoad && accountPlan && (
          <div className="space-y-2 text-sm">
            <p>Carregar o plano da conta substitui as etapas neste navegador.</p>
            <button type="button" className={control} disabled={saving} onClick={() => {
              updateDraft(accountPlan);
              setConfirmLoad(false);
            }}>Usar plano da conta</button>
            <button type="button" className={control} onClick={() => setConfirmLoad(false)}>Manter rascunho</button>
          </div>
        )}
        {!!remote.error && <p role="status" className="text-sm">Plano da conta indisponível. Você pode continuar editando neste navegador.</p>}
        {syncMessage && <p role="status" className="text-sm">{syncMessage}</p>}
        <ErrorAlert error={saveError} />
      </header>

      <fieldset disabled={saving} className="space-y-5">
      <section className="rounded-xl border border-gray-200 p-4 space-y-2">
        <label htmlFor="projeto-servico" className="block font-semibold">Adicionar serviço</label>
        <input id="projeto-servico" type="search" className={inputClass} value={query} onChange={e => setQuery(e.target.value)} autoComplete="off" />
        {matches.length ? (
          <ul aria-label="Serviços encontrados" className="flex flex-wrap gap-2">
            {matches.map(item => (
              <li key={item.slug}>
                <button type="button" className={control} onClick={() => {
                  const id = Math.max(0, ...steps.map(step => step.id)) + 1;
                  update([...steps, { id, occupation: item.slug, after: [], requestId: null }]);
                  setQuery('');
                }}>{item.name}</button>
              </li>
            ))}
          </ul>
        ) : query.trim().length >= 2 && <p>Nenhum serviço encontrado.</p>}
      </section>

      <section aria-labelledby="projeto-etapas" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="projeto-etapas" className="font-semibold">Etapas do projeto</h2>
          <Link to="/pedido" className={link}>Abrir formulário de pedido</Link>
          {(steps.length > 0 || requests.error) && (
            <button type="button" className={control} disabled={requests.loading || appointments.loading}
              onClick={() => { requests.reload(); appointments.reload(); }}>Atualizar pedidos</button>
          )}
        </div>
        {requests.error && <p role="status" className="text-sm">Pedidos indisponíveis. Você pode continuar organizando as etapas.</p>}
        {appointments.error && <p role="status" className="text-sm">Agenda indisponível. Confira os horários nos atendimentos.</p>}
        <ol className="space-y-3">
          {steps.map((step, index) => {
            const title = stepName(step, index);
            const earlier = steps.slice(0, index);
            const up = moved(steps, index, -1);
            const down = moved(steps, index, 1);
            const needed = steps.some(item => item.after.includes(step.id));
            const request = available.find(row => row.id === step.requestId && row.occupation_slug === step.occupation);
            const options = available.filter(row => row.occupation_slug === step.occupation &&
              !steps.some(item => item.id !== step.id && item.requestId === row.id));
            const entry = request && progress.get(request.id);
            const booking = entry?.booking;
            const needsReview = earlier.flatMap((prior, beforeIndex) => {
              if (!snapshot || finished(booking?.status) || booking?.status === 'canceled' || request?.status === 'canceled' ||
                  !step.after.includes(prior.id)) return [];
              const before = linkedRequests.find(row => row.id === prior.requestId);
              const history = before && progress.get(before.id);
              const previousStatus = history?.booking?.status;
              const name = stepName(prior, beforeIndex);
              if (finished(previousStatus)) return [];
              if (before?.status === 'canceled' || previousStatus === 'canceled') return [`Etapa cancelada — ${name}.`];
              if (previousStatus === 'disputed') return [`Etapa em contestação — ${name}.`];
              const end = history?.period?.end.getTime();
              if (end !== undefined && end <= snapshot.checkedAt) return [`Horário previsto passou e a etapa segue em aberto — ${name}.`];
              if (end !== undefined && entry?.period && end > entry.period.start.getTime()) {
                return [`O horário desta etapa começa antes do término previsto de ${name}.`];
              }
              if (end === undefined && entry?.period) return [`Confirme o horário da etapa anterior — ${name}.`];
              return [];
            });
            return (
              <li key={step.id} className="rounded-xl border border-gray-200 p-4 space-y-3">
                <h3 className="font-semibold">{title}</h3>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={control} aria-label={`Subir ${title}`} disabled={!up} onClick={() => up && update(up)}>Subir</button>
                  <button type="button" className={control} aria-label={`Descer ${title}`} disabled={!down} onClick={() => down && update(down)}>Descer</button>
                  <button type="button" className={control} aria-label={`Remover ${title}`} disabled={needed}
                    onClick={() => update(steps.filter(item => item.id !== step.id))}>Remover</button>
                </div>
                {needed && <p className="text-sm">Para remover esta etapa, retire primeiro as dependências nas etapas seguintes.</p>}
                {earlier.length > 0 && (
                  <fieldset className="space-y-1">
                    <legend className="text-sm font-medium">Começa depois de</legend>
                    {earlier.map((other, beforeIndex) => (
                      <label key={other.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={step.after.includes(other.id)} onChange={e => changeStep(step.id, {
                          after: e.target.checked ? [...step.after, other.id] : step.after.filter(id => id !== other.id),
                        })} />
                        {stepName(other, beforeIndex)}
                      </label>
                    ))}
                  </fieldset>
                )}
                <label className="block space-y-1 text-sm">
                  <span>Pedido existente para {title}</span>
                  <select className={`block ${inputClassDisableable}`} disabled={requests.loading || Boolean(requests.error)}
                    value={request?.id ?? (step.requestId ? 'unavailable' : '')}
                    onChange={e => changeStep(step.id, { requestId: e.target.value || null })}>
                    <option value="">Sem pedido associado</option>
                    {step.requestId && !request && (
                      <option disabled value="unavailable">{requests.loading ? 'Carregando pedido…' : 'Pedido indisponível'}</option>
                    )}
                    {options.map(row => <option key={row.id} value={row.id}>{formatDate(row.created_at)} · {REQUEST_STATUS_LABELS[row.status]} · {row.id.slice(0, 8)}</option>)}
                  </select>
                </label>
                {request && <Link className={link} to={`/pedidos/${request.id}`}>Ver pedido · {REQUEST_STATUS_LABELS[request.status]}</Link>}
                {entry?.needsReview && <p role="status" className="text-sm">Este pedido tem mais de um atendimento em aberto ou concluído. Confira os atendimentos da conta.</p>}
                {booking && (
                  <div className="text-sm">
                    <p>{formatPeriod(entry?.period ?? null)}</p>
                    <Link className={link} to={`/atendimentos/${booking.id}`}>Ver atendimento · {BOOKING_STATUS_LABELS[booking.status]}</Link>
                  </div>
                )}
                {needsReview.length > 0 && (
                  <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    <p className="font-semibold">Revise as dependências desta etapa.</p>
                    <ul className="list-disc pl-5">{needsReview.map(message => <li key={message}>{message}</li>)}</ul>
                  </div>
                )}
                {needsReview.length > 0 && accountPlan && !differs && draft.revision > 0 && booking &&
                  ['accepted', 'paid', 'in_progress'].includes(booking.status) && (
                    <ProjectNoticePublisher key={`${booking.id}:${booking.period}:${draft.revision}`}
                      bookingId={booking.id} period={booking.period} revision={draft.revision} />
                  )}
              </li>
            );
          })}
        </ol>
      </section>
      </fieldset>
    </div>
  );
}

function ProjectAccount({ accountId }: { accountId: string }) {
  const result = useAsync(
    () => getMyProjectPlan(accountId).then(plan => ({ plan, error: null }), (error: unknown) => ({ plan: undefined, error })),
    accountId,
  );
  if (!result.data) return <PageStatus />;
  const { plan, error } = result.data;
  return <ProjectPlan accountId={accountId} remote={{ data: plan, error, loading: result.loading, reload: result.reload }} />;
}

export default function ProjetoServicos() {
  const auth = useAuth();
  if (!backendEnabled || auth.mode !== 'backend') {
    return <BackendNotice title="Planejamento de serviços indisponível"><p>Entre no Work Easy para organizar os seus pedidos.</p></BackendNotice>;
  }
  const accountId = auth.authUser?.id;
  return <RequireSession>{accountId && <ProjectAccount key={accountId} accountId={accountId} />}</RequireSession>;
}
