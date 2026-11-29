import { useState, type FormEvent } from 'react';
import { Bike, Clock, Ship, Ticket } from 'lucide-react';
import ErrorAlert from '../../../ErrorAlert';
import { formatCents } from '../../../../lib/money';
import { useAsync } from '../../../../lib/useAsync';
import { rideTransit, type TransitRequest, type TransitRequestKind } from '../../../../services/rideTransit';
import { card, danger, field, inset, primary, secondary, useModeAction, usePoll, whenSP } from '../modeState';
import { DECLINE_REASON, KIND_LABEL, REQUEST_KINDS, STATUS_LABEL, TRANSIT_REFUSALS } from './labels';

const ICON: Record<TransitRequestKind, typeof Bike> = { bike: Bike, scooter: Bike, transit_ticket: Ticket, boat: Ship };
const needsLine = (kind: TransitRequestKind) => kind === 'transit_ticket' || kind === 'boat';

function RequestCard({ request, busy, onCancel, onEnd }: {
  request: TransitRequest;
  busy: boolean;
  onCancel: () => void;
  onEnd: () => void;
}) {
  const Icon = ICON[request.kind];
  return (
    <li className={inset}>
      <p className="flex items-center gap-2 font-semibold">
        <Icon aria-hidden="true" />
        {KIND_LABEL[request.kind]} · {request.area}
        {request.line && ' · ' + request.line.code + ' ' + request.line.name}
      </p>
      <p>{STATUS_LABEL[request.status] ?? request.status}</p>
      <p className="text-sm text-gray-700">
        Operador responsável: {request.operator ?? 'não informado'} · pedido em {whenSP(request.created_at)}
      </p>
      {request.status === 'pending' && (
        <p className="flex items-center gap-1 text-sm text-gray-700">
          <Clock aria-hidden="true" className="h-4 w-4" />
          Sem confirmação do operador, o pedido vence em {whenSP(request.expires_at)}.
        </p>
      )}
      {request.confirmation_ref && <p className="text-sm">Confirmação do operador: {request.confirmation_ref}</p>}
      {request.stated_cents != null && (
        <p className="text-sm">
          Valor informado pelo operador: {formatCents(request.stated_cents)}. Nenhuma cobrança é feita por esta plataforma.
        </p>
      )}
      {request.decline_reason && <p className="text-sm">Motivo: {DECLINE_REASON[request.decline_reason] ?? request.decline_reason}.</p>}
      {request.ended_at && (
        <p className="text-sm">
          Uso encerrado em {whenSP(request.ended_at)} {request.ended_by === 'operator' ? 'pelo operador' : 'por você'}.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {request.status === 'pending' && (
          <button type="button" className={danger} disabled={busy} onClick={onCancel}>
            Cancelar pedido
          </button>
        )}
        {(request.status === 'confirmed' || request.status === 'in_use') && (
          <button type="button" className={primary} disabled={busy} onClick={onEnd}>
            Encerrar uso
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * Ticket, bike or scooter unlock and boat ticket, as a rehearsal. A request stays pending until
 * the responsible operator confirms it; the amount comes from the operator and nothing is charged here.
 */
export default function TransitRequests({ areas }: { areas: string[] }) {
  const [area, setArea] = useState('');
  const [kind, setKind] = useState<TransitRequestKind>('bike');
  const [operator, setOperator] = useState('');
  const [line, setLine] = useState('');
  const [validation, setValidation] = useState('');
  const options = useAsync(async () => (area ? rideTransit.options(area) : null), 'transit-options:' + area);
  const mine = usePoll(rideTransit.mine, 'transit-mine', 20_000);
  const action = useModeAction(mine.reload);
  const open = options.data;
  const units = open ? open.units.filter((u) => u.kind === kind) : [];
  const lines = open
    ? open.lines.filter((l) => (kind === 'boat' ? l.kind === 'boat' : l.kind !== 'boat') && (!operator || l.operator_id === operator))
    : [];
  const closed = open ? open.kinds[kind] != null : false;

  function choose(next: TransitRequestKind) {
    setKind(next);
    setOperator('');
    setLine('');
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!area || !operator || (needsLine(kind) && !line)) {
      setValidation(needsLine(kind) ? 'Escolha a área, o operador e a linha.' : 'Escolha a área e o operador.');
      return;
    }
    setValidation('');
    const chosenLine = needsLine(kind) ? line : null;
    void action.run('request:' + JSON.stringify([kind, operator, area, chosenLine]), async (key) => {
      await rideTransit.request(key, kind, operator, area, chosenLine);
      return 'Pedido enviado ao operador. Ele fica pendente até a confirmação do operador responsável.';
    });
  }

  const refusal = action.failed ? TRANSIT_REFUSALS[action.failed] : undefined;
  return (
    <section className="space-y-4" aria-labelledby="transit-requests">
      <h3 id="transit-requests" className="text-lg font-semibold">
        Bilhete, bicicleta, patinete e barco
      </h3>
      <p>
        O pedido só vale depois da confirmação do operador responsável. O valor é informado pelo operador e nenhuma
        cobrança é feita por esta plataforma.
      </p>
      <form onSubmit={submit} className={card}>
        <fieldset disabled={action.busy} className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de pedido">
            {REQUEST_KINDS.map((k) => (
              <button key={k.code} type="button" className={kind === k.code ? primary : secondary} aria-pressed={kind === k.code}
                onClick={() => choose(k.code)}>
                {k.label}
              </button>
            ))}
          </div>
          <label className="block">
            Área de retirada ou embarque
            <select className={field} required value={area} onChange={(e) => { setArea(e.target.value); setOperator(''); setLine(''); }}>
              <option value="">Selecione</option>
              {areas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          {options.loading && <p role="status">Consultando operadores da área…</p>}
          {options.error ? <ErrorAlert error={options.error} /> : null}
          {open && closed && <p>{KIND_LABEL[kind]} não está disponível nesta área.</p>}
          {open && !closed && (
            <label className="block">
              Operador responsável
              <select className={field} required value={operator} onChange={(e) => { setOperator(e.target.value); setLine(''); }}>
                <option value="">Selecione</option>
                {units.map((u) => (
                  <option key={u.operator_id} value={u.operator_id} disabled={u.free < 1}>
                    {u.operator} · {u.free} {u.free === 1 ? 'unidade livre' : 'unidades livres'}
                  </option>
                ))}
              </select>
            </label>
          )}
          {open && !closed && units.length === 0 && <p>Nenhum operador tem inventário deste tipo nesta área.</p>}
          {open && !closed && needsLine(kind) && (
            <label className="block">
              Linha
              <select className={field} required value={line} onChange={(e) => setLine(e.target.value)}>
                <option value="">Selecione</option>
                {lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} · {l.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {validation && (
            <p role="alert" className="text-red-700">
              {validation}
            </p>
          )}
          <button type="submit" className={primary} disabled={closed}>
            {action.busy ? 'Enviando…' : 'Pedir ao operador'}
          </button>
        </fieldset>
      </form>
      {refusal ? (
        <p role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          {refusal}
        </p>
      ) : (
        action.message
      )}
      <div className={card}>
        <h4 className="font-semibold">Meus pedidos</h4>
        {mine.loading && !mine.data && <p role="status">Carregando pedidos…</p>}
        {mine.error ? <ErrorAlert error={mine.error} /> : null}
        {mine.data && mine.data.length === 0 && <p>Nenhum pedido ainda.</p>}
        {mine.data && mine.data.length > 0 && (
          <ul className="space-y-3">
            {mine.data.map((r) => (
              <RequestCard
                key={r.id}
                request={r}
                busy={action.busy}
                onCancel={() => void action.run('cancel:' + r.id, async () => {
                  await rideTransit.cancel(r.id);
                  return 'Pedido cancelado.';
                })}
                onEnd={() => void action.run('end:' + r.id, async () => {
                  await rideTransit.endUse(r.id);
                  return 'Fim do uso registrado.';
                })}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
