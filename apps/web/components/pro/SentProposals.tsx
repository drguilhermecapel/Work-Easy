import React from 'react';
import { Link } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import { proposta as t } from '../../copy/trabalho/proposta';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import type { ProposalRow } from '../../services/types';
import { PROPOSAL_STATUS_LABELS, PROPOSAL_STATUS_STYLES } from './labels';
import type { RequestsData } from './requestsData';
import { linkClass } from './styles';
import { Badge, Card, ConfirmButton, EmptyState, SectionTitle } from './ui';

const SentProposals: React.FC<{ data: Pick<RequestsData, 'requests' | 'proposals'>; onWithdraw: (proposal: ProposalRow) => Promise<void> }> = ({ data, onWithdraw }) => {
  const requestOf = (id: string) => data.requests.find(item => item.id === id);
  return (
    <section aria-labelledby="ped-enviadas" className="space-y-3">
      <SectionTitle id="ped-enviadas">{t.enviadas}</SectionTitle>
      {data.proposals.length === 0 ? (
        <EmptyState>{t.nenhuma}</EmptyState>
      ) : (
        <ul className="space-y-3">
          {data.proposals.map(proposal => {
            const request = requestOf(proposal.request_id);
            return (
              <Card as="li" key={proposal.id}>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-semibold text-gray-900">{formatCents(proposal.price_cents)}</span>
                  <Badge className={PROPOSAL_STATUS_STYLES[proposal.status]}>{PROPOSAL_STATUS_LABELS[proposal.status]}</Badge>
                  <span className="text-xs text-gray-500">{t.enviadaEm(formatDateBR(proposal.created_at))}</span>
                </div>
                {request && (
                  <p className="text-sm text-gray-600">
                    {findOccupation(request.occupation_slug)?.name ?? request.occupation_slug} · {request.neighborhood_name}
                  </p>
                )}
                {proposal.message && <p className="text-sm text-gray-700 mt-1 whitespace-pre-line break-words">{proposal.message}</p>}
                {proposal.valid_until && <p className="text-xs text-gray-500 mt-1">{t.validaAte(formatDateBR(proposal.valid_until))}</p>}
                {proposal.available_from && <p className="text-xs text-gray-500 mt-1">{t.irAPartirDe(formatDateBR(proposal.available_from))}</p>}
                {proposal.status === 'accepted' && (
                  <p className="text-sm mt-2">
                    {t.escolhida}{' '}
                    <Link to="/pro/agenda" className={linkClass}>{t.verAgenda}</Link>
                  </p>
                )}
                {proposal.status === 'sent' && (
                  <div className="mt-3">
                    <ConfirmButton
                      label={t.retirar}
                      question={t.retirarPergunta}
                      confirmLabel={t.retirarSim}
                      onConfirm={() => onWithdraw(proposal)}
                    />
                  </div>
                )}
              </Card>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default SentProposals;
