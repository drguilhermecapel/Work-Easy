import AsaasFinancialNotice from '../../AsaasFinancialNotice';
import { useEffect, useRef, useState } from 'react';
import { gorjeta as t } from '../../../copy/corrida/fim';
import { formatCents } from '../../../lib/money';
import { useAsync } from '../../../lib/useAsync';
import { usePolling } from '../../../lib/usePolling';
import { giveTip, openTip, rideTip, type RidePix } from '../../../services/ridePayment';
import ErrorAlert from '../../ErrorAlert';
import Button from '../../ui/Button';
import RidePixCode from './RidePixCode';

/** Plan, decision 6. The value belongs to the first market until the server has a setting for it. */
const VALUES = [500, 1000, 1500];
const WATCH_MS = 15 * 60_000;

/** A tip in one tap, with a Pix of its own; shows only where the server allows it for this ride (plan CP-11). */
export default function RideTip({ leg, driver }: { leg: string; driver: string }) {
  // The tip is an extra: a failed read only leaves it out
  const tip = useAsync(() => rideTip(leg).catch(() => null), leg);
  const [pix, setPix] = useState<RidePix | null>(null);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [stopped, setStopped] = useState(false);
  const working = useRef(false);
  const key = useRef<{ cents: number; id: string } | null>(null);
  const order = tip.data?.order;
  const waiting = !!order && ['open', 'unknown', 'pending'].includes(order.status);
  useEffect(() => {
    if (!pix) return;
    const timer = setTimeout(() => setStopped(true), WATCH_MS);
    return () => clearTimeout(timer);
  }, [pix]);
  usePolling(tip.reload, { enabled: !!pix && !stopped && (waiting || !order), intervalMs: 5_000, slowAfterMs: Infinity });

  const show = async (work: () => ReturnType<typeof openTip>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      setPix((await work()).pix ?? null);
      setAsked(true);
      setStopped(false);
    } catch (problem) {
      setError(problem);
    } finally {
      working.current = false;
      setBusy(false);
      tip.reload();
    }
  };
  const give = (cents: number) => show(() => {
    if (key.current?.cents !== cents) key.current = { cents, id: crypto.randomUUID() };
    return giveTip(leg, cents, key.current.id);
  });

  if (order && ['paid', 'settling'].includes(order.status)) return <><AsaasFinancialNotice /><p role="status">{t.recebida(formatCents(order.total))}</p></>;
  if (order?.status === 'review') return <><AsaasFinancialNotice /><p role="status">{t.conferencia}</p></>;
  if (!waiting && !tip.data?.open && !busy) return null;
  return <section className="space-y-3">
    <AsaasFinancialNotice />
    {!waiting && <>
      <h3 className="font-semibold">{t.titulo(driver)}</h3>
      <p>{t.opcional}</p>
      <div className="grid grid-cols-3 gap-2">
        {VALUES.map(cents => <Button key={cents} type="button" variant="simpleSecondary" className="px-1!" disabled={busy} aria-label={t.dar(formatCents(cents))}
          onClick={() => void give(cents)}>{formatCents(cents)}</Button>)}
      </div>
    </>}
    {busy && <p role="status">{t.preparando}</p>}
    {waiting && !pix && !busy && <>
      {asked && !error && <p role="alert">{t.semCodigo}</p>}
      <Button type="button" variant="simpleSecondary" onClick={() => void show(() => openTip(order.id))}>{t.mostrar(formatCents(order.total))}</Button>
    </>}
    {waiting && pix && <>
      <p>{t.valor} <strong>{formatCents(order.total)}</strong></p>
      <RidePixCode pix={pix} />
      <p role="status">{t.esperando}</p>
    </>}
    <ErrorAlert error={error} />
  </section>;
}
