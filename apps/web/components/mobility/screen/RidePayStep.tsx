import { useEffect, useId, useRef, useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { pagar as t } from '../../../copy/corrida/pagar';
import { formatCents } from '../../../lib/money';
import { useAsync } from '../../../lib/useAsync';
import { usePolling } from '../../../lib/usePolling';
import { openRideCheckout, rideInvoice, ridePaymentView } from '../../../services/ridePayment';
import ErrorAlert from '../../ErrorAlert';
import Button from '../../ui/Button';
import { simpleInput, simpleLabel, simpleSecondaryButton } from '../../ui/classes';
import '../journey.css';

interface Props {
  leg: string;
  simulation: boolean;
  /** The provider confirmed the payment. */
  onPaid: () => void;
  /** The full page of the ride: receipt, rating and help. */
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
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const view = useAsync(() => ridePaymentView(leg, simulation), leg);
  const recorded = view.data?.state;
  // Stays on once the ride is known to be payable: what the provider answered must not be asked again by itself
  const [opened, setOpened] = useState(false);
  if (recorded && !opened && !SETTLED.includes(recorded) && !TROUBLE.includes(recorded)) setOpened(true);
  const checkout = useAsync(() => opened ? openRideCheckout(leg, simulation) : Promise.resolve(null), leg + opened);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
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
  const face = settled ? 'paid' : trouble ? 'trouble' : 'open';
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
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pix?.payload ?? '');
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };
  const heading = (text: string) => <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{text}</h2>;
  const shell = (body: React.ReactNode) => <section aria-label={t.regiao} className="journey is-simple mx-auto max-w-xl px-4 py-8">
    <div className="space-y-3">{body}</div>
  </section>;
  const amount = view.data && <p>{t.total} <strong>{formatCents(view.data.amount_cents)}</strong></p>;

  if (settled) return shell(<>
    {heading(settled === 'refunded' ? t.devolvido : t.confirmado)}
    {settled !== 'refunded' && <p role="status">{t.recebemos}</p>}
    {amount}
    <Button type="button" variant="simple" onClick={onDetails}>{t.recibo}</Button>
    <Button type="button" variant="simpleSecondary" onClick={onAnother}>{t.outra}</Button>
  </>);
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
    {pix && <>
      <p>{t.como}</p>
      <Button type="button" variant="simple" onClick={() => void copy()}><Copy size={20} aria-hidden="true" /> {t.copiar}</Button>
      <p role="status">{copied === 'yes' ? t.copiado : copied === 'no' ? t.naoCopiou : ''}</p>
      <label htmlFor={`${id}-pix`} className={simpleLabel}>{t.codigo}</label>
      <textarea id={`${id}-pix`} readOnly rows={3} value={pix.payload} className={`${simpleInput} font-mono`} onFocus={event => event.currentTarget.select()} />
      {pix.image && <>
        <p>{t.ouLeia}</p>
        <img src={`data:image/png;base64,${pix.image}`} alt={t.qrAlt} width={208} height={208} className="h-52 w-52 rounded-lg border border-gray-200 bg-white p-1" />
      </>}
    </>}
    <ErrorAlert error={error} />
    {!opening && !pix && <>
      {!error && <p role="alert">{t.semCodigo}</p>}
      <Button type="button" variant="simple" disabled={checkout.loading} onClick={() => { checkout.reload(); view.reload(); }}>{checkout.loading ? t.abrindo : t.denovo}</Button>
      {invoice && <a href={invoice} target="_blank" rel="noopener noreferrer" className={`${simpleSecondaryButton} gap-2`}><ExternalLink size={20} aria-hidden="true" /> {t.fatura}</a>}
    </>}
    {!opening && <>
      <p role="status">{asked && !checkout.loading && !error ? t.aindaNao : stopped ? t.parou : t.esperando}</p>
      <Button type="button" variant="simpleSecondary" disabled={checkout.loading} onClick={check}>{asked && checkout.loading ? t.conferindo : t.jaPaguei}</Button>
      <p>{t.segura}</p>
    </>}
    <Button type="button" variant="simpleSecondary" onClick={onDetails}>{t.ajuda}</Button>
  </>);
}
