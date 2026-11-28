import { useState, type FormEvent } from 'react';
import { CarFront, FileText, KeyRound } from 'lucide-react';
import ErrorAlert from '../../ErrorAlert';
import { formatCents } from '../../../lib/money';
import { rideRental, type RentalBooking, type RentalOffer } from '../../../services/rideRental';
import { RideDisplayMode } from '../safety/common';
import { SIMULATION, banner, card, field, inset, primary, secondary, useModeAction, usePoll, whenSP } from './modeState';
import { FUEL_RULE, RENTAL_REFUSALS, RENTAL_STATE, VEHICLE_CLASS } from './par608/labels';

const percent = (bps: number) => (bps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';

function OfferCard({ offer, busy, onBook }: { offer: RentalOffer; busy: boolean; onBook: (years: number) => void }) {
  const [years, setYears] = useState('');
  const [invalid, setInvalid] = useState('');
  const id = 'locacao-' + offer.id;
  function submit(event: FormEvent) {
    event.preventDefault();
    const value = Number(years);
    if (!years || !Number.isInteger(value) || value < 0 || value > 80) {
      setInvalid('Informe os anos completos de habilitação, de 0 a 80.');
      return;
    }
    setInvalid('');
    onBook(value);
  }
  return (
    <li className={inset} aria-labelledby={id}>
      <h4 id={id} className="flex items-center gap-2 font-semibold">
        <CarFront aria-hidden="true" />
        {VEHICLE_CLASS[offer.vehicle_class] ?? offer.vehicle_class} · {offer.partner_name}
      </h4>
      <p>
        Retirada em {offer.pickup_area}, {whenSP(offer.starts_at)} · devolução em {offer.return_area}, {whenSP(offer.ends_at)}
      </p>
      <p>
        Locação: {formatCents(offer.price_cents)} · caução: {formatCents(offer.deposit_cents)}
      </p>
      <p className="text-sm text-gray-700">
        Exige {offer.min_licence_years} {offer.min_licence_years === 1 ? 'ano' : 'anos'} de habilitação ·{' '}
        {FUEL_RULE[offer.fuel_rule] ?? offer.fuel_rule} · cobertura: {offer.coverage} (referência {offer.coverage_ref})
      </p>
      <p className="text-sm text-gray-700">
        Suporte em avaria: {offer.damage_channel} · {offer.units_left} {offer.units_left === 1 ? 'unidade' : 'unidades'} no ensaio
      </p>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <label className="block">
          Anos de habilitação
          <input className={field} type="number" min={0} max={80} inputMode="numeric" value={years} onChange={(e) => setYears(e.target.value)} />
        </label>
        <button type="submit" className={primary} disabled={busy}>
          {busy ? 'Enviando…' : 'Pedir reserva à locadora'}
        </button>
      </form>
      {invalid && (
        <p role="alert" className="text-red-700">
          {invalid}
        </p>
      )}
    </li>
  );
}

function Receipt({ booking }: { booking: RentalBooking }) {
  const r = booking.receipt;
  return (
    <div className="space-y-1 rounded-xl bg-gray-50 p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <FileText aria-hidden="true" />
        Recibo {r.final ? 'final' : 'parcial'} · {r.partner.name}
      </p>
      <p>Contrato da locadora: {r.partner.contract_ref}</p>
      <p>
        Locação devida: {formatCents(r.price_cents)} = locadora {formatCents(r.partner_cents)} + WorkEasy {formatCents(r.commission_cents)} (
        {percent(r.commission_bps)} pelo contrato)
      </p>
      <p>
        Caução: {formatCents(r.deposit_cents)} {r.deposit_held ? '(registrada na retirada)' : '(não retida)'}
        {r.retained_cents != null && r.returned_cents != null && (
          <> · retida {formatCents(r.retained_cents)} · devolvida {formatCents(r.returned_cents)}</>
        )}
      </p>
      <p>{r.reconciled ? 'Valores conciliados.' : 'Valores em conferência pela operação.'} Nada foi cobrado: dados fictícios de ensaio.</p>
    </div>
  );
}

function BookingCard({ booking, busy, onContest }: { booking: RentalBooking; busy: boolean; onContest: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  const id = 'reserva-' + booking.id;
  return (
    <li className={inset} aria-labelledby={id}>
      <h4 id={id} className="font-semibold">
        {VEHICLE_CLASS[booking.vehicle_class] ?? booking.vehicle_class} · {booking.partner_name}
      </h4>
      <p>Situação: {RENTAL_STATE[booking.state] ?? booking.state}</p>
      <p className="text-sm text-gray-700">
        {booking.pickup_area}, {whenSP(booking.starts_at)} → {booking.return_area}, {whenSP(booking.ends_at)}
      </p>
      {booking.damage_claim_cents != null && booking.damage_claim_cents > 0 && (
        <p>
          Avaria registrada pela locadora: {formatCents(booking.damage_claim_cents)}
          {booking.damage_note && ' · ' + booking.damage_note}
        </p>
      )}
      {booking.contest_reason && <p>Sua contestação: {booking.contest_reason}</p>}
      {booking.resolution_note && <p>Decisão da operação: {booking.resolution_note}</p>}
      {booking.can_contest && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim()) onContest(reason.trim());
          }}
        >
          <label className="block">
            Motivo da contestação
            <textarea className={field} rows={2} maxLength={200} required value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button type="submit" className={secondary} disabled={busy || !reason.trim()}>
            {busy ? 'Enviando…' : 'Contestar avaria'}
          </button>
        </form>
      )}
      <Receipt booking={booking} />
    </li>
  );
}

/**
 * Rental without driver, as a rehearsal. The booking is a contract with the rental company,
 * separate from any ride: there is no driver and no ride leg. Amounts are only recorded.
 * `standalone` adds the simple display toggle when the host page does not render it.
 */
export default function RentalPanel({ standalone = false }: { standalone?: boolean }) {
  const offers = usePoll(() => rideRental.offers(), 'rental-offers');
  const mine = usePoll(() => rideRental.mine(), 'rental-mine');
  const refresh = () => {
    offers.reload();
    mine.reload();
  };
  const action = useModeAction(refresh);
  const data = offers.data;
  const refusal = action.failed ? RENTAL_REFUSALS[action.failed] : undefined;
  return (
    <section className="space-y-4" aria-labelledby="locacao">
      {standalone && <RideDisplayMode />}
      <header className="space-y-2">
        <h2 id="locacao" className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound aria-hidden="true" />
          Locação sem motorista
        </h2>
        {data?.simulation && (
          <p role="status" className={banner}>
            {SIMULATION}
          </p>
        )}
        <p>
          A locação é um contrato com a locadora parceira, separado de qualquer corrida: não há motorista. Este ensaio usa dados fictícios e
          não reserva veículos reais.
        </p>
      </header>
      <div className={card}>
        <h3 className="font-semibold">Ofertas da locadora</h3>
        {offers.loading && !data && <p role="status">Consultando ofertas…</p>}
        {offers.error ? (
          <>
            <ErrorAlert error={offers.error} />
            <button type="button" className={secondary} onClick={offers.reload}>
              Tentar novamente
            </button>
          </>
        ) : null}
        {data && !data.available && <p>A locação não está disponível neste ambiente.</p>}
        {data && data.available && data.offers.length === 0 && <p>Nenhuma oferta aberta agora.</p>}
        {data && data.offers.length > 0 && (
          <ul className="space-y-3">
            {data.offers.map((o) => (
              <OfferCard
                key={o.id}
                offer={o}
                busy={action.busy}
                onBook={(years) =>
                  void action.run('book:' + o.id + ':' + years, async (key) => {
                    await rideRental.book(o.id, years, key);
                    return 'Reserva pedida à locadora (ensaio). Acompanhe a situação abaixo.';
                  })
                }
              />
            ))}
          </ul>
        )}
      </div>
      <div className={card}>
        <h3 className="font-semibold">Minhas locações</h3>
        {mine.loading && !mine.data && <p role="status">Consultando locações…</p>}
        {mine.error ? <ErrorAlert error={mine.error} /> : null}
        {mine.data && mine.data.length === 0 && <p>Você ainda não pediu locação.</p>}
        {mine.data && mine.data.length > 0 && (
          <ul className="space-y-3">
            {mine.data.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                busy={action.busy}
                onContest={(reason) =>
                  void action.run('contest:' + b.id + ':' + reason, async (key) => {
                    await rideRental.contestDamage(b.id, reason, key);
                    return 'Contestação registrada. A operação decide a caução e informa aqui.';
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
