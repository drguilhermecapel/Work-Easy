import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { useAuth } from '../../contexts/AuthContext';
import { dayInWords } from '../../lib/dayInWords';
import { backendEnabled } from '../../lib/supabase';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';
import { listAnswers, listMyRequestSummaries } from '../../services/requests';
import { listMyBookings, type BookingStatus } from '../../services/bookings';
import type { RequestStatus } from '../../services/types';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import Loading from '../../components/ui/Loading';
import EmptyState from '../../components/ui/EmptyState';
import RequireSession from '../../components/RequireSession';
import { cardRowLink, simpleButton } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';
import { STATUS } from '../../copy/status';
import { situacaoCliente } from '../../copy/cliente/atendimento';
import { meusServicos as t } from '../../copy/cliente/meusServicos';
import { buildServiceList, countAnswers, type ServiceGroup, type ServiceItem } from './meusServicosList';
import { formatDate } from './labels';

/** For which day, in the time of the market and never of the device; without one, when the request was made. */
const dayWords = ({ day, asap, createdAt }: ServiceItem): string => {
  if (asap) return t.quantoAntes;
  return day ? t.para(dayInWords(day instanceof Date ? todayInSaoPaulo(day) : day)) : t.pedidoEm(formatDate(createdAt));
};

/** What is happening; the general word of the status when the answers were not counted. */
const situation = ({ kind, status, answers }: ServiceItem): string => {
  if (kind === 'atendimento') return situacaoCliente[status as BookingStatus];
  if (status === 'open' && answers !== undefined) return answers > 0 ? t.respostas(answers) : t.esperando;
  if (status === 'closed' && answers === 0) return t.semResposta;
  return STATUS.pedido.cliente[status as RequestStatus];
};

/** What the person does next, when it is their turn. */
const todo = ({ kind, group, next }: ServiceItem): string | null => {
  if (next) return t.next[next];
  return kind === 'pedido' && group === 'voce' ? t.escolher : null;
};

const ServiceList: React.FC<{ userId: string }> = ({ userId }) => {
  const list = useAsync(async () => {
    const reading = listMyRequestSummaries(userId);
    const [requests, bookings, answers] = await Promise.all([
      reading,
      listMyBookings(userId),
      // Best effort: the list still shows without the number of answers
      reading.then(rows => listAnswers(rows.map(row => row.id))).catch(() => undefined),
    ]);
    return buildServiceList(requests, bookings, answers && countAnswers(requests, answers, Date.now()));
  }, userId);

  const groups = (['voce', 'andamento', 'encerrado'] as ServiceGroup[])
    .map(group => ({ group, items: (list.data ?? []).filter(item => item.group === group) }))
    .filter(entry => entry.items.length > 0);

  return (
    <div className={`max-w-3xl mx-auto px-4 py-6 space-y-6 ${simpleScope}`}>
      <header className="space-y-3">
        <h1 className="text-2xl font-bold text-gray-800">{t.title}</h1>
        <Link to="/pedido" className={simpleButton}>
          {t.newRequest}
        </Link>
      </header>
      <ErrorAlert error={list.error} withAction onRetry={list.reload} />
      {list.loading && !list.data && <Loading lines={3} />}
      {list.data && list.data.length === 0 && <EmptyState title={t.emptyTitle} text={t.emptyText} />}
      {groups.map(({ group, items }) => (
        <section key={group} aria-labelledby={`meus-servicos-${group}`} className="space-y-3">
          <h2 id={`meus-servicos-${group}`} className="text-lg font-bold text-gray-800">
            {t.groups[group]}
          </h2>
          <ul className="space-y-3">
            {items.map(item => {
              const action = todo(item);
              return (
                <li key={`${item.kind}-${item.id}`}>
                  <Link to={item.to} className={cardRowLink}>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-bold text-gray-900 break-words">{findOccupation(item.occupationSlug)?.name ?? item.occupationSlug}</p>
                      <p className="text-base text-gray-700">
                        {dayWords(item)} · <span className="inline-block">{situation(item)}</span>
                      </p>
                      {action && <p className="text-base font-semibold text-primary">{action}</p>}
                    </div>
                    <ChevronRight size={20} className="text-gray-500 shrink-0" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};

/** "Meus serviços" (plan SC-01): requests and services in one list; /pedidos and /atendimentos keep working. */
const MeusServicos: React.FC = () => {
  useDocumentTitle(pageTitle(t.title));
  const auth = useAuth();
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title={t.demoTitle}>
        <p>{t.demoText}</p>
      </BackendNotice>
    );
  }
  return (
    <RequireSession>
      <ServiceList userId={auth.authUser?.id ?? ''} />
    </RequireSession>
  );
};

export default MeusServicos;
