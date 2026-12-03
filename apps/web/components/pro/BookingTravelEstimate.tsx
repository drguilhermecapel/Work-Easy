import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCents } from '../../lib/money';
import { APP_TIME_ZONE } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { listRideRouteCases } from '../../services/rideRoutes';
import { getRideDashboard } from '../../services/rides';
import { formatDuration } from '../cliente/format';
import { linkClass, secondaryButton } from './styles';

const expiryFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: APP_TIME_ZONE,
});

async function loadEstimate(bookingId: string) {
  const dashboard = await getRideDashboard();
  if (!dashboard.enabled || !dashboard.quote_enabled) return { canOpen: false, estimate: null };

  // The dashboard orders quotes from newest to oldest and projects data according to the viewer's role.
  const quote = dashboard.quotes.find(item =>
    item.booking_id === bookingId && item.environment === (dashboard.simulation ? 'simulation' : 'live'),
  );
  if (!quote || quote.status !== 'awaiting_consent' || !(Date.parse(quote.expires_at) > Date.now()) ||
      !quote.legs.length || quote.legs.some(leg => !leg.route_id)) {
    return { canOpen: true, estimate: null };
  }

  const routes = await listRideRouteCases();
  const now = Date.now();
  let validUntil = Date.parse(quote.expires_at);
  const legs = [];
  for (const leg of quote.legs) {
    const minutes = leg.duration_minutes;
    if (!minutes || !leg.meters) return { canOpen: true, estimate: null };
    const route = routes.find(item => item.id === leg.route_id && item.booking_id === bookingId &&
      item.status === 'verified' && item.can_quote && item.origin_area === leg.origin &&
      item.destination_area === leg.destination && item.minutes === minutes && item.meters === leg.meters);
    const routeExpiry = route?.valid_until ? Date.parse(route.valid_until) : NaN;
    if (!route || !(routeExpiry > now)) return { canOpen: true, estimate: null };
    validUntil = Math.min(validUntil, routeExpiry);
    legs.push({ seq: leg.seq, origin: leg.origin, destination: leg.destination, minutes });
  }
  const estimate = validUntil > now
    ? { validUntil, legs, totalCents: quote.total_cents, simulation: dashboard.simulation }
    : null;
  return { canOpen: true, estimate };
}

function TravelEstimate({ bookingId }: { bookingId: string }) {
  const result = useAsync(() => loadEstimate(bookingId), bookingId);
  const { reload } = result;
  const [expiredUntil, setExpiredUntil] = useState<number | null>(null);
  const estimate = result.loading || result.error ? null : result.data?.estimate;
  const until = estimate?.validUntil;

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [reload]);

  useEffect(() => {
    if (until === undefined) return;
    const expire = () => {
      if (Date.now() >= until) setExpiredUntil(until);
    };
    let timer: number;
    const schedule = () => {
      const remaining = until - Date.now();
      if (remaining <= 0) {
        expire();
        return;
      }
      timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647));
    };
    timer = window.setTimeout(schedule, Math.min(Math.max(0, until - Date.now()), 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [until]);

  if (result.loading) return <p role="status">Consultando deslocamento…</p>;
  const current = estimate && expiredUntil !== estimate.validUntil;
  return (
    <div className="space-y-2" aria-live="polite">
      {current ? (
        <>
          {estimate.simulation && <p className="font-semibold text-amber-900">Simulação de deslocamento</p>}
          <ul className="space-y-1">
            {estimate.legs.map(leg => (
              <li key={leg.seq}>{leg.origin} → {leg.destination} · {formatDuration(leg.minutes)}</li>
            ))}
          </ul>
          <p>{estimate.totalCents === null ? 'Valor reservado ao pagador.' : <>Total da cotação {formatCents(estimate.totalCents)}</>}</p>
          <p>Trajeto e duração da medição aprovada pela operação de mobilidade.</p>
          <p>Válida até <time dateTime={new Date(estimate.validUntil).toISOString()}>{expiryFormat.format(estimate.validUntil)}</time>, horário de São Paulo.</p>
        </>
      ) : (
        <p>Estimativa indisponível. Combine o deslocamento manualmente para este atendimento.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={secondaryButton} onClick={result.reload}>Atualizar estimativa</button>
        {!result.error && result.data?.canOpen && (
          <Link className={linkClass} to={`/atendimentos/${bookingId}/mobilidade`}>Abrir mobilidade do atendimento</Link>
        )}
      </div>
    </div>
  );
}

export default function BookingTravelEstimate({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 space-y-2 text-sm text-gray-700">
      <button type="button" className={secondaryButton} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Ocultar deslocamento' : 'Conferir deslocamento'}
      </button>
      {open && <TravelEstimate bookingId={bookingId} />}
    </div>
  );
}
