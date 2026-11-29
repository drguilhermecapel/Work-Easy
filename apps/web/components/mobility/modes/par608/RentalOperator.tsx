import { useState, type FormEvent } from 'react';
import { Building2, ClipboardCheck } from 'lucide-react';
import ErrorAlert from '../../../ErrorAlert';
import { formatCents } from '../../../../lib/money';
import {
  rideRental,
  type RentalAction,
  type RentalBooking,
  type RentalFuelRule,
  type RentalStep,
  type RentalVehicleClass,
} from '../../../../services/rideRental';
import { SIMULATION, banner, card, field, inset, primary, secondary, toInstant, useModeAction, usePoll, whenSP } from '../modeState';
import { FUEL_RULE, RENTAL_REFUSALS, RENTAL_STATE, VEHICLE_CLASS, toCents } from './labels';

type Run = (intent: string, booking: string, step: RentalAction, extra?: RentalStep) => void;

function BookingSteps({ booking, busy, run }: { booking: RentalBooking; busy: boolean; run: Run }) {
  const [cents, setCents] = useState('');
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const amount = toCents(cents);
  const id = booking.id;
  const s = booking.state;
  return (
    <li className={inset} aria-label={'Reserva ' + id}>
      <p className="font-semibold">
        {VEHICLE_CLASS[booking.vehicle_class] ?? booking.vehicle_class} · {booking.partner_name} · {RENTAL_STATE[s] ?? s}
      </p>
      <p className="break-all text-xs text-gray-600">Reserva {id}</p>
      <p className="text-sm text-gray-700">
        {booking.pickup_area}, {whenSP(booking.starts_at)} → {booking.return_area} · caução {formatCents(booking.deposit_cents)}
        {booking.contest_reason && ' · contestação: ' + booking.contest_reason}
      </p>
      <div className="flex flex-wrap gap-2">
        {s === 'requested' && (
          <button type="button" className={primary} disabled={busy} onClick={() => run('confirm:' + id, id, 'confirm')}>
            Confirmar reserva
          </button>
        )}
        {(s === 'requested' || s === 'confirmed') && (
          <button type="button" className={secondary} disabled={busy} onClick={() => run('unavailable:' + id, id, 'unavailable')}>
            Veículo indisponível na retirada
          </button>
        )}
        {(s === 'deposit_returned' || s === 'unavailable_at_pickup') && (
          <button type="button" className={secondary} disabled={busy} onClick={() => run('close:' + id, id, 'close')}>
            Encerrar contrato
          </button>
        )}
      </div>
      {s === 'confirmed' && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            Habilitação conferida pela operação
          </label>
          <button type="button" className={primary} disabled={busy || !checked} onClick={() => run('pickup:' + id, id, 'pickup', { licence_checked: true })}>
            Registrar retirada
          </button>
        </div>
      )}
      {(s === 'picked_up' || s === 'returned' || s === 'damage_contested') && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            {s === 'picked_up' ? 'Avaria na devolução (R$, 0 sem avaria)' : 'Valor retido da caução (R$)'}
            <input className={field} inputMode="decimal" value={cents} onChange={(e) => setCents(e.target.value)} />
          </label>
          <label className="block">
            {s === 'picked_up' ? 'Descrição da avaria' : 'Nota da decisão'}
            <input className={field} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button
            type="button"
            className={primary}
            disabled={busy || amount == null}
            onClick={() => {
              const step = s === 'picked_up' ? 'return' : 'return_deposit';
              run(step + ':' + id + ':' + amount + ':' + note.trim(), id, step, { cents: amount, note: note.trim() || null });
            }}
          >
            {s === 'picked_up' ? 'Registrar devolução' : 'Devolver caução'}
          </button>
        </div>
      )}
    </li>
  );
}

/** The existing contract actions, also used by the operation's registry and review links. */
export function RentalContracts({ bookings, reload, reviewId, reviewLoading = false }: {
  bookings: RentalBooking[]; reload: () => void; reviewId?: string | null; reviewLoading?: boolean;
}) {
  const action = useModeAction(reload);
  const [showAll, setShowAll] = useState(false);
  const listed = reviewId && !showAll ? bookings.filter((b) => b.id === reviewId) : bookings;
  const refusal = action.failed ? RENTAL_REFUSALS[action.failed] : undefined;
  const run: Run = (intent, booking, step, extra) => void action.run(intent, async (key) => {
    await rideRental.advance(booking, step, key, extra); return 'Etapa registrada no ensaio.';
  });
  return <section className={card} aria-label="Contratos de locação">
    <h3 className="font-semibold">Contratos de locação</h3>
    {reviewId && !showAll && <><p className="text-sm">Reserva encaminhada para revisão: <span className="break-all">{reviewId}</span>.</p>
      <button type="button" className={secondary} onClick={() => setShowAll(true)}>Mostrar todos os contratos</button></>}
    {listed.length === 0 && !reviewLoading && <p>{reviewId && !showAll ? 'Não foi possível apresentar a reserva encaminhada. Confira a referência e a permissão de acesso.' : 'Nenhuma reserva no ensaio.'}</p>}
    <ul className="space-y-3">{listed.map((b) => <BookingSteps key={b.id} booking={b} busy={action.busy} run={run} />)}</ul>
    {refusal ? <p role="alert" className="text-sm text-red-700">{refusal}</p> : action.message}
  </section>;
}

/**
 * The operation acting for the rental partner in the rehearsal: offers of a registered partner
 * and each step of the contract. For the finance administrator; amounts are only recorded.
 */
export default function RentalOperator() {
  const registry = usePoll(() => rideRental.registry(), 'rental-registry');
  const action = useModeAction(registry.reload);
  const [offer, setOffer] = useState({
    partner: '',
    vehicle_class: 'sedan' as RentalVehicleClass,
    pickup: '',
    return_area: '',
    start: '',
    end: '',
    years: '2',
    price: '',
    deposit: '',
    fuel: 'full_to_full' as RentalFuelRule,
    coverage: '',
    units: '1',
  });
  const [invalid, setInvalid] = useState('');
  const data = registry.data;
  const set = (k: keyof typeof offer) => (e: { target: { value: string } }) => setOffer({ ...offer, [k]: e.target.value });

  function submit(event: FormEvent) {
    event.preventDefault();
    const starts = toInstant(offer.start);
    const ends = toInstant(offer.end);
    const price = toCents(offer.price);
    const deposit = toCents(offer.deposit);
    if (!offer.partner || !offer.pickup || !offer.return_area || !starts || !ends || price == null || deposit == null || !offer.coverage.trim()) {
      setInvalid('Preencha locadora, áreas, período, valores e cobertura.');
      return;
    }
    setInvalid('');
    const input = {
      partner: offer.partner,
      vehicle_class: offer.vehicle_class,
      pickup: offer.pickup,
      return_area: offer.return_area,
      starts_at: starts,
      ends_at: ends,
      min_licence_years: Number(offer.years),
      price_cents: price,
      deposit_cents: deposit,
      fuel_rule: offer.fuel,
      coverage: offer.coverage.trim(),
      units: Number(offer.units),
      enabled: true,
    };
    void action.run('offer:' + JSON.stringify(input), async (key) => {
      await rideRental.saveOffer({ id: key, ...input });
      return 'Oferta cadastrada no ensaio.';
    });
  }

  if (!data) {
    return (
      <section className={card} aria-labelledby="locacao-operacao">
        <h2 id="locacao-operacao" className="text-lg font-semibold">
          Locação sem motorista · operação
        </h2>
        {registry.loading ? <p role="status">Consultando cadastro…</p> : <ErrorAlert error={registry.error} />}
      </section>
    );
  }
  const areas = data.areas.map((a) => (
    <option key={a} value={a}>
      {a}
    </option>
  ));
  const refusal = action.failed ? RENTAL_REFUSALS[action.failed] : undefined;
  return (
    <section className="space-y-4" aria-labelledby="locacao-operacao">
      <h2 id="locacao-operacao" className="flex items-center gap-2 text-lg font-semibold">
        <ClipboardCheck aria-hidden="true" />
        Locação sem motorista · operação
      </h2>
      {data.simulation && (
        <p role="status" className={banner}>
          {SIMULATION}
        </p>
      )}
      <div className={card}>
        <h3 className="flex items-center gap-2 font-semibold">
          <Building2 aria-hidden="true" />
          Locadoras cadastradas
        </h3>
        <ul className="space-y-1 text-sm">
          {data.partners.map((p) => (
            <li key={p.id}>
              {p.name} · contrato {p.contract_ref} · cobertura {p.coverage_ref} · avaria: {p.damage_channel} · comissão{' '}
              {(p.commission_bps / 100).toLocaleString('pt-BR')}% · {p.enabled ? 'ligada' : 'desligada'}
            </li>
          ))}
        </ul>
      </div>
      <form className={card} onSubmit={submit}>
        <h3 className="font-semibold">Nova oferta</h3>
        <fieldset disabled={action.busy} className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            Locadora
            <select className={field} value={offer.partner} onChange={set('partner')}>
              <option value="">Selecione</option>
              {data.partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Classe do veículo
            <select className={field} value={offer.vehicle_class} onChange={set('vehicle_class')}>
              {Object.entries(VEHICLE_CLASS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Área de retirada
            <select className={field} value={offer.pickup} onChange={set('pickup')}>
              <option value="">Selecione</option>
              {areas}
            </select>
          </label>
          <label className="block">
            Área de devolução
            <select className={field} value={offer.return_area} onChange={set('return_area')}>
              <option value="">Selecione</option>
              {areas}
            </select>
          </label>
          <label className="block">
            Início (São Paulo)
            <input className={field} type="datetime-local" value={offer.start} onChange={set('start')} />
          </label>
          <label className="block">
            Fim (São Paulo)
            <input className={field} type="datetime-local" value={offer.end} onChange={set('end')} />
          </label>
          <label className="block">
            Anos mínimos de habilitação
            <input className={field} type="number" min={0} max={20} value={offer.years} onChange={set('years')} />
          </label>
          <label className="block">
            Unidades
            <input className={field} type="number" min={1} max={50} value={offer.units} onChange={set('units')} />
          </label>
          <label className="block">
            Preço da locação (R$)
            <input className={field} inputMode="decimal" value={offer.price} onChange={set('price')} />
          </label>
          <label className="block">
            Caução (R$)
            <input className={field} inputMode="decimal" value={offer.deposit} onChange={set('deposit')} />
          </label>
          <label className="block">
            Regra de combustível
            <select className={field} value={offer.fuel} onChange={set('fuel')}>
              {Object.entries(FUEL_RULE).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Cobertura
            <input className={field} maxLength={200} value={offer.coverage} onChange={set('coverage')} />
          </label>
          <button type="submit" className={primary}>
            {action.busy ? 'Salvando…' : 'Cadastrar oferta'}
          </button>
        </fieldset>
        {invalid && (
          <p role="alert" className="text-red-700">
            {invalid}
          </p>
        )}
      </form>
      <RentalContracts bookings={data.bookings} reload={registry.reload} />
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
