import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Bot, LifeBuoy, MapPinned, ShieldAlert } from 'lucide-react';
import ErrorAlert from '../../ErrorAlert';
import { formatCents } from '../../../lib/money';
import { rideAutonomous, type AvTrip, type AvZone } from '../../../services/rideAutonomous';
import { RideDisplayMode } from '../safety/common';
import { SIMULATION, banner, card, danger, field, inset, isFuture, primary, secondary, toInstant, useModeAction, usePoll, whenSP } from './modeState';
import { AV_EVENT, AV_REFUSALS, AV_STATE, AV_SUPPORT_CODE, zoneHours } from './par609/labels';

const ACTIVE = new Set(['awaiting_confirmation', 'confirmed', 'accepted', 'arriving', 'in_trip', 'safe_stop', 'assisted_recovery']);

function ZoneCard({ zone }: { zone: AvZone }) {
  const id = 'zona-' + zone.id;
  return (
    <li className={inset} aria-labelledby={id}>
      <h4 id={id} className="flex items-center gap-2 font-semibold">
        <MapPinned aria-hidden="true" />
        {zone.name} · {zone.partner_name}
      </h4>
      <p>Áreas: {zone.areas.join(', ')}</p>
      <p>Horário: {zoneHours(zone.open_from, zone.open_until)}</p>
      <p className="text-sm text-gray-700">Condições: {zone.conditions}</p>
      {zone.paused_reason && <p className="font-semibold text-amber-900">Zona suspensa agora: {zone.paused_reason}</p>}
      <p className="text-sm text-gray-700">Tarifa de ensaio: {formatCents(zone.fare_cents)} (nada é cobrado)</p>
    </li>
  );
}

function RequestForm({ areas, busy, onRequest }: { areas: string[]; busy: boolean; onRequest: (o: string, d: string, at: string | null) => void }) {
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [start, setStart] = useState('');
  const [invalid, setInvalid] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const instant = start ? toInstant(start) : null;
    if (!origin || !destination || origin === destination) {
      setInvalid('Escolha origem e destino diferentes.');
      return;
    }
    if (start && !isFuture(instant)) {
      setInvalid('Escolha um horário à frente, ou deixe em branco para agora.');
      return;
    }
    setInvalid('');
    onRequest(origin, destination, instant);
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        Origem
        <select className={field} value={origin} onChange={(e) => setOrigin(e.target.value)}>
          <option value="">Escolha a origem</option>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Destino
        <select className={field} value={destination} onChange={(e) => setDestination(e.target.value)}>
          <option value="">Escolha o destino</option>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Horário de embarque (São Paulo, em branco para agora)
        <input className={field} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
      </label>
      <button type="submit" className={primary} disabled={busy}>
        {busy ? 'Enviando…' : 'Consultar veículo autônomo'}
      </button>
      {invalid && (
        <p role="alert" className="text-red-700">
          {invalid}
        </p>
      )}
    </form>
  );
}

function Alternative({ trip, onAlternative }: { trip: AvTrip; onAlternative?: (origin: string, destination: string) => void }) {
  const alt = trip.alternative;
  if (!alt) return null;
  return (
    <div className="space-y-2 rounded-xl bg-gray-50 p-3 text-sm">
      <p className="font-semibold">Alternativa com motorista</p>
      {alt.available ? (
        <>
          <p>
            Você pode pedir uma corrida com motorista de {alt.origin} para {alt.destination} pelo caminho normal de cotação.
          </p>
          {onAlternative ? (
            <button type="button" className={secondary} onClick={() => onAlternative(alt.origin, alt.destination)}>
              Pedir corrida com motorista
            </button>
          ) : (
            <Link className="text-primary underline" to="/corridas">
              Pedir corrida com motorista
            </Link>
          )}
        </>
      ) : (
        <p>A corrida com motorista não está disponível agora para este trajeto.</p>
      )}
    </div>
  );
}

function TripCard({
  trip,
  busy,
  onConfirm,
  onDecline,
  onAlternative,
}: {
  trip: AvTrip;
  busy: boolean;
  onConfirm: () => void;
  onDecline: (reason: string | null) => void;
  onAlternative?: (origin: string, destination: string) => void;
}) {
  const [ack, setAck] = useState(false);
  const id = 'viagem-' + trip.id;
  const ackId = 'aceite-' + trip.id;
  const stopped = trip.state === 'safe_stop';
  return (
    <li className={inset} aria-labelledby={id}>
      <h4 id={id} className="flex items-center gap-2 font-semibold">
        <Bot aria-hidden="true" />
        {trip.origin} → {trip.destination}
      </h4>
      <p>
        Situação: {trip.expired ? 'Prazo de confirmação encerrado' : (AV_STATE[trip.state] ?? trip.state)} · embarque {whenSP(trip.pickup_at)}
      </p>
      <p className="text-sm text-gray-700">
        Sem motorista a bordo · {trip.partner.name} ({trip.partner.technology_partner}) · tarifa de ensaio {formatCents(trip.fare_cents)}, nada é
        cobrado
      </p>
      <p className="text-sm text-gray-700">
        Contrato {trip.partner.contract_ref} · seguro {trip.partner.insurance_ref} · autorização local {trip.partner.authorization_ref}
      </p>
      <p className="text-sm text-gray-700">
        Zona {trip.zone.name}: {trip.zone.conditions}
      </p>
      {stopped && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-amber-900">
          <ShieldAlert aria-hidden="true" />
          O veículo fez uma parada segura. No ensaio, um caso de suporte humano remoto foi aberto para a operação ({trip.partner.support_channel}). Você pode aguardar a recuperação
          assistida ou sair e pedir uma corrida com motorista.
        </p>
      )}
      {trip.support && (
        <p className="flex items-center gap-2 text-sm">
          <LifeBuoy aria-hidden="true" />
          Suporte remoto: {trip.support.channel}
          {trip.support.resolved_at
            ? ' · encerrado' + (trip.support.code ? ', ' + (AV_SUPPORT_CODE[trip.support.code] ?? trip.support.code) : '')
            : ' · em atendimento'}
        </p>
      )}
      {trip.events.length > 0 && (
        <ol className="list-inside list-decimal text-sm" aria-label="Eventos do parceiro">
          {trip.events.map((e) => (
            <li key={e.kind + e.occurred_at}>
              {AV_EVENT[e.kind] ?? e.kind} · {whenSP(e.occurred_at)}
              {e.note && ' · ' + e.note}
            </li>
          ))}
        </ol>
      )}
      {trip.can_confirm && (
        <div className="space-y-2">
          <label htmlFor={ackId} className="flex items-start gap-2">
            <input id={ackId} type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            Entendo que o veículo não tem motorista a bordo e aceito esta viagem de ensaio.
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={primary} disabled={busy || !ack} onClick={onConfirm}>
              {busy ? 'Enviando…' : 'Confirmar viagem autônoma'}
            </button>
            <button type="button" className={secondary} disabled={busy} onClick={() => onDecline('Prefiro motorista')}>
              Prefiro motorista
            </button>
          </div>
        </div>
      )}
      {trip.can_decline && !trip.can_confirm && (
        <button type="button" className={danger} disabled={busy} onClick={() => onDecline(stopped ? 'Saída na parada segura' : null)}>
          {stopped ? 'Sair e pedir motorista' : 'Cancelar e pedir motorista'}
        </button>
      )}
      <Alternative trip={trip} onAlternative={onAlternative} />
    </li>
  );
}

/**
 * Partner autonomous vehicle, as a rehearsal. The passenger sees the authorized zones, asks inside
 * one, and must confirm explicitly a ride with no driver on board, or refuse and take the ride with
 * a driver. The partner fleet has no driver from the network. `onAlternative` opens the normal
 * quote with the same origin and destination; without it the panel links to the rides page.
 */
export default function AutonomousPanel({
  standalone = false,
  onAlternative,
}: {
  standalone?: boolean;
  onAlternative?: (origin: string, destination: string) => void;
}) {
  const zones = usePoll(() => rideAutonomous.zones(), 'av-zones', 60_000);
  const mine = usePoll(() => rideAutonomous.mine(), 'av-mine', 20_000, (data, failed) => failed || !!data?.some((t) => ACTIVE.has(t.state)));
  const refresh = () => {
    zones.reload();
    mine.reload();
  };
  const action = useModeAction(refresh);
  const data = zones.data;
  const areas = Array.from(new Set((data?.zones ?? []).flatMap((z) => z.areas))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const refusal = action.failed ? AV_REFUSALS[action.failed] : undefined;
  return (
    <section className="space-y-4" aria-labelledby="autonomo">
      {standalone && <RideDisplayMode />}
      <header className="space-y-2">
        <h2 id="autonomo" className="flex items-center gap-2 text-lg font-semibold">
          <Bot aria-hidden="true" />
          Veículo autônomo de parceiro
        </h2>
        {data?.simulation && (
          <p role="status" className={banner}>
            {SIMULATION}
          </p>
        )}
        <p>
          O veículo do parceiro de tecnologia circula sem motorista a bordo, só dentro da zona e do horário autorizados. Este ensaio usa dados
          fictícios e não aciona veículos reais. Você sempre pode preferir uma corrida com motorista.
        </p>
      </header>
      <div className={card}>
        <h3 className="font-semibold">Zonas autorizadas</h3>
        {zones.loading && !data && <p role="status">Consultando zonas…</p>}
        {zones.error ? (
          <>
            <ErrorAlert error={zones.error} />
            <button type="button" className={secondary} onClick={zones.reload}>
              Tentar novamente
            </button>
          </>
        ) : null}
        {data && !data.available && <p>O veículo autônomo não está disponível neste ambiente.</p>}
        {data && data.available && data.zones.length === 0 && <p>Nenhuma zona aberta agora.</p>}
        {data && data.zones.length > 0 && (
          <ul className="space-y-3">
            {data.zones.map((z) => (
              <ZoneCard key={z.id} zone={z} />
            ))}
          </ul>
        )}
        {data && data.available && areas.length > 1 && (
          <RequestForm
            areas={areas}
            busy={action.busy}
            onRequest={(o, d, at) =>
              void action.run('request:' + o + ':' + d + ':' + (at ?? 'agora'), async (key) => {
                await rideAutonomous.request(o, d, at, key);
                return 'Pedido registrado (ensaio). Confirme abaixo a viagem sem motorista ou escolha motorista.';
              })
            }
          />
        )}
      </div>
      <div className={card}>
        <h3 className="font-semibold">Minhas viagens autônomas</h3>
        {mine.loading && !mine.data && <p role="status">Consultando viagens…</p>}
        {mine.error ? <ErrorAlert error={mine.error} /> : null}
        {mine.data && mine.data.length === 0 && <p>Você ainda não pediu viagem autônoma.</p>}
        {mine.data && mine.data.length > 0 && (
          <ul className="space-y-3">
            {mine.data.map((t) => (
              <TripCard
                key={t.id}
                trip={t}
                busy={action.busy}
                onAlternative={onAlternative}
                onConfirm={() =>
                  void action.run('confirm:' + t.id, async (key) => {
                    await rideAutonomous.confirm(t.id, true, key);
                    return 'Viagem confirmada (ensaio). O parceiro informa as próximas etapas aqui.';
                  })
                }
                onDecline={(reason) =>
                  void action.run('decline:' + t.id, async (key) => {
                    await rideAutonomous.decline(t.id, reason, key);
                    return 'Viagem autônoma recusada. Você pode pedir uma corrida com motorista.';
                  })
                }
              />
            ))}
          </ul>
        )}
      </div>
      {refusal ? (
        <p role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          {refusal}
        </p>
      ) : (
        action.message
      )}
    </section>
  );
}
