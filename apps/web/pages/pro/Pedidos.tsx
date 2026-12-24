import React, { Suspense, lazy, useEffect, useState } from 'react';
import { trackStep } from '../../lib/journey';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { features } from '../../config/features';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import { withdrawProposal, type OpenRequest } from '../../services/proMarketplace';
import type { ProposalRow } from '../../services/types';
import ReportButton from '../../components/ReportButton';
import BlockButton from '../../components/BlockButton';
import { blockRequestAuthor } from '../../services/safety';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import ProPage from '../../components/pro/ProPage';
import ProposalForm from '../../components/pro/ProposalForm';
import SentProposals from '../../components/pro/SentProposals';
import { useProvider } from '../../components/pro/proContext';
import { loadRequests, type RequestsData } from '../../components/pro/requestsData';
import { PROPOSAL_STATUS_LABELS, PROVIDER_STATUS_HELP } from '../../components/pro/labels';
import { Badge, Card, CopyButton, EmptyState, SectionTitle } from '../../components/pro/ui';
import { linkClass, primaryButton } from '../../components/pro/styles';

// Plan QT-09 (ui_journeys.trabalho): the same requests, live, with what can be accepted in one tap on top
const LiveRequests = lazy(() => import('./PedidosAoVivo'));

const RequestCard: React.FC<{ providerId: string; request: OpenRequest; data: RequestsData; onChanged: () => void }> = ({ providerId, request, data, onChanged }) => {
  const [open, setOpen] = useState(false);
  const mine = data.proposals.find(item => item.id === request.my_proposal_id);
  return (
    <Card as="li">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h3 className="font-bold text-gray-900">{findOccupation(request.occupation_slug)?.name ?? request.occupation_slug}</h3>
        {request.urgent && <Badge className="bg-amber-100 text-amber-800">Urgente</Badge>}
        <span className="inline-flex items-center gap-1 text-xs text-gray-500">
          <MapPin size={12} aria-hidden="true" /> {request.neighborhood_name}
        </span>
      </div>
      <p className="text-sm text-gray-800 whitespace-pre-line break-words">{request.description}</p>
      {request.preferred_dates && <p className="text-sm text-gray-600 mt-1">Quando: {request.preferred_dates}</p>}
      <p className="text-xs text-gray-500 mt-2">
        {request.proposal_count} de {data.limit} propostas já enviadas · pedido aberto até {formatDateBR(request.expires_at)}
      </p>
      {!request.my_proposal_id && data.recurringOccupations.has(request.occupation_slug) && (
        <p className="mt-2 text-sm text-gray-700">Sua política prevê comissão de 10% sobre cada atendimento desta ocupação contratado e pago pela plataforma.</p>
      )}
      {request.my_proposal_id ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-gray-700 mt-3">
            Você já enviou uma proposta{mine ? ` de ${formatCents(mine.price_cents)}` : ''}
            {request.my_proposal_status ? `: ${PROPOSAL_STATUS_LABELS[request.my_proposal_status].toLowerCase()}` : ''}.
          </p>
          {mine?.status === 'sent' && (
            <CopyButton text={`${features.siteUrl ?? window.location.origin}/pedidos/${request.id}`} label="Copiar link para o cliente" />
          )}
        </div>
      ) : open ? (
        <ProposalForm
          providerId={providerId}
          request={request}
          today={data.today}
          recurring={data.recurringOccupations.has(request.occupation_slug)}
          onCancel={() => setOpen(false)}
          onSent={() => {
            setOpen(false);
            onChanged();
          }}
        />
      ) : (
        <button type="button" className={`${primaryButton} mt-3`} onClick={() => setOpen(true)}>
          Enviar proposta
        </button>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-2 mt-3">
        <ReportButton target={{ type: 'request', requestId: request.id }} label="Denunciar este pedido" />
        <BlockButton
          onBlock={() => blockRequestAuthor(request.id)}
          label="Bloquear este cliente"
          consequence="Você deixa de ver e de receber aviso dos pedidos deste cliente, e ele deixa de encontrar você na busca. Atendimentos já combinados não mudam."
          onBlocked={onChanged}
        />
      </div>
    </Card>
  );
};

const Requests: React.FC = () => {
  const { provider } = useProvider();
  const approved = provider.status === 'approved';
  // A provider that is not approved never calls the function: the database answers empty for them
  const data = useAsync(() => (approved ? loadRequests(provider.id) : Promise.resolve(null)), `${provider.id}:${approved}`);
  const [error, setError] = useState<unknown>(null);
  // FD-01: the answer journey starts when an approved professional opens the requests
  useEffect(() => {
    if (approved) trackStep('resposta', 'jornada', 'start', { hasAccount: true });
  }, [approved]);

  if (!approved) {
    return (
      <Card as="section">
        <h2 className="text-lg font-bold text-gray-800 mb-2">Você ainda não recebe pedidos</h2>
        <p className="text-sm text-gray-600">{PROVIDER_STATUS_HELP[provider.status]}</p>
        <Link to="/pro/cadastro" className={`${primaryButton} mt-4`}>
          Ir para o cadastro
        </Link>
      </Card>
    );
  }
  if (data.loading && !data.data) return <PageStatus />;

  const withdraw = async (proposal: ProposalRow) => {
    setError(null);
    try {
      await withdrawProposal(proposal.id);
      data.reload();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="space-y-5">
      <ErrorAlert error={data.error} />
      <ErrorAlert error={error} />
      {data.data && (
        <>
          <p className="text-sm text-gray-600">
            Pedidos de clientes para as suas ocupações e os bairros que você atende. O telefone e o e-mail do cliente não aparecem aqui:
            se ele escolher a sua proposta, o atendimento entra na sua agenda.
          </p>
          <p className="text-sm text-gray-600">
            Sem limite mensal de propostas. Consulte as condições por serviço em{' '}
            <Link to="/pro/recebimentos" className={linkClass}>Recebimentos e comissões</Link>.
          </p>
          <section aria-labelledby="ped-abertos" className="space-y-3">
            <SectionTitle id="ped-abertos">Pedidos abertos</SectionTitle>
            {data.data.requests.length === 0 ? (
              <EmptyState>
                Nenhum pedido aberto para você agora. Confira se os seus bairros estão marcados em{' '}
                <Link to="/pro/cadastro" className={linkClass}>Cadastro</Link> e se a opção de receber pedidos novos está marcada em “Dados da página”.
              </EmptyState>
            ) : (
              <ul className="space-y-3">
                {data.data.requests.map(request => (
                  <RequestCard key={request.id} providerId={provider.id} request={request} data={data.data as RequestsData} onChanged={data.reload} />
                ))}
              </ul>
            )}
          </section>
          <SentProposals data={data.data} onWithdraw={withdraw} />
        </>
      )}
    </div>
  );
};

const Pedidos: React.FC = () => {
  const { isNew } = useJourney('trabalho');
  return isNew ? (
    <ProPage title={t.titulo} banner={false}>
      <Suspense fallback={<PageStatus />}>
        <LiveRequests />
      </Suspense>
    </ProPage>
  ) : (
    <ProPage title="Pedidos de clientes" banner={false}>
      <Requests />
    </ProPage>
  );
};

export default Pedidos;
