import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Accessibility, Footprints, TrainFront, TriangleAlert } from 'lucide-react';
import ErrorAlert from '../../ErrorAlert';
import { useAsync } from '../../../lib/useAsync';
import { getRideDashboard } from '../../../services/rides';
import { rideTransit, type TransitLeg, type TransitOption } from '../../../services/rideTransit';
import { RideDisplayMode } from '../safety/common';
import { SIMULATION, banner, card, field, inset, primary, secondary, toInstant, whenSP } from './modeState';
import { INTERRUPTION_REASON, LINE_KIND } from './par607/labels';

// The request part loads on its own so the information chunk stays small.
const TransitRequests = lazy(() => import('./par607/TransitRequests'));

interface Query {
  origin: string;
  destination: string;
  at: string | null;
  accessibleOnly: boolean;
}

function Leg({ leg }: { leg: TransitLeg }) {
  return (
    <li className="space-y-1">
      <p className="font-medium">
        {LINE_KIND[leg.kind] ?? leg.kind} {leg.code} · {leg.name}
      </p>
      <p className="text-sm">
        {leg.from.name} ({leg.from.area}) → {leg.to.name} ({leg.to.area}) · {leg.stops} {leg.stops === 1 ? 'parada' : 'paradas'}
      </p>
      <p className="text-sm text-gray-700">
        Embarque: {leg.from.accessible ? 'acessível' : 'sem acessibilidade'}
        {leg.from.access_note && ' (' + leg.from.access_note + ')'} · Desembarque: {leg.to.accessible ? 'acessível' : 'sem acessibilidade'}
        {leg.to.access_note && ' (' + leg.to.access_note + ')'}
      </p>
      <p className="text-xs text-gray-600">
        Operador {leg.operator} · dados de linha sob licença {leg.licence_ref}
        {leg.licence_until && ', válida até ' + whenSP(leg.licence_until)}
      </p>
      {leg.interruptions.map((i) => (
        <p key={i.from + i.note} className="flex items-start gap-1 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          Linha interrompida por {INTERRUPTION_REASON[i.reason] ?? i.reason} até {whenSP(i.until)}: {i.note}
        </p>
      ))}
    </li>
  );
}

function OptionCard({ option, index }: { option: TransitOption; index: number }) {
  return (
    <li className={inset} aria-label={'Opção ' + (index + 1)}>
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        {option.legs.length === 1 ? 'Direto' : 'Com uma conexão a pé'}
        {option.accessible && (
          <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 text-sm text-green-800">
            <Accessibility aria-hidden="true" className="h-4 w-4" />
            Acessível
          </span>
        )}
        {option.interrupted && <span className="rounded-full bg-amber-50 px-2 text-sm text-amber-900">Com interrupção</span>}
      </p>
      <ol className="space-y-2">
        <Leg leg={option.legs[0]} />
        {option.walk && (
          <li className="flex items-center gap-1 text-sm">
            <Footprints aria-hidden="true" className="h-4 w-4" />
            Caminhada de {option.walk.minutes} min de {option.walk.from} até {option.walk.to},{' '}
            {option.walk.step_free ? 'sem degraus' : 'com degraus'}
            {option.walk.note && ' (' + option.walk.note + ')'}
          </li>
        )}
        {option.legs[1] && <Leg leg={option.legs[1]} />}
      </ol>
    </li>
  );
}

/**
 * Public transit and micromobility (PAR-607), as a rehearsal. Line information is a read-only
 * query by area: it writes nothing, charges nothing and never asks for the position. Tickets,
 * unlocks and boat tickets are a separate request to the responsible operator.
 */
export default function TransitPanel({ standalone = false }: { standalone?: boolean }) {
  const base = useAsync(getRideDashboard, 'transit');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [when, setWhen] = useState('');
  const [accessibleOnly, setAccessibleOnly] = useState(false);
  const [validation, setValidation] = useState('');
  const [query, setQuery] = useState<Query | null>(null);
  const info = useAsync(
    async () => (query ? rideTransit.info(query.origin, query.destination, query.at, query.accessibleOnly) : null),
    'transit-info:' + JSON.stringify(query),
  );
  const dashboard = base.data;
  const heading = (
    <h2 id="transit" className="flex items-center gap-2 text-lg font-semibold">
      <TrainFront aria-hidden="true" />
      Transporte público e micromobilidade
    </h2>
  );
  if (!dashboard) {
    return (
      <section className={card} aria-labelledby="transit">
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
    if (!origin || !destination || origin === destination) {
      setValidation('Escolha duas áreas diferentes.');
      return;
    }
    const at = when ? toInstant(when) : null;
    if (when && !at) {
      setValidation('Informe um horário válido, no horário de São Paulo.');
      return;
    }
    setValidation('');
    setQuery({ origin, destination, at, accessibleOnly });
  }

  const areas = dashboard.areas.map((a) => (
    <option key={a} value={a}>
      {a}
    </option>
  ));
  const result = info.data;
  const available = dashboard.enabled && dashboard.quote_enabled;
  return (
    <section className="space-y-4" aria-labelledby="transit">
      {standalone && <RideDisplayMode />}
      <header className="space-y-2">
        {heading}
        {dashboard.enabled && dashboard.simulation && (
          <p role="status" className={banner}>
            {SIMULATION}
          </p>
        )}
        <p>Este ensaio usa dados fictícios de linhas e operadores. Nada aqui aciona transporte real.</p>
      </header>
      {!available && <p>A consulta de linhas está indisponível neste ambiente.</p>}
      {available && (
        <form onSubmit={submit} className={card} aria-labelledby="transit-info">
          <h3 id="transit-info" className="font-semibold">
            Linhas e conexões
          </h3>
          <p className="text-sm text-gray-700">
            A consulta é só informativa: não gera cobrança e não usa a sua localização, apenas as áreas escolhidas.
          </p>
          <fieldset disabled={info.loading} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                Área de partida
                <select className={field} required value={origin} onChange={(e) => setOrigin(e.target.value)}>
                  <option value="">Selecione</option>
                  {areas}
                </select>
              </label>
              <label className="block">
                Área de chegada
                <select className={field} required value={destination} onChange={(e) => setDestination(e.target.value)}>
                  <option value="">Selecione</option>
                  {areas}
                </select>
              </label>
            </div>
            <label className="block">
              Horário da consulta (São Paulo, opcional)
              <input className={field} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </label>
            <button type="button" className={accessibleOnly ? primary : secondary} aria-pressed={accessibleOnly}
              onClick={() => setAccessibleOnly(!accessibleOnly)}>
              <Accessibility aria-hidden="true" className="mr-1 inline h-4 w-4" />
              Somente opções acessíveis
            </button>
            {validation && (
              <p role="alert" className="text-red-700">
                {validation}
              </p>
            )}
            <button type="submit" className={primary}>
              {info.loading ? 'Consultando…' : 'Consultar linhas'}
            </button>
          </fieldset>
        </form>
      )}
      {info.error ? <ErrorAlert error={info.error} /> : null}
      {result && (
        <div className={card} aria-live="polite">
          <p role="status">
            {result.options.length === 0
              ? 'Nenhuma opção encontrada entre ' + result.origin + ' e ' + result.destination + '.'
              : result.options.length + (result.options.length === 1 ? ' opção' : ' opções') + ' entre ' + result.origin +
                ' e ' + result.destination + '.'}
          </p>
          {result.options.length > 0 && (
            <ul className="space-y-3">
              {result.options.map((o, i) => (
                <OptionCard key={o.legs.map((l) => l.line_id + l.from.seq + '-' + l.to.seq).join('|')} option={o} index={i} />
              ))}
            </ul>
          )}
          <p className="text-sm text-gray-700">
            {result.ticket_sale
              ? 'A informação de linhas não vende bilhete: o bilhete é um pedido separado ao operador, abaixo.'
              : 'A venda de bilhete não está liberada nesta área. A informação de linhas não substitui essa liberação.'}
          </p>
        </div>
      )}
      {available && (
        <Suspense fallback={<p role="status">Carregando pedidos ao operador…</p>}>
          <TransitRequests areas={dashboard.areas} />
        </Suspense>
      )}
    </section>
  );
}
