import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { useAsync } from '../../lib/useAsync';
import { listMyRequestSummaries } from '../../services/requests';
import { listMyBookings } from '../../services/bookings';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import Loading from '../../components/ui/Loading';
import EmptyState from '../../components/ui/EmptyState';
import RequireSession from '../../components/RequireSession';
import { cardRowLink, simpleButton } from '../../components/ui/classes';
import { STATUS } from '../../copy/status';
import { meusServicos as t } from '../../copy/cliente/meusServicos';
import { buildServiceList, type ServiceGroup, type ServiceItem } from './meusServicosList';
import { formatDate } from './labels';

const statusLabel = (item: ServiceItem): string =>
  item.kind === 'pedido'
    ? STATUS.pedido.cliente[item.status as keyof typeof STATUS.pedido.cliente]
    : STATUS.atendimento.cliente[item.status as keyof typeof STATUS.atendimento.cliente];

const ServiceList: React.FC<{ userId: string }> = ({ userId }) => {
  const list = useAsync(async () => {
    const [requests, bookings] = await Promise.all([listMyRequestSummaries(userId), listMyBookings(userId)]);
    return buildServiceList(requests, bookings);
  }, userId);

  const groups = (['voce', 'andamento', 'encerrado'] as ServiceGroup[])
    .map(group => ({ group, items: (list.data ?? []).filter(item => item.group === group) }))
    .filter(entry => entry.items.length > 0);

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <header className="space-y-3">
        <h1 className="text-2xl font-bold text-gray-800">{t.title}</h1>
        <Link to="/pedido" className={simpleButton}>
          {t.newRequest}
        </Link>
      </header>
      <ErrorAlert error={list.error} />
      {list.loading && !list.data && <Loading lines={3} />}
      {list.data && list.data.length === 0 && <EmptyState title={t.emptyTitle} text={t.emptyText} />}
      {groups.map(({ group, items }) => (
        <section key={group} aria-labelledby={`meus-servicos-${group}`} className="space-y-3">
          <h2 id={`meus-servicos-${group}`} className="text-lg font-bold text-gray-800">
            {t.groups[group]}
          </h2>
          <ul className="space-y-3">
            {items.map(item => (
              <li key={`${item.kind}-${item.id}`}>
                <Link to={item.to} className={cardRowLink}>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-gray-900 break-words">{findOccupation(item.occupationSlug)?.name ?? item.occupationSlug}</p>
                    <p className="text-base text-gray-600">
                      {t.kinds[item.kind]} · {statusLabel(item)} · {formatDate(item.createdAt)}
                    </p>
                    {item.next && <p className="text-base font-semibold text-primary">{t.next[item.next]}</p>}
                  </div>
                  <ChevronRight size={20} className="text-gray-500 shrink-0" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};

/** "Meus serviços" (plan SC-01): requests and services in one list; /pedidos and /atendimentos keep working. */
const MeusServicos: React.FC = () => {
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
