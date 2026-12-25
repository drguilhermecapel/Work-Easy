import React, { useRef, useState } from 'react';
import { findOccupation } from '../../catalog';
import { chamado as t } from '../../copy/trabalho/chamado';
import { pedidos } from '../../copy/trabalho/pedidos';
import { formatCents } from '../../lib/money';
import { ARRIVALS, acceptOffer, declineOffer, type Arrival, type RequestOffer } from '../../services/callNow';
import { timeOf } from '../../services/proFormat';
import { formatDuration } from '../cliente/format';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import { cardClassRoomy } from '../ui/classes';

/** Someone needs this now (plan SC-12): what, where, how much, and one tap that accepts and says when the person arrives. */
const CallCard: React.FC<{ offer: RequestOffer; onAnswered: (message: string, accepted: boolean) => void }> = ({ offer, onAnswered }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Two quick taps come before the buttons are drawn as disabled
  const sending = useRef(false);

  const answer = async (arrival: Arrival | null) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      if (arrival === null) await declineOffer(offer.id);
      else await acceptOffer(offer.id, arrival);
      onAnswered(arrival === null ? t.recusado : t.aceito, arrival !== null);
    } catch (err) {
      setError(err);
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <li className={`${cardClassRoomy} space-y-3 ring-2 ring-primary`}>
      <div>
        <h3 className="text-lg font-bold text-gray-900">{findOccupation(offer.occupation_slug)?.name ?? offer.occupation_slug}</h3>
        <p className="text-base font-semibold text-gray-800">{pedidos.bairro(offer.neighborhood_name)}</p>
        <p className="text-base text-gray-800 whitespace-pre-line break-words">{offer.description}</p>
      </div>
      <div>
        <p className="text-xl font-bold text-gray-900">
          {offer.fee_cents > 0 ? pedidos.recebe(formatCents(offer.price_cents - offer.fee_cents)) : pedidos.clientePaga(formatCents(offer.price_cents))}
        </p>
        <p className="text-base text-gray-600">{offer.fee_cents > 0 ? pedidos.comissao(formatCents(offer.fee_cents)) : pedidos.tarifa}</p>
        <p className="text-base text-gray-700">{t.duracao(formatDuration(offer.duration_minutes))}</p>
        <p className="text-base text-gray-700">{t.ate(timeOf(new Date(offer.expires_at)))}</p>
      </div>
      <p className="text-base font-semibold text-gray-800">{t.chegar}</p>
      <div className="space-y-2">
        {ARRIVALS.map(arrival => (
          <Button key={arrival} variant="simple" disabled={busy} aria-label={t.aceitar(t.chegadas[arrival])} onClick={() => void answer(arrival)}>
            {t.chegadas[arrival]}
          </Button>
        ))}
        <Button variant="simpleSecondary" disabled={busy} onClick={() => void answer(null)}>
          {pedidos.naoPosso}
        </Button>
      </div>
      <ErrorAlert error={error} />
    </li>
  );
};

export default CallCard;
