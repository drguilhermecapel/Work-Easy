import { useEffect, useRef, useState } from 'react';
import { embarque, novoPreco as t } from '../../../copy/corrida/tela';
import { clockTime } from '../../../lib/market';
import { formatMoney } from '../../../lib/money';
import { useNow } from '../../../lib/useNow';
import { answerLost } from '../../../services/rideRequest';
import { consentToRide, type RideQuote } from '../../../services/rides';
import ErrorAlert from '../../ErrorAlert';
import Button from '../../ui/Button';
import '../journey.css';

/**
 * A price that still waits for this person (O35), as when it went up and they left the screen before answering. Mount it
 * with the quote as key. `onAnswered` reads the rides again, also after a failure: the answer may have arrived.
 */
export default function RideNewPriceStep({ quote, onAnswered }: { quote: RideQuote; onAnswered: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** What the server already took, while the rides are read again. */
  const [done, setDone] = useState<'asked' | 'refused' | null>(null);
  const now = useNow(5_000);
  const over = Date.parse(quote.expires_at) <= now;
  const [leg] = quote.legs;
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, [done]);
  // Out of time: the screen starts again from the destination
  const end = useRef(onAnswered);
  useEffect(() => { end.current = onAnswered; });
  useEffect(() => { if (over) end.current(); }, [over]);

  const decide = async (accept: boolean) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await consentToRide(quote.id, accept);
      setDone(accept ? 'asked' : 'refused');
    } catch (problem) {
      setError(problem);
    } finally {
      running.current = false;
      setBusy(false);
      onAnswered();
    }
  };
  if (done) return <section aria-label={t.titulo} className="journey is-simple mx-auto max-w-xl px-4 py-8">
    <div className="space-y-4">
      <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{done === 'asked' ? embarque.pedido : t.recusado}</h2>
      {done === 'asked' && <p role="status">{embarque.procurando}</p>}
      <Button type="button" variant="simple" onClick={onAnswered}>{done === 'asked' ? embarque.acompanhar : t.outra}</Button>
    </div>
  </section>;
  const lost = !!error && answerLost(error);
  const price = formatMoney(quote.total_cents ?? 0);
  return <section aria-label={t.titulo} className="journey is-simple mx-auto max-w-xl px-4 py-8">
    <div className="space-y-4">
      <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{t.titulo}</h2>
      {!error && <p>{t.explica}</p>}
      <p>{t.de} <strong>{leg.origin}</strong><br />{embarque.destino} <strong>{leg.destination}</strong></p>
      {leg.ride_class && <p>{t.opcao} <strong>{leg.ride_class}</strong></p>}
      <p>{t.preco} <strong className="journey-big">{price}</strong></p>
      <p>{t.vale(clockTime(quote.expires_at))}</p>
      {lost ? <p role="alert">{embarque.semResposta}</p> : <ErrorAlert error={error} />}
      <Button type="button" variant="simple" disabled={busy || over} onClick={() => void decide(true)}>{busy ? embarque.pedindo : embarque.pedirPor(price)}</Button>
      <Button type="button" variant="simpleSecondary" disabled={busy} onClick={() => void decide(false)}>{t.naoQuero}</Button>
    </div>
  </section>;
}
