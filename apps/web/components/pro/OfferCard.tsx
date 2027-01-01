import React, { useRef, useState } from 'react';
import { findOccupation } from '../../catalog';
import { ganhos } from '../../copy/trabalho/ganhos';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { transitionBooking, type BookingView } from '../../services/proAgenda';
import { formatPeriodBR } from '../../services/proFormat';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import { cardClassRoomy, simpleButton } from '../ui/classes';
import ConfirmDialog from '../ui/ConfirmDialog';
import AcceptBooking from './AcceptBooking';

interface Props {
  booking: BookingView;
  fresh: boolean;
  /** The person has not said where to receive: until then the client has no way to pay in the app. */
  needsAccount: boolean;
  /** No client pays in the app now (DD258). */
  direct: boolean;
  onAnswered: (message: string, accepted: boolean, needsAccount?: boolean) => void;
}

/** A client asked for this time (plan QT-09): what, when and how much, and one tap to accept. */
const OfferCard: React.FC<Props> = ({ booking, fresh, needsAccount, direct, onAnswered }) => {
  const [busy, setBusy] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Two quick taps come before the button is drawn as disabled
  const sending = useRef(false);

  const answer = async (to: 'accepted' | 'canceled') => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await transitionBooking(booking.id, to, undefined, 'requested');
      const missing = needsAccount && booking.price_cents > 0;
      if (to === 'canceled') onAnswered(t.recusado, false);
      else onAnswered(missing ? t.aceitoConta : booking.price_cents > 0 ? (direct ? `${t.aceito} ${ganhos.conta.direto}` : t.aceitoPagar) : t.aceito, true, missing);
    } catch (err) {
      setError(err);
      sending.current = false;
      setBusy(false);
    }
    setRefusing(false);
  };

  return (
    <li className={`${cardClassRoomy} space-y-4 ${fresh ? 'ring-2 ring-primary' : ''}`}>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-bold text-gray-900">{findOccupation(booking.occupation_slug)?.name ?? booking.occupation_slug}</h3>
          {fresh && <span className="rounded-full bg-primary/10 px-3 text-base font-semibold text-primary">{t.novo}</span>}
        </div>
        <p className="text-base font-semibold text-gray-800">{formatPeriodBR(booking.period)}</p>
        {booking.clientName && <p className="text-base text-gray-700">{booking.clientName}</p>}
        {booking.neighborhoods && <p className="text-base text-gray-700">{t.bairro(booking.neighborhoods.name)}</p>}
        {booking.notes && <p className="text-base text-gray-700 whitespace-pre-line break-words">{booking.notes}</p>}
      </div>
      <AcceptBooking booking={booking} className={simpleButton} disabled={busy} onAccept={() => void answer('accepted')} simple>
        {busy && !refusing ? t.enviando : t.aceitarBotao}
      </AcceptBooking>
      <Button variant="simpleSecondary" disabled={busy} onClick={() => setRefusing(true)}>{t.naoPosso}</Button>
      <ErrorAlert error={error} />
      <ConfirmDialog
        open={refusing}
        title={t.recusarTitulo}
        confirmLabel={t.recusarSim}
        cancelLabel={t.voltar}
        danger
        busy={busy}
        onConfirm={() => void answer('canceled')}
        onCancel={() => setRefusing(false)}
      >
        {t.recusarTexto}
      </ConfirmDialog>
    </li>
  );
};

export default OfferCard;
