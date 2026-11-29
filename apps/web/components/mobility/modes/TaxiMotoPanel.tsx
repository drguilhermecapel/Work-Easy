import { useState, type FormEvent } from 'react';
import { Bike, CarTaxiFront } from 'lucide-react';
import ErrorAlert from '../../ErrorAlert';
import { formatCents } from '../../../lib/money';
import { useAsync } from '../../../lib/useAsync';
import { getRideDashboard } from '../../../services/rides';
import { rideTaxiMoto, type MotoQuote, type TaxiQuote } from '../../../services/rideTaxiMoto';
import { RideDisplayMode } from '../safety/common';
import { ModeQuoteCard } from './ModeQuoteCard';
import { SIMULATION, banner, card, field, isFuture, primary, secondary, toInstant, useModeAction, whenSP } from './modeState';
import { BY_FARE_KIND, FARE_KIND, TAXI_MOTO_REFUSALS } from './par603/labels';

type Kind = 'taxi' | 'moto';
type Quoted =
  | { kind: 'taxi'; quote: TaxiQuote; origin: string; destination: string; start: string }
  | { kind: 'moto'; quote: MotoQuote; origin: string; destination: string; start: string };

/** One road per line, trimmed, without repeats; at most 12. */
const roadsOf = (text: string) => [...new Set(text.split('\n').map((r) => r.trim()).filter(Boolean))].slice(0, 12);

/**
 * Taxi and moto by local regime, as a rehearsal. Taxi shows the final price of the admitted fare
 * rule before the passenger accepts; moto is quoted only while a cleared rider with a helmet for
 * the passenger, a regular vehicle and permitted areas and roads covers the trip. `standalone`
 * adds the simple display toggle when the host page does not render RideDisplayMode itself.
 */
export default function TaxiMotoPanel({ standalone = false, initial = 'taxi' }: { standalone?: boolean; initial?: Kind }) {
  const base = useAsync(getRideDashboard, 'taxi-moto');
  const [kind, setKind] = useState<Kind>(initial);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [start, setStart] = useState('');
  const [roads, setRoads] = useState('');
  const [validation, setValidation] = useState('');
  const [quoted, setQuoted] = useState<Quoted | null>(null);
  const instant = start ? toInstant(start) : null;
  const options = useAsync(
    async () => (origin && destination && isFuture(instant) ? rideTaxiMoto.options(origin, destination, instant) : null),
    JSON.stringify([origin, destination, instant]),
  );
  const action = useModeAction();
  const dashboard = base.data;
  const heading = (
    <h2 id="taxi-moto" className="flex items-center gap-2 text-lg font-semibold">
      <CarTaxiFront aria-hidden="true" />
      Táxi e moto
    </h2>
  );
  if (!dashboard) {
    return (
      <section className={card} aria-labelledby="taxi-moto">
        {heading}
        {base.loading ? <p role="status">Consultando áreas atendidas…</p> : <ErrorAlert error={base.error} />}
        {!base.loading && (
          <button type="button" className={secondary} onClick={base.reload}>
            Tentar novamente
          </button>
        )}
      </section>
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!origin || !destination) {
      setValidation('Escolha o embarque e o destino.');
      return;
    }
    if (!isFuture(instant)) {
      setValidation('Escolha um horário futuro, no horário de São Paulo.');
      return;
    }
    setValidation('');
    const trip = { origin, destination, start: instant };
    if (kind === 'taxi') {
      void action.run('taxi:' + JSON.stringify([instant, origin, destination]), async (key) => {
        const quote = await rideTaxiMoto.quoteTaxi(key, instant, origin, destination);
        setQuoted({ kind: 'taxi', quote, ...trip });
        return '';
      });
    } else {
      const list = roadsOf(roads);
      if (!list.length) {
        setValidation('Informe ao menos uma via do trajeto da moto.');
        return;
      }
      void action.run('moto:' + JSON.stringify([instant, origin, destination, list]), async (key) => {
        const quote = await rideTaxiMoto.quoteMoto(key, instant, origin, destination, list);
        setQuoted({ kind: 'moto', quote, ...trip });
        return '';
      });
    }
  }

  const areas = dashboard.areas.map((a) => (
    <option key={a} value={a}>
      {a}
    </option>
  ));
  const open = options.data;
  const reason = open ? (kind === 'taxi' ? open.taxi.reason : open.moto.reason) : null;
  const refusal = action.failed ? TAXI_MOTO_REFUSALS[action.failed] : undefined;
  return (
    <section className="space-y-4" aria-labelledby="taxi-moto">
      {standalone && <RideDisplayMode />}
      <header className="space-y-2">
        {heading}
        {dashboard.enabled && dashboard.simulation && (
          <p role="status" className={banner}>
            {SIMULATION}
          </p>
        )}
        <p>
          Táxi e moto seguem regras próprias do município. Este ensaio usa dados fictícios e não chama veículos reais.
        </p>
      </header>
      {(!dashboard.enabled || !dashboard.quote_enabled) && <p>Novas cotações estão indisponíveis neste ambiente.</p>}
      {dashboard.enabled && dashboard.quote_enabled && !quoted && (
        <form onSubmit={submit} className={card}>
          <fieldset disabled={action.busy} className="space-y-4">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Modalidade">
              <button type="button" className={kind === 'taxi' ? primary : secondary} aria-pressed={kind === 'taxi'} onClick={() => setKind('taxi')}>
                <CarTaxiFront aria-hidden="true" className="mr-1 inline" />
                Táxi
              </button>
              <button type="button" className={kind === 'moto' ? primary : secondary} aria-pressed={kind === 'moto'} onClick={() => setKind('moto')}>
                <Bike aria-hidden="true" className="mr-1 inline" />
                Moto
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                Área de embarque
                <select className={field} required value={origin} onChange={(e) => setOrigin(e.target.value)}>
                  <option value="">Selecione</option>
                  {areas}
                </select>
              </label>
              <label className="block">
                Área de destino
                <select className={field} required value={destination} onChange={(e) => setDestination(e.target.value)}>
                  <option value="">Selecione</option>
                  {areas}
                </select>
              </label>
            </div>
            <label className="block">
              Horário do embarque (São Paulo)
              <input className={field} type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            {kind === 'moto' && (
              <label className="block">
                Vias do trajeto (uma por linha, ao menos uma)
                <textarea className={field} rows={3} required value={roads} onChange={(e) => setRoads(e.target.value)} />
                <span className="block text-sm text-gray-700">
                  No ensaio, a moto só é cotada com capacete, veículo regular e áreas permitidas, e a operação confere apenas as vias
                  que você informa.
                </span>
              </label>
            )}
            {options.loading && <p role="status">Consultando regras da área…</p>}
            {options.error ? <ErrorAlert error={options.error} /> : null}
            {kind === 'taxi' && open?.taxi.rule && (
              <p className="text-sm text-gray-700">
                Regra da área: {FARE_KIND[open.taxi.rule.kind] ?? open.taxi.rule.kind} (referência {open.taxi.rule.reference})
                {open.taxi.rule.table_cents != null && ' · preço fixo para este destino: ' + formatCents(open.taxi.rule.table_cents)}
              </p>
            )}
            {open && reason && <p>Esta modalidade não está disponível para este embarque e horário.</p>}
            {validation && (
              <p role="alert" className="text-red-700">
                {validation}
              </p>
            )}
            <button type="submit" className={primary}>
              {action.busy ? 'Cotando…' : kind === 'taxi' ? 'Consultar preço final do táxi' : 'Consultar viagem de moto'}
            </button>
          </fieldset>
        </form>
      )}
      {quoted?.kind === 'taxi' && (
        <ModeQuoteCard quote={quoted.quote} title="Táxi · preço final" canRequest={dashboard.dispatch_enabled} onAnother={() => setQuoted(null)}>
          <p>
            {quoted.origin} → {quoted.destination} · embarque {whenSP(quoted.start)}
          </p>
          <p className="font-medium">
            Preço final do táxi: {formatCents(quoted.quote.taxi.final_cents)}, {BY_FARE_KIND[quoted.quote.taxi.kind] ?? quoted.quote.taxi.kind}
          </p>
          <p className="text-sm text-gray-700">
            Este é o valor que você aceita; ele não muda durante a viagem. Referência da regra: {quoted.quote.taxi.reference}.
          </p>
        </ModeQuoteCard>
      )}
      {quoted?.kind === 'moto' && (
        <ModeQuoteCard quote={quoted.quote} title="Viagem de moto" canRequest={dashboard.dispatch_enabled} onAnother={() => setQuoted(null)}>
          <p>
            {quoted.origin} → {quoted.destination} · embarque {whenSP(quoted.start)}
          </p>
          <p>Vias informadas: {quoted.quote.moto.roads.join(', ')}</p>
          <p className="text-sm text-gray-700">
            Só um condutor liberado, com capacete para você e veículo regular, recebe o pedido.
          </p>
        </ModeQuoteCard>
      )}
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
