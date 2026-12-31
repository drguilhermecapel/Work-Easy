import AsaasFinancialNotice from '../../AsaasFinancialNotice';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { pagar as t } from '../../../copy/corrida/pagar';
import { formatCents } from '../../../lib/money';
import { useAsync } from '../../../lib/useAsync';
import { usePolling } from '../../../lib/usePolling';
import { openRideCheckout, rideInvoice, ridePaymentView } from '../../../services/ridePayment';
import ErrorAlert from '../../ErrorAlert';
import Button from '../../ui/Button';
import Loading from '../../ui/Loading';
import { simpleSecondaryButton } from '../../ui/classes';
import RidePixCode from './RidePixCode';
import '../journey.css';

interface Props {
  leg: string;
  simulation: boolean;
  /** The provider confirmed the payment: the end of the trip takes the screen (plan CP-11). */
  onPaid: () => void;
  /** The full page of the ride. */
  onDetails: () => void;
  onAnother: () => void;
}

const SETTLED = ['settling', 'paid', 'partial_refund', 'refunded'];
const TROUBLE = ['review', 'cancelled'];
/** Only the reading of our own record repeats; the provider is asked at the opening and by the tap. */
const POLL_MS = 5_000;
const WATCH_MS = 15 * 60_000;

/**
 * State "pagar" of the ride screen (plan CP-10): the Pix of the finished ride with nothing to tap, and the screen
 * moves on by itself when it is paid. Mount it with the leg as key.
 */
export default function RidePayStep({ leg, simulation, onPaid, onDetails, onAnother }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const view = useAsync(() => ridePaymentView(leg, simulation), leg);
  const recorded = view.data?.state;
  // Stays on once the ride is known to be payable: what the provider answered must not be asked again by itself
  const [opened, setOpened] = useState(false);
  if (recorded && !opened && !SETTLED.includes(recorded) && !TROUBLE.includes(recorded)) setOpened(true);
  const checkout = useAsync(() => opened ? openRideCheckout(leg, simulation, view.data?.order) : Promise.resolve(null), leg + opened);
  const [asked, setAsked] = useState(false);
  const [round, setRound] = useState(0);
  const [stopped, setStopped] = useState(false);

  const states = [recorded, checkout.data?.state];
  const settled = states.find(state => state && SETTLED.includes(state));
  const trouble = !settled && states.some(state => state && TROUBLE.includes(state));
  const waiting = opened && !settled && !trouble;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setStopped(true), WATCH_MS);
    return () => clearTimeout(timer);
  }, [waiting, round]);
  usePolling(view.reload, { enabled: waiting && !stopped, intervalMs: POLL_MS, slowAfterMs: Infinity });

  const paid = useRef(onPaid);
  useEffect(() => { paid.current = onPaid; });
  useEffect(() => { if (settled) paid.current(); }, [settled]);
  // Each new state is announced from its title, below the fixed header
  const face = trouble ? 'trouble' : 'open';
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: 'start' });
  }, [face]);

  const check = () => {
    setAsked(true);
    setStopped(false);
    setRound(round + 1);
    if (opened) checkout.reload();
    view.reload();
  };
  const pix = checkout.data?.pix;
  const heading = (text: string) => <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{text}</h2>;
  const shell = (body: React.ReactNode) => <section aria-label={t.regiao} className="journey is-simple mx-auto max-w-xl px-4 py-8">
    <div className="space-y-3">{body}{!simulation && view.data && !settled && <AsaasFinancialNotice />}</div>
  </section>;
  const amount = view.data && <p>{t.total} <strong>{formatCents(view.data.amount_cents)}</strong></p>;

  if (settled) return shell(<Loading label={t.abrindoFim} lines={2} />);
  if (trouble) return shell(<>
    {heading(t.conferencia)}
    <p role="status">{t.naoPague}</p>
    {amount}
    <Button type="button" variant="simple" onClick={onDetails}>{t.ajuda}</Button>
    <Button type="button" variant="simpleSecondary" onClick={onAnother}>{t.outra}</Button>
  </>);
  // Not a direct Pix: split, card or voucher
  if (view.data === null) return shell(<>
    {heading(t.titulo)}
    <p>{t.outraTela}</p>
    <Button type="button" variant="simple" onClick={onDetails}>{t.verPagamento}</Button>
  </>);

  const invoice = rideInvoice(view.data?.invoice_url ?? null, simulation);
  const error = checkout.error ?? (view.data ? null : view.error);
  const opening = !error && !checkout.data;
  return shell(<>
    {heading(t.titulo)}
    {amount}
    {simulation && <p><strong>{t.teste}</strong></p>}
    {opening && <p role="status">{t.abrindo}</p>}
    {pix && <RidePixCode pix={pix} />}
    <ErrorAlert error={error} />
    {!opening && !pix && <>
      {!error && <p role="alert">{t.semCodigo}</p>}
      <Button type="button" variant="simple" disabled={checkout.loading} onClick={() => { checkout.reload(); view.reload(); }}>{checkout.loading ? t.abrindo : t.denovo}</Button>
      {invoice && <a href={invoice} target="_blank" rel="noopener noreferrer" className={`${simpleSecondaryButton} gap-2`}><ExternalLink size={20} aria-hidden="true" /> {t.fatura}</a>}
    </>}
    {/* Not charged by a fault of ours: the server does not hold the next ride */}
    {error && <Button type="button" variant="simpleSecondary" onClick={onAnother}>{t.outra}</Button>}
    {!opening && <>
      <p role="status">{asked && !checkout.loading && !error ? t.aindaNao : stopped ? t.parou : t.esperando}</p>
      <Button type="button" variant="simpleSecondary" disabled={checkout.loading} onClick={check}>{asked && checkout.loading ? t.conferindo : t.jaPaguei}</Button>
      {!error && <p>{t.segura}</p>}
    </>}
    <Button type="button" variant="simpleSecondary" onClick={onDetails}>{t.ajuda}</Button>
  </>);
}
