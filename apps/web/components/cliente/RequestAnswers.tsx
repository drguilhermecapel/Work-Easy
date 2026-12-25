import React, { Suspense, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Star } from 'lucide-react';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';
import { dayInWords } from '../../lib/dayInWords';
import { lazyPiece } from '../../lib/lazyPiece';
import { formatCents } from '../../lib/money';
import { formatDate, isExpired, shortDate } from '../../pages/cliente/labels';
import type { ProposalWithProvider, Responder } from '../../services/requests';
import type { RequestRow } from '../../services/types';
import Avatar from '../Avatar';
import Button from '../ui/Button';
import { cardClassCompact } from '../ui/classes';
import Loading from '../ui/Loading';
import PieceOffline from './PieceOffline';

// Plan SC-06: who answered the request, what each one asks for it and the way to choose.

// Plan SC-08: real free times, only for who is choosing
const LiveAccept = lazyPiece(() => import('./LiveAccept'), ({ onCancel }) => <PieceOffline onBack={onCancel} />);

/** Who it is and the rating: with the price, what a person looks at to choose. */
const Who: React.FC<{ name: string; responder: Responder | undefined }> = ({ name, responder }) => (
  <div className="flex items-center gap-3">
    <Avatar name={name} className="h-12 w-12 shrink-0 text-base" />
    <div className="min-w-0">
      <p className="text-base font-bold text-gray-900">
        {name}
        {responder?.neighborhood && <span className="font-normal text-gray-600"> · {responder.neighborhood}</span>}
      </p>
      {responder && (
        <p className="flex items-center gap-1 text-base text-gray-700">
          <Star size={18} className="shrink-0 text-amber-500" aria-hidden="true" />{' '}
          {responder.rating_count > 0 && responder.rating_avg !== null
            ? t.cartao.nota(String(responder.rating_avg).replace('.', ','), responder.rating_count)
            : t.cartao.semNota}
        </p>
      )}
    </div>
  </div>
);

const Checked: React.FC<{ children: string }> = ({ children }) => (
  <p className="flex items-start gap-1 text-base text-gray-700">
    <BadgeCheck size={18} className="mt-0.5 shrink-0 text-green-600" aria-hidden="true" /> {children}
  </p>
);

/** What the team checked and the way to the page of the professional, where one can also report or block. */
const More: React.FC<{ responder: Responder | undefined; slug: string | null }> = ({ responder, slug }) => (
  <div className="space-y-1">
    {responder?.approved_at && <Checked>{t.cartao.conferido(formatDate(responder.approved_at))}</Checked>}
    {responder?.background_checked_at && <Checked>{t.cartao.antecedentes(formatDate(responder.background_checked_at))}</Checked>}
    {responder?.registry_confirmed && <Checked>{t.cartao.registro}</Checked>}
    {slug && (
      <Link to={`/p/${slug}`} className="inline-flex min-h-11 items-center text-base text-primary underline">
        {t.cartao.pagina}
      </Link>
    )}
  </div>
);

const RequestAnswers: React.FC<{
  request: RequestRow;
  proposals: ProposalWithProvider[];
  responders: Responder[];
  /** The request still takes a choice. */
  open: boolean;
  loadedAt: number;
  /** The answer whose time is being chosen, or null. */
  choosing: string | null;
  onChoose: (proposalId: string | null) => void;
  onAccepted: (bookingId: string | null) => void;
}> = ({ request, proposals, responders, open, loadedAt, choosing, onChoose, onAccepted }) => {
  const id = useId();
  // Gave up choosing a time: the focus goes back to the button of that answer
  const [left, setLeft] = useState<string | null>(null);

  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-lg font-bold text-gray-800">
        {t.respostasTitulo(proposals.length)}
      </h2>
      <ul className="space-y-3">
        {proposals.map(proposal => {
          const responder = responders.find(r => r.provider_id === proposal.provider_id);
          const expired = isExpired(proposal.valid_until, loadedAt);
          return (
            <li key={proposal.id} className={`${cardClassCompact} space-y-3`}>
              <Who name={responder?.first_name || (proposal.provider_name?.split(' ')[0] ?? t.cartao.semNome)} responder={responder} />
              <p className="text-xl font-bold text-gray-900">{formatCents(proposal.price_cents)}</p>
              {proposal.available_from && <p className="text-base text-gray-700">{t.cartao.aPartir(dayInWords(proposal.available_from))}</p>}
              {proposal.message && <p className="text-base text-gray-700 whitespace-pre-line break-words">{proposal.message}</p>}
              {open &&
                proposal.status === 'sent' &&
                !expired &&
                (choosing === proposal.id ? (
                  <Suspense fallback={<Loading />}>
                    <LiveAccept
                      proposal={proposal}
                      request={request}
                      onCancel={() => {
                        setLeft(proposal.id);
                        onChoose(null);
                      }}
                      onAccepted={onAccepted}
                    />
                  </Suspense>
                ) : (
                  <Button variant="simple" autoFocus={left === proposal.id} onClick={() => onChoose(proposal.id)}>
                    {t.escolher}
                  </Button>
                ))}
              {proposal.status === 'withdrawn' ? (
                <p className="text-base text-gray-700">{t.cartao.desistiu}</p>
              ) : (
                open &&
                proposal.valid_until && (
                  <p className="text-base text-gray-700">{(expired ? t.cartao.venceu : t.cartao.vale)(shortDate(proposal.valid_until))}</p>
                )
              )}
              <More responder={responder} slug={proposal.provider_slug} />
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default RequestAnswers;
