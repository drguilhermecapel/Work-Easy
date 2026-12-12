import { lazy, Suspense, useRef, useState } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import { QuotePaymentRules } from '../../components/mobility/RideOrderPayments';
import { consentToRide, type RideQuote } from '../../services/rides';
import { fare, fundingLabel, modeLabel, path, payers, primary, secondary, statusNames, when } from './rideLabels';

// Stage 5 (who rides and who pays): the invite loads only for the quote that may delegate.
const InviteRider = lazy(() => import('../../components/mobility/parties/InviteRider'));

export default function QuoteCard({ quote, now, servicePrice, canRequest, onChange }: { quote: RideQuote; now: number; servicePrice?: number; canRequest: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const sending = useRef(false);
  const expired = Date.parse(quote.expires_at) <= now;
  const funding = fundingLabel(quote.funding);
  // Untouched standalone quotes may delegate their verified route; the server copies it for the recipient.
  const canInvite = !quote.booking_id && !quote.funding && quote.status === 'awaiting_consent' && !expired && quote.required_from_me &&
    !quote.accepted_by_me && typeof quote.total_cents === 'number' && !quote.legs.some(leg => leg.replaces || leg.next_booking_id);
  async function decide(accept: boolean) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await consentToRide(quote.id, accept);
      setNotice(accept ? (result.ride_id ? 'Solicitação registrada.' : 'Seu aceite foi registrado. Aguardando os demais participantes.') : 'Transporte recusado.');
      onChange();
    } catch (err) {
      setError(err);
      onChange();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return <article id={'cotacao-' + quote.id} tabIndex={-1} className="scroll-mt-20 space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
    <h3 className="font-semibold">Proposta de transporte · {fare(quote.total_cents)}</h3>
    <QuotePaymentRules quote={quote.id} />
    <p className="text-sm text-gray-600">Válida até {when(quote.expires_at)} (São Paulo). {expired && quote.status === 'awaiting_consent' ? 'Expirada. Solicite outra cotação.' : statusNames[quote.status] ?? quote.status}</p>
    {funding && <p className="text-sm">{funding}</p>}
    {servicePrice !== undefined && quote.total_cents !== null && <p className="text-sm">Serviço {fare(servicePrice)} · Mobilidade {fare(quote.total_cents)} · Total dos componentes {fare(servicePrice + quote.total_cents)}</p>}
    <ol className="space-y-3">{quote.legs.map(leg => <li key={leg.seq} className="border-l-2 border-primary/30 pl-3">
      <p>{path(leg, quote.funding)}</p>
      {modeLabel(leg) && <p className="text-sm font-medium">{modeLabel(leg)}</p>}
      <p className="text-sm text-gray-600">{leg.pickup_at ? when(leg.pickup_at) : 'Saída imediata'} · Pagador: {payers[leg.payer]}</p>
      {typeof leg.duration_minutes === 'number' && <p className="text-sm">
        Rede direta WorkEasy · {leg.duration_minutes} min{typeof leg.meters === 'number' && ` · ${(leg.meters / 1000).toLocaleString('pt-BR')} km`}
      </p>}
      {leg.ride_class && <p className="text-sm">{leg.ride_class}{leg.approach_minutes != null && ' · '+leg.approach_minutes+' min estimados até o embarque'}</p>}
      <p className="text-sm">Preço {fare(leg.fare_cents)} · Extras incluídos {fare(leg.extras_cents)} · Limite {fare(leg.limit_cents)}</p>
      {typeof leg.voucher_cents === 'number' && <p className="text-sm">Voucher da empresa {fare(leg.voucher_cents)} · Diferença por sua conta {fare(leg.excess_cents ?? 0)}</p>}
    </li>)}</ol>
    {quote.required_from_me && quote.status === 'awaiting_consent' && !expired &&
      <div className="flex flex-wrap gap-3">
        {!quote.accepted_by_me && <button className={primary} disabled={busy || !canRequest} onClick={() => void decide(true)}>Aceitar transporte</button>}
        <button className={secondary} disabled={busy} onClick={() => void decide(false)}>{quote.accepted_by_me ? 'Retirar meu aceite' : 'Recusar transporte'}</button>
      </div>}
    {quote.accepted_by_me && quote.status === 'awaiting_consent' && <p>Seu aceite já foi registrado.</p>}
    {canInvite && <Suspense fallback={null}><InviteRider quoteId={quote.id} totalCents={quote.total_cents ?? 0} onIssued={onChange} /></Suspense>}
    {notice && <p role="status">{notice}</p>}
    <ErrorAlert error={error} />
  </article>;
}
