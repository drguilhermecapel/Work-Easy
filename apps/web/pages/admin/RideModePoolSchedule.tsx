import { useCallback, useState, type FormEvent } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import { dangerButton, inputClass, secondaryButton } from '../../components/admin/styles';
import { EmptyState, Field } from '../../components/admin/ui';
import { useModeAction, whenSP } from '../../components/mobility/modes/modeState';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { rideSharedAdmin, type AdminPoolCorridor, type PoolScheduleTime } from '../../services/rideShared';
import { Enabled, FormButtons, Problem, Text, Until } from './rideRegistryUi';
import { LIVE_RULE, row, untilDay, untilInstant, untilText } from './rideRegistryFormat';

// Shared corridor (PAR-605): the daily schedule of each corridor (times, seats, validity, evidence)
// and its departures. A departure moved or cancelled leaves its original time skipped for that
// date, so the schedule never creates it again. The database stays the authority on every rule.

const SKIP = { moved: 'partida movida', cancelled: 'partida cancelada' } as const;
const seatText = (n: number) => (n === 1 ? '1 assento' : n + ' assentos');

function TimeForm({ corridor, time, reload, close }: { corridor: AdminPoolCorridor; time?: PoolScheduleTime; reload: () => void; close: () => void }) {
  const action = useModeAction(reload);
  const [at, setAt] = useState(time?.departs_local ?? '');
  const [seats, setSeats] = useState(time?.seats_total != null ? String(time.seats_total) : '');
  const [evidence, setEvidence] = useState(time?.evidence_ref ?? '');
  const [until, setUntil] = useState(untilDay(time?.valid_until ?? null));
  const [enabled, setEnabled] = useState(time?.enabled ?? true);
  const [problem, setProblem] = useState('');
  const id = `grade-${corridor.id}-${(time?.departs_local ?? 'novo').replace(':', '')}`;
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = untilInstant(until);
    if (!/^\d{2}:\d{2}$/.test(at)) return setProblem('Informe o horário da partida, em horas e minutos.');
    const seatsTotal = seats.trim() ? Number(seats) : null;
    if (seatsTotal != null && !(Number.isInteger(seatsTotal) && seatsTotal >= 1 && seatsTotal <= 20))
      return setProblem('Os assentos do horário vão de 1 a 20, ou fique em branco para usar a lotação do corredor.');
    if (!validUntil) return setProblem('Informe até quando o horário vale.');
    setProblem('');
    const input = { corridor: corridor.id, departsLocal: at, seatsTotal, evidenceRef: evidence.trim(), validUntil, enabled };
    void action.run('schedule:' + JSON.stringify(input), async () => {
      await rideSharedAdmin.saveSchedule(input);
      return `Horário das ${at} salvo${enabled ? ' e ligado' : ', desligado'}.`;
    });
  }
  return (
    <form className="space-y-3" onSubmit={submit} aria-label={time ? `Alterar horário das ${time.departs_local}` : 'Incluir horário na grade'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={id + '-hora'} label="Horário da partida (São Paulo)">
          <input id={id + '-hora'} type="time" step={60} className={inputClass} required disabled={!!time} value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
        <Field id={id + '-assentos'} label="Assentos (opcional)" hint={`Em branco: a lotação do corredor, ${seatText(corridor.seats_total)}.`}>
          <input id={id + '-assentos'} type="number" min={1} max={20} step={1} className={inputClass} value={seats} onChange={(e) => setSeats(e.target.value)} />
        </Field>
        <Text id={id + '-evidencia'} label="Referência da evidência conferida" value={evidence} onChange={setEvidence} />
        <Until id={id + '-validade'} value={until} onChange={setUntil} />
      </div>
      <Enabled id={id + '-ligado'} value={enabled} onChange={setEnabled} label="Horário ligado na grade diária" />
      <Problem text={problem} />
      <FormButtons busy={action.busy} save="Salvar horário" cancel={close} />
      {action.message}
    </form>
  );
}

function Time({ corridor, time, reload }: { corridor: AdminPoolCorridor; time: PoolScheduleTime; reload: () => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className={row}>
      <p className="text-sm">
        <span className="font-semibold">{time.departs_local}</span> · {time.enabled ? 'ligado' : 'desligado'} ·{' '}
        {seatText(time.seats_total ?? corridor.seats_total)} · evidência {time.evidence_ref} · {untilText(time.valid_until)}
      </p>
      <button type="button" className={secondaryButton} aria-pressed={editing} onClick={() => setEditing(!editing)}>
        Alterar horário das {time.departs_local}
      </button>
      {editing && <TimeForm corridor={corridor} time={time} reload={reload} close={() => setEditing(false)} />}
    </li>
  );
}

function Departure({ departure, busy, cancel }: { departure: AdminPoolCorridor['departures'][number]; busy: boolean; cancel: (reason: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const text = reason.trim();
  const fieldId = 'motivo-' + departure.id;
  // The server also refuses a departure already due (ride_registry_frozen).
  const cancellable = departure.state === 'forming' && departure.seats_taken === 0;
  return (
    <li className={row}>
      <p className="text-sm">
        Partida {whenSP(departure.departs_at)} ·{' '}
        {departure.state === 'cancelled' ? 'cancelada' : departure.state === 'departed' ? 'já partiu' : 'aberta'} · {departure.seats_taken} de{' '}
        {seatText(departure.seats_total)} tomados
      </p>
      {cancellable && !open && (
        <button type="button" className={secondaryButton} disabled={busy} onClick={() => setOpen(true)}>
          Cancelar partida de {whenSP(departure.departs_at)}
        </button>
      )}
      {cancellable && open && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.length >= 4) void cancel(text).then((done) => done && setOpen(false));
          }}
        >
          <p className="text-sm">O cancelamento não pode ser desfeito e o horário não volta a ser oferecido nesta data.</p>
          <Field id={fieldId} label="Motivo do cancelamento" hint="Sem nomes nem dados pessoais. De 4 a 200 caracteres.">
            <input id={fieldId} className={inputClass} required minLength={4} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={dangerButton} disabled={busy || text.length < 4}>
              Confirmar cancelamento
            </button>
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => setOpen(false)}>
              Voltar
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

function Schedule({ corridor, reloadRegistry }: { corridor: AdminPoolCorridor; reloadRegistry: () => void }) {
  const load = useCallback(() => rideSharedAdmin.schedule(corridor.id), [corridor.id]);
  const { data, error, loading, reload } = useAsync(load, 'grade-' + corridor.id);
  const refresh = () => {
    reload();
    reloadRegistry();
  };
  const action = useModeAction(refresh);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3">
      {loading && !data && <p role="status">Consultando a grade…</p>}
      <ErrorAlert error={error} />
      {data && data.schedule.length === 0 && <EmptyState>Nenhum horário na grade deste corredor.</EmptyState>}
      {data && data.schedule.length > 0 && (
        <ul className="space-y-2" aria-label={`Grade diária de ${corridor.label}`}>
          {data.schedule.map((time) => (
            <Time key={time.departs_local} corridor={corridor} time={time} reload={refresh} />
          ))}
        </ul>
      )}
      {adding ? (
        <TimeForm corridor={corridor} reload={refresh} close={() => setAdding(false)} />
      ) : (
        <button type="button" className={secondaryButton} onClick={() => setAdding(true)}>
          Incluir horário em {corridor.label}
        </button>
      )}
      {data && data.skipped.length > 0 && (
        <p className="text-sm text-gray-700">
          Horários suprimidos: {data.skipped.map((s) => `${whenSP(s.departs_at)} (${SKIP[s.reason]})`).join('; ')}.
        </p>
      )}
      <h5 className="font-semibold">Partidas</h5>
      {corridor.departures.length === 0 && <EmptyState>Nenhuma partida criada. A grade cria as partidas quando alguém pede um assento.</EmptyState>}
      {corridor.departures.length > 0 && (
        <ul className="space-y-2">
          {corridor.departures.map((d) => (
            <Departure
              key={d.id}
              departure={d}
              busy={action.busy}
              cancel={(reason) =>
                action.run(`cancel:${d.id}:${reason}`, async () => {
                  await rideSharedAdmin.cancelDeparture(d.id, reason);
                  return 'Partida cancelada. O horário não volta a ser oferecido nesta data.';
                })
              }
            />
          ))}
        </ul>
      )}
      {action.message}
    </div>
  );
}

function Corridor({ corridor, reload }: { corridor: AdminPoolCorridor; reload: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={row}>
      <h4 className="font-semibold">{corridor.label}</h4>
      <p className="text-sm">
        {corridor.enabled ? 'Ligado' : 'Desligado'} · destino {corridor.destination_area} · {formatCents(corridor.seat_cents)} por assento ·{' '}
        {seatText(corridor.seats_total)} · {untilText(corridor.valid_until)}
      </p>
      <p className="text-sm text-gray-700">
        Paradas: {corridor.stops.map((s) => s.label).join(' → ') || 'nenhuma'} · horários ligados: {corridor.schedule.join(', ') || 'nenhum'}
      </p>
      <button type="button" className={secondaryButton} aria-pressed={open} onClick={() => setOpen(!open)}>
        Grade e partidas de {corridor.label}
      </button>
      {open && <Schedule corridor={corridor} reloadRegistry={reload} />}
    </li>
  );
}

export default function RideModePoolSchedule() {
  const { data, loading, error, reload } = useAsync(rideSharedAdmin.registry, 'registro-corredores-compartilhados');
  return (
    <section aria-labelledby="cadastro-grade-corredores" className="space-y-3">
      <h3 id="cadastro-grade-corredores" className="text-lg font-semibold text-gray-900">
        Grade dos corredores compartilhados
      </h3>
      <p className="text-sm text-gray-700">
        Cada corredor tem uma grade diária de horários, com assentos, validade e a referência da evidência. Desligar um horário não
        apaga as partidas já criadas: cancele-as uma a uma. Uma partida movida ou cancelada não volta a ser criada no mesmo horário
        daquela data.
      </p>
      <p className="text-sm text-gray-600">{LIVE_RULE}</p>
      {data?.simulation && <p className="text-sm text-amber-900">Ensaio com dados fictícios.</p>}
      {loading && !data && <p role="status">Consultando cadastros…</p>}
      <ErrorAlert error={error} />
      {data && data.corridors.length === 0 && <EmptyState>Nenhum corredor compartilhado cadastrado neste ambiente.</EmptyState>}
      {data && data.corridors.length > 0 && (
        <ul className="space-y-3">
          {data.corridors.map((c) => (
            <Corridor key={c.id} corridor={c} reload={reload} />
          ))}
        </ul>
      )}
    </section>
  );
}
