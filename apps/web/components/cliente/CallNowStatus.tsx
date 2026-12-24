import React from 'react';
import { CheckCircle2, PhoneCall } from 'lucide-react';
import { Link } from 'react-router-dom';
import { chamarAgora as t } from '../../copy/cliente/chamarAgora';
import { formatCents } from '../../lib/money';
import type { RequestCall } from '../../services/callNow';
import { simpleButton } from '../ui/classes';
import LiveStatus from '../ui/LiveStatus';
import { formatTime } from './format';

/** Plan SC-12: the call of an urgent request, in the three moments the client sees. `missed`: it could not be made. */
const CallNowStatus: React.FC<{ call: RequestCall | null; open: boolean; missed: boolean; loadedAt: number }> = ({ call, open, missed, loadedAt }) => {
  if (call?.booking) {
    const { id, firstName, arrivesBy, priceCents } = call.booking;
    return (
      <div className="space-y-3 rounded-2xl border border-green-100 bg-green-50 p-5 text-base text-gray-800">
        <h2 role="status" className="flex items-center gap-2 text-lg font-bold text-green-800">
          <CheckCircle2 size={22} className="shrink-0" aria-hidden="true" /> {t.aceitou(firstName)}
        </h2>
        <p className="font-semibold">
          {t.chega(formatTime(new Date(arrivesBy)))} {t.preco(formatCents(priceCents))}
        </p>
        <p>{t.falta}</p>
        <Link to={`/atendimentos/${id}`} className={simpleButton}>
          {t.abrir}
        </Link>
      </div>
    );
  }
  if (!open) return null;
  if (call?.live) {
    return (
      <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-5 text-base text-gray-700">
        <h2 className="flex items-center gap-2 text-lg font-bold text-gray-800">
          <PhoneCall size={22} className="shrink-0 text-primary" aria-hidden="true" /> {t.chamando}
        </h2>
        <p role="status" className="font-semibold text-gray-800">
          {t.avisados(call.told)}
        </p>
        <LiveStatus updatedAt={loadedAt} next={t.ate(formatTime(new Date(call.endsAt)))} />
      </div>
    );
  }
  if (!call && !missed) return null;
  return (
    <div role="status" className="space-y-2 rounded-2xl border border-amber-100 bg-amber-50 p-5 text-base text-gray-800">
      <p className="text-lg font-bold">{call && call.told > 0 ? t.semAceite : t.naoChamou}</p>
      <p>{t.segueAberto}</p>
    </div>
  );
};

export default CallNowStatus;
