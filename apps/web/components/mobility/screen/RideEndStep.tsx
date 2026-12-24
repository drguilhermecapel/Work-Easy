import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { fim as t } from '../../../copy/corrida/fim';
import { formatCents } from '../../../lib/money';
import { useAsync } from '../../../lib/useAsync';
import { getRideAftercare, rateRide, type ReceiptMoney, type RideReceipt } from '../../../services/rideAftercare';
import { formatDateTime } from '../../cliente/format';
import { Stars } from '../../cliente/Stars';
import ErrorAlert from '../../ErrorAlert';
import Button from '../../ui/Button';
import Loading from '../../ui/Loading';
import RideTip from './RideTip';
import '../journey.css';

// The accounting document and the support form load only when asked for
const Details = lazy(() => import('../RideAftercare').then(m => ({ default: m.RideReceiptDetails })));
const RideHelp = lazy(() => import('../RideSupport').then(m => ({ default: m.RideHelp })));

interface Props {
  leg: string;
  /** Just paid on this screen: the record of the money may arrive a little later. */
  paid?: boolean;
  /** The full page, for a payment that is not a Pix of this person. */
  onDetails: () => void;
  onLeave: () => void;
  /** Opened from the list of trips. */
  listed?: boolean;
}

/** What the person needs to know of the money, in a few words; the lines of the ledger are in the details. */
const situation = (m: ReceiptMoney | null, paidByOther?: boolean) => {
  if (!m) return paidByOther ? t.outraPessoa : t.conferencia;
  if (m.reversed_cents > 0 && m.final_cents <= 0) return t.devolvido;
  if (m.pending || (m.disputed_cents ?? 0) > 0) return t.conferencia;
  if (m.paid_cents >= m.final_cents || m.due_cents === 0) return m.reversed_cents > 0 ? t.parteDevolvida : t.pago;
  return t.faltaPagar;
};

function Summary({ receipt, payment }: { receipt: RideReceipt; payment: string }) {
  const j = receipt.journey;
  const rows = [
    [t.valor, receipt.money && formatCents(receipt.money.final_cents)],
    [t.data, formatDateTime(j?.ended_at ?? receipt.issued_at)],
    [t.de, j?.origin],
    [t.para, j?.destination],
    [t.motorista, firstName(receipt)],
    [t.pagamento, payment],
  ];
  return <section className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
    <h3 className="font-semibold">{t.recibo}</h3>
    <dl className="space-y-1 text-base">
      {rows.map(([name, value]) => value && <div key={name} className="flex justify-between gap-4">
        <dt className="text-gray-600">{name}</dt><dd className="min-w-0 break-words text-right font-medium">{value}</dd>
      </div>)}
    </dl>
  </section>;
}
const firstName = (receipt: RideReceipt | null | undefined) => receipt?.journey?.driver_name?.trim().split(/\s+/)[0] ?? '';

/**
 * State "fim" of the ride screen (plan CP-11): the stars, the tip, a plain receipt and help, with nothing to open
 * first. Also opened from the list of trips. Mount it with the leg as key.
 */
export default function RideEndStep({ leg, paid = false, onDetails, onLeave, listed = false }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const read = useAsync(() => getRideAftercare(leg), leg);
  const [given, setGiven] = useState(0);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>();
  const [details, setDetails] = useState(false);
  const [help, setHelp] = useState(false);
  const { data } = read;
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  const rate = async (stars: number) => {
    if (given) return;
    setGiven(stars);
    setError(undefined);
    try {
      await rateRide(leg, stars);
      setSaved(true);
    } catch (problem) {
      setGiven(0);
      setError(problem);
      // Rated already, on another device: show that one
      read.reload();
    }
  };
  const receipt = data?.document;
  const stars = data?.stars ?? (saved ? given : null);
  const payment = !receipt ? '' : paid && receipt.money ? t.pago : situation(receipt.money, receipt.paid_by_other);
  const wait = <Loading label={t.carregando} lines={2} />;
  return <section aria-label={t.regiao} className="journey is-simple mx-auto max-w-xl px-4 py-8">
    <div className="space-y-4">
      {paid && <p role="status">{t.confirmado}</p>}
      <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{listed ? t.recibo : t.titulo}</h2>
      {!data && read.loading && wait}
      {!data && read.error && <>
        <ErrorAlert error={read.error} />
        <Button type="button" variant="simple" onClick={read.reload}>{t.denovo}</Button>
      </>}
      {data?.can_rate && stars === null && <div className="space-y-2">
        {listed && <h3 className="font-semibold">{t.titulo}</h3>}
        <p>{t.toque}</p>
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map(n => <Button key={n} type="button" variant="simpleSecondary" className="px-0!" aria-label={t.estrelas(n)} disabled={given > 0} onClick={() => void rate(n)}>
            <Star size={30} aria-hidden="true" className={n <= given ? 'fill-amber-400 text-amber-400' : 'text-gray-400'} />
          </Button>)}
        </div>
      </div>}
      <ErrorAlert error={error} />
      {stars !== null && data && <div className="flex flex-wrap items-center gap-2"><Stars value={stars} />{saved && <p role="status">{t.obrigado}</p>}</div>}
      {data && <RideTip leg={leg} driver={firstName(receipt)} />}
      {receipt && <Summary receipt={receipt} payment={payment} />}
      {payment === t.faltaPagar && <Button type="button" variant="simple" onClick={onDetails}>{t.verPagamento}</Button>}
      <Button type="button" variant={payment === t.faltaPagar || listed ? 'simpleSecondary' : 'simple'} onClick={onLeave}>{listed ? t.voltarLista : t.outra}</Button>
      {receipt && <Button type="button" variant="simpleSecondary" aria-expanded={details} onClick={() => setDetails(!details)}>{details ? t.esconder : t.detalhes}</Button>}
      {details && receipt && <Suspense fallback={wait}><Details receipt={receipt} /></Suspense>}
      {!help ? <Button type="button" variant="simpleSecondary" onClick={() => setHelp(true)}>{t.ajuda}</Button>
        : <Suspense fallback={wait}><RideHelp legId={leg} shown /></Suspense>}
    </div>
  </section>;
}
