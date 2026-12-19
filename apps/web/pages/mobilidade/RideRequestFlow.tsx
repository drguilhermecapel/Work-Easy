import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { MeasuredRoutePicker } from '../../components/mobility/MeasuredRoutePicker';
import { RouteCases, type RideInitialPoints } from '../../components/mobility/RouteCases';
import Card from '../../components/ui/Card';
import { secondaryButton } from '../../components/ui/classes';
import { rideRouteLabel, type MeasuredRoute } from '../../lib/rideRouteLabel';
import QuoteForm from './QuoteForm';

const stepTitle = 'text-lg font-semibold';

type QuoteProps = Omit<ComponentProps<typeof QuoteForm>, 'route' | 'routes' | 'replaces'>;
interface Props extends QuoteProps {
  /** Measured routes of this booking (or of standalone rides) that can be quoted now. */
  routes: MeasuredRoute[];
  /** The list of routes is being read again (after a measurement, for instance). */
  routesLoading: boolean;
  onRoutesChange: () => void;
  isServiceClient?: boolean;
  /** Search text for the destination and the counter that says it was sent again (see RouteCases). */
  destination?: string;
  destinationToken?: number;
  initialPoints?: RideInitialPoints;
  initialInstruction?: string;
  /** Standalone planner only: hides the request without losing what was typed. */
  onClose?: () => void;
}

/**
 * The ride request as one guided card: 1. Trajeto (the two points, measured by the same calls as before),
 * 2. Quando e como and 3. Preço (the quote form). A route measured here is chosen for the first leg by
 * itself while no route is chosen; with one already chosen the person says whether the new one replaces it
 * or is kept for another leg. An earlier route can be reused from a short list. Where a quote needs no
 * measured route (the rehearsal environment), steps 2 and 3 are open from the start, as the two separate forms were.
 */
export default function RideRequestFlow({ routes, routesLoading, onRoutesChange, isServiceClient = false, destination = '', destinationToken = 0, initialPoints, initialInstruction, onClose, ...quote }: Props) {
  const title = useId();
  // The route asked for the first leg: measured in step 1 or picked from the list. It only counts while
  // it is among the routes that can be quoted, so a measurement left for review or expired never reaches the quote.
  const [wanted, setWanted] = useState('');
  // A route measured while another one was already chosen: it waits for the person's answer.
  const [offer, setOffer] = useState('');
  const [editing, setEditing] = useState(false);
  const [seen, setSeen] = useState(destinationToken);
  if (seen !== destinationToken) {
    // "Para onde?" was sent again: back to the points, with the new text in the destination search.
    setSeen(destinationToken);
    setEditing(true);
  }
  const current = routes.find((route) => route.id === wanted);
  const routeId = current ? wanted : '';
  const offered = routes.find((route) => route.id === offer);
  const collapsed = !!routeId && !editing;
  const detailsOpen = !quote.requiresRoute || !!routeId;
  // Once shown, the quote form stays mounted (hidden while there is no route), so what was filled in
  // steps 2 and 3 survives a new measurement and the reading of the routes that follows it.
  const [formShown, setFormShown] = useState(detailsOpen);
  if (detailsOpen && !formShown) setFormShown(true);
  const points = useRef<HTMLHeadingElement>(null);
  const details = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (initialPoints) points.current?.focus();
  }, [initialPoints]);
  const advance = useRef(false);
  const toPoints = useRef(false);
  useEffect(() => {
    // The route of step 1 is ready: the person goes on from step 2 without looking for it.
    if (advance.current && routeId && !editing) {
      advance.current = false;
      details.current?.focus();
    }
    // "Alterar trajeto" left the page: the focus goes to the step it opened.
    if (toPoints.current && editing) {
      toPoints.current = false;
      points.current?.focus();
    }
  }, [routeId, editing]);
  const choose = (id: string) => {
    advance.current = !!id;
    setWanted(id);
    setOffer('');
    setEditing(false);
  };
  // A measurement never takes the place of a route already chosen by itself: it may be meant for another leg.
  const measured = (id: string) => (routeId && id !== routeId ? setOffer(id) : choose(id));
  const keep = () => {
    advance.current = true;
    setOffer('');
    setEditing(false);
  };
  const unlisted = (offer && !offered) || (wanted && !current && !offer);
  return (
    <Card as="section" labelledBy={title} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={title} className="text-xl font-bold tracking-tight">{quote.bookingId ? 'Trajeto do profissional' : 'Pedir corrida'}</h2>
        {onClose && <button type="button" className="underline" onClick={onClose}>Fechar pedido</button>}
      </div>
      <div className="space-y-3">
        <h3 ref={points} tabIndex={-1} className={stepTitle} aria-current={collapsed ? undefined : 'step'}>1. Trajeto</h3>
        {current && <p role="status">Trajeto escolhido: <strong>{rideRouteLabel(current)}</strong>.</p>}
        {unlisted && !routesLoading && <p role="status">
          Este trajeto ainda não tem uma medição válida para cotar. Veja a situação dele abaixo ou informe os pontos de novo.
        </p>}
        {offered && <div className="space-y-2">
          <p role="status">Novo trajeto medido: <strong>{rideRouteLabel(offered)}</strong>. O trajeto escolhido continua o mesmo até você decidir.</p>
          <button type="button" className={secondaryButton} onClick={() => choose(offer)}>Usar o novo trajeto neste pedido</button>{' '}
          <button type="button" className={secondaryButton} onClick={keep}>Manter o trajeto escolhido</button>
          <p className="text-sm">Mantido o trajeto escolhido, o novo fica na lista de trajetos medidos, também para o retorno ou a continuação.</p>
        </div>}
        {collapsed && <button type="button" className={secondaryButton} onClick={() => { toPoints.current = true; setEditing(true); }}>Alterar trajeto</button>}
        <RouteCases embedded initialPoints={initialPoints} initialInstruction={initialInstruction} bookingId={quote.bookingId} areas={quote.areas} isServiceClient={isServiceClient} initialDestination={destination}
          destinationToken={destinationToken} selected={routeId} collapsed={collapsed} offered={routes.map((route) => route.id)} onChange={onRoutesChange} onMeasured={measured} />
        {!collapsed && <MeasuredRoutePicker routes={routes} value={routeId} onChange={choose} label="Trajetos já medidos" required={!!quote.requiresRoute} />}
      </div>
      <h3 ref={details} tabIndex={-1} className={stepTitle} aria-current={collapsed ? 'step' : undefined}>2. Quando e como</h3>
      {formShown && <div hidden={!detailsOpen}><QuoteForm {...quote} routes={routes} route={routeId} /></div>}
      {!detailsOpen && <>
        <p>Disponível depois de medir ou escolher o trajeto.</p>
        <h3 className={stepTitle}>3. Preço</h3>
        <p>A consulta de preço usa o trajeto e as escolhas da etapa anterior.</p>
      </>}
    </Card>
  );
}
