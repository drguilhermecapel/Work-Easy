import React from 'react';
import { Link } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { proposta } from '../../copy/trabalho/proposta';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import type { ProposalRow } from '../../services/types';
import { cardClassRoomy, linkClass } from '../ui/classes';
import type { RequestsData } from './requestsData';
import { ConfirmButton } from './ui';

/** The prices already sent and what each client answered (the old screen has its own list, SentProposals). */
const SentPrices: React.FC<{ data: Pick<RequestsData, 'requests' | 'proposals'>; onWithdraw: (proposal: ProposalRow) => Promise<void> }> = ({ data, onWithdraw }) => (
  <ul className="space-y-3">
    {data.proposals.map(proposal => {
      // The request is only readable while it is open
      const request = data.requests.find(item => item.id === proposal.request_id);
      return (
        <li key={proposal.id} className={`${cardClassRoomy} space-y-1 text-base text-gray-700`}>
          <p className="text-lg font-bold text-gray-900">{formatCents(proposal.price_cents)}</p>
          {request && <p>{findOccupation(request.occupation_slug)?.name ?? request.occupation_slug} · {request.neighborhood_name}</p>}
          <p className="font-semibold text-gray-800">{t.resposta[proposal.status]}</p>
          {proposal.status === 'accepted' && <p><Link to="/pro/agenda" className={`${linkClass} inline-flex min-h-11 items-center`}>{t.verAgenda}</Link></p>}
          {proposal.message && <p className="whitespace-pre-line break-words">{proposal.message}</p>}
          <p>{t.mandadoEm(formatDateBR(proposal.created_at))}</p>
          {proposal.available_from && <p>{proposta.irAPartirDe(formatDateBR(proposal.available_from))}</p>}
          {proposal.valid_until && <p>{t.valeAteDia(formatDateBR(proposal.valid_until))}</p>}
          {proposal.status === 'sent' && (
            <div className="pt-2">
              <ConfirmButton label={t.retirar} question={t.retirarPergunta} confirmLabel={t.retirarSim} onConfirm={() => onWithdraw(proposal)} />
            </div>
          )}
        </li>
      );
    })}
  </ul>
);

export default SentPrices;
