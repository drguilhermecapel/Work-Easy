import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { formatCents } from '../../lib/money';
import type { OpenRequest } from '../../services/proMarketplace';
import { blockRequestAuthor } from '../../services/safety';
import BlockButton from '../BlockButton';
import ReportButton from '../ReportButton';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import { cardClassRoomy, linkClass } from '../ui/classes';
import FocusedStatus from '../ui/FocusedStatus';
import type { RequestsData } from './requestsData';
import SimpleProposalForm from './SimpleProposalForm';

interface Props {
  providerId: string;
  request: OpenRequest;
  data: RequestsData;
  /** The price sent in this visit: the card confirms it and stays where it was. */
  sentCents: number | undefined;
  fresh: boolean;
  linked: boolean;
  writing: boolean;
  onWrite: (writing: boolean) => void;
  onSent: (priceCents: number) => void;
  onBlocked: () => void;
}

/** One request in the new list (plan QT-09): what is asked, and one button to send a price or what happened to it. */
const RequestCard: React.FC<Props> = ({ providerId, request, data, sentCents, fresh, linked, writing, onWrite, onSent, onBlocked }) => {
  const [options, setOptions] = useState(false);
  const card = useRef<HTMLLIElement>(null);
  // The notice opened this request: bring it to the person, once
  useEffect(() => {
    if (!linked) return;
    card.current?.scrollIntoView?.({ block: 'center' });
    card.current?.focus({ preventScroll: true });
  }, [linked]);
  const mine = data.proposals.find(item => item.request_id === request.id);
  const cents = mine?.price_cents ?? sentCents;
  const status = mine?.status ?? request.my_proposal_status ?? (sentCents === undefined ? null : 'sent');
  const full = request.proposal_count >= data.limit;

  let price: React.ReactNode;
  if (status) {
    // The client closed the request without choosing: the price is still "sent", and no answer will come
    const closed = status === 'sent' && !data.requests.some(item => item.id === request.id);
    const words = (
      <>
        <p className="font-semibold">{closed ? t.fechado : status === 'sent' && sentCents !== undefined ? t.precoEnviado : t.resposta[status]}</p>
        {cents !== undefined && <p>{t.mandou(formatCents(cents))}</p>}
        {status === 'accepted' && <Link to="/pro/agenda" className={`${linkClass} inline-flex min-h-11 items-center`}>{t.verAgenda}</Link>}
      </>
    );
    price = sentCents !== undefined
      ? <FocusedStatus>{words}</FocusedStatus>
      : <div className="space-y-1 rounded-xl bg-gray-50 p-4 text-base text-gray-800">{words}</div>;
  } else if (writing) {
    price = (
      <SimpleProposalForm
        providerId={providerId}
        request={request}
        today={data.today}
        recurring={data.recurringOccupations.has(request.occupation_slug)}
        onCancel={() => onWrite(false)}
        onSent={onSent}
      />
    );
  } else {
    price = (
      <>
        <p id={`ped-vagas-${request.id}`} className="text-base text-gray-600">
          {full ? t.cheio(data.limit) : t.recebidos(request.proposal_count, data.limit)}
        </p>
        <Button variant="simple" disabled={full} aria-describedby={`ped-vagas-${request.id}`} onClick={() => onWrite(true)}>{t.mandarPreco}</Button>
      </>
    );
  }

  return (
    <li ref={card} tabIndex={-1} className={`${cardClassRoomy} space-y-3 ${fresh || linked ? 'ring-2 ring-primary' : ''}`}>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-bold text-gray-900">{findOccupation(request.occupation_slug)?.name ?? request.occupation_slug}</h3>
          {fresh && <span className="rounded-full bg-primary/10 px-3 text-base font-semibold text-primary">{t.novo}</span>}
          {request.urgent && <span className="rounded-full bg-amber-100 px-3 text-base font-semibold text-amber-800">{t.urgente}</span>}
        </div>
        <p className="text-base font-semibold text-gray-800">{t.bairro(request.neighborhood_name)}</p>
        {request.preferred_dates && <p className="text-base text-gray-700">{t.quando(request.preferred_dates)}</p>}
      </div>
      <p className="text-base text-gray-800 whitespace-pre-line break-words">{request.description}</p>
      {price}
      <LinkButton onClick={() => setOptions(!options)} aria-expanded={options}>{t.opcoes}</LinkButton>
      {options && (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <ReportButton target={{ type: 'request', requestId: request.id }} label={t.denunciar} />
          <BlockButton
            onBlock={() => blockRequestAuthor(request.id)}
            label={t.bloquear}
            consequence={t.bloquearEfeito}
            onBlocked={onBlocked}
          />
        </div>
      )}
    </li>
  );
};

export default RequestCard;
