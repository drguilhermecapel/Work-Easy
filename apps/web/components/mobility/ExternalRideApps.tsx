import { useLayoutEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import ErrorAlert from '../ErrorAlert';
import { linkClass } from '../ui/classes';
import { toAppError } from '../../lib/errors';
import { formatCents } from '../../lib/money';
import { formatDateBR } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { externalLinkProps } from '../../platform/external';
import { buildRideAppLink, openRideApp, reserveRideAppTab, rideAppPrefills, rideAppSchemeWorks, RIDE_APP_CODES, type RideAppCode, type RideAppLink, type RidePoint } from '../../platform/rideApps';
import { externalRideDirectOptions, externalRideLegOptions, externalRideOptions, recordExternalDirectHandoff, recordExternalHandoff, recordExternalLegHandoff, type ExternalRideOption } from '../../services/rideExternal';
import { RideOptionCard } from './RideOptionCard';

// "Outros aplicativos": other ride apps beside the WorkEasy network, for a measured route of the
// passenger, for a leg of theirs whose search ended without a driver, or (direct entry) for any two
// points the passenger chose on this page, with no route and no WorkEasy network behind them. Nothing is read from those companies: no price, waiting time or driver of theirs is
// shown, the cards keep the order of the server and are never ranked or compared. The only figure a
// card may carry is WorkEasy's own estimate range, and only when the server sent one.

// Company names as plain text: no logo and no brand colour.
const NAMES: Record<RideAppCode, string> = { uber: 'Uber', '99': '99', indrive: 'inDrive' };
const ACTIONS: Record<RideAppCode, string> = { uber: 'Abrir no Uber', '99': 'Abrir no 99', indrive: 'Abrir o inDrive' };
const NOTICE =
  'A WorkEasy não organiza, não cobra e não acompanha estas viagens. Preço, tempo de espera e motorista aparecem só no aplicativo escolhido. ' +
  'Ao escolher um deles, os pontos de início e de fim da viagem são enviados a esse aplicativo.';
const NO_LINK = 'Não foi possível montar o endereço desta viagem. Abra o aplicativo e informe os pontos lá.';
// Said about this app's own record of the route, never about where another company operates.
const NO_ROUTE = 'Este trajeto venceu ou os pontos dele não estão mais guardados. Meça o trajeto de novo.';
const NO_LEG = 'Os pontos deste trecho não estão mais disponíveis para outro aplicativo. Abra o aplicativo e informe a viagem lá.';

/** The server's range when it is whole and in order; anything else shows no estimate. inDrive never has one. */
function estimateOf(option: ExternalRideOption) {
  const e = option.code === 'indrive' ? null : option.estimate;
  if (!e || !Number.isInteger(e.low_cents) || !Number.isInteger(e.high_cents) || e.low_cents <= 0 || e.high_cents < e.low_cents) return null;
  return e;
}

function describe(option: ExternalRideOption) {
  if (option.code === 'indrive') return 'Preço combinado com o motorista no aplicativo. Informe o destino lá.';
  const estimate = estimateOf(option);
  if (!estimate) return 'Sem estimativa. O preço aparece no aplicativo.';
  return `Calculada por distância e tempo com valores de referência de ${formatDateBR(estimate.observed_at)}. O preço é definido no aplicativo.`;
}

interface Props {
  /**
   * A measured route of the passenger; with `leg`, the id of a leg whose search ended without a driver; with
   * `points`, any text that changes when the points change (it only tells one trip of this page from another).
   */
  routeId: string;
  /**
   * Direct entry: the two points the passenger chose here. The server lists the apps and records the choice
   * without receiving the points; the link is built from them in the browser. Never has an estimate.
   */
  points?: { origin: RidePoint; destination: RidePoint };
  /** `routeId` names a leg, not a route case: the server answers from the measurement of that leg. */
  leg?: boolean;
  level?: 3 | 4;
  /** Told the route whose list has an app, or null: the caller titles the own network only beside a list. */
  onListed?: (routeId: string | null) => void;
}

export default function ExternalRideApps({ routeId, leg = false, points, level = 4, onListed }: Props) {
  // The direct list does not depend on the points: it is read once, not at every change of address.
  const options = useAsync(
    () => (points ? externalRideDirectOptions() : leg ? externalRideLegOptions(routeId) : externalRideOptions(routeId)),
    points ? 'direct' : (leg ? 'leg:' : '') + routeId,
    { keepDataOnError: false },
  );
  const [failure, setFailure] = useState<unknown>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState<RideAppCode | null>(null);
  // The last app handed the trip, with its link and what the browser did with it (false: nothing
  // was opened from here). The page offers the link again as a plain link.
  const [opened, setOpened] = useState<{ route: string; link: RideAppLink; how: 'app' | 'fallback' | false } | null>(null);
  const sending = useRef(false);
  // One key per click; a click repeated after a failure repeats the key, so the server records one handoff.
  const keys = useRef(new Map<string, string>());
  const Heading = level === 3 ? 'h3' : 'h4';
  const list = (options.data ?? []).filter((option) => RIDE_APP_CODES.includes(option.code));
  const listed = list.length > 0;
  // Before paint, so the title of the own network arrives together with this section
  useLayoutEffect(() => {
    onListed?.(listed ? routeId : null);
    return () => onListed?.(null);
  }, [listed, routeId, onListed]);

  async function choose(app: RideAppCode) {
    if (sending.current) return;
    sending.current = true;
    // A web link opens in a tab asked for now, inside the click: after the answer of the server the
    // browser would refuse a new window. The 99 link on a phone navigates this window instead.
    const web = app !== '99' || !rideAppSchemeWorks();
    const tab = reserveRideAppTab(app);
    setBusy(app);
    setFailure(null);
    setProblem('');
    setOpened(null);
    const intent = routeId + ':' + app;
    const key = keys.current.get(intent) ?? crypto.randomUUID();
    keys.current.set(intent, key);
    try {
      const handoff = points
        ? await recordExternalDirectHandoff(key, app)
        : await (leg ? recordExternalLegHandoff : recordExternalHandoff)(key, app, routeId);
      keys.current.delete(intent);
      const link = buildRideAppLink(app, points ? points.origin : handoff.origin, points ? points.destination : handoff.destination);
      // Without a tab a web link is not opened from here: the person opens it by the link below.
      const how = link && (!web || tab) ? openRideApp(link, tab) : false;
      if (!link || (!how && !web)) {
        tab?.close();
        setProblem(NO_LINK);
      } else setOpened({ route: routeId, link, how });
    } catch (error) {
      tab?.close();
      if (toAppError(error).code === 'route_unavailable') setProblem(leg ? NO_LEG : NO_ROUTE);
      else setFailure(error);
    } finally {
      sending.current = false;
      setBusy(null);
    }
  }

  // A list that could not be read shows nothing: the request on the WorkEasy network goes on without it.
  if (!listed) return null;
  const last = opened && opened.route === routeId ? opened : null;
  const again = last?.link;
  const site = again && externalLinkProps(again.fallbackHref ?? again.href);
  return (
    <section className="space-y-2">
      <Heading className="font-semibold">Outros aplicativos</Heading>
      <p className="text-sm">{NOTICE}</p>
      {leg && <p className="text-sm">O pedido deste trecho na WorkEasy continua como está: abrir outro aplicativo não o cancela nem o altera.</p>}
      {list.map((option) => {
        const estimate = estimateOf(option);
        return (
          <RideOptionCard
            key={option.code}
            title={NAMES[option.code]}
            subtitle={option.code === '99' && !rideAppPrefills('99') ? 'Neste aparelho, abre o site do 99. Informe a viagem lá.' : undefined}
            description={describe(option)}
            icon={<ExternalLink size={20} />}
            priceText={estimate ? `${formatCents(estimate.low_cents)} a ${formatCents(estimate.high_cents)}` : null}
            priceNote={estimate ? 'estimativa WorkEasy' : undefined}
            action={{ label: ACTIONS[option.code], onClick: () => void choose(option.code) }}
          />
        );
      })}
      {busy && <p role="status">Registrando a escolha…</p>}
      {problem && <p role="alert" className="text-red-700">{problem}</p>}
      <ErrorAlert error={failure} />
      {again && site && (
        <p role="status">
          {!last.how
            ? 'A escolha foi registrada, mas a janela não abriu sozinha.'
            : last.how === 'app' && again.code !== 'indrive'
              ? `Abrindo ${NAMES[again.code]} com os pontos da viagem.`
              : `Abrindo ${NAMES[again.code]}. Informe a viagem lá.`}{' '}
          <a className={linkClass} {...site}>
            {last.how
              ? `Não abriu? Ir para o site do ${NAMES[again.code]}`
              : again.code === 'uber'
                ? 'Abrir o Uber com os pontos da viagem'
                : `Abrir o site do ${NAMES[again.code]}. Informe a viagem lá`}
          </a>
        </p>
      )}
    </section>
  );
}
