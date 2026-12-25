import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ChevronRight, Plus } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import { listMyRequests } from '../../services/requests';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_STYLES, formatDate } from './labels';
import { cardRowLink, panelFlat, primaryButton } from '../../components/ui/classes';

const RequestList: React.FC<{ userId: string }> = ({ userId }) => {
  const requests = useAsync(() => listMyRequests(), userId);

  if (requests.loading && !requests.data) return <PageStatus />;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-800">Meus pedidos</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/pedidos/projeto" className="text-sm font-semibold text-primary underline">Planejar vários serviços</Link>
          <Link to="/pedido" className={primaryButton}>
            <Plus size={16} aria-hidden="true" /> Novo pedido
          </Link>
        </div>
      </header>
      <ErrorAlert error={requests.error} />
      {requests.data && requests.data.length === 0 && (
        <p className={`${panelFlat} text-sm text-gray-500 p-5`}>
          Você ainda não fez pedidos. Conte o que precisa e receba propostas de profissionais que atendem o seu bairro.
        </p>
      )}
      <ul className="space-y-3">
        {(requests.data ?? []).map(request => (
          <li key={request.id}>
            <Link
              to={`/pedidos/${request.id}`}
              className={cardRowLink}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-sm ${REQUEST_STATUS_STYLES[request.status]}`}>
                    {REQUEST_STATUS_LABELS[request.status]}
                  </span>
                  {request.urgent && <span className="text-xs font-bold px-2 py-0.5 rounded-sm bg-amber-100 text-amber-800">Urgente</span>}
                  <span className="text-xs text-gray-500">{formatDate(request.created_at)}</span>
                </div>
                <p className="font-bold text-gray-900">{findOccupation(request.occupation_slug)?.name ?? request.occupation_slug}</p>
                <p className="text-sm text-gray-500 truncate">{request.description}</p>
              </div>
              <ChevronRight size={18} className="text-gray-500 shrink-0" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** The old list. On the simple screens, "Meus serviços" shows the requests and the services together (plan SC-01). */
const Pedidos: React.FC = () => {
  const auth = useAuth();
  const { isNew } = useJourney('cliente');
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title="Pedidos online ainda não disponíveis">
        <p>Nesta versão de demonstração, os pedidos não ficam guardados no app.</p>
        <p>
          O painel de demonstração continua em <Link to="/dashboard" className="text-primary underline">Meus Pedidos</Link>, com
          dados fictícios.
        </p>
      </BackendNotice>
    );
  }
  if (isNew) return <Navigate to="/meus-servicos" replace />;
  return (
    <RequireSession>
      <RequestList userId={auth.authUser?.id ?? ''} />
    </RequireSession>
  );
};

export default Pedidos;
