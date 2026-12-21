import React from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { ActionButton } from '../../components/admin/ConfirmAction';
import DocumentCard from '../../components/admin/DocumentCard';
import { formatDateTime } from '../../components/admin/format';
import { PROVIDER_STATUS_LABELS, PROVIDER_STATUS_STYLES } from '../../components/admin/labels';
import OccupationCard from '../../components/admin/OccupationCard';
import ReviewDesk from '../../components/admin/ReviewDesk';
import { Badge, Card, EmptyState } from '../../components/admin/ui';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { useAsync } from '../../lib/useAsync';
import type { AdminOutlet } from './AdminLayout';
import { getProviderDetail, setProviderStatus } from '../../services/admin';

const PrestadorDetalhe: React.FC = () => {
  const { id = '' } = useParams();
  const { refreshCounts } = useOutletContext<AdminOutlet>();
  const detail = useAsync(() => getProviderDetail(id), id);

  const back = (
    <Link to="/admin/prestadores" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
      <ArrowLeft size={16} aria-hidden="true" /> Voltar para a lista de prestadores
    </Link>
  );

  if (detail.loading && !detail.data) return <PageStatus />;
  if (!detail.data) {
    return (
      <div className="space-y-4">
        {back}
        <ErrorAlert error={detail.error} />
      </div>
    );
  }

  const { provider, profile, occupations, documents, plan } = detail.data;
  const reload = () => { detail.reload(); refreshCounts(); };
  const approvedCount = occupations.filter(o => o.approved).length;
  const decided = documents.filter(document => document.status !== 'submitted');

  return (
    <div className="space-y-6">
      {back}
      <ErrorAlert error={detail.error} />

      <Card>
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <Badge className={PROVIDER_STATUS_STYLES[provider.status]}>{PROVIDER_STATUS_LABELS[provider.status]}</Badge>
        </div>
        <h1 className="text-2xl font-bold text-gray-800 break-words">{provider.display_name}</h1>
        <dl className="text-sm text-gray-700 mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {profile?.full_name && (
            <>
              <dt className="text-gray-500">Nome da conta</dt>
              <dd className="break-words">{profile.full_name}</dd>
            </>
          )}
          <dt className="text-gray-500">Telefone da conta</dt>
          <dd className="break-words">{profile?.phone || 'Não informado'}</dd>
          <dt className="text-gray-500">Página</dt>
          <dd className="break-all">/p/{provider.slug}</dd>
          <dt className="text-gray-500">Cadastro em</dt>
          <dd>{formatDateTime(provider.created_at)}</dd>
        </dl>
        {provider.bio && <p className="text-sm text-gray-600 mt-3 whitespace-pre-line break-words">{provider.bio}</p>}

        <p className="text-sm text-gray-600 mt-3">
          {approvedCount} de {occupations.length} {occupations.length === 1 ? 'ocupação aprovada' : 'ocupações aprovadas'}. A aprovação do prestador e a de
          cada ocupação são separadas: só a ocupação aprovada aparece na busca e recebe pedidos.
        </p>

        <div className="flex flex-wrap gap-2 mt-4">
          {provider.status === 'suspended' && (
            <ActionButton
              label="Reativar prestador"
              tone="primary"
              title="Reativar este prestador"
              description={
                <>
                  <p>O prestador volta a receber pedidos nas ocupações que já estavam aprovadas.</p>
                  <p>Reativar não aprova ocupações incluídas depois: elas seguem a aprovar, uma a uma.</p>
                </>
              }
              reason="required"
              confirmLabel="Reativar"
              onConfirm={reason => setProviderStatus(provider.id, 'approved', reason)}
              onDone={reload}
            />
          )}
          {provider.status !== 'suspended' && (
            <ActionButton
              label="Suspender prestador"
              tone="danger"
              title="Suspender este prestador"
              description={<p>O prestador sai da busca e deixa de receber pedidos. Atendimentos já combinados seguem pelas regras normais.</p>}
              reason="required"
              confirmLabel="Suspender"
              onConfirm={reason => setProviderStatus(provider.id, 'suspended', reason)}
              onDone={reload}
            />
          )}
        </div>
      </Card>

      <ReviewDesk key={provider.id} detail={detail.data} onChanged={reload} />

      <section aria-labelledby="prestador-ocupacoes" className="space-y-3">
        <h2 id="prestador-ocupacoes" className="text-lg font-bold text-gray-800">Ocupações e registro profissional</h2>
        {occupations.length === 0 && <EmptyState>Este prestador não tem ocupação cadastrada.</EmptyState>}
        {occupations.map(occupation => (
          <OccupationCard key={occupation.occupation_slug} occupation={occupation} documents={documents} plan={plan} onChanged={reload} />
        ))}
      </section>

      <section aria-labelledby="prestador-documentos" className="space-y-3">
        <h2 id="prestador-documentos" className="text-lg font-bold text-gray-800">Documentos já conferidos</h2>
        {decided.length === 0 && <EmptyState>Nenhum documento conferido ainda.</EmptyState>}
        {decided.map(document => (
          <DocumentCard key={document.id} document={document} onChanged={reload} />
        ))}
      </section>
    </div>
  );
};

export default PrestadorDetalhe;
