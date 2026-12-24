import { useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';
import { OfferAssistance } from '../../components/mobility/safety/PickupCue';
import { formatDateTime } from '../../components/admin/format';
import { secondaryButton } from '../../components/admin/styles';
import { motorista } from '../../copy/corrida/motorista';
import { formatCents } from '../../lib/money';
import { APP_TIME_ZONE } from '../../lib/timezone';
import { decideOffer } from '../../services/driverJourney';
import { acceptRideOffer, declineRideOffer, type RideDashboard } from '../../services/rides';
import type { ConsoleActions } from './DriverConsole';

const offerTime = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'medium', timeZone: APP_TIME_ZONE });
const distance = (meters: number) => (meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

interface Props extends Pick<ConsoleActions, 'busy' | 'run'> {
  offer: RideDashboard['offers'][number];
}

export default function DriverOfferCard({ offer, run, busy }: Props) {
  const deadline = offer.expires_at ? Date.parse(offer.expires_at) : Infinity;
  const [expired, setExpired] = useState(() => !(Date.now() < deadline));
  useEffect(() => {
    if (expired || !Number.isFinite(deadline)) return;
    const timer = window.setInterval(() => {
      if (Date.now() >= deadline) setExpired(true);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, expired]);

  function decide(accept: boolean) {
    if (!(Date.now() < deadline)) {
      setExpired(true);
      return;
    }
    void run((accept ? 'accept:' : 'decline:') + offer.leg_id, (key) => {
      if (offer.expires_at) return decideOffer(offer.leg_id, key, offer.expires_at, accept);
      return accept ? acceptRideOffer(offer.leg_id, key) : declineRideOffer(offer.leg_id, key);
    });
  }

  return <article className="flex h-full min-w-0 flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-sm text-slate-600">Sua parte</p>
        <p className="text-3xl font-bold tracking-tight text-slate-950">{offer.driver_cents == null ? '—' : formatCents(offer.driver_cents)}</p>
      </div>
      {offer.expires_at && <p className="flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-primary">
        <Clock3 size={15} aria-hidden="true"/>
        {expired ? 'Oferta expirada' : <>Oferta até <time dateTime={offer.expires_at}>{offerTime.format(deadline)}</time></>}
      </p>}
    </div>
    <div className="border-l-2 border-primary pl-3">
      <h3 className="break-words text-lg font-semibold text-slate-900">{offer.origin}{offer.destination && ` → ${offer.destination}`}</h3>
      {offer.destination == null && <p className="mt-1 text-sm text-slate-600">{motorista.oferta.semDetalhe}</p>}
      <p className="mt-1 text-sm text-slate-600">
        {offer.scheduled && 'Reserva · '}{formatDateTime(offer.pickup_at) || 'Saída imediata'}
        {offer.approach_minutes != null && ` · Aproximação estimada pela área: ${offer.approach_minutes} min`}
      </p>
    </div>
    {offer.expires_at && <div className="space-y-1 text-sm text-slate-600">
      {offer.approach_meters != null && <p>Aproximação de {distance(offer.approach_meters)} km</p>}
      {offer.trip_meters != null && <p>Com passageiro · {distance(offer.trip_meters)} km{offer.trip_minutes != null && ` · ${offer.trip_minutes} min`}</p>}
      <p>{offer.cost_cents == null ? 'Custo próprio por km não informado.' : 'Custo próprio estimado ' + formatCents(offer.cost_cents) + '.'}</p>
    </div>}
    <OfferAssistance leg={offer.leg_id}/>
    <div className="mt-auto flex flex-wrap gap-2">
      <button type="button" className="min-h-12 flex-1 rounded-xl bg-primary px-5 py-3 font-bold text-white hover:bg-primary-strong disabled:opacity-50"
        disabled={busy || expired} onClick={() => decide(true)}>Aceitar trecho</button>
      <button type="button" className={secondaryButton}
        disabled={busy || expired} onClick={() => decide(false)}>Recusar oferta</button>
    </div>
  </article>;
}
