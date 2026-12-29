import { useEffect, useRef, useState, type RefObject } from 'react';
import { CarFront } from 'lucide-react';
import { avisoCorrida, embarque as t, preco } from '../../../copy/corrida/tela';
import { toAppError } from '../../../lib/errors';
import { trackStep } from '../../../lib/journey';
import { formatMoney } from '../../../lib/money';
import { addressLine } from '../../../services/addressSearch';
import { answerLost, requestRide } from '../../../services/rideRequest';
import ActionBar from '../../ui/ActionBar';
import Button from '../../ui/Button';
import { RideOptionCard } from '../RideOptionCard';
import type { WorldPoint } from '../WorldPointInput';
import type { EstimateState } from './useRideEstimate';

interface Props {
  origin: WorldPoint;
  destination: WorldPoint;
  /** Code of the option chosen on the price step. */
  option: string;
  estimate: EstimateState;
  /** First ride: the notice shows and the button says that the tap agrees with it. */
  notice: boolean;
  /** Holds the higher price while it waits here: whoever leaves this step in any way refuses it. */
  waitingRef: RefObject<string>;
  /** A higher price that arrived when this step was already left. */
  onLatePrice: (quote: string) => void;
  onAdjust: () => void;
  onBack: () => void;
  /** The ride exists: read the screen from the server again. */
  onRequested: () => void;
  /** Goes to the full request, where somebody else can agree or pay. */
  onOther: () => void;
}

type Problem = { text: string; action?: 'price' | 'ride' | 'pay' };

/**
 * State "embarque" of the ride screen (plan CP-05): where the driver comes, the price again and one button that asks
 * for the ride. Mount it with a key made of the points and the option: each trip has its own request key.
 */
export default function RidePickupStep({ origin, destination, option: code, estimate, notice, waitingRef, onLatePrice, onAdjust, onBack, onRequested, onOther }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const requestKey = useRef('');
  const running = useRef(false);
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [changed, setChanged] = useState<{ cents: number } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [unread, setUnread] = useState(false);
  // The step opens where the last button was: bring its title below the fixed header.
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: 'start' });
  }, [sent]);

  const data = estimate.data?.network ? estimate.data : undefined;
  const option = data?.options.find(o => o.code === code && o.available);
  const mustAgree = notice || unread;

  const ask = async () => {
    if (!option || running.current) return;
    running.current = true;
    // Accepted by this tap: from here on it is not refused
    waitingRef.current = '';
    requestKey.current ||= crypto.randomUUID();
    setBusy(true);
    setProblem(null);
    trackStep('corrida', 'pedida', 'start', { hasAccount: true, uiVersion: 'nova' });
    try {
      const answer = await requestRide({ key: requestKey.current, origin, destination, option: code, expectedCents: changed?.cents ?? option.fare_cents, agreed: mustAgree });
      if (answer.status === 'requested') {
        trackStep('corrida', 'pedida', 'done', { hasAccount: true, uiVersion: 'nova' });
        trackStep('corrida', 'jornada', 'done', { hasAccount: true, uiVersion: 'nova' });
        setSent(true);
        onRequested();
      } else if (answer.status === 'price_changed') {
        if (!here.current) return onLatePrice(answer.quote_id);
        waitingRef.current = answer.quote_id;
        setChanged({ cents: answer.total_cents });
      }
      else onOther();
    } catch (error) {
      const failure = toAppError(error).code;
      if (answerLost(error)) setProblem({ text: t.semResposta });
      else {
        // Refused before any ride was made: a new tap is a new request.
        requestKey.current = '';
        setChanged(null);
        if (failure === 'ride_notice_required') {
          setUnread(true);
          setProblem({ text: t.leiaAviso });
        } else if (failure === 'ride_already_requested') setProblem({ text: t.jaTemCorrida, action: 'ride' });
        else if (failure === 'ride_payment_pending') setProblem({ text: t.pixAberto, action: 'pay' });
        else if (failure === 'ride_feature_disabled') setProblem({ text: t.fechado });
        else setProblem({ text: failure === 'offer_unavailable' ? preco.ninguemLivre : t.venceu, action: 'price' });
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  if (sent) return <div className="space-y-3">
    <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{t.pedido}</h2>
    <p role="status">{t.procurando}</p>
    <Button type="button" variant="simple" onClick={onRequested}>{t.acompanhar}</Button>
  </div>;

  const money = (cents: number) => formatMoney(cents, data?.currency);
  return <div className="space-y-3">
    <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{t.titulo}</h2>
    <p>{t.motoristaVem} <strong>{addressLine(origin)}</strong></p>
    <Button type="button" variant="simpleSecondary" disabled={busy} onClick={onAdjust}>{t.ajustar}</Button>
    <p>{t.destino} <strong>{addressLine(destination)}</strong></p>
    {option && data ? <RideOptionCard title={option.label} icon={<CarFront size={24} />} priceText={money(changed?.cents ?? option.fare_cents)} priceNote={preco.fechado}
      details={[
        ...(option.approach_minutes === null ? [] : [{ label: preco.chegaEm, value: preco.minutos(Math.max(1, option.approach_minutes)) }]),
        { label: t.pagamento, value: t.pix },
      ]} />
      : !estimate.error && !estimate.data ? <p role="status">{preco.calculando}</p>
      : !problem && <p role="alert">{estimate.error ? preco.falhou : preco.ninguemLivre}</p>}
    {mustAgree && option && <section aria-label={avisoCorrida.titulo} className="space-y-1 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <h3 className="font-semibold">{avisoCorrida.titulo}</h3>
      <ul className="list-disc space-y-1 pl-5">{avisoCorrida.itens.map(item => <li key={item}>{item}</li>)}</ul>
    </section>}
    <Button type="button" variant="simpleSecondary" disabled={busy} onClick={onBack}>{t.voltar}</Button>
    {/* What went wrong stays with the button, whatever part of the page is on the screen */}
    <ActionBar>
    {changed && option && <p role="alert">{t.precoMudou(money(option.fare_cents), money(changed.cents))}</p>}
    {problem && <p role="alert">{problem.text}</p>}
    {problem?.action === 'ride' || problem?.action === 'pay' ? <Button type="button" variant="simple" onClick={onRequested}>{problem.action === 'pay' ? t.verPix : t.verCorrida}</Button>
      : problem?.action === 'price' || !option && (estimate.error || estimate.data)
        ? <Button type="button" variant="simple" onClick={() => { setProblem(null); estimate.retry(); }}>{t.verPreco}</Button>
        : <Button type="button" variant="simple" disabled={busy || !option} onClick={() => void ask()}>
          {busy ? t.pedindo : changed ? t.pedirPor(money(changed.cents)) : mustAgree ? t.concordar : t.confirmar}
        </Button>}
    </ActionBar>
  </div>;
}
