import { LifeBuoy } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import { secondaryButton } from '../../components/admin/styles';
import { EmptyState } from '../../components/admin/ui';
import { AV_EVENT, AV_STATE, AV_SUPPORT_CODE } from '../../components/mobility/modes/par609/labels';
import { useModeAction, usePoll, whenSP } from '../../components/mobility/modes/modeState';
import { formatCents } from '../../lib/money';
import { rideAutonomous, type AvEventKind, type AvSupportCode, type AvTrip } from '../../services/rideAutonomous';
import { AvRegistryForms } from './rideAvRegistryForms';

// Partner autonomous vehicle (PAR-609), rehearsal console. In simulation the administrator plays the
// partner (the same event rules as the service integration) and answers the remote human support
// cases opened by a safe stop. They have no ride leg; they also appear in the general ride support
// queue (/operacao), with the same take and close flow. Nothing here moves a
// real vehicle or money.

const EVENTS: AvEventKind[] = ['accepted', 'arriving', 'in_trip', 'safe_stop', 'assisted_recovery', 'completed'];
const CODES: AvSupportCode[] = ['assisted', 'rebooked', 'escalated'];
const ACTIVE = new Set(['confirmed', 'accepted', 'arriving', 'in_trip', 'safe_stop', 'assisted_recovery']);
const openCase = (trip: AvTrip) => !!trip.support && !trip.support.resolved_at;

function Trip({ trip, busy, run }: { trip: AvTrip; busy: boolean; run: ReturnType<typeof useModeAction>['run'] }) {
  const active = ACTIVE.has(trip.state);
  return (
    <li className="space-y-2 border-t border-gray-100 pt-3 first:border-t-0 first:pt-0" aria-label={'Viagem ' + trip.id}>
      <h3 className="font-semibold">
        {trip.origin} → {trip.destination}
      </h3>
      <p className="text-sm">
        {AV_STATE[trip.state] ?? trip.state} · embarque {whenSP(trip.pickup_at)} · {formatCents(trip.fare_cents)} registrado, sem cobrança
      </p>
      <p className="break-all text-xs text-gray-600">Viagem {trip.id}</p>
      {trip.support && (
        <p className="flex items-center gap-2 text-sm">
          <LifeBuoy aria-hidden="true" className="h-4 w-4" />
          Suporte remoto aberto {whenSP(trip.support.opened_at)}
          {trip.support.resolved_at
            ? ' · encerrado' + (trip.support.code ? ', ' + (AV_SUPPORT_CODE[trip.support.code] ?? trip.support.code) : '')
            : ' · aguardando a operação'}
        </p>
      )}
      {active && trip.simulation && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`Evento de ensaio do parceiro: ${trip.origin} → ${trip.destination}`}>
          {EVENTS.map((kind) => (
            <button
              key={kind}
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={() =>
                void run(`event:${trip.id}:${kind}`, async (key) => {
                  const next = await rideAutonomous.rehearseEvent(trip.id, kind, key);
                  return `Evento de ensaio "${AV_EVENT[kind]}" enviado. Situação: ${AV_STATE[next.state] ?? next.state}.`;
                })
              }
            >
              {AV_EVENT[kind]}
            </button>
          ))}
        </div>
      )}
      {openCase(trip) && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`Encerrar suporte remoto: ${trip.origin} → ${trip.destination}`}>
          {CODES.map((code) => (
            <button
              key={code}
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={() =>
                void run(`support:${trip.id}:${code}`, async () => {
                  await rideAutonomous.resolveSupport(trip.id, code);
                  return `Suporte remoto encerrado: ${AV_SUPPORT_CODE[code]}.`;
                })
              }
            >
              Encerrar: {AV_SUPPORT_CODE[code]}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

/** Registry panel of /admin/corridas/modalidades: rehearsal events and the remote support queue. */
export default function RideModeAutonomous() {
  const result = usePoll(rideAutonomous.registry, 'admin-ride-av-registry', 20_000);
  const data = result.data;
  const [params, setParams] = useSearchParams();
  const reviewId = params.get('registro');
  const review = usePoll(() => reviewId ? rideAutonomous.adminTrip(reviewId) : Promise.resolve(null),
    'admin-ride-av-review:' + reviewId, 20_000, !!reviewId);
  const reload = () => { result.reload(); review.reload(); };
  const action = useModeAction(reload);
  const trips = reviewId ? (review.data && !review.error ? [review.data] : []) : (data?.trips ?? []);
  const cases = trips.filter(openCase);
  const live = trips.filter((t) => ACTIVE.has(t.state) && !openCase(t));
  return (
    <section className="space-y-3" aria-labelledby="av-ensaio">
      <h3 id="av-ensaio" className="font-semibold text-gray-900">
        Veículo autônomo do parceiro
      </h3>
      <p className="text-sm text-gray-700">
        {data?.simulation
          ? 'Ensaio com dados fictícios: aqui a operação faz o papel do parceiro, enviando os eventos com as mesmas regras da integração, e atende os casos de suporte remoto abertos por uma parada segura.'
          : 'Fora do ensaio os eventos chegam só pela integração do parceiro; esta tela mostra as viagens e os casos de suporte remoto.'}
      </p>
      <ErrorAlert error={result.error} />
      {!data && result.loading && <p role="status">Consultando viagens…</p>}
      {data && (
        <>
          {reviewId && <div className="space-y-2 text-sm">
            <p>Viagem encaminhada para revisão: <span className="break-all">{reviewId}</span>.</p>
            <button type="button" className={secondaryButton} onClick={() => { const next = new URLSearchParams(params); next.delete('registro'); setParams(next, { replace: true }); }}>Mostrar todas as viagens</button>
            {review.loading && <p role="status">Consultando a viagem encaminhada…</p>}
            <ErrorAlert error={review.error} />
          </div>}
          <h4 className="font-medium text-gray-900">Suporte remoto aberto ({cases.length})</h4>
          {cases.length === 0 ? (
            <EmptyState>Nenhum caso de suporte remoto aberto.</EmptyState>
          ) : (
            <ul className="space-y-3">
              {cases.map((trip) => (
                <Trip key={trip.id} trip={trip} busy={action.busy} run={action.run} />
              ))}
            </ul>
          )}
          <h4 className="font-medium text-gray-900">Viagens em andamento ({live.length})</h4>
          {live.length === 0 ? (
            <EmptyState>Nenhuma viagem confirmada em andamento.</EmptyState>
          ) : (
            <ul className="space-y-3">
              {live.map((trip) => (
                <Trip key={trip.id} trip={trip} busy={action.busy} run={action.run} />
              ))}
            </ul>
          )}
          {reviewId && trips.some((t) => !openCase(t) && !ACTIVE.has(t.state)) && <>
            <h4 className="font-medium text-gray-900">Registro encaminhado</h4>
            <ul>{trips.filter((t) => !openCase(t) && !ACTIVE.has(t.state)).map((trip) => <Trip key={trip.id} trip={trip} busy={action.busy} run={action.run} />)}</ul>
          </>}
          <AvRegistryForms data={data} reload={reload} />
        </>
      )}
      {action.message}
    </section>
  );
}
