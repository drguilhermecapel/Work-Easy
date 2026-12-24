import { useEffect, useRef, useState } from 'react';
import { db } from '../../services/client';
import {
  toRidePoint as point,
  type Draft,
  completeRoute,
  listRideRouteCases,
  measureRoute,
  prepareRoute,
  type RidePoint,
  type RideRouteCase,
} from '../../services/rideRoutes';

import { RidePointInput as PointInput } from './RidePointInput';
import RideMapOnDemand from './RideMapOnDemand';
import {
  getRidePointAreas,
  getRouteDetail,
  measureAutomaticRoute,
  setRouteWaypoints,
  type RouteDetail,
} from '../../services/rideLocalMap';
import { inputClass, secondaryButton } from '../ui/classes';
const blank: Draft = { label: '', lat: '', lng: '' };
const field = inputClass;
const button = secondaryButton;
/** A point of a route by its label; only the reviewer of a measurement reads its coordinates. */
function DisplayPoint({ name, value, coordinates }: { name: string; value: RidePoint | null; coordinates: boolean }) {
  return value ? (
    <p>
      <strong>{name}</strong> · {value.label}
      {coordinates && ` (${value.lat}, ${value.lng})`}
    </p>
  ) : null;
}
type End = 'origin' | 'destination';
export type RideInitialPoints = Record<End, RidePoint & { area?: string | null }>;
type Region = { area: string; auto: boolean; checked?: boolean };
const noRegion: Region = { area: '', auto: false };
const asDraft = (p: RidePoint): Draft => ({ label: p.label, lat: String(p.lat), lng: String(p.lng) });
const initialRegion = (area: string | null | undefined, areas: string[]): Region =>
  area && areas.includes(area) ? { area, auto: true } : noRegion;

/** A person can always correct the suggested area or set it when no polygon matches. */
function RegionField({ end, region, areas, pointChosen, set }: { end: End; region: Region; areas: string[]; pointChosen: boolean; set: (r: Region) => void }) {
  const label = 'Região ' + (end === 'origin' ? 'de embarque' : 'de destino');
  // "Alterar" is replaced by the select: the focus follows to it.
  const select = useRef<HTMLSelectElement>(null);
  const toSelect = useRef(false);
  useEffect(() => {
    if (toSelect.current && !region.auto) {
      toSelect.current = false;
      select.current?.focus();
    }
  }, [region.auto]);
  if (region.auto)
    return (
      <p>
        {label}: <strong>{region.area}</strong>{' '}
        <button type="button" className={button} aria-label={'Alterar ' + label.toLowerCase()} onClick={() => { toSelect.current = true; set({ area: region.area, auto: false }); }}>
          Alterar
        </button>
      </p>
    );
  return (
    <div>
      <label className="block">
        {label}
        <select ref={select} required className={field} value={region.area} onChange={(e) => set({ area: e.target.value, auto: false })}>
          <option value="">Selecione</option>
          {areas.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </label>
      {pointChosen && !region.area && <p className="text-sm">A região não veio com o ponto escolhido. Selecione a região deste ponto.</p>}
    </div>
  );
}
type Props = {
  bookingId: string | null;
  areas: string[];
  admin?: boolean;
  isServiceClient?: boolean;
  /** Search text to start the destination point with (never coordinates): the visitor still has to choose a place. */
  initialDestination?: string;
  /** Confirmed points and pickup note from the passenger's standalone planner. */
  initialPoints?: RideInitialPoints;
  initialInstruction?: string;
  /** Changes each time the destination search must start again from `initialDestination`; non-zero also focuses it. */
  destinationToken?: number;
  onChange?: () => void;
  /** Step of the guided request flow: no card or title of its own. */
  embedded?: boolean;
  /** Called with the route whose automatic measurement was just accepted. */
  onMeasured?: (routeId: string) => void;
  /** With `collapsed`, only this route is shown, as the trajectory already chosen. */
  selected?: string;
  collapsed?: boolean;
  /** Routes the request flow offers in its own list; every other route of the person stays listed here. */
  offered?: string[];
};
export function RouteCases({
  bookingId, areas, admin = false, isServiceClient = false, initialDestination = '', initialPoints,
  initialInstruction = '', destinationToken = 0, onChange, embedded = false, onMeasured, selected,
  collapsed = false, offered = [],
}: Props) {
  const [list, setList] = useState<RideRouteCase[]>([]);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const standalone = !admin && !bookingId;
  const seed = standalone ? initialPoints : undefined;
  const [regions, setRegions] = useState<Record<End, Region>>(() => ({
    origin: initialRegion(seed?.origin.area, areas),
    destination: initialRegion(seed?.destination.area, areas),
  }));
  const originArea = regions.origin.area,
    destArea = regions.destination.area;
  const setRegion = (end: End) => (region: Region) => setRegions((all) => ({ ...all, [end]: region }));
  // The search answers with the region of each place. It is used only when it is one of the regions on offer;
  // a point changed in any other way drops a region that had come from the search.
  const regionFromPlace = (end: End) => (area: string | null, reset = false) =>
    setRegions((all) =>
      area && areas.includes(area)
        ? { ...all, [end]: { area, auto: true } }
        : reset || all[end].auto || all[end].checked
          ? { ...all, [end]: noRegion }
          : all,
    );
  const [serviceEnd, setServiceEnd] = useState<'origin' | 'destination'>('destination');
  const [origin, setOrigin] = useState(() => seed ? asDraft(seed.origin) : blank);
  const [dest, setDest] = useState<Draft>(() => seed ? asDraft(seed.destination) : { ...blank, label: initialDestination });
  const [seen, setSeen] = useState(destinationToken);
  if (seen !== destinationToken) {
    // "Para onde?" was sent again: the destination search starts over with the new text.
    setSeen(destinationToken);
    setDest({ ...blank, label: initialDestination });
    regionFromPlace('destination')(null, true);
  }
  const [stops, setStops] = useState<Draft[]>([]);
  const [instruction, setInstruction] = useState(() => standalone ? initialInstruction.slice(0, 180) : '');
  const op = useRef<{ payload: string; key: string } | null>(null);
  // Only a passenger's own request may send both points for a coverage check. A booking
  // has two authors, and the address of the other party must never be inferred here.
  const checkAreas = standalone && !collapsed && areas.length > 0;
  const checkOrigin = checkAreas && !originArea && !regions.origin.checked && origin.lat && origin.lng ? origin : null;
  const checkDest = checkAreas && !destArea && !regions.destination.checked && dest.lat && dest.lng ? dest : null;
  useEffect(() => {
    const missing: { end: End; point: RidePoint }[] = [];
    for (const [end, draft] of [['origin', checkOrigin], ['destination', checkDest]] as const) {
      if (!draft) continue;
      try {
        missing.push({ end, point: point(draft) });
      } catch {
        // Manual coordinates may still be incomplete.
      }
    }
    if (!missing.length) return;
    let active = true;
    const timer = setTimeout(() => {
      // Keep the manual selector on failure or no match. Don't submit the point again
      // when the dashboard refreshes or when the other point gets its region.
      void getRidePointAreas(missing.map((item) => item.point)).catch(() => []).then((found) => {
        if (!active) return;
        setRegions((previous) => {
          const next = { ...previous };
          missing.forEach(({ end }, i) => {
            if (!previous[end].area) next[end] = { ...initialRegion(found?.[i], areas), checked: true };
          });
          return next;
        });
      });
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [checkOrigin, checkDest, areas]);
  useEffect(() => {
    let active = true;
    void listRideRouteCases().then(
      (rows) => {
        if (active) setList(rows);
      },
      () => {
        if (active) setMessage('Não foi possível consultar os trajetos.');
      },
    );
    return () => {
      active = false;
    };
  }, [revision]);
  const changed = () => {
    setRevision((n) => n + 1);
    onChange?.();
  };
  const showOrigin = !bookingId || (isServiceClient ? serviceEnd === 'origin' : serviceEnd === 'destination');
  const showDest = !bookingId || (isServiceClient ? serviceEnd === 'destination' : serviceEnd === 'origin');
  return (
    <section className={admin || embedded ? 'space-y-3' : 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6'}>
      {!embedded && <h2 className={admin ? 'font-bold' : 'text-xl font-bold tracking-tight'}>{admin ? 'Medições de trajeto' : 'Pontos e medição do trajeto'}</h2>}
      {message && <p role="status">{message}</p>}
      {!admin && !collapsed && (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            try {
              const from = showOrigin ? point(origin) : null,
                to = showDest ? point(dest) : null;
              const payload = JSON.stringify([
                bookingId,
                originArea,
                destArea,
                from,
                to,
                serviceEnd,
                stops,
                instruction,
              ]);
              if (op.current?.payload !== payload) op.current = { payload, key: crypto.randomUUID() };
              const created = await prepareRoute(
                op.current.key,
                bookingId,
                originArea,
                destArea,
                from,
                to,
                bookingId ? serviceEnd : null,
              );
              if (created?.id && !isServiceClient && (stops.length || instruction.trim()))
                await setRouteWaypoints(created.id, stops.map(point), instruction);
              let measured = '';
              if (created?.id && from && to) {
                try {
                  await measureAutomaticRoute(created.id);
                  measured = created.id;
                  setMessage('Percurso medido. Confira o trajeto e faça sua cotação.');
                } catch {
                  setMessage(
                    'Pontos registrados. A operação pode medir este percurso enquanto o roteador está indisponível.',
                  );
                }
              } else setMessage('Pontos registrados. A outra parte pode completar o trajeto.');
              setOrigin(blank);
              setDest(blank);
              setStops([]);
              setInstruction('');
              setRegions((all) => ({
                origin: all.origin.auto ? noRegion : all.origin,
                destination: all.destination.auto ? noRegion : all.destination,
              }));
              op.current = null;
              changed();
              if (measured) onMeasured?.(measured);
            } catch (err) {
              setMessage(err instanceof Error ? err.message : 'Não foi possível registrar os pontos.');
            } finally {
              setBusy(false);
            }
          }}
        >
          {checkAreas && (
            <p className="text-sm text-gray-600">
              A WorkEasy usa as coordenadas dos pontos escolhidos para identificar a região atendida, sem enviá-las à Geoapify.
            </p>
          )}
          {bookingId && (
            <label>
              O atendimento ocorre no{' '}
              <select
                className={field}
                value={serviceEnd}
                onChange={(e) => setServiceEnd(e.target.value as 'origin' | 'destination')}
              >
                <option value="destination">destino (ida)</option>
                <option value="origin">embarque (retorno)</option>
              </select>
            </label>
          )}
          {showOrigin && (
            <PointInput
              name={embedded ? 'De onde' : 'Embarque'}
              pointLabel="Embarque"
              area={regions.origin.auto ? undefined : originArea}
              value={origin}
              set={setOrigin}
              onArea={regionFromPlace('origin')}
            />
          )}
          <RegionField end="origin" region={regions.origin} areas={areas} pointChosen={showOrigin && !!origin.lat && !!origin.lng} set={setRegion('origin')} />
          {showDest && (
            <PointInput
              key={destinationToken}
              name={embedded ? 'Para onde' : 'Destino'}
              pointLabel="Destino"
              area={regions.destination.auto ? undefined : destArea}
              value={dest}
              set={setDest}
              onArea={regionFromPlace('destination')}
              searchInitialLabel={!!initialDestination}
              focusSearch={destinationToken}
            />
          )}
          <RegionField end="destination" region={regions.destination} areas={areas} pointChosen={showDest && !!dest.lat && !!dest.lng} set={setRegion('destination')} />
          {!isServiceClient && (
            <>
              {stops.map((stop, i) => (
                <div key={i}>
                  <PointInput
                    name={'Parada ' + (i + 1)}
                    value={stop}
                    set={(next) => setStops(stops.map((s, j) => (j === i ? next : s)))}
                  />
                  <button
                    className={button}
                    type="button"
                    onClick={() => setStops(stops.filter((_, j) => i !== j))}
                  >
                    Remover parada {i + 1}
                  </button>
                  {i > 0 && (
                    <button
                      type="button"
                      className={button}
                      onClick={() =>
                        setStops(stops.map((s, j) => (j === i - 1 ? stops[i] : j === i ? stops[i - 1] : s)))
                      }
                    >
                      Antecipar parada {i + 1}
                    </button>
                  )}
                </div>
              ))}
              {stops.length < 5 && (
                <button type="button" className={button} onClick={() => setStops([...stops, blank])}>
                  Adicionar parada nesta corrida
                </button>
              )}
              <label className="block">
                Instrução de embarque (opcional)
                <input
                  className={field}
                  maxLength={180}
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                />
              </label>
            </>
          )}
          <button className="min-h-12 w-full rounded-xl bg-primary px-4 py-3 font-bold text-white hover:bg-primary-strong disabled:opacity-50 sm:w-auto" disabled={busy}>
            {embedded ? 'Medir trajeto' : 'Enviar pontos para medição'}
          </button>
        </form>
      )}
      {list
        .filter((r) => admin || r.booking_id === bookingId)
        // In the request flow the routes that can be quoted are offered as a short list by the flow itself;
        // here stay the chosen one and every other route: waiting for a point or a measurement, or already used.
        .filter((r) => !embedded || (collapsed ? r.id === selected : !offered.includes(r.id)))
        .map((r) => (
          <RouteReview
            key={r.id}
            route={r}
            admin={admin}
            isServiceClient={isServiceClient}
            changed={changed}
            onMeasured={onMeasured}
            Heading={embedded ? 'h4' : 'h3'}
          />
        ))}
    </section>
  );
}

function RouteReview({
  route: r,
  admin,
  isServiceClient,
  changed,
  onMeasured,
  Heading,
}: {
  route: RideRouteCase;
  admin: boolean;
  isServiceClient: boolean;
  changed: () => void;
  onMeasured?: (routeId: string) => void;
  Heading: 'h3' | 'h4';
}) {
  const [missing, setMissing] = useState(blank);
  const [detail, setDetail] = useState<RouteDetail | null>(null);
  useEffect(() => {
    let active = true;
    if ((r.status === 'verified' && !isServiceClient && !admin) || (admin && r.can_verify)) {
      void getRouteDetail(r.id).then(
        (d) => {
          if (active) setDetail(d);
        },
        () => {
          if (active) setDetail(null);
        },
      );
    }
    return () => {
      active = false;
    };
  }, [r.id, r.status, r.can_verify, isServiceClient, admin]);
  const [meters, setMeters] = useState(''),
    [minutes, setMinutes] = useState(''),
    [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  // Set by an action that got this route measured, so the request flow can go on with it.
  const measuredNow = useRef(false);
  const fillOrigin = isServiceClient ? r.service_endpoint === 'origin' : r.service_endpoint === 'destination';
  const task = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      setError('');
      changed();
      if (measuredNow.current) {
        measuredNow.current = false;
        onMeasured?.(r.id);
      }
    } catch {
      setError('Alteração recusada. Confira o estado do trajeto.');
    } finally {
      setBusy(false);
    }
  };
  const labels = {
    draft: 'Aguardando a outra parte',
    awaiting_review: 'Aguardando medição',
    verified: 'Medido',
    expired: 'Vencido',
  };
  return (
    <article className="space-y-2 rounded-lg border p-3">
      <Heading>
        {r.origin_area} → {r.destination_area} · {labels[r.status]}
      </Heading>
      <DisplayPoint name="Embarque" value={r.origin} coordinates={admin} />
      <DisplayPoint name="Destino" value={r.destination} coordinates={admin} />
      {error && <p role="alert">{error}</p>}
      {r.can_complete && !admin && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task(async () => {
              await completeRoute(
                r.id,
                fillOrigin ? point(missing) : null,
                fillOrigin ? null : point(missing),
              );
              try {
                await measureAutomaticRoute(r.id);
              } catch {
                /* The assigned reviewer can complete this case. */
                return;
              }
              measuredNow.current = true;
            });
          }}
        >
          <PointInput
            name={fillOrigin ? 'Completar embarque' : 'Completar destino'}
            value={missing}
            set={setMissing}
          />
          <button className={button} disabled={busy}>
            Confirmar meu ponto
          </button>
        </form>
      )}
      {admin && r.can_claim && (
        <button
          className={button}
          disabled={busy}
          onClick={() =>
            void task(async () => {
              const { error } = await db().rpc('ride_claim_route', { p_route: r.id });
              if (error) throw error;
            })
          }
        >
          Assumir medição
        </button>
      )}
      {admin && r.can_verify && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void task(() => measureRoute(r.id, Number(meters), Number(minutes), reference));
          }}
        >
          <p>Confira se cada ponto pertence à região declarada antes de medir o trajeto por vias.</p>
          <label className="block">
            Distância por vias (metros)
            <input
              className={field}
              required
              min={1}
              type="number"
              value={meters}
              onChange={(e) => setMeters(e.target.value)}
            />
          </label>
          <label className="block">
            Duração prevista (minutos)
            <input
              className={field}
              required
              min={1}
              type="number"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
          <label className="block">
            Referência da medição autorizada
            <input
              className={field}
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </label>
          <button className={button} disabled={busy}>
            Validar trajeto
          </button>
        </form>
      )}
      {r.status === 'awaiting_review' && !admin && (
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() =>
            void task(async () => {
              await measureAutomaticRoute(r.id);
              measuredNow.current = true;
            })
          }
        >
          Calcular rota por vias
        </button>
      )}
      {detail && ((!admin && !isServiceClient && r.status === 'verified') || (admin && r.can_verify)) && (
        <>
          {detail.stops.map((p, i) => (
            <DisplayPoint key={i} name={'Parada ' + (i + 1)} value={p} coordinates={admin} />
          ))}
          {detail.instruction && <p>Instrução de embarque: {detail.instruction}</p>}
          {detail.geometry && (
            <RideMapOnDemand
              points={[r.origin, ...detail.stops, r.destination].filter((p): p is RidePoint => p !== null)}
              route={detail.geometry.coordinates}
              label="Percurso previsto"
            />
          )}
          {detail.source === 'osrm/car/static' && (
            <p>Tempo estimado pelo percurso viário, sem dados de trânsito ao vivo.</p>
          )}
        </>
      )}
      {r.status === 'verified' && r.minutes !== null && r.meters !== null && (
        <p>
          {r.meters} m · {r.minutes} min
        </p>
      )}
    </article>
  );
}
