import { useState } from 'react';
import { Link } from 'react-router-dom';
import { findOccupation, OCCUPATIONS } from '../../catalog';
import BackendNotice from '../../components/BackendNotice';
import RequireSession from '../../components/RequireSession';
import { useAuth } from '../../contexts/AuthContext';
import { isProjectOrderValid, readProjectDraft, saveProjectDraft, type ProjectStep } from '../../lib/projectDraft';
import { backendEnabled } from '../../lib/supabase';
import { useAsync } from '../../lib/useAsync';
import { listMyRequestSummaries } from '../../services/requests';
import { searchOccupations } from '../../utils/search';
import { formatDate, REQUEST_STATUS_LABELS } from './labels';

const control = 'rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50';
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

function ProjectPlan({ accountId }: { accountId: string }) {
  const [steps, setSteps] = useState(() => readProjectDraft(accountId));
  const [query, setQuery] = useState('');
  const [stored, setStored] = useState(true);
  const requests = useAsync(() => listMyRequestSummaries(accountId), accountId);
  const available = requests.error || requests.loading ? [] : requests.data ?? [];
  const matches = query.trim().length >= 2 ? searchOccupations(OCCUPATIONS, query, 6) : [];

  const update = (next: ProjectStep[]) => {
    setSteps(next);
    setStored(saveProjectDraft(accountId, next));
  };
  const changeStep = (id: number, patch: Partial<Pick<ProjectStep, 'after' | 'requestId'>>) =>
    update(steps.map(step => step.id === id ? { ...step, ...patch } : step));

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-5 text-gray-800">
      <header className="space-y-2">
        <Link to="/pedidos" className={link}>Meus pedidos</Link>
        <h1 className="text-2xl font-bold">Planejar vários serviços</h1>
        <p className="text-sm">Organize as etapas e indique quais precisam terminar primeiro. Cada pedido tem seu próprio orçamento e aceite.</p>
        <p className="text-sm">{stored ? 'O plano fica nesta sessão do navegador.' : 'O navegador não salvou o plano. Mantenha esta página aberta.'}</p>
      </header>

      <section className="rounded-xl border border-gray-200 p-4 space-y-2">
        <label htmlFor="projeto-servico" className="block font-semibold">Adicionar serviço</label>
        <input id="projeto-servico" type="search" className={`${control} w-full`} value={query} onChange={e => setQuery(e.target.value)} autoComplete="off" />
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
            <button type="button" className={control} disabled={requests.loading} onClick={requests.reload}>Atualizar pedidos</button>
          )}
        </div>
        {requests.error && <p role="status" className="text-sm">Pedidos indisponíveis. Você pode continuar organizando as etapas.</p>}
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
                  <select className={`${control} block w-full`} disabled={requests.loading || Boolean(requests.error)}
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
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

export default function ProjetoServicos() {
  const auth = useAuth();
  if (!backendEnabled || auth.mode !== 'backend') {
    return <BackendNotice title="Planejamento de serviços indisponível"><p>Entre no Work Easy para organizar os seus pedidos.</p></BackendNotice>;
  }
  const accountId = auth.authUser?.id;
  return <RequireSession>{accountId && <ProjectPlan key={accountId} accountId={accountId} />}</RequireSession>;
}
