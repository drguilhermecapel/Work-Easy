import { useRef, useState, type FormEvent } from 'react';
import { Users } from 'lucide-react';
import ErrorAlert from '../../ErrorAlert';
import { formatCents } from '../../../lib/money';
import {
  rideShared,
  type PoolAsk,
  type PoolBoard,
  type PoolEstimate,
  type PoolKind,
  type PoolReceipt,
  type PoolRequest,
} from '../../../services/rideShared';
import { SIMULATION, banner, card, danger, field, inset, primary, refusalCode, secondary, toInstant, usePoll, whenSP } from './modeState';

// PAR-605 rehearsal: shared ride (grouped itineraries) and shared corridor (fixed stops). Each
// passenger sees only their own pickup, detour or walk, price, limit and solo alternative.

const REFUSALS: Record<string, string> = {
  ride_pool_unavailable: 'Não há agrupamento de ensaio para este trajeto e horário.',
  ride_pool_price_above_cap: 'O preço compartilhado passa do limite que você informou. Aumente o limite ou escolha outra opção.',
  ride_pool_walk_above_limit: 'A caminhada até o ponto passa do limite que você informou.',
  ride_pool_seats_full: 'Não há assentos suficientes para esse pedido.',
  ride_pool_closed: 'Esta proposta não está mais aberta. Confira a lista atualizada.',
  ride_already_requested: 'Você já tem um pedido compartilhado aberto. Desista dele antes de fazer outro.',
  ride_modality_unavailable: 'Esta modalidade não está disponível para este trajeto e horário.',
  idempotency_conflict: 'Este pedido já foi enviado com outros dados. Confira a lista antes de tentar de novo.',
};
const WAITING: Record<string, string> = {
  no_match: 'Ainda não há outro passageiro compatível. O pedido continua aguardando.',
  seats_full: 'A viagem compatível está lotada. Se alguém desistir, a vaga pode ser oferecida a você.',
  detour_above_limit: 'O agrupamento possível teria desvio acima do seu limite e foi recusado. O pedido continua aguardando.',
  walk_above_limit: 'A caminhada até o ponto passa do seu limite.',
  outside_window: 'Os horários dos pedidos compatíveis não combinam com o seu. O pedido continua aguardando.',
};
const STATES: Record<PoolRequest['state'], string> = {
  waiting: 'Aguardando agrupamento',
  offered: 'Proposta para você responder',
  accepted: 'Você aceitou',
  declined: 'Você recusou',
  withdrawn: 'Você desistiu',
  expired: 'Vencido',
};
const KINDS: Record<PoolKind, string> = { shared: 'Viagem compartilhada', route_share: 'Corredor compartilhado' };
const seatsText = (n: number) => (n === 1 ? '1 assento' : n + ' assentos');

/** One action at a time; the key of an intent is reused on retry until it succeeds. */
function usePoolAction(refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const locked = useRef(false);
  const keys = useRef(new Map<string, string>());
  async function run(intent: string, work: (key: string) => Promise<string>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    setNotice('');
    const key = keys.current.get(intent) ?? crypto.randomUUID();
    keys.current.set(intent, key);
    try {
      setNotice(await work(key));
      keys.current.delete(intent);
    } catch (err) {
      setError(err);
    } finally {
      locked.current = false;
      setBusy(false);
      refresh();
    }
  }
  const text = error ? REFUSALS[refusalCode(error)] : undefined;
  const message = (
    <>
      {text ? (
        <p role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          {text}
        </p>
      ) : (
        <ErrorAlert error={error} />
      )}
      <p role="status">{notice}</p>
    </>
  );
  return { busy, run, message };
}

function Proposal({ request }: { request: PoolRequest }) {
  const p = request.proposal;
  if (!p) return null;
  return (
    <dl className="grid gap-1 text-sm sm:grid-cols-2">
      <dt className="font-medium">{request.kind === 'route_share' ? 'Seu ponto' : 'Seu embarque'}</dt>
      <dd>
        {p.stop_label} · {whenSP(p.stop_at)}
      </dd>
      {request.kind === 'route_share' ? (
        <>
          <dt className="font-medium">Caminhada até o ponto</dt>
          <dd>{p.walk_minutes} min</dd>
          <dt className="font-medium">Partida do corredor</dt>
          <dd>{whenSP(p.departs_at)}</dd>
        </>
      ) : (
        <>
          <dt className="font-medium">Seu desvio</dt>
          <dd>
            {p.detour_minutes} min (seu limite: {request.max_detour_minutes} min)
          </dd>
        </>
      )}
      <dt className="font-medium">Chegada prevista</dt>
      <dd>{whenSP(p.arrives_at)}</dd>
      <dt className="font-medium">Outros assentos na viagem</dt>
      <dd>{p.other_seats}</dd>
      {request.state === 'offered' && (
        <>
          <dt className="font-medium">Responda até</dt>
          <dd>{whenSP(p.answer_by)}</dd>
        </>
      )}
    </dl>
  );
}

function Receipt({ receipt }: { receipt: PoolReceipt }) {
  return (
    <div className={inset} aria-label="Recibo de ensaio">
      <p className="font-semibold">Recibo de ensaio · {KINDS[receipt.kind]}</p>
      <p className="text-sm">
        {receipt.origin_area} → {receipt.destination_area} · {seatsText(receipt.seats)} · embarque em {receipt.stop_label},{' '}
        {whenSP(receipt.stop_at)}
      </p>
      <p className="text-sm">
        Preço de ensaio {formatCents(receipt.price_cents)} · cobrado {formatCents(receipt.charged_cents)}. Dados fictícios:
        nenhum valor foi cobrado.
      </p>
    </div>
  );
}

function MyRequest({ request, action }: { request: PoolRequest; action: ReturnType<typeof usePoolAction> }) {
  const [receipt, setReceipt] = useState<PoolReceipt | null>(null);
  const [receiptError, setReceiptError] = useState<unknown>(null);
  const open = request.state === 'waiting' || request.state === 'offered' || request.state === 'accepted';
  return (
    <li className="space-y-2 border-l-2 border-primary/30 pl-3">
      <p className="font-medium">
        {KINDS[request.kind]}: {request.origin_area} → {request.destination_area}
      </p>
      <p className="text-sm">
        {STATES[request.state]} · {seatsText(request.seats)} · preço {formatCents(request.price_cents)} (seu limite{' '}
        {formatCents(request.price_cap_cents)})
        {request.solo_cents !== null && <> · alternativa individual {formatCents(request.solo_cents)}</>}
      </p>
      {request.state === 'waiting' && request.reason && <p className="text-sm">{WAITING[request.reason]}</p>}
      <Proposal request={request} />
      <div className="flex flex-wrap gap-2">
        {request.state === 'offered' && (
          <>
            <button
              type="button"
              className={primary}
              disabled={action.busy}
              onClick={() =>
                void action.run(`accept:${request.id}`, async (key) => {
                  await rideShared.answer(request.id, true, key);
                  return 'Proposta aceita. Ensaio com dados fictícios: nenhum valor foi cobrado.';
                })
              }
            >
              Aceitar proposta
            </button>
            <button
              type="button"
              className={secondary}
              disabled={action.busy}
              onClick={() =>
                void action.run(`decline:${request.id}`, async (key) => {
                  await rideShared.answer(request.id, false, key);
                  return 'Proposta recusada.';
                })
              }
            >
              Recusar proposta
            </button>
          </>
        )}
        {open && (
          <button
            type="button"
            className={danger}
            disabled={action.busy}
            onClick={() =>
              void action.run(`withdraw:${request.id}`, async (key) => {
                await rideShared.withdraw(request.id, key);
                return 'Você desistiu. O assento volta para a viagem e nada há a restituir: nenhum valor foi cobrado.';
              })
            }
          >
            Desistir
          </button>
        )}
        {request.receipt && !receipt && (
          <button
            type="button"
            className="text-sm underline"
            onClick={() => {
              setReceiptError(null);
              rideShared.receipt(request.id).then(setReceipt, setReceiptError);
            }}
          >
            Ver meu recibo
          </button>
        )}
      </div>
      <ErrorAlert error={receiptError} />
      {receipt && <Receipt receipt={receipt} />}
    </li>
  );
}

/** Shared ride and shared corridor rehearsal: ask, see the price and the alternative, answer your own proposal. */
export default function SharedPanel({ initial = 'shared' }: { initial?: PoolKind }) {
  const result = usePoll(() => rideShared.board(), 'pool-board', 20_000);
  const action = usePoolAction(result.reload);
  const [kind, setKind] = useState<PoolKind>(initial);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [when, setWhen] = useState('');
  const [seats, setSeats] = useState(1);
  const [limit, setLimit] = useState(10);
  const [cap, setCap] = useState('');
  const [estimate, setEstimate] = useState<PoolEstimate | null>(null);
  const [estimateError, setEstimateError] = useState<unknown>(null);
  const board: PoolBoard | undefined = result.data;
  if (!board) {
    return (
      <section className={card} aria-labelledby="compartilhada">
        <h2 id="compartilhada" className="text-lg font-semibold">
          Viagem compartilhada
        </h2>
        {result.loading ? <p role="status">Consultando a viagem compartilhada…</p> : <ErrorAlert error={result.error} />}
        {!result.loading && (
          <button type="button" className={secondary} onClick={result.reload}>
            Tentar novamente
          </button>
        )}
      </section>
    );
  }

  const corridor = board.corridors.find((c) => c.destination_area === destination) ?? board.corridors[0];
  const origins = kind === 'shared' ? board.origins : (corridor?.stops.map((s) => s.area) ?? []);
  const destinations =
    kind === 'shared' ? board.shared_destinations.map((d) => d.destination_area) : board.corridors.map((c) => c.destination_area);
  const pickupAt = toInstant(when);
  const capCents = Math.round(Number(cap.replace(',', '.')) * 100);
  const ready = !!origin && !!destination && origin !== destination && !!pickupAt;
  const ask = (): PoolAsk | null =>
    ready && capCents > 0
      ? {
          kind,
          origin,
          destination,
          pickupAt: pickupAt!,
          seats,
          maxDetourMinutes: kind === 'shared' ? limit : null,
          maxWalkMinutes: kind === 'route_share' ? limit : null,
          priceCapCents: capCents,
        }
      : null;
  const reset = () => {
    setEstimate(null);
    setEstimateError(null);
  };

  function consult() {
    if (!ready) return;
    reset();
    rideShared.estimate(kind, origin, destination, seats, pickupAt!).then((e) => {
      setEstimate(e);
      if (!cap) setCap((e.price_cents / 100).toFixed(2));
    }, setEstimateError);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const input = ask();
    if (!input) return;
    void action.run(`request:${JSON.stringify(input)}`, async (key) => {
      const answer = await rideShared.request(input, key);
      reset();
      return answer.grouped
        ? 'Pedido agrupado. Confira sua proposta abaixo e responda.'
        : (WAITING[answer.reason ?? 'no_match'] ?? WAITING.no_match);
    });
  }

  return (
    <section className="space-y-4" aria-labelledby="compartilhada">
      <header className="space-y-2">
        <h2 id="compartilhada" className="flex items-center gap-2 text-lg font-semibold">
          <Users aria-hidden="true" />
          Viagem compartilhada
        </h2>
        {board.simulation && (
          <p role="status" className={banner}>
            {SIMULATION}
          </p>
        )}
        <p>
          Este é um ensaio com dados fictícios: não há operação real nem cobrança. Você informa assentos, desvio ou
          caminhada aceitos e um limite de preço. Cada pessoa recebe a própria proposta e decide sozinha. Ninguém vê seu
          nome, seu endereço ou seu recibo.
        </p>
      </header>

      <form onSubmit={submit} className={card} aria-labelledby="pedir-compartilhada">
        <h3 id="pedir-compartilhada" className="font-semibold">
          Pedir
        </h3>
        <fieldset disabled={action.busy} className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de viagem">
            {(['shared', 'route_share'] as PoolKind[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                className={kind === k ? primary : secondary}
                onClick={() => {
                  setKind(k);
                  setOrigin('');
                  setDestination('');
                  setLimit(k === 'shared' ? 10 : 8);
                  reset();
                }}
              >
                {KINDS[k]}
              </button>
            ))}
          </div>
          {destinations.length === 0 ? (
            <p>Não há {kind === 'shared' ? 'destino de viagem compartilhada' : 'corredor'} aberto neste ensaio agora.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                Destino
                <select
                  className={field}
                  value={destination}
                  onChange={(e) => {
                    setDestination(e.target.value);
                    reset();
                  }}
                >
                  <option value="">Selecione</option>
                  {destinations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                {kind === 'shared' ? 'Sua área de embarque' : 'Sua área (o ponto fica perto dela)'}
                <select
                  className={field}
                  value={origin}
                  onChange={(e) => {
                    setOrigin(e.target.value);
                    reset();
                  }}
                >
                  <option value="">Selecione</option>
                  {origins
                    .filter((o) => o !== destination)
                    .map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block">
                Embarque desejado (horário de São Paulo)
                <input
                  type="datetime-local"
                  className={field}
                  value={when}
                  onChange={(e) => {
                    setWhen(e.target.value);
                    reset();
                  }}
                />
              </label>
              <label className="block">
                Assentos
                <select
                  className={field}
                  value={seats}
                  onChange={(e) => {
                    setSeats(Number(e.target.value));
                    reset();
                  }}
                >
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                {kind === 'shared' ? 'Desvio máximo aceito (minutos)' : 'Caminhada máxima até o ponto (minutos)'}
                <input
                  type="number"
                  min={0}
                  max={30}
                  className={field}
                  value={limit}
                  onChange={(e) => setLimit(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
                />
              </label>
              <label className="block">
                Limite de preço (R$)
                <input
                  inputMode="decimal"
                  className={field}
                  value={cap}
                  onChange={(e) => setCap(e.target.value)}
                />
              </label>
            </div>
          )}
          {kind === 'route_share' && corridor && (
            <ul className="text-sm">
              {corridor.stops.map((s) => (
                <li key={s.area}>
                  {s.label}: {s.walk_minutes} min de caminhada a partir de {s.area}, {s.offset_minutes} min após a partida
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={!ready} onClick={consult}>
              Consultar preço e alternativa
            </button>
            <button type="submit" className={primary} disabled={!ask()}>
              Pedir {kind === 'shared' ? 'viagem compartilhada' : 'lugar no corredor'}
            </button>
          </div>
          {estimate && (
            <p role="status" className="text-sm">
              Preço de ensaio para {seatsText(estimate.seats)}: {formatCents(estimate.price_cents)}.
              {estimate.solo_cents !== null && <> Alternativa individual: {formatCents(estimate.solo_cents)}.</>}
              {estimate.corridor && (
                <>
                  {' '}
                  Ponto: {estimate.corridor.stop_label}, {estimate.corridor.walk_minutes} min de caminhada.
                </>
              )}{' '}
              Nada é cobrado.
            </p>
          )}
          {estimateError !== null && (
            <p role="alert" className="text-sm text-red-700">
              {REFUSALS[refusalCode(estimateError)] ?? 'Não foi possível consultar o preço agora.'}
            </p>
          )}
        </fieldset>
      </form>
      {action.message}

      <section className={card} aria-labelledby="meus-compartilhados">
        <h3 id="meus-compartilhados" className="font-semibold">
          Meus pedidos compartilhados
        </h3>
        {board.my_requests.length === 0 ? (
          <p>Você ainda não fez pedido compartilhado.</p>
        ) : (
          <ul className="space-y-4">
            {board.my_requests.map((r) => (
              <MyRequest key={r.id} request={r} action={action} />
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
